/**
 * Pre-startup migration of `storages/widgets.json` into `storages/widgets.db` (`perf_storage.migrate`).
 *
 * Validates the JSON file and every row against `widgetsDomain` before creating `widgets.db`, writes the
 * four record tables and one marker row in one transaction, and publishes `widgets.json.migrated` with an
 * atomic no-overwrite operation only after commit. The tables match `@deepseek-ai/dsh-storage-sqlite` so
 * `SqliteStorageBackend` can read them later. This module does not mount that backend and does not change
 * the live route. The lock is {@link acquireWidgetsWriter}.
 * @module @berberine/widgets/storage-migrate
 */
import { existsSync } from 'node:fs'
import { mkdir, open, readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  WIDGET_TABLES,
  findAbandonedStages,
  findLegacyConflicts,
  parseLegacyWidgets,
  preserveAsConflict,
  publishLegacyBackup,
  restoreStage,
  settleStagedBackup,
  sha256Hex,
  type LegacyDocument,
  type WidgetTable,
} from './storage-legacy.ts'
import {
  WidgetsStorageError,
  acquireWidgetsWriter,
  isHeldWidgetsWriter,
  thisProcessHoldsWriter,
  type WidgetsStorageCode,
  type WidgetsWriter,
} from './storage-writer.ts'

export { WidgetsStorageError, acquireWidgetsWriter }
export type { WidgetsStorageCode, WidgetsWriter }

/** Physical names `recordTableName` builds for unit `widgets`: `u_widgets_<table>`. */
const PHYSICAL: Record<WidgetTable, string> = {
  state: 'u_widgets_state',
  program: 'u_widgets_program',
  requests: 'u_widgets_requests',
  windows: 'u_widgets_windows',
}

/** Schema version stamped in `PRAGMA user_version` by `@deepseek-ai/dsh-storage-sqlite`. */
const SQLITE_SCHEMA_VERSION = 1

/** One row, written in the import transaction, so a later start can tell a committed import from an empty database. */
const MIGRATION_TABLE = 'widgets_migration'

/** Where a test stops the import. `before-commit` rolls back. `after-commit` leaves the backup publish undone. */
export type MigrateInterrupt = 'before-commit' | 'after-commit'

/** Thrown only when {@link MigrateOptions.interrupt} is set. The database is left as that point requires. */
export class MigrateInterrupted extends Error {
  override readonly name = 'MigrateInterrupted'

  /** @param at - `before-commit` rolls back. `after-commit` leaves the backup publish undone. */
  constructor(readonly at: MigrateInterrupt) {
    super(`widgets storage migration interrupted ${at}`)
  }
}

/** Which path {@link migrateWidgetsStorage} took. */
export type MigrateStatus = 'migrated' | 'skipped-no-json' | 'skipped-marked' | 'skipped-populated'

/** Paths and status from one migration call. */
export interface MigrateResult {
  /** What the call did. A skipped status does not replace rows already in `widgets.db`. */
  status: MigrateStatus
  /** `home/storages/widgets.json`, whether or not that file is still there. */
  jsonPath: string
  /** `home/storages/widgets.db`. */
  dbPath: string
}

/** Options for {@link migrateWidgetsStorage}. */
export interface MigrateOptions {
  /**
   * Already-held writer lock for `home`, passed explicitly by the startup plugin so migration does
   * not rely on ambient in-process lock state. Must still be held for `home`.
   */
  writer?: WidgetsWriter
  /**
   * Test seam. Stop at one point. `before-commit` throws after `ROLLBACK`. `after-commit` throws
   * after the commit and the `user_version` stamp, before publishing the backup.
   */
  interrupt?: MigrateInterrupt
}

/** Source identity stored in the marker row. */
interface MigrationMarker {
  sha256: string
  mtimeMs: number
}

type ExistingDbState =
  | { status: 'skipped-marked', marker: { source_sha256: string, source_mtime_ms: number } }
  | { status: 'skipped-populated' }

/**
 * Validate `home/storages/widgets.json` and, when it is a legacy unit, copy it into `widgets.db`.
 * Uses `options.writer` when provided (verifying it is held for `home`), otherwise acquires
 * {@link acquireWidgetsWriter} for the call and releases it before returning unless this process
 * already holds the lock. A second live holder throws {@link WidgetsStorageError} `writer-held`
 * and does not open the database.
 * @param home - Data home that contains `storages`.
 * @param options - Optional explicit held writer lock and test seam.
 * @returns which path the call took. A `skipped-*` status does not replace rows already in `widgets.db`.
 */
export async function migrateWidgetsStorage(home: string, options?: MigrateOptions): Promise<MigrateResult> {
  if (options?.writer !== undefined) {
    if (!(await isHeldWidgetsWriter(options.writer, home))) {
      throw new WidgetsStorageError(
        'writer-unavailable',
        `the supplied widgets writer lock is not currently held for ${join(home, 'storages')}.`,
      )
    }
    return migrateBody(home, options)
  }
  const alreadyHeld = await thisProcessHoldsWriter(home)
  let writer: WidgetsWriter | undefined
  try {
    if (!alreadyHeld) writer = await acquireWidgetsWriter(home)
    return await migrateBody(home, options)
  } finally {
    if (writer !== undefined) await writer.release()
  }
}

async function migrateBody(home: string, options: MigrateOptions | undefined): Promise<MigrateResult> {
  const storageDir = join(home, 'storages')
  const jsonPath = join(storageDir, 'widgets.json')
  const dbPath = join(storageDir, 'widgets.db')
  const backupPath = `${jsonPath}.migrated`
  await recoverAbandonedStages(storageDir, jsonPath, dbPath, backupPath)
  const conflicts = await findLegacyConflicts(storageDir)
  if (conflicts.length > 0) {
    throw new WidgetsStorageError(
      'legacy-conflict',
      `unresolved legacy migration conflict file(s) exist in ${storageDir}: ${conflicts.join(', ')}. Reconcile them with ${dbPath} and move them aside before starting again.`,
    )
  }
  let bytes: Buffer
  try {
    bytes = await readFile(jsonPath)
  } catch (error) {
    if (errno(error) === 'ENOENT') return { status: 'skipped-no-json', jsonPath, dbPath }
    throw error
  }
  const existing = await existingState(dbPath)
  if (existing !== undefined) {
    warnLeftoverJson(jsonPath, dbPath, existing, sha256Hex(bytes))
    return { status: existing.status, jsonPath, dbPath }
  }
  const info = await stat(jsonPath)
  if (info.size !== bytes.length) {
    throw new WidgetsStorageError(
      'invalid-json',
      `${jsonPath} changed while it was read. Leave the file in place and start again. widgets.db was not created.`,
    )
  }
  const document = parseLegacyWidgets(jsonPath, bytes)
  const sourceSha256 = sha256Hex(bytes)
  const db = await openWritable(dbPath)
  try {
    importAll(db, document, { sha256: sourceSha256, mtimeMs: Math.round(info.mtimeMs) }, options?.interrupt)
    if (options?.interrupt === 'after-commit') throw new MigrateInterrupted('after-commit')
    await publishLegacyBackup(jsonPath, backupPath, sourceSha256)
  } finally {
    db.close()
  }
  return { status: 'migrated', jsonPath, dbPath }
}

/**
 * Settle each stage file of a cutover that did not end. The marker row decides, and no path writes
 * `widgets.db`:
 * - marker: finish the backup when the bytes match the marker, else keep them as a conflict file;
 * - rows with no marker: keep the bytes as a conflict file;
 * - no import in the database: put the bytes back at `widgets.json`, and the normal import follows.
 */
async function recoverAbandonedStages(storageDir: string, jsonPath: string, dbPath: string, backupPath: string): Promise<void> {
  const stages = await findAbandonedStages(storageDir)
  if (stages.length === 0) return
  const existing = await existingState(dbPath)
  for (const stagePath of stages) {
    if (existing === undefined) await restoreStage(jsonPath, stagePath)
    else if (existing.status === 'skipped-populated') await preserveAsConflict(jsonPath, stagePath)
    else await settleStagedBackup(jsonPath, stagePath, backupPath, existing.marker.source_sha256)
  }
}

async function existingState(dbPath: string): Promise<ExistingDbState | undefined> {
  if (!existsSync(dbPath) || (await stat(dbPath)).size === 0) return undefined
  return inspectExisting(dbPath)
}

function warnLeftoverJson(jsonPath: string, dbPath: string, existing: ExistingDbState, fileSha256: string): void {
  if (existing.status === 'skipped-marked' && existing.marker.source_sha256 !== fileSha256) {
    console.warn(
      `${jsonPath} differs from the committed migration marker in ${dbPath} (divergent or unreadable legacy file) and was left in place. Inspect it before removing; the database was not replaced.`,
    )
    return
  }
  const reason = existing.status === 'skipped-marked' ? 'the migration marker' : 'widget rows'
  console.warn(`${jsonPath} was left in place because ${dbPath} already has ${reason}. The database was not replaced.`)
}

/**
 * Read a database that already exists. This opens it read-only and writes nothing, including the schema stamp.
 * @param dbPath - Existing `widgets.db`.
 * @returns why the import must stop, or `undefined` when the file has neither a marker nor widget rows.
 */
function inspectExisting(dbPath: string): ExistingDbState | undefined {
  let db: DatabaseSync
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
  } catch (error) {
    throw unreadable(dbPath, error)
  }
  try {
    const version = userVersion(db)
    if (version !== 0 && version !== SQLITE_SCHEMA_VERSION) {
      throw new WidgetsStorageError(
        'unreadable-db',
        `${dbPath} has schema version ${version}, not ${SQLITE_SCHEMA_VERSION}. widgets.json was not renamed.`,
      )
    }
    const marker = markerRow(db)
    if (marker !== undefined) return { status: 'skipped-marked', marker }
    if (hasWidgetRows(db)) return { status: 'skipped-populated' }
    return undefined
  } catch (error) {
    if (error instanceof WidgetsStorageError) throw error
    throw unreadable(dbPath, error)
  } finally {
    db.close()
  }
}

async function openWritable(dbPath: string): Promise<DatabaseSync> {
  await mkdir(dirname(dbPath), { recursive: true, mode: 0o700 })
  try {
    const handle = await open(dbPath, 'wx', 0o600)
    await handle.close()
  } catch (error) {
    if (errno(error) !== 'EEXIST') throw error
  }
  try {
    return new DatabaseSync(dbPath)
  } catch (error) {
    throw unreadable(dbPath, error)
  }
}

function importAll(
  db: DatabaseSync,
  document: LegacyDocument,
  marker: MigrationMarker,
  interrupt: MigrateInterrupt | undefined,
): void {
  const version = configure(db)
  db.exec('BEGIN IMMEDIATE')
  try {
    const existing = db.prepare(`SELECT version FROM units WHERE name = 'widgets'`).get()
    if (isVersionRow(existing) && existing.version !== 1) {
      throw new WidgetsStorageError(
        'unreadable-db',
        `the widgets unit in the database is version ${existing.version}, not 1. widgets.json was not renamed.`,
      )
    }
    if (!isVersionRow(existing)) {
      db.prepare(`INSERT INTO units (name, version) VALUES ('widgets', 1)`).run()
    }
    for (const table of WIDGET_TABLES) insertTable(db, table, document.tables[table])
    db.exec(`CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      source_sha256 TEXT NOT NULL,
      source_mtime_ms INTEGER NOT NULL
    ) STRICT`)
    db.prepare(`INSERT INTO ${MIGRATION_TABLE} (id, source_sha256, source_mtime_ms) VALUES (1, ?, ?)`).run(marker.sha256, marker.mtimeMs)
    if (interrupt === 'before-commit') throw new MigrateInterrupted('before-commit')
    db.exec('COMMIT')
  } catch (error) {
    rollback(db, error)
    throw error
  }
  if (version === 0) db.exec(`PRAGMA user_version = ${SQLITE_SCHEMA_VERSION}`)
}

function insertTable(db: DatabaseSync, table: WidgetTable, records: Record<string, unknown>): void {
  const physical = PHYSICAL[table]
  db.exec(`CREATE TABLE IF NOT EXISTS "${physical}" (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  ) STRICT`)
  const insert = db.prepare(`INSERT INTO "${physical}" (key, value) VALUES (?, ?)`)
  for (const key of Object.keys(records)) {
    const text = JSON.stringify(records[key])
    if (typeof text !== 'string') {
      throw new WidgetsStorageError('invalid-json', `table "${table}" key "${key}" is not a JSON value.`)
    }
    insert.run(key, text)
  }
}

/** Undo the open transaction. A failed rollback replaces the original error. */
function rollback(db: DatabaseSync, error: unknown): void {
  if (!db.isTransaction) return
  try {
    db.exec('ROLLBACK')
  } catch (rollbackError) {
    throw new WidgetsStorageError(
      'unreadable-db',
      'the widgets import and its rollback both failed. widgets.json was not renamed. Close every holder of widgets.db and start again.',
      { cause: rollbackError instanceof Error ? rollbackError : error },
    )
  }
}

/**
 * Apply the sqlite backend's open pragmas and metadata tables without stamping `user_version`.
 * The stamp follows a successful commit so a rolled-back import does not look like a finished database.
 * @param db - Read-write connection.
 * @returns the `user_version` that was already on the file.
 */
function configure(db: DatabaseSync): number {
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA journal_mode = WAL')
  const version = userVersion(db)
  if (version !== 0 && version !== SQLITE_SCHEMA_VERSION) {
    throw new WidgetsStorageError(
      'unreadable-db',
      `widgets.db has schema version ${version}, not ${SQLITE_SCHEMA_VERSION}. widgets.json was not renamed.`,
    )
  }
  db.exec(`CREATE TABLE IF NOT EXISTS units (
    name    TEXT PRIMARY KEY,
    version INTEGER NOT NULL
  ) STRICT`)
  db.exec(`CREATE TABLE IF NOT EXISTS unit_globals (
    unit  TEXT PRIMARY KEY REFERENCES units(name),
    value TEXT NOT NULL
  ) STRICT`)
  return version
}

function userVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get()
  if (!isRecord(row) || typeof row['user_version'] !== 'number') {
    throw new WidgetsStorageError('unreadable-db', 'PRAGMA user_version did not return a version. widgets.json was not renamed.')
  }
  return row['user_version']
}

function markerRow(db: DatabaseSync): { source_sha256: string, source_mtime_ms: number } | undefined {
  const table = db.prepare(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?`).get(MIGRATION_TABLE)
  if (table === undefined) return undefined
  const row = db.prepare(`SELECT source_sha256, source_mtime_ms FROM ${MIGRATION_TABLE} WHERE id = 1`).get()
  if (!isRecord(row) || typeof row['source_sha256'] !== 'string' || typeof row['source_mtime_ms'] !== 'number') return undefined
  return { source_sha256: row['source_sha256'], source_mtime_ms: row['source_mtime_ms'] }
}

function hasWidgetRows(db: DatabaseSync): boolean {
  for (const table of WIDGET_TABLES) {
    const physical = PHYSICAL[table]
    const present = db.prepare(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?`).get(physical)
    if (present === undefined) continue
    if (db.prepare(`SELECT 1 AS ok FROM "${physical}" LIMIT 1`).get() !== undefined) return true
  }
  return false
}

function isVersionRow(value: unknown): value is { version: number } {
  return isRecord(value) && typeof value['version'] === 'number'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function unreadable(dbPath: string, error: unknown): WidgetsStorageError {
  const detail = error instanceof Error ? error.message : String(error)
  return new WidgetsStorageError(
    'unreadable-db',
    `cannot read ${dbPath} (${detail}). widgets.json was not renamed.`,
    { cause: error },
  )
}

function errno(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined
}
