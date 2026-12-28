import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { storageBackendServiceKey } from '@deepseek-ai/dsh-storage'
import { SqliteStorageBackend, type JournalMode } from '@deepseek-ai/dsh-storage-sqlite'
import z from '@deepseek-ai/schemastery'
import { moveBadRowsAside } from './storage-aside.ts'
import { WIDGET_TABLES } from './storage-legacy.ts'
import { WidgetsStorageError, acquireWidgetsWriter, migrateWidgetsStorage, type WidgetsWriter } from './storage-migrate.ts'

export const name = 'storage-sqlite'

export const inject = ['storage']

export interface Config {
  path: string
  journalMode?: JournalMode
  home?: string
}

export const Config: z<Config> = z.object({
  path: z.string().required(),
  journalMode: z.union(['wal', 'delete', 'truncate', 'persist'] as const).default('wal'),
  home: z.string(),
})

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

function clearBadRows(ctx: Context, path: string): void {
  if (!existsSync(path)) return
  try {
    const { moved, returned } = moveBadRowsAside(path)
    for (const { table, key, reason } of moved) ctx.logger.error(`storage-sqlite: the saved record ${key} of ${table} cannot be read, and it is kept in the table aside: ${reason}`)
    for (const { table, key } of returned) ctx.logger.warn(`storage-sqlite: the saved record ${key} of ${table} can be read again, and it is back in use`)
  } catch (error) {
    ctx.logger.error('storage-sqlite: the check for bad records failed; the storage opens without it', error)
  }
}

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
      clearBadRows(ctx, resolve(config.path))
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
