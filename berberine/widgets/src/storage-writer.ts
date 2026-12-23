import { chmod, mkdir, open, readFile, realpath, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const LOCK_FILE = 'widgets.writer'

const OWNER_FILE = 'widgets.writer.owner'

const SQLITE_BUSY = 5
const SQLITE_LOCKED = 6

export type WidgetsStorageCode =
  | 'invalid-json'
  | 'writer-held'
  | 'writer-unavailable'
  | 'unreadable-db'
  | 'backup-exists'
  | 'legacy-conflict'

export class WidgetsStorageError extends Error {
  override readonly name = 'WidgetsStorageError'

  constructor(
    readonly code: WidgetsStorageCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
  }
}

export interface WidgetsWriter {
  readonly home: string
  readonly pid: number
  release(): Promise<void>
}

type LockEntry = { state: 'acquiring' } | { state: 'held', writer: WidgetsWriter }

const lockStates = new Map<string, LockEntry>()

export async function acquireWidgetsWriter(home: string): Promise<WidgetsWriter> {
  const dir = join(home, 'storages')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const key = await lockKey(dir)
  if (lockStates.has(key)) throw heldError(dir, 'this process')
  lockStates.set(key, { state: 'acquiring' })
  const lockPath = join(dir, LOCK_FILE)
  const ownerPath = join(dir, OWNER_FILE)
  let db: DatabaseSync | undefined
  try {
    await ensureLockFile(lockPath)
    db = await openExclusiveLock(lockPath, dir, ownerPath)
    await writeOwnerPid(ownerPath, process.pid)
    const writer = buildWriter(home, key, ownerPath, db)
    lockStates.set(key, { state: 'held', writer })
    return writer
  } catch (error) {
    if (db !== undefined) closeQuietly(db)
    lockStates.delete(key)
    throw error
  }
}

export async function thisProcessHoldsWriter(home: string): Promise<boolean> {
  const dir = join(home, 'storages')
  try {
    return lockStates.get(await lockKey(dir))?.state === 'held'
  } catch (error) {
    if (errno(error) === 'ENOENT') return false
    throw error
  }
}

export async function isHeldWidgetsWriter(writer: WidgetsWriter, home: string): Promise<boolean> {
  const dir = join(home, 'storages')
  try {
    const entry = lockStates.get(await lockKey(dir))
    return entry?.state === 'held' && entry.writer === writer
  } catch (error) {
    if (errno(error) === 'ENOENT') return false
    throw error
  }
}

async function lockKey(dir: string): Promise<string> {
  const canonical = join(await realpath(dir), LOCK_FILE)
  return process.platform === 'win32' ? canonical.toLowerCase() : canonical
}

async function ensureLockFile(lockPath: string): Promise<void> {
  try {
    const handle = await open(lockPath, 'wx', 0o600)
    await handle.close()
  } catch (error) {
    if (errno(error) !== 'EEXIST') throw error
  }
}

async function openExclusiveLock(lockPath: string, dir: string, ownerPath: string): Promise<DatabaseSync> {
  let db: DatabaseSync
  try {
    db = new DatabaseSync(lockPath)
  } catch (error) {
    throw unavailableError(lockPath, error)
  }
  try {
    db.exec('PRAGMA busy_timeout = 0')
    db.exec('PRAGMA journal_mode = DELETE')
    db.exec('PRAGMA synchronous = OFF')
    db.exec('PRAGMA locking_mode = EXCLUSIVE')
    db.exec('BEGIN EXCLUSIVE')
    db.exec('CREATE TABLE IF NOT EXISTS lock_owner (id INTEGER PRIMARY KEY CHECK (id = 1), pid INTEGER NOT NULL)')
    db.prepare('INSERT OR REPLACE INTO lock_owner (id, pid) VALUES (1, ?)').run(process.pid)
    db.exec('COMMIT')
    return db
  } catch (error) {
    closeQuietly(db)
    if (isBusy(error)) {
      const pid = await readOwnerPid(ownerPath)
      throw heldError(dir, pid === undefined ? 'another live process' : `pid ${pid}`)
    }
    throw unavailableError(lockPath, error)
  }
}

function buildWriter(home: string, key: string, ownerPath: string, db: DatabaseSync): WidgetsWriter {
  let released = false
  return {
    home,
    pid: process.pid,
    release: async () => {
      if (released) return
      released = true
      try {
        await removeOwnerPid(ownerPath, process.pid)
      } finally {
        try {
          db.close()
        } finally {
          lockStates.delete(key)
        }
      }
    },
  }
}

async function writeOwnerPid(ownerPath: string, pid: number): Promise<void> {
  await writeFile(ownerPath, `${pid}\n`, { mode: 0o600 })
  if (process.platform !== 'win32') await chmod(ownerPath, 0o600)
}

async function readOwnerPid(ownerPath: string): Promise<number | undefined> {
  try {
    const text = (await readFile(ownerPath, 'utf8')).trim()
    const pid = Number(text)
    return Number.isSafeInteger(pid) && pid > 0 ? pid : undefined
  } catch (error) {
    void error
    return undefined
  }
}

async function removeOwnerPid(ownerPath: string, pid: number): Promise<void> {
  const current = await readOwnerPid(ownerPath)
  if (current !== pid) return
  try {
    await unlink(ownerPath)
  } catch (error) {
    if (errno(error) !== 'ENOENT') throw error
  }
}

function heldError(dir: string, who: string): WidgetsStorageError {
  return new WidgetsStorageError(
    'writer-held',
    `${who} already owns widget storage at ${dir}. Stop that host before a second writer starts. Two hosts on one data home overwrite widget state from stale snapshots.`,
  )
}

function unavailableError(lockPath: string, error: unknown): WidgetsStorageError {
  const detail = error instanceof Error ? error.message : String(error)
  return new WidgetsStorageError(
    'writer-unavailable',
    `cannot acquire the widgets writer lock at ${lockPath} (${detail}).`,
    { cause: error },
  )
}

function closeQuietly(db: DatabaseSync): void {
  try {
    if (db.isTransaction) db.exec('ROLLBACK')
  } catch (error) {
    void error
  }
  try {
    db.close()
  } catch (error) {
    void error
  }
}

function isBusy(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const code = 'errcode' in error && typeof error.errcode === 'number' ? error.errcode : undefined
  if (code === SQLITE_BUSY || code === SQLITE_LOCKED) return true
  return /database is locked|database table is locked/i.test(error.message)
}

function errno(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined
}
