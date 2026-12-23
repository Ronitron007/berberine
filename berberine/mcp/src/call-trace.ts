import { appendFileSync, mkdirSync } from 'node:fs'
import { appendFile, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { setImmediate as endedCalls } from 'node:timers/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { CallToolRequest, CallToolResult, McpServer, ServerContext } from '@modelcontextprotocol/server'
import { endRecord, startRecord } from './call-record.ts'
import type { CallOutcome, Caller, EndRecord, HostIdentity, StartRecord } from './call-record.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const PRUNE_EVERY_MS = 60 * 60 * 1000
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.jsonl$/u
const KEEP_DAYS = 7
const FOLDER_LIMIT_BYTES = 100 * 1024 * 1024

export interface CallTraceOptions {
  folder: string
  host: HostIdentity
  isOn: () => Promise<boolean>
  logger: Pick<Context['logger'], 'warn'>
  folderLimitBytes?: number
  now?: () => number
}

type ToolCall = (request: CallToolRequest, context: ServerContext) => Promise<CallToolResult>
type EndCall = (outcome: CallOutcome, cancelled: boolean) => void

const dayFile = (time: number): string => `${new Date(time).toISOString().slice(0, 10)}.jsonl`
const line = (record: StartRecord | EndRecord | Omit<EndRecord, 'contents'>): string => `${JSON.stringify(record)}\n`

async function sizeOf(path: string): Promise<number> {
  try {
    return (await stat(path)).size
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0
    throw error
  }
}

export class CallTrace {
  private readonly folder: string
  private readonly host: HostIdentity
  private readonly isOn: () => Promise<boolean>
  private readonly logger: Pick<Context['logger'], 'warn'>
  private readonly folderLimitBytes: number
  private readonly now: () => number
  private readonly pruneTimer: ReturnType<typeof setInterval>
  private failed = false
  private writes: Promise<void> = Promise.resolve()

  constructor({ folder, host, isOn, logger, folderLimitBytes = FOLDER_LIMIT_BYTES, now = Date.now }: CallTraceOptions) {
    this.folder = folder
    this.host = host
    this.isOn = isOn
    this.logger = logger
    this.folderLimitBytes = folderLimitBytes
    this.now = now
    this.pruneTimer = setInterval(() => { this.queue(() => this.prune()) }, PRUNE_EVERY_MS).unref()
    this.guard(() => { mkdirSync(folder, { recursive: true, mode: 0o700 }) })
    this.queue(() => this.prune())
  }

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
      const time = this.now()
      const file = join(this.folder, dayFile(time))
      const started = startRecord(params, caller, this.host, new Date(time))
      appendFileSync(file, line(started), { mode: 0o600 })
      const startedAt = performance.now()
      return (outcome, cancelled) => {
        const durationMs = performance.now() - startedAt
        this.queue(async () => {
          const { contents, ...numbersOnly } = endRecord(started, outcome, cancelled, durationMs)
          const ended = await this.isOn() ? { ...numbersOnly, contents } : numbersOnly
          await appendFile(file, line(ended), { mode: 0o600 })
          await this.prune()
        })
      }
    })
  }

  private async prune(): Promise<void> {
    const oldestKept = dayFile(this.now() - KEEP_DAYS * DAY_MS)
    const kept: { path: string, bytes: number }[] = []
    for (const name of (await readdir(this.folder)).filter((entry) => DAY_FILE.test(entry)).sort()) {
      const path = join(this.folder, name)
      if (name < oldestKept) await rm(path, { force: true })
      else kept.push({ path, bytes: await sizeOf(path) })
    }
    let total = kept.reduce((sum, file) => sum + file.bytes, 0)
    for (const { path, bytes } of kept) {
      if (total <= this.folderLimitBytes) return
      await rm(path, { force: true })
      total -= bytes
    }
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
    this.failed = true
    this.logger.warn(`mcp: the call trace in ${this.folder} failed, so it is off until the next start`, error)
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
