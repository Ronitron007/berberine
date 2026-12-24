import type { Context } from '@deepseek-ai/cordis'
import { CallFiles } from './call-files.ts'
import type { CallFilesLimits } from './call-files.ts'

const PRUNE_EVERY_MS = 60 * 60 * 1000

export interface LineLogOptions {
  title: string
  folder: string
  limits: CallFilesLimits
  isOn: () => Promise<boolean>
  logger: Pick<Context['logger'], 'warn'>
  now: () => number
}

export class LineLog {
  readonly files: CallFiles
  readonly isOn: () => Promise<boolean>
  readonly now: () => number
  private readonly title: string
  private readonly logger: Pick<Context['logger'], 'warn'>
  private readonly pruneTimer: ReturnType<typeof setInterval>
  private hasFailed = false
  private writes: Promise<void> = Promise.resolve()

  constructor({ title, folder, limits, isOn, logger, now }: LineLogOptions) {
    this.files = new CallFiles(folder, limits, now)
    this.isOn = isOn
    this.now = now
    this.title = title
    this.logger = logger
    this.pruneTimer = setInterval(() => { void this.queue(() => this.files.prune()) }, PRUNE_EVERY_MS).unref()
    this.guard(() => { this.files.openFolder() })
    void this.queue(() => this.files.prune())
  }

  get failed(): boolean { return this.hasFailed }

  queue(work: () => Promise<void>): Promise<void> {
    this.writes = this.writes.then(async () => {
      if (this.failed) return
      try {
        await work()
      } catch (error) {
        this.fail(error)
      }
    })
    return this.writes
  }

  guard<Result>(work: () => Result): Result | undefined {
    try {
      return work()
    } catch (error) {
      this.fail(error)
      return undefined
    }
  }

  async stop(): Promise<void> {
    clearInterval(this.pruneTimer)
    await this.writes
  }

  private fail(error: unknown): void {
    if (this.failed) return
    this.hasFailed = true
    this.logger.warn(`mcp: ${this.title} in ${this.files.folder} failed, so it is off until the next start`, error)
  }
}
