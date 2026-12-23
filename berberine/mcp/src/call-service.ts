import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import type { HostIdentity } from './call-record.ts'
import { RecordedCalls } from './recorded-calls.ts'
import type { CallContents, CallFilter, CallList } from './recorded-calls.ts'

export class CallTraceService extends Service {
  private readonly recorded: RecordedCalls
  private readonly hasFailed: () => boolean

  constructor(ctx: Context, folder: string, host: HostIdentity, hasFailed: () => boolean) {
    super(ctx, 'callTrace')
    this.recorded = new RecordedCalls(folder, host)
    this.hasFailed = hasFailed
    ctx.effect(() => () => { this.recorded.stop() }, 'mcp: the timer of the recorded calls')
  }

  failed(): boolean { return this.hasFailed() }

  list(filter: CallFilter): Promise<CallList> { return this.recorded.list(filter) }

  contents(id: string): Promise<CallContents | undefined> { return this.recorded.contents(id) }

  clear(): Promise<void> { return this.recorded.clear() }
}
