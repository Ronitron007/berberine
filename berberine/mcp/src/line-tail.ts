import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { isMissing } from './call-files.ts'
import type { CallFiles } from './call-files.ts'

const NEWLINE = 0x0a
const CHUNK_BYTES = 4 * 1024 * 1024
const { O_NOFOLLOW, O_RDONLY } = constants

export const linePlaceSchema = z.object({ part: z.string(), inode: z.number(), offset: z.int().min(0) })
export type TailPlace = z.output<typeof linePlaceSchema>

export async function readBytes(file: FileHandle, offset: number, bytes: number): Promise<Buffer> {
  const buffer = Buffer.allocUnsafe(bytes)
  let filled = 0
  while (filled < bytes) {
    const { bytesRead } = await file.read(buffer, filled, bytes - filled, offset + filled)
    if (bytesRead === 0) break
    filled += bytesRead
  }
  return buffer.subarray(0, filled)
}

async function openPart(files: Pick<CallFiles, 'folder'>, part: string): Promise<FileHandle | undefined> {
  try {
    return await open(join(files.folder, part), O_RDONLY | O_NOFOLLOW)
  } catch (error) {
    if (isMissing(error)) return undefined
    throw error
  }
}

async function wholeLines(file: FileHandle, offset: number): Promise<Buffer> {
  const { size } = await file.stat()
  for (let bytes = CHUNK_BYTES; ; bytes *= 2) {
    const chunk = await readBytes(file, offset, Math.max(0, Math.min(bytes, size - offset)))
    const end = chunk.lastIndexOf(NEWLINE)
    if (end !== -1 || offset + chunk.length >= size) return chunk.subarray(0, end + 1)
  }
}

export async function readTail(files: Pick<CallFiles, 'folder' | 'partNames'>, from: TailPlace | undefined, visit: (line: Buffer) => 'next' | 'stop'): Promise<{ place: TailPlace | undefined, isAtEnd: boolean }> {
  let place = from
  for (const part of await files.partNames()) {
    if (from !== undefined && part < from.part) continue
    const file = await openPart(files, part)
    if (file === undefined) continue
    try {
      const { ino } = await file.stat()
      const isSameFile = part === from?.part && ino === from.inode
      place = { part, inode: ino, offset: isSameFile ? from.offset : 0 }
      for (let text = await wholeLines(file, place.offset); text.length > 0; text = await wholeLines(file, place.offset)) {
        const base = place.offset
        let lineStart = 0
        for (let lineEnd = text.indexOf(NEWLINE); lineEnd !== -1; lineEnd = text.indexOf(NEWLINE, lineStart)) {
          const wish = visit(text.subarray(lineStart, lineEnd))
          lineStart = lineEnd + 1
          place.offset = base + lineStart
          if (wish === 'stop') return { place, isAtEnd: false }
        }
      }
    } finally {
      await file.close()
    }
  }
  return { place, isAtEnd: true }
}
