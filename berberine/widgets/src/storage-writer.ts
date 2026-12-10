/**
 * Single-writer lock for the widgets storage directory (`perf_storage.migrate`).
 *
 * The file is `storages/widgets.writer`. It records the holder's pid and the process start time from
 * `ps`, so a reused pid does not count as the holder. A second live holder is refused. A holder whose
 * process is gone is replaced. The migrator takes this lock for one call and releases it.
 * @module @berberine/widgets/storage-writer
 */
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmod, link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** Exclusive owner file in the storage directory. */
const LOCK_FILE = 'widgets.writer'

/** `ps` reports elapsed time in whole seconds, so two readings of one process can differ by this much. */
const START_TOLERANCE_MS = 3_000

/** How many times a contending acquire replaces a dead owner's file before it gives up. */
const LOCK_ATTEMPTS = 5

/** Failure codes callers can switch on. */
export type WidgetsStorageCode = 'invalid-json' | 'writer-held' | 'writer-unavailable' | 'unreadable-db' | 'backup-exists'

/**
 * A refused migration or a refused writer lock.
 * `invalid-json` leaves `widgets.db` uncreated and `widgets.json` unrenamed.
 * `writer-held` means another live process owns the storage directory.
 */
export class WidgetsStorageError extends Error {
  override readonly name = 'WidgetsStorageError'

  /**
   * @param code - Stable failure code.
   * @param message - What failed and what was left on disk.
   * @param options - Error options. `cause` is the underlying failure when there is one.
   */
  constructor(
    readonly code: WidgetsStorageCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
  }
}

/** A held `storages/widgets.writer`. `release` drops it only when the file still names this hold. */
export interface WidgetsWriter {
  /** Data home the lock covers. */
  readonly home: string
  /** Pid recorded in the lock file. */
  readonly pid: number
  /** Drop the lock when the file still names this hold. A second call does nothing. */
  release(): Promise<void>
}

/** Pid and start time recorded in the lock file. */
interface WriterIdentity {
  pid: number
  started: number
}

/**
 * Take the exclusive writer lock for `home`.
 * A live holder, including this process, makes the call throw {@link WidgetsStorageError} with code
 * `writer-held`. A holder whose process is gone is replaced.
 * @param home - Data home. The lock covers `home/storages`.
 * @returns the held lock. Call `release` on the way out of the process.
 */
export async function acquireWidgetsWriter(home: string): Promise<WidgetsWriter> {
  const dir = join(home, 'storages')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const path = join(dir, LOCK_FILE)
  const started = await processStartMs(process.pid)
  if (started === undefined) {
    throw new WidgetsStorageError(
      'writer-unavailable',
      `ps could not read the start time of pid ${process.pid}, so the widgets writer lock at ${path} cannot be taken.`,
    )
  }
  const identity: WriterIdentity = { pid: process.pid, started }
  const tmp = join(dir, `widgets.writer.${process.pid}.${randomBytes(4).toString('hex')}.tmp`)
  await writeFile(tmp, `${JSON.stringify(identity)}\n`, { mode: 0o600 })
  await chmod(tmp, 0o600)
  const taken = await takeLock(home, dir, path, tmp, identity)
  await removeTemp(tmp, taken.failure)
  if (taken.failure !== undefined) throw taken.failure
  if (taken.writer === undefined) {
    throw new WidgetsStorageError(
      'writer-held',
      `could not take the widgets writer lock at ${path} after ${LOCK_ATTEMPTS} attempts. Stop the other host and start again.`,
    )
  }
  return taken.writer
}

/**
 * Whether the lock file already names this live process.
 * The migrator uses this so a call from a process that already holds the lock does not release it.
 * @param home - Data home.
 * @returns true when `widgets.writer` names this process and the recorded start time still matches.
 */
export async function thisProcessHoldsWriter(home: string): Promise<boolean> {
  const current = await readIdentity(join(home, 'storages', LOCK_FILE))
  return current !== undefined && current.pid === process.pid && await ownerAlive(current)
}

async function takeLock(
  home: string,
  dir: string,
  path: string,
  tmp: string,
  identity: WriterIdentity,
): Promise<{ writer?: WidgetsWriter, failure?: unknown }> {
  try {
    for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt += 1) {
      try {
        await link(tmp, path)
        return { writer: hold(home, path, identity) }
      } catch (error) {
        if (errno(error) !== 'EEXIST') throw error
      }
      const current = await readIdentity(path)
      if (current !== undefined && await ownerAlive(current)) {
        const who = current.pid === process.pid ? 'this process' : `pid ${current.pid}`
        throw new WidgetsStorageError(
          'writer-held',
          `${who} already owns widget storage at ${dir}. Stop that host before a second writer starts. Two hosts on one data home overwrite widget state from stale snapshots.`,
        )
      }
      try {
        await unlink(path)
      } catch (error) {
        if (errno(error) !== 'ENOENT') throw error
      }
    }
    return {}
  } catch (error) {
    return { failure: error }
  }
}

/** Remove the temporary lock body. A failure of the acquire wins over a failure of this cleanup. */
async function removeTemp(tmp: string, prior: unknown): Promise<void> {
  try {
    await unlink(tmp)
  } catch (error) {
    if (prior !== undefined) return
    if (errno(error) !== 'ENOENT') throw error
  }
}

function hold(home: string, path: string, identity: WriterIdentity): WidgetsWriter {
  let released = false
  return {
    home,
    pid: identity.pid,
    release: async () => {
      if (released) return
      released = true
      const current = await readIdentity(path)
      if (current === undefined || current.pid !== identity.pid || current.started !== identity.started) return
      try {
        await unlink(path)
      } catch (error) {
        if (errno(error) !== 'ENOENT') throw error
      }
    },
  }
}

function errno(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return errno(error) === 'EPERM'
  }
}

/** Start of process `pid` in ms since the epoch, from `ps -o etime=`. Undefined when `ps` cannot tell. */
async function processStartMs(pid: number): Promise<number | undefined> {
  try {
    const { stdout } = await execFileAsync('ps', ['-o', 'etime=', '-p', String(pid)], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: 'C' },
    })
    const match = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/.exec(String(stdout))
    if (match === null) return undefined
    const days = Number(match[1] ?? '0')
    const hours = Number(match[2] ?? '0')
    const minutes = Number(match[3] ?? '0')
    const seconds = Number(match[4] ?? '0')
    return Date.now() - (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000
  } catch (error) {
    // ps is missing, or the process ended and ps exited non-zero. A live pid with no start time stays the owner.
    void error
    return undefined
  }
}

async function ownerAlive(identity: WriterIdentity): Promise<boolean> {
  if (!processAlive(identity.pid)) return false
  const actual = await processStartMs(identity.pid)
  if (actual === undefined) return true
  return Math.abs(actual - identity.started) <= START_TOLERANCE_MS
}

async function readIdentity(path: string): Promise<WriterIdentity | undefined> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if (errno(error) === 'ENOENT') return undefined
    throw error
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    // A torn or foreign lock file names no holder. The next acquire replaces it.
    if (error instanceof SyntaxError) return undefined
    throw error
  }
  if (!isRecord(parsed)) return undefined
  const pid = parsed['pid']
  const started = parsed['started']
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0) return undefined
  if (typeof started !== 'number' || !Number.isSafeInteger(started) || started < 0) return undefined
  return { pid, started }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
