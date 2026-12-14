/**
 * Pre-startup SQLite storage backend plugin for widgets (`perf_storage.route`).
 *
 * Acquires the OS-managed single-writer lock (`acquireWidgetsWriter`) and runs the crash-safe
 * legacy migration (`migrateWidgetsStorage`) BEFORE constructing `SqliteStorageBackend`, so SQLite
 * never creates or stamps `widgets.db` ahead of legacy `widgets.json` validation and import.
 *
 * Because Cordis runs separate fiber-level disposers concurrently via `Promise.all`, this plugin
 * registers one sequential disposer that unregisters the backend, awaits `backend.close()`, and
 * releases the writer lock in `finally` only after SQLite closes. If migration or backend
 * construction throws, `apply` releases the writer lock before rethrowing.
 * @module @berberine/widgets/storage-sqlite
 */
import { basename, dirname, join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { storageBackendServiceKey } from '@deepseek-ai/dsh-storage'
import { SqliteStorageBackend, type JournalMode } from '@deepseek-ai/dsh-storage-sqlite'
import z from '@deepseek-ai/schemastery'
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
 * Lock widget storage, migrate any legacy `widgets.json`, and register stock SQLite as backend `sqlite`.
 * @param ctx - Plugin context (must inject `storage`).
 * @param config - Validated plugin configuration.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  let writer: WidgetsWriter | undefined
  if (config.path !== ':memory:') {
    const home = resolveHome(config)
    try {
      writer = await acquireWidgetsWriter(home)
    } catch (error) {
      if (error instanceof WidgetsStorageError) ctx.logger.error(`storage-sqlite (${error.code}): ${error.message}`)
      throw error
    }
  }
  let backend: SqliteStorageBackend
  try {
    if (writer !== undefined) await migrateWidgetsStorage(writer.home)
    backend = new SqliteStorageBackend({
      path: config.path,
      journalMode: config.journalMode ?? 'wal',
    })
  } catch (error) {
    if (error instanceof WidgetsStorageError) ctx.logger.error(`storage-sqlite (${error.code}): ${error.message}`)
    await writer?.release()
    throw error
  }
  ctx.effect(() => {
    const dispose = ctx.storage.backend.register('sqlite', backend)
    return async () => {
      dispose()
      try {
        await backend.close()
      } finally {
        await writer?.release()
      }
    }
  }, 'storage-sqlite.registerBackend')
  ctx.provide(storageBackendServiceKey('sqlite'), backend)
}
