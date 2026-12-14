/**
 * Pre-startup SQLite storage backend plugin for widgets (`perf_storage.route`).
 *
 * Acquires the OS-managed single-writer lock (`acquireWidgetsWriter`) and runs the crash-safe
 * legacy migration (`migrateWidgetsStorage`) BEFORE constructing `SqliteStorageBackend`, so SQLite
 * never creates or stamps `widgets.db` ahead of legacy `widgets.json` validation and import.
 *
 * Cordis runs disposers in reverse registration order, so on teardown `storage-domain` drains and
 * closes `widgetsDomain`, this plugin unregisters and closes `SqliteStorageBackend`, and only then
 * releases the single-writer OS lock.
 * @module @berberine/widgets/storage-sqlite
 */
import { basename, dirname } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { storageBackendServiceKey } from '@deepseek-ai/dsh-storage'
import { SqliteStorageBackend, type JournalMode } from '@deepseek-ai/dsh-storage-sqlite'
import z from '@deepseek-ai/schemastery'
import { acquireWidgetsWriter, migrateWidgetsStorage } from './storage-migrate.ts'

/** Cordis plugin name. */
export const name = 'storage-sqlite'

/** The backend registers on the storage hub. */
export const inject = ['storage']

/** Plugin configuration. Matches `@deepseek-ai/dsh-storage-sqlite` plus optional explicit data home. */
export interface Config {
  /** Filesystem path to the SQLite database file, or `:memory:` for in-memory tests. */
  path: string
  /** SQLite `journal_mode` pragma. Defaults to `wal`. */
  journalMode?: JournalMode
  /** Data home owning `storages/widgets.json` and the writer lock. Defaults from `path` or `dshHomePath()`. */
  home?: string
}

/** Schemastery validator for {@link Config}. */
export const Config: z<Config> = z.object({
  path: z.string().required(),
  journalMode: z.union(['wal', 'delete', 'truncate', 'persist'] as const).default('wal'),
  home: z.string(),
})

function resolveHome(config: Config): string {
  if (config.home !== undefined) return config.home
  const storageDir = dirname(config.path)
  if (basename(storageDir) === 'storages') return dirname(storageDir)
  return dshHomePath()
}

/**
 * Lock widget storage, migrate any legacy `widgets.json`, and register stock SQLite as backend `sqlite`.
 * @param ctx - Plugin context (must inject `storage`).
 * @param config - Validated plugin configuration.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  if (config.path !== ':memory:') {
    const home = resolveHome(config)
    const writer = await acquireWidgetsWriter(home)
    ctx.effect(() => () => writer.release(), 'storage-sqlite.releaseWriter')
    await migrateWidgetsStorage(home)
  }
  const backend = new SqliteStorageBackend({
    path: config.path,
    journalMode: config.journalMode ?? 'wal',
  })
  ctx.effect(() => {
    const dispose = ctx.storage.backend.register('sqlite', backend)
    return async () => {
      dispose()
      await backend.close()
    }
  }, 'storage-sqlite.registerBackend')
  ctx.provide(storageBackendServiceKey('sqlite'), backend)
}
