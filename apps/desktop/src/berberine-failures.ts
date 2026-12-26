import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CrashReportSource } from './crash-report.ts'
import type { DesktopUpdateState } from './ipc.ts'

export type FailurePart = 'widget' | 'header' | 'panel' | 'dock' | 'switcher' | 'setup' | 'other'
interface Caused { readonly cause: string, readonly widget?: string | undefined }
export type HostFailure = Caused & { readonly place: 'host', readonly failure: 'error' | 'stall' | 'exit', readonly after: 'restart' | 'safe-mode' | 'stopped' }
export type PageFailure = Caused & { readonly place: 'page', readonly failure: 'gone' | 'load' | 'script', readonly part: FailurePart }
export type AppFailure = Caused & { readonly place: 'app', readonly failure: 'error' | 'ended' }
export type UpdateFailure = Caused & { readonly place: 'update', readonly failure: 'download' | 'install' }
export type Failure = HostFailure | PageFailure | AppFailure | UpdateFailure

const CAUSE = /^\w[\w-]{0,39}$/u

export function causeWord(...words: readonly unknown[]): string {
  return words.find((word): word is string => typeof word === 'string' && CAUSE.test(word)) ?? 'other'
}

export function causeOf(error: unknown): string {
  return error instanceof Error ? causeWord('code' in error ? error.code : undefined, error.name) : 'other'
}

const DOWNLOAD_CAUSES = { space: 'ENOSPC', permission: 'EACCES', busy: 'EBUSY' } as const

export function updateFailure({ phase, failedOperation, downloadFailure }: DesktopUpdateState): UpdateFailure | undefined {
  if (phase !== 'error' || (failedOperation !== 'download' && failedOperation !== 'install')) return undefined
  return { place: 'update', failure: failedOperation, cause: downloadFailure === undefined ? 'other' : DOWNLOAD_CAUSES[downloadFailure] }
}

const HOUR_MS = 60 * 60 * 1000
const START_LIMIT = 200

export interface FailureRun { readonly version: string, readonly packaged: boolean }

export interface FailureLogOptions {
  readonly run: FailureRun
  readonly folder: () => string
  readonly warn: (text: string) => void
  readonly now?: () => number
}

export class FailureLog {
  private readonly waiting: string[] = []
  private readonly recordedAt = new Map<string, number>()
  private readonly now: () => number
  private folder: string | undefined
  private isFatal = false
  private count = 0

  constructor(private readonly options: FailureLogOptions) {
    this.now = options.now ?? Date.now
  }

  open(): void {
    const folder = this.options.folder()
    this.folder = folder
    const last = this.lastRun()
    this.attempt('the mark of the run was not written', () => {
      mkdirSync(folder, { recursive: true, mode: 0o700 })
      writeFileSync(this.mark(folder), JSON.stringify({ time: this.time(), ...this.options.run }), { mode: 0o600 })
    })
    if (last !== undefined) this.write(JSON.stringify({ ...last, place: 'app', failure: 'ended', cause: 'other' } satisfies AppFailure & FailureRun & { time: string }))
    this.writeWaiting(folder)
  }

  record(failure: Failure): void {
    if (this.isRepeat(failure) || this.count >= START_LIMIT) return
    this.count += 1
    this.write(JSON.stringify({ time: this.time(), ...this.options.run, ...failure }))
  }

  recordFatal(error: unknown, source: CrashReportSource): void {
    this.runEnded()
    if (this.isFatal) return
    this.isFatal = true
    const isHostError = error instanceof Error && 'hostPid' in error
    if ((source === 'main' || source === 'web-boot') && !isHostError) this.record({ place: 'app', failure: 'error', cause: causeOf(error) })
    if (this.folder === undefined) this.writeWaiting(this.options.folder())
  }

  runEnded(): void {
    const { folder } = this
    if (folder !== undefined) this.attempt('the mark of the run was not removed', () => { rmSync(this.mark(folder), { force: true }) })
  }

  private lastRun(): FailureRun & { time: string } | undefined {
    if (this.folder === undefined) return undefined
    try {
      const read: unknown = JSON.parse(readFileSync(this.mark(this.folder), 'utf8'))
      if (typeof read !== 'object' || read === null || !('time' in read) || !('version' in read) || !('packaged' in read)) return undefined
      const { time, version, packaged } = read
      return typeof time === 'string' && typeof version === 'string' && typeof packaged === 'boolean' ? { time, version, packaged } : undefined
    } catch {
      return undefined
    }
  }

  private isRepeat(failure: Failure): boolean {
    if (failure.place !== 'page' && failure.place !== 'update') return false
    const key = JSON.stringify(failure)
    const at = this.now()
    const before = this.recordedAt.get(key)
    if (before !== undefined && at - before < HOUR_MS) return true
    this.recordedAt.set(key, at)
    return false
  }

  private write(line: string): void {
    const { folder } = this
    if (folder === undefined) this.waiting.push(line)
    else this.append(folder, line)
  }

  private writeWaiting(folder: string): void {
    for (const line of this.waiting.splice(0)) this.append(folder, line)
  }

  private append(folder: string, line: string): void {
    this.attempt('a failure was not recorded', () => { appendFileSync(join(folder, 'failures.jsonl'), `${line}\n`, { mode: 0o600 }) })
  }

  private attempt(problem: string, work: () => void): void {
    try {
      work()
    } catch (error) {
      this.options.warn(`berberine-failures: ${problem}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  private mark(folder: string): string { return join(folder, 'running.json') }

  private time(): string { return new Date(this.now()).toISOString() }
}
