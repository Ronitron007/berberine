import { setImmediate as endedCalls } from 'node:timers/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { CallToolRequest, CallToolResult, McpServer, ServerContext } from '@modelcontextprotocol/server'
import { CALL_FILES_LIMITS, CallFiles } from './call-files.ts'
import type { CallFilesLimits } from './call-files.ts'
import { endRecord, startRecord } from './call-record.ts'
import type { CallOutcome, Caller, EndRecord, HostIdentity, StartRecord } from './call-record.ts'

const PRUNE_EVERY_MS = 60 * 60 * 1000

export interface CallTraceOptions {
  folder: string
  host: HostIdentity
  isOn: () => Promise<boolean>
  logger: Pick<Context['logger'], 'warn'>
  limits?: CallFilesLimits
  now?: () => number
}

type ToolCall = (request: CallToolRequest, context: ServerContext) => Promise<CallToolResult>
type EndCall = (outcome: CallOutcome, cancelled: boolean) => void

const line = (record: StartRecord | EndRecord | Omit<EndRecord, 'contents'>): string => `${JSON.stringify(record)}\n`

export class CallTrace {
  private readonly files: CallFiles
  private readonly host: HostIdentity
  private readonly isOn: () => Promise<boolean>
  private readonly logger: Pick<Context['logger'], 'warn'>
  private readonly now: () => number
  private readonly pruneTimer: ReturnType<typeof setInterval>
  private hasFailed = false
  private readonly lostEnds = new Set<string>()
  private writes: Promise<void> = Promise.resolve()

  constructor({ folder, host, isOn, logger, limits = CALL_FILES_LIMITS, now = Date.now }: CallTraceOptions) {
    this.files = new CallFiles(folder, limits, now)
    this.host = host
    this.isOn = isOn
    this.logger = logger
    this.now = now
    this.pruneTimer = setInterval(() => { this.queue(() => this.files.prune()) }, PRUNE_EVERY_MS).unref()
    this.guard(() => { this.files.openFolder() })
    this.queue(() => this.files.prune())
  }

  get failed(): boolean { return this.hasFailed }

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
    clearInterval(this.pruneTimer)
    await endedCalls()
    await this.writes
  }

  private async start(caller: Caller, params: CallToolRequest['params']): Promise<EndCall | undefined> {
    if (this.failed || !(await this.isOn())) return undefined
    return this.guard(() => {
      const started = startRecord(params, caller, this.host, new Date(this.now()))
      const start = this.files.appendNow(line(started))
      const startedAt = performance.now()
      return (outcome, cancelled) => {
        const durationMs = performance.now() - startedAt
        let isWritten = false
        this.queue(async () => {
          const { contents, ...numbersOnly } = endRecord(started, outcome, cancelled, durationMs)
          const ended = await this.isOn() ? { ...numbersOnly, contents } : numbersOnly
          await this.files.appendWhileKept(start, line(ended))
          isWritten = true
          await this.files.prune()
        })
        this.writes = this.writes.then(() => { if (!isWritten) this.lostEnds.add(started.id) })
      }
    })
  }

  private queue(work: () => Promise<void>): void {
    this.writes = this.writes.then(async () => {
      if (this.failed) return
      try {
        await work()
      } catch (error) {
        this.fail(error)
      }
    })
  }

  private guard<Result>(work: () => Result): Result | undefined {
    try {
      return work()
    } catch (error) {
      this.fail(error)
      return undefined
    }
  }

  private fail(error: unknown): void {
    if (this.failed) return
    this.hasFailed = true
    this.logger.warn(`mcp: the call trace in ${this.files.folder} failed, so it is off until the next start`, error)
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
