/**
 * The source `events` of the collector (`tracker.collector`): the events file that the Claude Code hook writes
 * (`tracker.chats.claude`). The reader keeps its place in the file and reads only the new lines, with async calls.
 * @module
 */
import { open, stat } from 'node:fs/promises'
import { z } from 'zod'
import type { ChatEvent } from './model.ts'

const EVENTS = ['SessionStart', 'UserPromptSubmit', 'Notification', 'Stop', 'SessionEnd'] as const

const lineSchema = z.object({
  session: z.string().min(1).max(200),
  event: z.enum(EVENTS),
  at: z.number(),
  cwd: z.string().optional(),
  branch: z.string().optional(),
  status: z.string().optional(),
  needsYou: z.string().optional(),
  notificationType: z.string().max(40).optional(),
})

/** Parse one line of the events file, or undefined for a line that does not parse. */
export function parseEvent(line: string): ChatEvent | undefined {
  let json: unknown
  try { json = JSON.parse(line) } catch { return undefined }
  const checked = lineSchema.safeParse(json)
  if (!checked.success) return undefined
  const { session, event, at, cwd, branch, status, needsYou, notificationType } = checked.data
  return {
    session, event, at,
    ...(cwd === undefined ? {} : { cwd }),
    ...(branch === undefined ? {} : { branch }),
    ...(status === undefined ? {} : { status }),
    ...(needsYou === undefined ? {} : { needsYou }),
    ...(notificationType === undefined ? {} : { notificationType }),
  }
}

/** The reader of one events file. */
export class EventsReader {
  private offset = 0
  private rest = ''
  private readonly events: ChatEvent[] = []

  constructor(readonly file: string) {}

  /** Each event read so far, oldest first. */
  all(): readonly ChatEvent[] {
    return this.events
  }

  /**
   * Read the lines that the file got since the last read. A missing file has no events. A shorter file was replaced,
   * so the reader starts again at its start.
   * @returns true when it read a new event.
   */
  async read(): Promise<boolean> {
    let size: number
    try {
      size = (await stat(this.file)).size
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw error
    }
    if (size < this.offset) {
      this.offset = 0
      this.rest = ''
      this.events.length = 0
    }
    if (size === this.offset) return false
    const handle = await open(this.file, 'r')
    let text: string
    try {
      const buffer = Buffer.alloc(size - this.offset)
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, this.offset)
      this.offset += bytesRead
      text = this.rest + buffer.subarray(0, bytesRead).toString('utf8')
    } finally {
      await handle.close()
    }
    const lines = text.split('\n')
    // The last part has no newline yet: the hook may still write it.
    this.rest = lines.pop() ?? ''
    let added = false
    for (const line of lines) {
      const event = parseEvent(line)
      if (event === undefined) continue
      this.events.push(event)
      added = true
    }
    return added
  }
}
