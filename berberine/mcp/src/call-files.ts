import { appendFileSync, closeSync, constants, fchmodSync, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, rmSync } from 'node:fs'
import { appendFile, open, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

const DAY_MS = 24 * 60 * 60 * 1000
const MIB = 1024 * 1024
const PART_NAME = /^(\d{4}-\d{2}-\d{2})\.(\d{4})\.jsonl$/u
const NEWLINE = 0x0a
const { O_APPEND, O_CREAT, O_DIRECTORY, O_NOFOLLOW, O_RDONLY, O_RDWR } = constants

export interface CallFilesLimits {
  partBytes: number
  folderBytes: number
  keepDays: number
}

export interface WrittenPart {
  name: string
  inode: number
  madeAtMs: number
}

export const CALL_FILES_LIMITS: CallFilesLimits = { partBytes: 10 * MIB, folderBytes: 100 * MIB, keepDays: 7 }

const dayOf = (time: number): string => new Date(time).toISOString().slice(0, 10)
const partName = (day: string, number: number): string => `${day}.${String(number).padStart(4, '0')}.jsonl`
const partsIn = (names: readonly string[]): string[] => names.filter((name) => PART_NAME.test(name)).sort()
const newestPartOf = (day: string, names: readonly string[]): string | undefined => partsIn(names).findLast((name) => name.startsWith(day))

function partAfter(name: string): string {
  const [, day = '', number = '0'] = PART_NAME.exec(name) ?? []
  return partName(day, Number(number) + 1)
}

function restrictToOwner(path: string, flags: number, mode: number): void {
  const file = openSync(path, flags | O_NOFOLLOW)
  try {
    if ((fstatSync(file).mode & 0o777) !== mode) fchmodSync(file, mode)
  } finally {
    closeSync(file)
  }
}

export const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT'

function restrictPartToOwner(path: string): void {
  try {
    restrictToOwner(path, O_RDONLY, 0o600)
  } catch (error) {
    if (!isMissing(error)) throw error
  }
}

async function sizeOf(path: string): Promise<number> {
  try {
    return (await stat(path)).size
  } catch (error) {
    if (isMissing(error)) return 0
    throw error
  }
}

export class CallFiles {
  constructor(readonly folder: string, private readonly limits: CallFilesLimits, private readonly now: () => number) {}

  openFolder(): void {
    mkdirSync(this.folder, { recursive: true, mode: 0o700 })
    restrictToOwner(this.folder, O_RDONLY | O_DIRECTORY, 0o700)
    for (const name of partsIn(readdirSync(this.folder))) restrictPartToOwner(join(this.folder, name))
  }

  appendNow(line: string): WrittenPart {
    let name = this.openPart(readdirSync(this.folder))
    for (;;) {
      const written = this.appendNowTo(name, line)
      if (written !== undefined) return written
      name = partAfter(name)
    }
  }

  async appendWhileKept(start: WrittenPart, line: string): Promise<void> {
    if (!(await this.isKept(start))) return
    let name = this.openPart(await readdir(this.folder))
    while (await this.appendTo(name, start, line) === 'full') name = partAfter(name)
  }

  async prune(): Promise<void> {
    const names = await readdir(this.folder)
    const oldestDay = dayOf(this.now() - this.limits.keepDays * DAY_MS)
    const openPart = this.openPart(names)
    const kept: { name: string, bytes: number }[] = []
    for (const name of partsIn(names)) {
      if (name < oldestDay) await this.remove(name)
      else kept.push({ name, bytes: await sizeOf(join(this.folder, name)) })
    }
    let total = kept.reduce((sum, part) => sum + part.bytes, 0)
    for (const { name, bytes } of kept) {
      if (total <= this.limits.folderBytes) return
      if (name === openPart) continue
      await this.remove(name)
      total -= bytes
    }
  }

  async partNames(): Promise<string[]> {
    try {
      return partsIn(await readdir(this.folder))
    } catch (error) {
      if (isMissing(error)) return []
      throw error
    }
  }

  removeAllNow(): void {
    if (lstatSync(this.folder, { throwIfNoEntry: false })?.isDirectory() !== true) return
    const errors: Error[] = []
    for (const name of partsIn(readdirSync(this.folder))) {
      try {
        rmSync(join(this.folder, name), { force: true })
      } catch (error) {
        errors.push(new Error(`${name} stays (${(error as NodeJS.ErrnoException).code ?? String(error)})`, { cause: error }))
      }
    }
    if (errors.length > 0) throw new AggregateError(errors, errors.map(({ message }) => message).join(', '))
  }

  private async isKept({ name, inode, madeAtMs }: WrittenPart): Promise<boolean> {
    try {
      const { ino, birthtimeMs } = await stat(join(this.folder, name))
      return ino === inode && birthtimeMs === madeAtMs
    } catch (error) {
      if (isMissing(error)) return false
      throw error
    }
  }

  private openPart(names: readonly string[]): string {
    const today = dayOf(this.now())
    return newestPartOf(today, names) ?? partName(today, 1)
  }

  private isFull(size: number, line: string): boolean {
    return size > 0 && size + Buffer.byteLength(line) > this.limits.partBytes
  }

  private appendNowTo(name: string, line: string): WrittenPart | undefined {
    const file = openSync(join(this.folder, name), O_RDWR | O_APPEND | O_CREAT | O_NOFOLLOW, 0o600)
    try {
      const { size, ino, birthtimeMs } = fstatSync(file)
      if (this.isFull(size, line)) return undefined
      const last = Buffer.of(NEWLINE)
      if (size > 0) readSync(file, last, 0, 1, size - 1)
      appendFileSync(file, last[0] === NEWLINE ? line : `\n${line}`)
      return { name, inode: ino, madeAtMs: birthtimeMs }
    } finally {
      closeSync(file)
    }
  }

  private async appendTo(name: string, start: WrittenPart, line: string): Promise<'done' | 'full'> {
    const file = await open(join(this.folder, name), O_RDWR | O_APPEND | O_CREAT | O_NOFOLLOW, 0o600)
    try {
      const { size } = await file.stat()
      if (this.isFull(size, line)) return 'full'
      const last = Buffer.of(NEWLINE)
      if (size > 0) await file.read(last, 0, 1, size - 1)
      if (await this.isKept(start)) await appendFile(file, last[0] === NEWLINE ? line : `\n${line}`)
      return 'done'
    } finally {
      await file.close()
    }
  }

  private remove(name: string): Promise<void> {
    return rm(join(this.folder, name), { force: true })
  }
}
