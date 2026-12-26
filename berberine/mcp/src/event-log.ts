import type { Context } from '@deepseek-ai/cordis'
import type { WidgetChange, WindowChanged, WindowDid } from '@berberine/widgets'
import type { CallFiles, CallFilesLimits } from './call-files.ts'
import type { Caller } from './call-record.ts'
import { LineLog } from './line-log.ts'
import type { WindowUse } from './window-use.ts'

const MIB = 1024 * 1024
const MINUTE_MS = 60 * 1000

export const EVENT_FILES_LIMITS: CallFilesLimits = { partBytes: 10 * MIB, folderBytes: 50 * MIB, keepDays: 400 }

export type Doer = { by: 'user' } | { by: 'app' } | { by: 'agent' } & Caller

export type WidgetEvent =
  | { event: 'changed', widget?: string | undefined, how: 'install' | 'reload', result: string, isNew?: boolean | undefined }
  | { event: 'removed', widget: string }
  | { event: 'turned', widget: string, on: boolean }
  | { event: 'window', widget: string, did: WindowDid }
  | { event: 'shown' | 'used' | 'acted', widget: string }
  | { event: 'crashed', widget?: undefined, byWidget: boolean }

export interface EventLogOptions {
  folder: string
  version: string
  isOn: () => Promise<boolean>
  logger: Pick<Context['logger'], 'warn'>
  limits?: CallFilesLimits
  now?: () => number
}

export const agentDoer = ({ agent, agentId }: Caller): Doer => ({ by: 'agent', agent, agentId })

export class EventLog {
  private readonly log: LineLog
  private readonly version: string
  private readonly seenInMinute = { minute: 0, keys: new Set<string>() }

  constructor({ folder, version, isOn, logger, limits = EVENT_FILES_LIMITS, now = Date.now }: EventLogOptions) {
    this.log = new LineLog({ title: 'the record of the widget events', folder, limits, isOn, logger, now })
    this.version = version
  }

  get folder(): string { return this.log.files.folder }

  get files(): CallFiles { return this.log.files }

  record({ event, widget, ...extra }: WidgetEvent, doer: Doer): void {
    const line = `${JSON.stringify({ time: new Date(this.log.now()).toISOString(), version: this.version, event, widget, ...doer, ...extra })}\n`
    void this.log.queue(async () => {
      if (await this.log.isOn()) this.log.files.appendNow(line)
    })
  }

  recordCall({ kind, slug, by, outcome }: WidgetChange, agentOf: (agentId: string) => string | undefined): void {
    if (kind !== 'call' || outcome !== 'ok') return
    const agent = agentOf(by)
    if (agent !== undefined && this.isFirstInMinute(JSON.stringify([slug, by]))) this.record({ event: 'acted', widget: slug }, agentDoer({ agent, agentId: by }))
  }

  recordWindow({ slug, did, by, agent = 'anonymous', agentId = 'anonymous' }: WindowChanged): void {
    const doer: Doer = by === 'agent' ? agentDoer({ agent, agentId }) : { by: 'user' }
    for (const one of did) this.record({ event: 'window', widget: slug, did: one }, doer)
  }

  recordCrash(cause: 'widget' | 'other'): void { this.record({ event: 'crashed', byWidget: cause === 'widget' }, { by: 'app' }) }

  recordUse({ slug, did }: WindowUse): void {
    if (did === 'shown') this.record({ event: did, widget: slug }, { by: 'app' })
    else if (this.isFirstInMinute(JSON.stringify([slug]))) this.record({ event: did, widget: slug }, { by: 'user' })
  }

  stop(): Promise<void> { return this.log.stop() }

  private isFirstInMinute(key: string): boolean {
    const minute = Math.floor(this.log.now() / MINUTE_MS)
    if (this.seenInMinute.minute !== minute) {
      this.seenInMinute.minute = minute
      this.seenInMinute.keys.clear()
    }
    if (this.seenInMinute.keys.has(key)) return false
    this.seenInMinute.keys.add(key)
    return true
  }
}
