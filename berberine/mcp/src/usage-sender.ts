import { randomBytes, randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { writeFileAtomic } from './settings-service.ts'
import { firstProgress, makeBatch } from './usage-batch.ts'
import type { UsageSources } from './usage-batch.ts'
import { readUsageState } from './usage-state.ts'
import type { SentBatch, UsageInstall, UsageState } from './usage-state.ts'

const MINUTE_MS = 60 * 1000
const NOTICE_WAIT_MS = 10 * MINUTE_MS
const FIRST_SEND_MS = 5 * MINUTE_MS
const SEND_EVERY_MS = 60 * MINUTE_MS
const TIMER_SLACK_MS = 1000
const ANSWER_LIMIT_MS = 30 * 1000
const MAX_BATCHES = 20
const USAGE_SERVER = 'https://stats.berberine.app'
const LOOPBACK_SERVER = /^http:\/\/127\.0\.0\.1:\d{1,5}$/u

export interface UsageView {
  isAvailable: boolean
  on: boolean
  needsNotice: boolean
  isDeleting: boolean
  problem?: string
}

export type SetUsageResult = { ok: true, view: UsageView } | { ok: false, code: 'unavailable' | 'write-failed', message: string }

export interface UsageSenderOptions {
  file: string
  server: string | undefined
  sources: UsageSources
  macos: number
  logger: Pick<Context['logger'], 'warn'>
  firstSendMs?: number
  now?: () => number
}

export function usageServer(env: NodeJS.ProcessEnv): string | undefined {
  if (env.BERBERINE_USAGE === 'off') return undefined
  const testServer = env.BERBERINE_USAGE_SERVER ?? ''
  if (LOOPBACK_SERVER.test(testServer)) return testServer
  return env.BERBERINE_PACKAGED === '1' ? USAGE_SERVER : undefined
}

const textOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

export class UsageSender {
  private readonly stopping = new AbortController()
  private readonly now: () => number
  private runs: Promise<void> = Promise.resolve()
  private saves: Promise<void> = Promise.resolve()
  private timer: ReturnType<typeof setTimeout> | undefined
  private hasWarned = false

  private constructor(private readonly options: UsageSenderOptions, private state: UsageState | undefined, private readonly problem: string | undefined) {
    this.now = options.now ?? Date.now
    this.arm(Math.max(options.firstSendMs ?? FIRST_SEND_MS, this.noticeWaitMs()))
  }

  static async open(options: UsageSenderOptions): Promise<UsageSender> {
    if (options.server === undefined) return new UsageSender(options, undefined, undefined)
    const read = await readUsageState(options.file)
    if ('state' in read) return new UsageSender(options, read.state, undefined)
    options.logger.warn(`mcp: ${read.problem}`)
    return new UsageSender(options, undefined, read.problem)
  }

  view(): UsageView {
    const { state, problem } = this
    if (state === undefined) return { isAvailable: false, on: false, needsNotice: false, isDeleting: false, ...(problem !== undefined && { problem }) }
    return { isAvailable: true, on: state.on, needsNotice: !state.isNoticeRead, isDeleting: state.deletes.length > 0 }
  }

  lastSent(): SentBatch | undefined { return this.state?.install?.last }

  async noticeShown(): Promise<SetUsageResult> {
    const { state } = this
    if (state === undefined || state.noticedAt !== undefined) return this.answer()
    const now = this.now()
    const answer = await this.change({ ...state, noticedAt: now, since: now })
    this.arm(NOTICE_WAIT_MS + TIMER_SLACK_MS)
    return answer
  }

  async noticeRead(): Promise<SetUsageResult> {
    return this.state === undefined ? this.answer() : this.change({ ...this.state, isNoticeRead: true })
  }

  async setOn(on: boolean): Promise<SetUsageResult> {
    const { state } = this
    if (state === undefined || state.on === on) return this.answer()
    const { install, ...rest } = state
    if (on) return this.change({ ...rest, on, isNoticeRead: true, noticedAt: state.noticedAt ?? this.now(), since: this.now() })
    const answer = await this.change({ ...rest, on, isNoticeRead: true, deletes: install === undefined ? state.deletes : [...state.deletes, install.id] })
    void this.run()
    return answer
  }

  run(): Promise<void> {
    this.runs = this.runs.then(async () => {
      try {
        await this.sendAll()
      } catch (error) {
        this.warn(textOf(error))
      }
    })
    return this.runs
  }

  async stop(): Promise<void> {
    clearTimeout(this.timer)
    this.stopping.abort()
    await this.runs
    await this.saves.catch(() => undefined) // ignore-error: the caller of this save gets the error
  }

  private noticeWaitMs(): number {
    const noticedAt = this.state?.noticedAt
    return noticedAt === undefined ? 0 : noticedAt + NOTICE_WAIT_MS - this.now() + TIMER_SLACK_MS
  }

  private arm(delay: number): void {
    clearTimeout(this.timer)
    if (this.state === undefined || this.stopping.signal.aborted) return
    this.timer = setTimeout(() => {
      this.arm(SEND_EVERY_MS)
      void this.run()
    }, delay).unref()
  }

  private async sendAll(): Promise<void> {
    if (!(await this.sendDeletes())) return
    for (let sent = 0; sent < MAX_BATCHES; sent += 1) if (!(await this.sendBatch())) return
  }

  private async sendDeletes(): Promise<boolean> {
    for (const id of this.state?.deletes ?? []) {
      if (await this.request('DELETE', `/v1/installs/${id}`) !== 'done') return false
      if (this.state !== undefined) await this.save({ ...this.state, deletes: this.state.deletes.filter((other) => other !== id) })
    }
    return true
  }

  private async sendBatch(): Promise<boolean> {
    const { state } = this
    if (state?.on !== true || state.since === undefined || this.noticeWaitMs() > 0) return false
    const install: UsageInstall = state.install ?? { id: randomUUID(), key: randomBytes(32).toString('hex'), progress: firstProgress(state.since) }
    if (state.install === undefined) await this.save({ ...state, install })
    const { sources, macos } = this.options
    const outbox = install.outbox ?? await makeBatch(install, { sources, macos, since: state.since, now: this.now() })
    if (outbox.batch.lines.length === 0) {
      await this.saveInstall({ ...install, progress: outbox.next })
      return false
    }
    if (!(await this.saveInstall({ ...install, outbox })) || !this.isCurrent(install)) return false
    const answer = await this.request('POST', '/v1/lines', outbox.batch)
    if (answer === 'failed') return false
    const { outbox: _sent, ...rest } = install
    return this.saveInstall({ ...rest, progress: outbox.next, ...(answer === 'done' && { last: { at: this.now(), batch: outbox.batch } }) })
  }

  private async request(method: 'POST' | 'DELETE', path: string, body?: object): Promise<'done' | 'refused' | 'failed'> {
    if (this.stopping.signal.aborted) return 'failed'
    try {
      const { ok, status } = await fetch(`${this.options.server ?? ''}${path}`, {
        method, redirect: 'error', signal: AbortSignal.any([this.stopping.signal, AbortSignal.timeout(ANSWER_LIMIT_MS)]),
        ...(body !== undefined && { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
      })
      if (ok) {
        this.hasWarned = false
        return 'done'
      }
      this.warn(`the server answered ${String(status)}`)
      return status === 400 || status === 413 ? 'refused' : 'failed'
    } catch (error) {
      if (!this.stopping.signal.aborted) this.warn(textOf(error))
      return 'failed'
    }
  }

  private isCurrent({ id }: UsageInstall): boolean { return this.state?.install?.id === id }

  private async saveInstall(install: UsageInstall): Promise<boolean> {
    if (this.state === undefined || !this.isCurrent(install)) return false
    await this.save({ ...this.state, install })
    return true
  }

  private save(state: UsageState): Promise<void> {
    this.state = state
    const saved = this.saves.catch(() => undefined).then(() => writeFileAtomic(this.options.file, `${JSON.stringify(this.state)}\n`)) // ignore-error: the caller of the earlier save gets its error
    this.saves = saved
    return saved
  }

  private async change(state: UsageState): Promise<SetUsageResult> {
    try {
      await this.save(state)
      return this.answer()
    } catch (error) {
      return { ok: false, code: 'write-failed', message: `The choice counts only until berberine quits, because ${this.options.file} was not written: ${textOf(error)}` }
    }
  }

  private answer(): SetUsageResult {
    if (this.state !== undefined) return { ok: true, view: this.view() }
    return { ok: false, code: 'unavailable', message: this.problem ?? 'This copy of berberine sends nothing.' }
  }

  private warn(reason: string): void {
    if (this.hasWarned) return
    this.hasWarned = true
    this.options.logger.warn(`mcp: the usage data was not sent, and berberine tries again later: ${reason}`)
  }
}
