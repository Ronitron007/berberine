/**
 * berberine log file: one file for each start of the app, with the lines of Electron main and of the Host.
 * The spec is `startup_telemetry.log_file` in `docs/specs/startup-telemetry.md`.
 * @module berberine-log-file
 */
import { closeSync, fstatSync, mkdirSync, openSync, readdirSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs'
import { subscribe, unsubscribe } from 'node:diagnostics_channel'
import { join } from 'node:path'
import { format } from 'node:util'

/** The source of a line: Electron main, the stdout or the stderr of the Host, or a mark of the startup timeline. */
export type LogSource = 'main' | 'host' | 'host-err' | 'startup'

/** The caps of `startup_telemetry.log_file.caps`. */
export interface LogFileLimits {
  /** The size of one file. A line that would go over it moves the file to its `.1` name. */
  readonly fileBytes: number
  /** A file whose last change is older than this goes at the open. */
  readonly keepMs: number
  /** The files of the folder together, after the age cap. The oldest go first. */
  readonly totalBytes: number
  /** The lines that wait in memory before the open. */
  readonly bufferBytes: number
  /** One line. A longer line is cut. */
  readonly lineBytes: number
}

const MIB = 1024 * 1024
export const LOG_FILE_LIMITS: LogFileLimits = {
  fileBytes: 10 * MIB,
  keepMs: 14 * 24 * 60 * 60 * 1000,
  totalBytes: 100 * MIB,
  bufferBytes: MIB,
  lineBytes: 64 * 1024,
}

/** The files of this module: `berberine-<start time>-<pid>.log` and `berberine-<start time>-<pid>.1.log`. */
const LOG_FILE_NAME = /^berberine-\d{8}T\d{6}Z-\d+(?:\.1)?\.log$/u

/** The start time in a file name, such as `20261214T103718Z`. */
export function logFileStamp(time: Date): string {
  return time.toISOString().replace(/\.\d{3}Z$/u, 'Z').replaceAll(/[-:]/gu, '')
}

/**
 * The log file of one start. Before {@link BerberineLogFile.open} the lines wait in memory, because the data home can
 * move at the start (`rename.migration`). Each write is a synchronous append, so a line written before a crash is in the
 * file. A failed write turns the file off for the rest of the start.
 */
export class BerberineLogFile {
  private readonly waiting: string[] = []
  private waitingBytes = 0
  private dropped = 0
  private fd: number | undefined
  private size = 0
  private path: string | undefined
  private previous: string | undefined
  private off = false

  /**
   * @param limits - the caps.
   * @param now - the clock of the line times and of the age cap.
   * @param warn - the sink of the one warning of this module. It must not write to this file.
   */
  constructor(
    private readonly limits: LogFileLimits = LOG_FILE_LIMITS,
    private readonly now: () => number = Date.now,
    private readonly warn: (text: string) => void = (text) => { process.stderr.write(`${text}\n`) },
  ) {}

  /** The path of the current file, or undefined before the open. */
  get file(): string | undefined {
    return this.path
  }

  /**
   * Write one line for each line of `text`, with the time and the source.
   * @param source - the source of the text.
   * @param text - one or more lines. A last empty line is not written.
   */
  line(source: LogSource, text: string): void {
    if (this.off) return
    const time = new Date(this.now()).toISOString()
    const lines = text.split(/\r?\n/u)
    if (lines.length > 1 && lines.at(-1) === '') lines.pop()
    for (const one of lines) this.append(`${time} ${source} ${this.cut(one)}\n`)
  }

  /**
   * Open the file of this start in `dir`, apply the age cap and the total cap, and write the lines that wait.
   * A failure turns the file off. It never throws.
   * @param dir - the log folder, `$DSH_HOME/berberine/logs`.
   * @param start - the start time of the process.
   * @param pid - the process ID of Electron main.
   */
  open(dir: string, start: Date, pid: number): void {
    if (this.off || this.fd !== undefined) return
    const name = `berberine-${logFileStamp(start)}-${String(pid)}`
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      this.path = join(dir, `${name}.log`)
      this.previous = join(dir, `${name}.1.log`)
      this.prune(dir, new Set([`${name}.log`, `${name}.1.log`]))
      this.fd = openSync(this.path, 'a', 0o600)
      this.size = fstatSync(this.fd).size
    } catch (error) {
      this.stop(error)
      return
    }
    const waiting = this.waiting.splice(0)
    this.waitingBytes = 0
    for (const line of waiting) this.append(line)
    if (this.dropped > 0) {
      const dropped = this.dropped
      this.dropped = 0
      this.line('main', `berberine-log: ${String(dropped)} lines before the open of the log file were dropped`)
    }
  }

  /** Close the file. Later lines are not written. */
  close(): void {
    this.off = true
    if (this.fd !== undefined) {
      try { closeSync(this.fd) } catch { /* already closed */ }
      this.fd = undefined
    }
  }

  private cut(text: string): string {
    if (Buffer.byteLength(text) <= this.limits.lineBytes) return text
    // A cut inside a character of more than one byte gives U+FFFD at the end. It goes.
    const head = Buffer.from(text).subarray(0, this.limits.lineBytes).toString('utf8').replace(/\uFFFD+$/u, '')
    return `${head} … (line cut at ${String(this.limits.lineBytes)} bytes)`
  }

  private append(line: string): void {
    if (this.off) return
    const bytes = Buffer.byteLength(line)
    if (this.fd === undefined) {
      // After the first drop, each next line drops too, so the file has no gap in the middle of the kept lines.
      if (this.dropped > 0 || this.waitingBytes + bytes > this.limits.bufferBytes) this.dropped += 1
      else {
        this.waiting.push(line)
        this.waitingBytes += bytes
      }
      return
    }
    try {
      if (this.size > 0 && this.size + bytes > this.limits.fileBytes) this.rotate()
      writeSync(this.fd, line)
      this.size += bytes
    } catch (error) {
      this.stop(error)
    }
  }

  private rotate(): void {
    if (this.fd === undefined || this.path === undefined || this.previous === undefined) return
    closeSync(this.fd)
    this.fd = undefined
    renameSync(this.path, this.previous)
    this.fd = openSync(this.path, 'a', 0o600)
    this.size = 0
  }

  /**
   * The age cap, then the total cap. A file that fails is skipped, and the prune goes on. Each failure writes one
   * warning, and the file still opens.
   */
  private prune(dir: string, keep: ReadonlySet<string>): void {
    const failed = (error: unknown): void => {
      this.warn(`berberine-log: an old log file was not pruned: ${error instanceof Error ? error.message : String(error)}`)
    }
    let names: string[]
    try { names = readdirSync(dir) } catch (error) { failed(error); return }
    const now = this.now()
    const files: { name: string, size: number, time: number }[] = []
    for (const name of names) {
      if (!LOG_FILE_NAME.test(name) || keep.has(name)) continue
      const path = join(dir, name)
      try {
        const info = statSync(path)
        if (now - info.mtimeMs > this.limits.keepMs) unlinkSync(path)
        else files.push({ name, size: info.size, time: info.mtimeMs })
      } catch (error) { failed(error) }
    }
    let total = files.reduce((sum, file) => sum + file.size, 0)
    for (const file of files.sort((a, b) => a.time - b.time)) {
      if (total <= this.limits.totalBytes) break
      try {
        unlinkSync(join(dir, file.name))
        total -= file.size
      } catch (error) { failed(error) }
    }
  }

  private stop(error: unknown): void {
    this.off = true
    this.waiting.length = 0
    this.waitingBytes = 0
    if (this.fd !== undefined) {
      try { closeSync(this.fd) } catch { /* already closed */ }
      this.fd = undefined
    }
    this.warn(`berberine-log: the log file is off for this start: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** The `console` methods that Electron main uses. Node publishes the arguments of each call on `console.<method>`. */
const CONSOLE_CHANNELS = ['console.log', 'console.info', 'console.warn', 'console.error', 'console.debug'] as const

/**
 * Copy each `console` line of Electron main to the log file, as the source `main`. The console output stays. The copy
 * reads the diagnostics channels of `console`, so it does not replace a `console` method, and a spy on one still works.
 * @param log - the log file.
 * @returns a function that stops the copy.
 */
export function copyConsole(log: BerberineLogFile): () => void {
  const copy = (message: unknown): void => {
    log.line('main', Array.isArray(message) ? format(...message) : format(message))
  }
  for (const name of CONSOLE_CHANNELS) subscribe(name, copy)
  return () => { for (const name of CONSOLE_CHANNELS) unsubscribe(name, copy) }
}
