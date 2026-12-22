/**
 * Pre-startup SQLite storage backend plugin for widgets (`perf_storage.route`).
 *
 * Acquires the OS-managed single-writer lock (`acquireWidgetsWriter`), runs the crash-safe legacy
 * migration (`migrateWidgetsStorage`) with that writer handle, constructs `SqliteStorageBackend`,
 * and verifies database open readiness via `kv.open` BEFORE publishing `sqlite` on the storage hub.
 *
 * Because Cordis runs separate fiber-level disposers concurrently via `Promise.all`, this plugin
 * registers one sequential disposer that unregisters its own backend, awaits `backend.close()`, and
 * releases the writer lock in `finally` only after SQLite closes. Any partial startup failure
 * (including duplicate backend registration, corrupt DB open failure, or mid-startup disposal)
 * closes the backend and releases the writer lock before rethrowing.
 * @module @berberine/widgets/storage-sqlite
 */
import { basename, dirname, join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { storageBackendServiceKey } from '@deepseek-ai/dsh-storage'
import { SqliteStorageBackend, type JournalMode } from '@deepseek-ai/dsh-storage-sqlite'
import z from '@deepseek-ai/schemastery'
import { WIDGET_TABLES } from './storage-legacy.ts'
import { WidgetsStorageError, acquireWidgetsWriter, migrateWidgetsStorage, type WidgetsWriter } from './storage-migrate.ts'

/** Cordis plugin name. */
export const name = 'storage-sqlite'

/** The backend registers on the storage hub. */
export const inject = ['storage']

/** Plugin configuration. Matches `@deepseek-ai/dsh-storage-sqlite` plus optional explicit data home. */
export interface Config {
  /** Filesystem path to `<home>/storages/widgets.db`, or `:memory:` for in-memory tests. */
  path: string
  /** SQLite `journal_mode` pragma. Defaults to `wal`. */
  journalMode?: JournalMode
  /** Data home owning `storages/widgets.json` and the writer lock. Must match `path`. */
  home?: string
}

/** Schemastery validator for {@link Config}. */
export const Config: z<Config> = z.object({
  path: z.string().required(),
  journalMode: z.union(['wal', 'delete', 'truncate', 'persist'] as const).default('wal'),
  home: z.string(),
})

/**
 * Derive and validate the data home for `config.path`. Refuses any disk path other than
 * `<home>/storages/widgets.db` so migration and `SqliteStorageBackend` can never target different files.
 */
function resolveHome(config: Config): string {
  const resolvedPath = resolve(config.path)
  if (config.home !== undefined) {
    const expected = resolve(join(config.home, 'storages', 'widgets.db'))
    if (resolvedPath !== expected) {
      throw new WidgetsStorageError(
        'unreadable-db',
        `storage-sqlite path ${resolvedPath} does not match ${expected} for home ${config.home}.`,
      )
    }
    return config.home
  }
  const storageDir = dirname(resolvedPath)
  if (basename(resolvedPath) !== 'widgets.db' || basename(storageDir) !== 'storages') {
    throw new WidgetsStorageError(
      'unreadable-db',
      `storage-sqlite path ${resolvedPath} must end with storages/widgets.db so migration and SQLite target the same database.`,
    )
  }
  return dirname(storageDir)
}

/**
 * Verify `SqliteStorageBackend` opens the database and `widgets` unit cleanly before publication.
 * `SqliteStorageBackend` opens its `DatabaseSync` handle asynchronously on construction, so probing
 * `kv.open` (and immediately releasing the unit slot) surfaces corrupt or incompatible DBs during
 * plugin startup rather than after publishing `sqlite`.
 */
async function verifyBackendReady(backend: SqliteStorageBackend): Promise<void> {
  const unit = await backend.kv.open({
    name: 'widgets',
    version: 1,
    tables: [...WIDGET_TABLES],
    hasGlobal: false,
  })
  await unit.close()
}

async function cleanupResources(
  unregister: (() => void) | undefined,
  backend: SqliteStorageBackend | undefined,
  writer: WidgetsWriter | undefined,
): Promise<void> {
  unregister?.()
  try {
    await backend?.close()
  } finally {
    await writer?.release()
  }
}

function logStartupError(ctx: Context, error: unknown): void {
  if (error instanceof WidgetsStorageError) {
    ctx.logger.error(`storage-sqlite (${error.code}): ${error.message}`)
    return
  }
  const detail = error instanceof Error ? error.message : String(error)
  ctx.logger.error(`storage-sqlite: ${detail}`)
}

/**
 * Lock widget storage, migrate any legacy `widgets.json`, verify SQLite opens cleanly, and register
 * stock SQLite as backend `sqlite`.
 * @param ctx - Plugin context (must inject `storage`).
 * @param config - Validated plugin configuration.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  let writer: WidgetsWriter | undefined
  let backend: SqliteStorageBackend | undefined
  let unregister: (() => void) | undefined
  let owned = false as boolean
  try {
    if (config.path !== ':memory:') {
      const home = resolveHome(config)
      writer = await acquireWidgetsWriter(home)
      await migrateWidgetsStorage(writer.home, { writer })
    }
    const created = new SqliteStorageBackend({
      path: config.path,
      journalMode: config.journalMode ?? 'wal',
    })
    backend = created
    await verifyBackendReady(created)
    ctx.effect(() => {
      unregister = ctx.storage.backend.register('sqlite', created)
      owned = true
      return async () => {
        const dispose = unregister
        unregister = undefined
        await cleanupResources(dispose, created, writer)
      }
    }, 'storage-sqlite.registerBackend')
    if (!owned) {
      await cleanupResources(unregister, created, writer)
      return
    }
    ctx.provide(storageBackendServiceKey('sqlite'), created)
  } catch (error) {
    logStartupError(ctx, error)
    if (!owned) await cleanupResources(unregister, backend, writer)
    throw error
  }
}
