import { readFile } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'

const MAX_LAST_REQUEST_NAMES = 256
const SEEN_WRITE_MS = 60_000
export const CHECK_AGENT = 'berberine-check'

const seenFileSchema = z.record(z.string(), z.number())

type WriteFile = (path: string, text: string) => Promise<void>

export class AgentsSeen {
  readonly times: ReadonlyMap<string, number>
  private readonly map: Map<string, number>
  private readonly file: string
  private readonly logger: Context['logger']
  private readonly write: WriteFile
  private writtenAt = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private dirty = false
  private writes: Promise<void> = Promise.resolve()

  private constructor(file: string, logger: Context['logger'], write: WriteFile, map: Map<string, number>) {
    this.file = file
    this.logger = logger
    this.write = write
    this.map = map
    this.times = map
  }

  static async load(file: string, logger: Context['logger'], write: WriteFile): Promise<AgentsSeen> {
    let text: string
    try {
      text = await readFile(file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') logger.warn(`mcp: the file ${file} was not read; the last request times start empty`, error)
      return new AgentsSeen(file, logger, write, new Map())
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = undefined
    }
    const checked = seenFileSchema.safeParse(parsed)
    if (!checked.success) {
      logger.warn(`mcp: the file ${file} is not a valid file of last request times; they start empty, and the next write replaces the file`)
      return new AgentsSeen(file, logger, write, new Map())
    }
    const newest = Object.entries(checked.data).sort(([, a], [, b]) => a - b).slice(-MAX_LAST_REQUEST_NAMES)
    return new AgentsSeen(file, logger, write, new Map(newest))
  }

  record(agent: string): void {
    if (agent === CHECK_AGENT) return
    this.map.delete(agent)
    this.map.set(agent, Date.now())
    for (const name of this.map.keys()) {
      if (this.map.size <= MAX_LAST_REQUEST_NAMES) break
      this.map.delete(name)
    }
    this.dirty = true
    if (this.timer !== undefined) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.flush()
    }, Math.max(0, this.writtenAt + SEEN_WRITE_MS - Date.now()))
    this.timer.unref()
  }

  async stop(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.dirty) await this.flush()
    else await this.writes
  }

  private flush(): Promise<void> {
    this.dirty = false
    this.writtenAt = Date.now()
    const text = `${JSON.stringify(Object.fromEntries(this.map))}\n`
    this.writes = this.writes.then(() => this.write(this.file, text)).catch((error: unknown) => {
      this.dirty = true
      this.logger.warn(`mcp: the file ${this.file} was not written`, error)
    })
    return this.writes
  }
}
