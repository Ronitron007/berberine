import { closeSync, fstatSync, mkdirSync, openSync, readdirSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs'
import { subscribe, unsubscribe } from 'node:diagnostics_channel'
import { join } from 'node:path'
import { format } from 'node:util'

export type LogSource = 'main' | 'host' | 'host-err' | 'startup'

export interface LogFileLimits {
  readonly fileBytes: number
  readonly keepMs: number
  readonly totalBytes: number
  readonly bufferBytes: number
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

const LOG_FILE_NAME = /^berberine-\d{8}T\d{6}Z-\d+(?:\.1)?\.log$/u

export function logFileStamp(time: Date): string {
  return time.toISOString().replace(/\.\d{3}Z$/u, 'Z').replaceAll(/[-:]/gu, '')
}

export class BerberineLogFile {
  private readonly waiting: string[] = []
  private waitingBytes = 0
  private dropped = 0
  private fd: number | undefined
  private size = 0
  private path: string | undefined
  private previous: string | undefined
  private off = false

  constructor(
    private readonly limits: LogFileLimits = LOG_FILE_LIMITS,
    private readonly now: () => number = Date.now,
    private readonly warn: (text: string) => void = (text) => { process.stderr.write(`${text}\n`) },
  ) {}

  get file(): string | undefined {
    return this.path
  }

  line(source: LogSource, text: string): void {
    if (this.off) return
    const time = new Date(this.now()).toISOString()
    const lines = text.split(/\r?\n/u)
    if (lines.length > 1 && lines.at(-1) === '') lines.pop()
    for (const one of lines) this.append(`${time} ${source} ${this.cut(one)}\n`)
  }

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

  close(): void {
    this.off = true
    if (this.fd !== undefined) {
      try { closeSync(this.fd) } catch { /* already closed */ }
      this.fd = undefined
    }
  }

  private cut(text: string): string {
    if (Buffer.byteLength(text) <= this.limits.lineBytes) return text
    const head = Buffer.from(text).subarray(0, this.limits.lineBytes).toString('utf8').replace(/\uFFFD+$/u, '')
    return `${head} … (line cut at ${String(this.limits.lineBytes)} bytes)`
  }

  private append(line: string): void {
    if (this.off) return
    const bytes = Buffer.byteLength(line)
    if (this.fd === undefined) {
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

const CONSOLE_CHANNELS = ['console.log', 'console.info', 'console.warn', 'console.error', 'console.debug'] as const

export function copyConsole(log: BerberineLogFile): () => void {
  const copy = (message: unknown): void => {
    log.line('main', Array.isArray(message) ? format(...message) : format(message))
  }
  for (const name of CONSOLE_CHANNELS) subscribe(name, copy)
  return () => { for (const name of CONSOLE_CHANNELS) unsubscribe(name, copy) }
}
