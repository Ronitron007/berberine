/**
 * Legacy `widgets.json` parsing, `widgetsDomain` row validation, and atomic no-overwrite backup
 * publication (`perf_storage.migrate`).
 * @module @berberine/widgets/storage-legacy
 */
import { link, open, unlink } from 'node:fs/promises'
import { widgetsDomain } from './index.ts'
import { WidgetsStorageError } from './storage-writer.ts'

/** Record tables of the `widgets` unit, in import order. */
export const WIDGET_TABLES = ['state', 'program', 'requests', 'windows'] as const

/** One record table name of the `widgets` unit. */
export type WidgetTable = (typeof WIDGET_TABLES)[number]

/** Validated `widgets.json` tables. Absent legacy tables default to empty objects. */
export interface LegacyDocument {
  tables: Record<WidgetTable, Record<string, unknown>>
}

/**
 * Parse and validate `widgets.json` before SQLite is opened or created.
 * Older version-1 profiles may omit newer tables such as `windows`; absent tables read as empty,
 * matching `@deepseek-ai/dsh-storage-json`. Every present row is validated against its owning
 * `widgetsDomain` schema.
 * @param jsonPath - Path of `widgets.json`, for diagnostics.
 * @param bytes - Raw file bytes.
 * @returns validated table records ready for import.
 */
export function parseLegacyWidgets(jsonPath: string, bytes: Buffer): LegacyDocument {
  const untouched = 'widgets.db was not created and widgets.json was not renamed.'
  let parsed: unknown
  try {
    parsed = JSON.parse(bytes.toString('utf8'))
  } catch (error) {
    throw new WidgetsStorageError('invalid-json', `${jsonPath} is not valid JSON. ${untouched}`, { cause: error })
  }
  if (!isRecord(parsed)) {
    throw new WidgetsStorageError('invalid-json', `${jsonPath} is not a JSON object. ${untouched}`)
  }
  const unit = parsed['unit']
  if (!isRecord(unit) || unit['name'] !== 'widgets' || unit['version'] !== 1) {
    throw new WidgetsStorageError('invalid-json', `${jsonPath} unit header must be { name: "widgets", version: 1 }. ${untouched}`)
  }
  if (parsed['global'] !== null && parsed['global'] !== undefined) {
    throw new WidgetsStorageError('invalid-json', `${jsonPath} global must be null. The widgets unit has no global slot. ${untouched}`)
  }
  const tables = parsed['tables']
  if (!isRecord(tables)) {
    throw new WidgetsStorageError('invalid-json', `${jsonPath} tables is not an object. ${untouched}`)
  }
  for (const key of Object.keys(tables)) {
    if (!isWidgetTable(key)) {
      throw new WidgetsStorageError(
        'invalid-json',
        `${jsonPath} has unexpected table "${key}". The migrator imports only state, program, requests, and windows. ${untouched}`,
      )
    }
  }
  const out = { state: {}, program: {}, requests: {}, windows: {} } satisfies LegacyDocument['tables']
  for (const table of WIDGET_TABLES) {
    const records = tables[table]
    if (records === undefined) continue
    if (!isRecord(records)) {
      throw new WidgetsStorageError('invalid-json', `${jsonPath} table "${table}" is not an object. ${untouched}`)
    }
    validateTableRows(jsonPath, table, records, untouched)
    out[table] = records
  }
  return { tables: out }
}

/**
 * Publish `jsonPath` to `backupPath` without ever overwriting an existing backup.
 * Uses `link` + `unlink` (atomic no-overwrite on macOS, Linux, and Windows NTFS), falling back to
 * `open('wx')` + `writeFile` + `sync` + `unlink` only on filesystems that reject hard links.
 * @param jsonPath - Committed legacy `widgets.json`.
 * @param backupPath - Destination backup path (`widgets.json.migrated`).
 * @param bytes - Exact source bytes read before import.
 */
export async function publishLegacyBackup(jsonPath: string, backupPath: string, bytes: Buffer): Promise<void> {
  try {
    await link(jsonPath, backupPath)
  } catch (error) {
    const code = errno(error)
    if (code === 'EEXIST') throw backupExistsError(jsonPath, backupPath)
    if (code === 'EXDEV' || code === 'ENOTSUP' || code === 'ENOSYS' || code === 'EPERM') {
      await writeBackupExclusive(jsonPath, backupPath, bytes)
      await unlink(jsonPath)
      return
    }
    throw error
  }
  await unlink(jsonPath)
}

function validateTableRows(
  jsonPath: string,
  table: WidgetTable,
  records: Record<string, unknown>,
  untouched: string,
): void {
  const schema = widgetsDomain.tables[table].valueSchema
  for (const key of Object.keys(records)) {
    const checked = schema.safeParse(records[key])
    if (checked.success) continue
    const issue = checked.error.issues[0]
    const at = issue !== undefined && issue.path.length > 0 ? ` at "${issue.path.join('.')}"` : ''
    const detail = issue?.message ?? 'schema mismatch'
    throw new WidgetsStorageError(
      'invalid-json',
      `${jsonPath} table "${table}" key "${key}" failed widgetsDomain validation${at}: ${detail}. ${untouched}`,
    )
  }
}

async function writeBackupExclusive(jsonPath: string, backupPath: string, bytes: Buffer): Promise<void> {
  let handle
  try {
    handle = await open(backupPath, 'wx', 0o600)
  } catch (error) {
    if (errno(error) === 'EEXIST') throw backupExistsError(jsonPath, backupPath)
    throw error
  }
  try {
    await handle.writeFile(bytes)
    await handle.sync()
  } finally {
    await handle.close()
  }
}

function backupExistsError(jsonPath: string, backupPath: string): WidgetsStorageError {
  return new WidgetsStorageError(
    'backup-exists',
    `${backupPath} already exists, so ${jsonPath} was left in place after the database commit. Move the backup aside and start again. The committed rows were not rewritten.`,
  )
}

function isWidgetTable(value: string): value is WidgetTable {
  return (WIDGET_TABLES as readonly string[]).includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errno(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined
}
