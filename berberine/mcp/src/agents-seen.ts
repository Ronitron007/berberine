/**
 * The last request time of each agent name (`connect.host`, `first_run.connect.seen`). The times stay after a host
 * restart in the file `$DSH_HOME/berberine/agents-seen.json`.
 * @module @berberine/mcp/agents-seen
 */
import { readFile } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'

/** The most agent names whose last request time the server keeps (`connect.host`); the least recent name goes first. */
const MAX_LAST_REQUEST_NAMES = 256
/** The shortest time between two writes of the file (`first_run.connect.seen`). */
const SEEN_WRITE_MS = 60_000
/**
 * The agent name of the adapter check of the main widget (`first_run.connect.check`). Its requests get no time, so it
 * never shows in a list of agents and never makes a row Connected.
 */
export const CHECK_AGENT = 'berberine-check'

/** The file: each agent name to its time (`Date.now()`). */
const seenFileSchema = z.record(z.string(), z.number().finite())

/** Replace a file in one rename with a text. */
type WriteFile = (path: string, text: string) => Promise<void>

/**
 * The last request times of the agents. Each {@link record} deletes then sets the name, so the first key of
 * {@link times} is the least recent one. The file gets the times at most one time in {@link SEEN_WRITE_MS}, and at
 * {@link stop}. The first change of a host start writes at once.
 */
export class AgentsSeen {
  /** The times, read only for the other parts of the server. */
  readonly times: ReadonlyMap<string, number>
  private readonly map: Map<string, number>
  private readonly file: string
  private readonly logger: Context['logger']
  private readonly write: WriteFile
  /** The time of the last write, or 0 before the first write of this start. */
  private writtenAt = 0
  /** The timer of the next write, while one waits. */
  private timer: ReturnType<typeof setTimeout> | undefined
  /** The map has a change that the file does not have. */
  private dirty = false
  /** One write at a time, so an older write never lands after a newer one. */
  private writes: Promise<void> = Promise.resolve()

  private constructor(file: string, logger: Context['logger'], write: WriteFile, map: Map<string, number>) {
    this.file = file
    this.logger = logger
    this.write = write
    this.map = map
    this.times = map
  }

  /**
   * Read the file, the least recent name first, at most {@link MAX_LAST_REQUEST_NAMES} names. A missing file is empty.
   * A file that does not parse is empty too, with one warning: the times only feed the Connect tab, so a bad file must
   * not stop the server.
   */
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

  /** Set the time of `agent` to now. {@link CHECK_AGENT} gets no time. */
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

  /** At the stop of the host: write the change that waits for its timer, and wait for the last write. */
  async stop(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.dirty) await this.flush()
    else await this.writes
  }

  /** Write the map in one rename. A failed write logs a warning, and the next change tries again. */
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
