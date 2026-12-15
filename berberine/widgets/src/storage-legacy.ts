/**
 * Legacy `widgets.json` parsing, `widgetsDomain` row validation, and atomic staging/no-overwrite
 * backup publication (`perf_storage.migrate`).
 * @module @berberine/widgets/storage-legacy
 */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { link, open, readdir, readFile, rename, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { widgetsDomain } from './index.ts'
import { WidgetsStorageError } from './storage-writer.ts'

/** Prefix for divergent legacy snapshots preserved when a legacy writer overlaps cutover. */
const CONFLICT_PREFIX = 'widgets.json.conflict-'

/**
 * Prefix of the file that holds the legacy bytes during a cutover. It stays on disk until the cutover
 * is settled, so a stage file that a start finds means that an earlier cutover did not end.
 */
const STAGE_PREFIX = 'widgets.json.migrating-'

/** Compute lowercase hex SHA-256 of raw file bytes. */
export function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/**
 * List any unresolved `widgets.json.conflict-*` files in `storageDir`.
 * @param storageDir - Directory holding `widgets.db` and legacy snapshots.
 * @returns sorted absolute paths of unresolved conflict files.
 */
export async function findLegacyConflicts(storageDir: string): Promise<string[]> {
  return filesWithPrefix(storageDir, CONFLICT_PREFIX)
}

/**
 * List the `widgets.json.migrating-*` files of cutovers that did not end. The caller holds the writer
 * lock, so no other migration owns them.
 * @param storageDir - Directory holding `widgets.db` and legacy snapshots.
 * @returns sorted absolute paths of the stage files.
 */
export async function findAbandonedStages(storageDir: string): Promise<string[]> {
  return filesWithPrefix(storageDir, STAGE_PREFIX)
}

async function filesWithPrefix(storageDir: string, prefix: string): Promise<string[]> {
  try {
    const names = await readdir(storageDir)
    return names.filter((name) => name.startsWith(prefix)).sort().map((name) => join(storageDir, name))
  } catch (error) {
    if (errno(error) === 'ENOENT') return []
    throw error
  }
}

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
 * Move `jsonPath` to `backupPath` without ever overwriting an existing backup or unlinking a
 * replacement file written by an overlapping legacy writer.
 *
 * Atomically renames `jsonPath` to a unique staging name, then settles that stage with
 * {@link settleStagedBackup}.
 * @param jsonPath - Committed legacy `widgets.json`.
 * @param backupPath - Destination backup path (`widgets.json.migrated`).
 * @param committedSha256 - SHA-256 hex digest of the exact source bytes committed to SQLite.
 */
export async function publishLegacyBackup(jsonPath: string, backupPath: string, committedSha256: string): Promise<void> {
  if (existsSync(backupPath)) throw backupExistsError(jsonPath, backupPath)
  const stagePath = join(dirname(jsonPath), `${STAGE_PREFIX}${process.pid}-${randomUUID()}`)
  try {
    await rename(jsonPath, stagePath)
  } catch (error) {
    if (errno(error) === 'ENOENT') throw legacyDisappearedError(jsonPath)
    throw error
  }
  await settleStagedBackup(jsonPath, stagePath, backupPath, committedSha256)
}

/**
 * End the cutover of one stage file. The steps can run again after a stop at any point.
 *
 * Verifies that the staged bytes match `committedSha256`, publishes `backupPath` with an atomic
 * no-overwrite operation (`link`, falling back to `open('wx')` + `writeFile` + `sync`), and removes the
 * stage last. Divergent staged bytes become a conflict file. When a legacy writer published a different
 * `widgets.json` after the staging rename, the stage stays, so each start throws `legacy-conflict` until
 * that file is moved aside.
 * @param jsonPath - Path of the legacy `widgets.json`.
 * @param stagePath - Stage file from this call or from a cutover that did not end.
 * @param backupPath - Destination backup path (`widgets.json.migrated`).
 * @param committedSha256 - SHA-256 hex digest of the exact source bytes committed to SQLite.
 */
export async function settleStagedBackup(
  jsonPath: string,
  stagePath: string,
  backupPath: string,
  committedSha256: string,
): Promise<void> {
  const stagedBytes = await readFile(stagePath)
  if (sha256Hex(stagedBytes) !== committedSha256) {
    const conflictPath = await preserveAsConflict(jsonPath, stagePath)
    throw legacyConflictError(jsonPath, conflictPath)
  }
  await publishStagedBytes(jsonPath, stagePath, backupPath, stagedBytes)
  const replacement = await readIfPresent(jsonPath)
  if (replacement !== undefined && sha256Hex(replacement) !== committedSha256) {
    throw new WidgetsStorageError(
      'legacy-conflict',
      `an overlapping legacy writer created a new ${jsonPath} during cutover. Left ${jsonPath} intact and kept the imported snapshot at ${backupPath}. Stop all older hosts, reconcile ${jsonPath} against widgets.db, and move it aside before starting again.`,
    )
  }
  await unlink(stagePath)
}

async function publishStagedBytes(
  jsonPath: string,
  stagePath: string,
  backupPath: string,
  stagedBytes: Buffer,
): Promise<void> {
  const existing = await readIfPresent(backupPath)
  if (existing?.equals(stagedBytes) === true) return
  try {
    if (existing !== undefined) throw backupExistsError(jsonPath, backupPath)
    await linkOrCopy(jsonPath, stagePath, backupPath, stagedBytes)
  } catch (error) {
    if (error instanceof WidgetsStorageError && error.code === 'backup-exists') {
      await restoreStage(jsonPath, stagePath)
    }
    throw error
  }
}

async function linkOrCopy(jsonPath: string, stagePath: string, backupPath: string, stagedBytes: Buffer): Promise<void> {
  try {
    await link(stagePath, backupPath)
  } catch (error) {
    const code = errno(error)
    if (code === 'EEXIST') throw backupExistsError(jsonPath, backupPath)
    if (code !== 'EXDEV' && code !== 'ENOTSUP' && code !== 'ENOSYS' && code !== 'EPERM') throw error
    await writeBackupExclusive(jsonPath, backupPath, stagedBytes)
  }
}

/**
 * Put a stage back at `jsonPath`. When `jsonPath` exists with other bytes, keep that file and move the
 * stage to a conflict file.
 * @param jsonPath - Path of the legacy `widgets.json`.
 * @param stagePath - Stage file to put back.
 */
export async function restoreStage(jsonPath: string, stagePath: string): Promise<void> {
  try {
    await link(stagePath, jsonPath)
  } catch (error) {
    if (errno(error) !== 'EEXIST') throw error
    const current = await readIfPresent(jsonPath)
    if (current?.equals(await readFile(stagePath)) !== true) {
      await preserveAsConflict(jsonPath, stagePath)
      return
    }
  }
  await unlink(stagePath)
}

/**
 * Move a stage to a `widgets.json.conflict-*` file, which refuses each start until it is moved aside.
 * @param jsonPath - Path of the legacy `widgets.json`, for the folder.
 * @param stagePath - Stage file to keep.
 * @returns path of the conflict file.
 */
export async function preserveAsConflict(jsonPath: string, stagePath: string): Promise<string> {
  const conflictPath = join(dirname(jsonPath), `${CONFLICT_PREFIX}${Date.now()}-${randomUUID().slice(0, 8)}`)
  await rename(stagePath, conflictPath)
  return conflictPath
}

function legacyConflictError(jsonPath: string, conflictPath: string): WidgetsStorageError {
  return new WidgetsStorageError(
    'legacy-conflict',
    `${jsonPath} was replaced by a concurrent legacy writer during migration. Preserved the newer JSON at ${conflictPath}; widgets.db holds the earlier committed snapshot. Stop all older hosts, reconcile ${conflictPath}, and remove it before starting again.`,
  )
}

function legacyDisappearedError(jsonPath: string): WidgetsStorageError {
  return new WidgetsStorageError(
    'legacy-conflict',
    `${jsonPath} disappeared during migration after commit. Stop all older hosts and verify widgets.db before starting again.`,
  )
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

async function readIfPresent(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path)
  } catch (error) {
    if (errno(error) === 'ENOENT') return undefined
    throw error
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
