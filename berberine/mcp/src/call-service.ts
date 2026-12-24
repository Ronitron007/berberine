import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import type { HostIdentity } from './call-record.ts'
import type { CallTrace } from './call-trace.ts'
import { RecordedCalls } from './recorded-calls.ts'
import type { CallContents, CallFilter, CallList } from './recorded-calls.ts'

export class CallTraceService extends Service {
  private readonly recorded: RecordedCalls
  private readonly trace: CallTrace

  constructor(ctx: Context, folder: string, host: HostIdentity, trace: CallTrace, readonly eventsFolder: string) {
    super(ctx, 'callTrace')
    this.recorded = new RecordedCalls(folder, host, (id) => trace.isEndLost(id))
    this.trace = trace
    ctx.effect(() => () => { this.recorded.stop() }, 'mcp: the timer of the recorded calls')
  }

  failed(): boolean { return this.trace.failed }

  list(filter: CallFilter): Promise<CallList> { return this.recorded.list(filter) }

  contents(id: string): Promise<CallContents | undefined> { return this.recorded.contents(id) }

  clear(): Promise<void> { return this.recorded.clear() }
}
