import { setImmediate as endedCalls } from 'node:timers/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { CallToolRequest, CallToolResult, McpServer, ServerContext } from '@modelcontextprotocol/server'
import { CALL_FILES_LIMITS } from './call-files.ts'
import type { CallFiles, CallFilesLimits } from './call-files.ts'
import { endRecord, startRecord } from './call-record.ts'
import type { ActionType, CallOutcome, Caller, EndRecord, HostIdentity, StartRecord } from './call-record.ts'
import { LineLog } from './line-log.ts'

export interface CallTraceOptions {
  folder: string
  host: HostIdentity
  isOn: () => Promise<boolean>
  logger: Pick<Context['logger'], 'warn'>
  typeOf?: (widget: string, action: string) => ActionType | undefined
  limits?: CallFilesLimits
  now?: () => number
}

type ToolCall = (request: CallToolRequest, context: ServerContext) => Promise<CallToolResult>
type EndCall = (outcome: CallOutcome, cancelled: boolean) => void

const line = (record: StartRecord | EndRecord | Omit<EndRecord, 'contents'>): string => `${JSON.stringify(record)}\n`

export class CallTrace {
  private readonly log: LineLog
  private readonly host: HostIdentity
  private readonly typeOf: (widget: string, action: string) => ActionType | undefined
  private readonly lostEnds = new Set<string>()

  constructor({ folder, host, isOn, logger, typeOf = () => undefined, limits = CALL_FILES_LIMITS, now = Date.now }: CallTraceOptions) {
    this.log = new LineLog({ title: 'the call trace', folder, limits, isOn, logger, now })
    this.host = host
    this.typeOf = typeOf
  }

  get failed(): boolean { return this.log.failed }

  get files(): CallFiles { return this.log.files }

  isEndLost(id: string): boolean { return this.lostEnds.has(id) }

  traced(caller: Caller, call: ToolCall): ToolCall {
    return async (request, context) => {
      const end = await this.start(caller, request.params)
      try {
        const answer = await call(request, context)
        end?.({ answer }, context.mcpReq.signal.aborted)
        return answer
      } catch (thrown) {
        end?.({ thrown }, context.mcpReq.signal.aborted)
        throw thrown
      }
    }
  }

  async stop(): Promise<void> {
    await endedCalls()
    await this.log.stop()
  }

  private async start(caller: Caller, params: CallToolRequest['params']): Promise<EndCall | undefined> {
    if (this.failed || !(await this.log.isOn())) return undefined
    return this.log.guard(() => {
      const started = startRecord(params, caller, this.host, new Date(this.log.now()), this.typeOf)
      const start = this.log.files.appendNow(line(started))
      const startedAt = performance.now()
      return (outcome, cancelled) => {
        const durationMs = performance.now() - startedAt
        let isWritten = false
        void this.log.queue(async () => {
          const { contents, ...numbersOnly } = endRecord(started, outcome, cancelled, durationMs)
          const ended = await this.log.isOn() ? { ...numbersOnly, contents } : numbersOnly
          await this.log.files.appendWhileKept(start, line(ended))
          isWritten = true
          await this.log.files.prune()
        }).then(() => { if (!isWritten) this.lostEnds.add(started.id) })
      }
    })
  }
}

export function traceToolCalls({ server }: McpServer, trace: CallTrace, caller: Caller): void {
  type Register = (method: string, handler: ToolCall, ...rest: unknown[]) => void
  const register = server.setRequestHandler.bind(server) as Register
  const registerTraced: Register = (method, handler, ...rest) => {
    register(method, method === 'tools/call' ? trace.traced(caller, handler) : handler, ...rest)
  }
  server.setRequestHandler = registerTraced as typeof server.setRequestHandler
}
