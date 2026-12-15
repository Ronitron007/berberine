/**
 * The source `events` of the collector (`tracker.collector`): the events file that the Claude Code hook writes
 * (`tracker.chats.claude`). The reader keeps its place in the file and parses only the new bytes, with async calls.
 *
 * The file stays small. The reader keeps only the events of the last 7 days. When the file of the hook passes 1 MiB, the
 * reader moves it away and writes the events that it keeps to a second file, `events.old.jsonl`. The hook then starts a
 * new file. At a host start, the reader reads the second file once, and then the file of the hook.
 * @module
 */
import { open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { z } from 'zod'
import type { ChatEvent } from './model'

const EVENTS = ['SessionStart', 'UserPromptSubmit', 'Notification', 'Stop', 'SessionEnd'] as const

/** The reader keeps the events of this time. An older line goes at the next rotation. */
export const KEEP_EVENTS_MS = 7 * 24 * 3_600_000
/** The file of the hook rotates when it passes this size. */
export const ROTATE_BYTES = 1024 * 1024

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

const missing = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === 'ENOENT'

/** The reader of one events file and its rotated file. */
export class EventsReader {
  private offset = 0
  private rest = ''
  private events: ChatEvent[] = []
  private loaded = false
  /** The file of the hook is moved to `<file>.rotating`, and the rotated file is not written yet. */
  private moved = false
  /** The error of the last rotation. It stays until a rotation succeeds. */
  rotateError: unknown
  /** The events that the reader took from the file of the hook since the last move. The rotated file does not get them. */
  private readonly inHookFile = new Set<ChatEvent>()
  /** The file that keeps the events of the rotated files. */
  readonly oldFile: string

  constructor(readonly file: string) {
    this.oldFile = file.replace(/\.jsonl$/, '') + '.old.jsonl'
  }

  /** Each event of the last 7 days, oldest first. */
  all(): readonly ChatEvent[] {
    return this.events
  }

  /**
   * Read the bytes that the file got since the last read, drop the events older than 7 days, and rotate a large file.
   * A missing file has no events. A shorter file was replaced, so the reader starts again at its start.
   * @returns true when the events changed.
   */
  async read(now = Date.now()): Promise<boolean> {
    const cutoff = now - KEEP_EVENTS_MS
    let changed = false
    if (!this.loaded) {
      this.loaded = true
      changed = await this.loadOld(cutoff)
    }
    let size: number | undefined
    try {
      size = (await stat(this.file)).size
    } catch (error) {
      if (!missing(error)) throw error
    }
    if (size !== undefined && size < this.offset) {
      // A new file of the hook: the events that the reader kept stay, and it reads the new file from its start.
      this.offset = 0
      this.rest = ''
    }
    if (size !== undefined && size > this.offset) changed = this.add(await this.bytes(this.file, this.offset, size), true) || changed
    // The lines of a file are not always in time order (two chats write at the same time), so each event is checked.
    if (this.events.some((event) => event.at < cutoff)) {
      this.events = this.events.filter((event) => event.at >= cutoff)
      for (const event of this.inHookFile) if (event.at < cutoff) this.inHookFile.delete(event)
      changed = true
    }
    // A failed rotation does not hide the new events: the reader keeps them. Each next read tries the rotation again,
    // from the step that failed, and the error stays until a rotation succeeds.
    if (this.moved || (size !== undefined && size > ROTATE_BYTES)) {
      try {
        await this.rotate()
        this.rotateError = undefined
      } catch (error) {
        this.rotateError = error
      }
    }
    return changed
  }

  /** Read the bytes of `file` from `start` to `end`, and move the place of the reader. */
  private async bytes(file: string, start: number, end: number): Promise<string> {
    const handle = await open(file, 'r')
    try {
      const buffer = new Uint8Array(end - start)
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, start)
      this.offset = start + bytesRead
      return new TextDecoder().decode(buffer.subarray(0, bytesRead))
    } finally {
      await handle.close()
    }
  }

  /**
   * Parse the complete lines of `text` after the rest of the last read.
   * @param hookFile - true when the text comes from the file of the hook, not from a moved file.
   * @returns true when it added an event.
   */
  private add(text: string, hookFile = false): boolean {
    const lines = (this.rest + text).split('\n')
    // The last part has no newline yet: the hook may still write it.
    this.rest = lines.pop() ?? ''
    let added = false
    for (const line of lines) {
      const event = parseEvent(line)
      if (event === undefined) continue
      this.events.push(event)
      if (hookFile) this.inHookFile.add(event)
      added = true
    }
    return added
  }

  /**
   * At the first read, the events of the rotated file, and of a moved file that an earlier rotation did not finish. A
   * file with old lines is written again without them.
   */
  private async loadOld(cutoff: number): Promise<boolean> {
    const lines = async (file: string): Promise<ChatEvent[] | undefined> => {
      try {
        return (await readFile(file, 'utf8')).split('\n').flatMap((line) => parseEvent(line) ?? [])
      } catch (error) {
        if (missing(error)) return undefined
        throw error
      }
    }
    const old = await lines(this.oldFile)
    const moved = await lines(this.movedFile)
    if (old === undefined && moved === undefined) return false
    // A host that stopped between the write of the rotated file and the delete of the moved file has each moved line
    // in both files: a line counts once.
    const seen = new Set<string>()
    const parsed = [...old ?? [], ...moved ?? []].filter((event) => { const key = JSON.stringify(event); if (seen.has(key)) return false; seen.add(key); return true })
    this.events = parsed.filter((event) => event.at >= cutoff)
    // A moved file that is still there: the next rotation writes the rotated file and deletes it.
    if (moved !== undefined) this.moved = true
    else if (this.events.length < parsed.length) await this.writeOld()
    return this.events.length > 0
  }

  private get movedFile(): string {
    return `${this.file}.rotating`
  }

  /**
   * Move the file of the hook away, read its last bytes, write the events that the reader keeps to the rotated file,
   * and delete the moved file. A line that the hook writes after the move goes into a new file. After a failed step,
   * the next call starts at that step: a moved file is not moved again.
   */
  private async rotate(): Promise<void> {
    const moved = this.movedFile
    if (!this.moved) {
      await rename(this.file, moved)
      this.moved = true
      const { size } = await stat(moved)
      if (size > this.offset) this.add(await this.bytes(moved, this.offset, size))
      if (this.rest !== '') this.add('\n')
      // Each event read so far is in the moved file now. The new file of the hook starts at byte 0.
      this.inHookFile.clear()
      this.offset = 0
      this.rest = ''
    }
    await this.writeOld()
    await unlink(moved).catch((error: unknown) => { if (!missing(error)) throw error })
    this.moved = false
  }

  private async writeOld(): Promise<void> {
    const temp = `${this.oldFile}.tmp`
    // An event of the file of the hook stays only there, so a host start reads it once.
    await writeFile(temp, this.events.filter((event) => !this.inHookFile.has(event)).map((event) => `${JSON.stringify(event)}\n`).join(''))
    await rename(temp, this.oldFile)
  }
}
