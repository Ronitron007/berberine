import { CALL_FILES_LIMITS, CallFiles, isMissing } from './call-files.ts'
import { CallIndex } from './call-index.ts'
import type { IndexedCall } from './call-index.ts'
import type { ContentRecord, EndRecord, HostIdentity, StartRecord, TextRecord } from './call-record.ts'
import { processAlive, sameProcessAlive } from './process-identity.ts'

const SHOWN_CALLS = 200
const FORGET_AFTER_MS = 60_000
const QUIET_RESULTS: ReadonlySet<string> = new Set(['ok', 'cancelled'])

export interface CallFilter {
  agent?: string | undefined
  widget?: string | undefined
  failed?: boolean | undefined
}

export type CallState =
  | { kind: 'running' }
  | { kind: 'cut-off' }
  | { kind: 'end-lost' }
  | { kind: 'ended', result: string, durationMs: number }

export interface CallRow {
  id: string
  time: string
  agent: string
  tool: string
  widget?: string
  action?: string
  state: CallState
  failed: boolean
}

export interface CallList {
  calls: CallRow[]
  matching: number
  recorded: number
  agents: string[]
  widgets: string[]
}

export interface CallContents {
  call: CallRow
  version: string
  sent: TextRecord
  received?: ContentRecord[]
}

const widgetOf = ({ start, end }: IndexedCall): string | undefined => start.widget ?? end?.head.widget
const hostKey = ({ pid, started }: Pick<HostIdentity, 'pid' | 'started'>): string => `${String(pid)} ${String(started)}`
const sorted = (names: Iterable<string>): string[] => [...names].sort((a, b) => a.localeCompare(b))

export class RecordedCalls {
  private readonly files: CallFiles
  private readonly index: CallIndex
  private readonly thisHost: string
  private readonly otherHosts = new Map<string, 'lives' | 'ended'>()
  private turns: Promise<unknown> = Promise.resolve()
  private forgetTimer: ReturnType<typeof setTimeout> | undefined

  constructor(folder: string, host: HostIdentity, private readonly isEndLost: (id: string) => boolean = () => false) {
    this.files = new CallFiles(folder, CALL_FILES_LIMITS, Date.now)
    this.index = new CallIndex(this.files)
    this.thisHost = hostKey(host)
  }

  stop(): void { clearTimeout(this.forgetTimer) }

  list(filter: CallFilter): Promise<CallList> {
    return this.inTurn(async () => {
      await this.index.catchUp()
      await this.lookAtOpenHosts()
      const agents = new Set<string>()
      const widgets = new Set<string>()
      const newest: CallRow[] = []
      let matching = 0
      const { calls } = this.index
      for (let at = calls.length - 1; at >= 0; at -= 1) {
        const call = calls[at] as IndexedCall
        const widget = widgetOf(call)
        agents.add(call.start.agent)
        if (widget !== undefined) widgets.add(widget)
        if (!this.matches(call, filter)) continue
        matching += 1
        if (newest.length < SHOWN_CALLS) newest.push(this.rowOf(call))
      }
      return { calls: newest, matching, recorded: calls.length, agents: sorted(agents), widgets: sorted(widgets) }
    })
  }

  contents(id: string): Promise<CallContents | undefined> {
    return this.inTurn(async () => {
      await this.index.catchUp()
      await this.lookAtOpenHosts()
      const call = this.index.find(id)
      if (call === undefined) return undefined
      try {
        const start = await this.index.line(call.startAt) as StartRecord
        const end = call.end?.hasContents === true ? await this.index.line(call.end.at) as EndRecord : undefined
        return { call: this.rowOf(call), version: call.start.version, sent: start.contents.input, ...(end !== undefined && { received: end.contents.answer }) }
      } catch (error) {
        if (isMissing(error)) return undefined
        throw error
      }
    })
  }

  clear(): Promise<void> {
    return this.inTurn(() => {
      this.index.forget()
      this.files.removeAllNow()
      return Promise.resolve()
    })
  }

  private inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
    clearTimeout(this.forgetTimer)
    const result = this.turns.then(work)
    this.turns = result.then(() => { this.forgetLater() }, () => { this.forgetLater() })
    return result
  }

  private forgetLater(): void {
    clearTimeout(this.forgetTimer)
    this.forgetTimer = setTimeout(() => { this.index.forget() }, FORGET_AFTER_MS).unref()
  }

  private async lookAtOpenHosts(): Promise<void> {
    for (const { start: { host }, end } of this.index.calls) {
      if (end !== undefined) continue
      const key = hostKey(host)
      if (key === this.thisHost) continue
      const known = this.otherHosts.get(key)
      if (known === 'ended' || (known === 'lives' && processAlive(host.pid))) continue
      const lives = known === undefined && host.pid !== process.pid && await sameProcessAlive(host.pid, host.started)
      this.otherHosts.set(key, lives ? 'lives' : 'ended')
    }
  }

  private matches(call: IndexedCall, { agent, widget, failed }: CallFilter): boolean {
    return (agent === undefined || call.start.agent === agent)
      && (widget === undefined || widgetOf(call) === widget)
      && (failed !== true || this.isFailed(call))
  }

  private runs(host: Pick<HostIdentity, 'pid' | 'started'>): boolean {
    const key = hostKey(host)
    return key === this.thisHost || this.otherHosts.get(key) === 'lives'
  }

  private stateOf({ start, end }: IndexedCall): CallState {
    if (end !== undefined) return { kind: 'ended', result: end.head.result, durationMs: end.head.numbers.durationMs }
    if (this.isEndLost(start.id)) return { kind: 'end-lost' }
    return { kind: this.runs(start.host) ? 'running' : 'cut-off' }
  }

  private isFailed(call: IndexedCall): boolean {
    const state = this.stateOf(call)
    return state.kind === 'cut-off' || (state.kind === 'ended' && !QUIET_RESULTS.has(state.result))
  }

  private rowOf(call: IndexedCall): CallRow {
    const { id, time, agent, tool, action } = call.start
    const widget = widgetOf(call)
    return { id, time, agent, tool, ...(widget !== undefined && { widget }), ...(action !== undefined && { action }), state: this.stateOf(call), failed: this.isFailed(call) }
  }
}
