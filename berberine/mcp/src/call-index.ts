import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { setImmediate as othersRun } from 'node:timers/promises'
import { z } from 'zod'
import { isMissing } from './call-files.ts'
import type { CallFiles } from './call-files.ts'

const NEWLINE = 0x0a
const CLOSING_BRACES = '}}'
const CONTENTS_KEY = ',"contents":{'
const SLICE_MS = 4
const { O_NOFOLLOW, O_RDONLY } = constants

const startHead = z.object({
  id: z.string(),
  event: z.literal('start'),
  time: z.iso.datetime(),
  agent: z.string(),
  tool: z.string(),
  widget: z.string().optional(),
  action: z.string().optional(),
  version: z.string(),
  host: z.object({ pid: z.number(), started: z.number() }),
  numbers: z.object({ inputBytes: z.number() }),
})
const endHead = z.object({
  id: z.string(),
  event: z.literal('end'),
  result: z.string(),
  widget: z.string().optional(),
  numbers: z.object({ durationMs: z.number(), answerBytes: z.number() }),
})
const lineHead = z.discriminatedUnion('event', [startHead, endHead])
type LineHead = z.infer<typeof lineHead>

interface LinePlace {
  part: string
  offset: number
  bytes: number
}

export interface IndexedCall {
  start: z.infer<typeof startHead>
  startAt: LinePlace
  end?: { head: z.infer<typeof endHead>, at: LinePlace, hasContents: boolean }
}

interface PartRead {
  inode: number
  offset: number
}

function parsedHead(line: Buffer): { head: LineHead, hasContents: boolean } | undefined {
  const contentsAt = line.indexOf(CONTENTS_KEY)
  const hasContents = contentsAt !== -1
  if (hasContents && !line.subarray(-CLOSING_BRACES.length).equals(Buffer.from(CLOSING_BRACES))) return undefined
  try {
    const head = lineHead.safeParse(JSON.parse(hasContents ? `${line.toString('utf8', 0, contentsAt)}}` : line.toString()))
    return head.success ? { head: head.data, hasContents } : undefined
  } catch {
    return undefined
  }
}

async function readBytes(file: FileHandle, offset: number, bytes: number): Promise<Buffer> {
  const buffer = Buffer.allocUnsafe(bytes)
  let filled = 0
  while (filled < bytes) {
    const { bytesRead } = await file.read(buffer, filled, bytes - filled, offset + filled)
    if (bytesRead === 0) break
    filled += bytesRead
  }
  return buffer.subarray(0, filled)
}

export class CallIndex {
  private readonly byId = new Map<string, IndexedCall>()
  private readonly parts = new Map<string, PartRead>()
  private ordered: IndexedCall[] = []

  constructor(private readonly files: CallFiles) {}

  get calls(): readonly IndexedCall[] { return this.ordered }

  find(id: string): IndexedCall | undefined { return this.byId.get(id) }

  forget(): void {
    this.byId.clear()
    this.parts.clear()
    this.ordered = []
  }

  async catchUp(): Promise<void> {
    const names = await this.files.partNames()
    const present = new Set(names)
    for (const known of [...this.parts.keys()]) if (!present.has(known)) this.dropPart(known)
    for (const name of names) await this.readPart(name)
  }

  async line({ part, offset, bytes }: LinePlace): Promise<unknown> {
    const file = await this.openPart(part)
    try {
      return JSON.parse((await readBytes(file, offset, bytes)).toString())
    } finally {
      await file.close()
    }
  }

  private openPart(name: string): Promise<FileHandle> {
    return open(join(this.files.folder, name), O_RDONLY | O_NOFOLLOW)
  }

  private async readPart(name: string): Promise<void> {
    let file: FileHandle
    try {
      file = await this.openPart(name)
    } catch (error) {
      if (!isMissing(error)) throw error
      this.dropPart(name)
      return
    }
    try {
      const { ino, size } = await file.stat()
      const known = this.parts.get(name)
      const isSameFile = known?.inode === ino && size >= known.offset
      if (known !== undefined && !isSameFile) this.dropPart(name)
      const from = isSameFile ? known.offset : 0
      const read = size > from ? await this.addLines(name, from, await readBytes(file, from, size - from)) : 0
      this.parts.set(name, { inode: ino, offset: from + read })
    } finally {
      await file.close()
    }
  }

  private async addLines(part: string, from: number, text: Buffer): Promise<number> {
    let lineStart = 0
    let sliceStart = performance.now()
    for (let lineEnd = text.indexOf(NEWLINE); lineEnd !== -1; lineEnd = text.indexOf(NEWLINE, lineStart)) {
      const parsed = parsedHead(text.subarray(lineStart, lineEnd))
      if (parsed !== undefined) this.add(parsed.head, parsed.hasContents, { part, offset: from + lineStart, bytes: lineEnd - lineStart })
      lineStart = lineEnd + 1
      if (performance.now() - sliceStart > SLICE_MS) {
        await othersRun()
        sliceStart = performance.now()
      }
    }
    return lineStart
  }

  private add(head: LineHead, hasContents: boolean, at: LinePlace): void {
    const known = this.byId.get(head.id)
    if (head.event === 'end') {
      if (known !== undefined) known.end = { head, at, hasContents }
      return
    }
    if (known !== undefined) return
    const call = { start: head, startAt: at }
    this.byId.set(head.id, call)
    this.ordered.push(call)
  }

  private dropPart(name: string): void {
    this.parts.delete(name)
    this.ordered = this.ordered.filter((call) => {
      const stays = call.startAt.part !== name
      if (!stays) this.byId.delete(call.start.id)
      return stays
    })
  }
}
