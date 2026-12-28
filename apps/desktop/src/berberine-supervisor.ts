import { readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { HostCrashPolicy } from './berberine-crash-policy.ts'
import { causeWord } from './berberine-failures.ts'
import type { HostFailure } from './berberine-failures.ts'
import { isWidgetSlug } from './berberine-origin.ts'

export const SAFE_MODE_ENV = 'BERBERINE_SAFE_MODE'

function log(event: string, detail: Record<string, unknown> = {}): void {
  console.log(`berberine-supervisor ${JSON.stringify({ at: Date.now(), event, ...detail })}`)
}

const stateFile = (name: string): string => join(resolveDshHome(), 'berberine', name)

function readStateFile(name: string): unknown {
  try {
    return JSON.parse(readFileSync(stateFile(name), 'utf8'))
  } catch {
    return undefined
  }
}
const readCrashRecord = (): unknown => readStateFile('crash.json')
const readProvisionalRecord = (): unknown => readStateFile('provisional.json')

function discardProvisionalRecord(pid: number): void {
  const record = readProvisionalRecord() as { pid?: unknown; applied?: unknown } | undefined
  if (record?.pid !== pid || record.applied === true) return
  try {
    unlinkSync(stateFile('provisional.json'))
  } catch {
    // Gone already: the next Host has nothing to apply.
  }
}

function hostPidOf(failure: unknown): number | undefined {
  const pid = (failure as { hostPid?: unknown } | null)?.hostPid
  return typeof pid === 'number' ? pid : undefined
}

function blamedRow(record: unknown, deadPid: number | undefined): string | null {
  if (deadPid === undefined || typeof record !== 'object' || record === null) return null
  const { row, pid, applied } = record as { row?: unknown; pid?: unknown; applied?: unknown }
  if (typeof row !== 'string' || pid !== deadPid || applied === true) return null
  return row
}

const ABORT_SIGNALS = new Set(['SIGABRT', 'SIGTRAP', 'SIGILL'])
const ABORT_CODE = 134

function abortedExit(failure: unknown): boolean {
  const { hostCode, hostSignal } = (failure ?? {}) as { hostCode?: unknown; hostSignal?: unknown }
  return (typeof hostSignal === 'string' && ABORT_SIGNALS.has(hostSignal)) || hostCode === ABORT_CODE
}

function blamedByRecords(
  crash: unknown,
  provisional: unknown,
  deadPid: number | undefined,
  aborted: boolean,
): { row: string | null; discard: boolean } {
  const ownCrash = deadPid !== undefined && (crash as { pid?: unknown } | null)?.pid === deadPid
  if (ownCrash) return { row: blamedRow(crash, deadPid), discard: false }
  const row = blamedRow(provisional, deadPid)
  if (row !== null && !aborted) return { row: null, discard: true }
  return { row, discard: false }
}

type RecordedCrash = { pid?: unknown; applied?: unknown; event?: unknown; slugs?: unknown; error?: { name?: unknown } } | null | undefined

function slugOf(record: unknown): string | undefined {
  const slugs = (record as RecordedCrash)?.slugs
  return Array.isArray(slugs) ? slugs.find(isWidgetSlug) : undefined
}

function hostFailure(failure: unknown, crash: unknown, provisional: unknown, blamed: string | null): Omit<HostFailure, 'after'> {
  const deadPid = hostPidOf(failure)
  const record = crash as RecordedCrash
  if (deadPid !== undefined && record?.pid === deadPid && record.applied !== true) {
    const widget = blamed === null ? undefined : slugOf(crash)
    if (record.event === 'stall' || record.event === 'provisional-stall') return { place: 'host', failure: 'stall', cause: 'other', widget }
    return { place: 'host', failure: 'error', cause: causeWord(record.error?.name), widget }
  }
  const { hostCode, hostSignal } = (failure ?? {}) as { hostCode?: unknown; hostSignal?: unknown }
  const cause = causeWord(hostSignal, typeof hostCode === 'number' && hostCode !== 0 ? 'exit-code' : undefined)
  return { place: 'host', failure: 'exit', cause, widget: blamed === null ? undefined : slugOf(provisional) }
}

function messageOf(failure: unknown): string {
  return (failure instanceof Error ? failure.message : String(failure)).slice(0, 300)
}

export class DesktopHostSupervisor {
  private readonly policy = new HostCrashPolicy()
  private safeMode = false
  private armed = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private disposed = false
  private recoveringNow = false

  constructor(
    private readonly restart: () => Promise<void>,
    private readonly crashRecord: () => unknown = readCrashRecord,
    private readonly provisionalRecord: () => unknown = readProvisionalRecord,
    private readonly discardProvisional: (pid: number) => void = discardProvisionalRecord,
    private readonly record: (failure: HostFailure) => void = () => {},
  ) {}

  get recovering(): boolean { return this.recoveringNow }

  hostEnvironment(): Record<string, string> {
    return this.safeMode ? { [SAFE_MODE_ENV]: '1' } : {}
  }

  ready(): void {
    this.armed = true
    log('ready', { safeMode: this.safeMode })
  }

  disarm(): void {
    this.armed = false
    this.recoveringNow = false
    clearTimeout(this.timer)
    this.timer = undefined
    log('disarm')
  }

  failed(failure: unknown, closing: boolean): boolean {
    const deadPid = hostPidOf(failure)
    const crash = this.crashRecord()
    const provisional = this.provisionalRecord()
    const blame = blamedByRecords(crash, provisional, deadPid, abortedExit(failure))
    const recordEnd = (after: HostFailure['after']): void => { this.record({ ...hostFailure(failure, crash, provisional, blame.row), after }) }
    if (blame.discard && deadPid !== undefined) this.discardProvisional(deadPid)
    if (this.disposed || closing) return false
    if (!this.armed) {
      recordEnd('stopped')
      return false
    }
    if (this.timer !== undefined) return true
    const decision = this.policy.crash(blame.row)
    if (decision.kind === 'give-up') {
      log('give-up', { crashes: decision.crashes, message: messageOf(failure) })
      this.dispose()
      recordEnd('stopped')
      return false
    }
    this.safeMode = decision.safeMode
    recordEnd(this.safeMode ? 'safe-mode' : 'restart')
    const delay = decision.delayMs
    log('host-failed', { crashes: decision.crashes, blamed: decision.blamed, delay, safeMode: this.safeMode, message: messageOf(failure) })
    this.recoveringNow = true
    this.timer = setTimeout(() => {
      this.timer = undefined
      if (this.disposed) return
      log('restart', { safeMode: this.safeMode })
      void this.restart().then(() => {
        if (this.timer === undefined) this.recoveringNow = false
        log('restarted', { safeMode: this.safeMode })
      }, (error: unknown) => {
        if (this.timer === undefined) this.recoveringNow = false
        log('restart-failed', { message: messageOf(error) })
      })
    }, delay)
    return true
  }

  dispose(): void {
    this.disposed = true
    this.recoveringNow = false
    clearTimeout(this.timer)
    this.timer = undefined
  }
}
