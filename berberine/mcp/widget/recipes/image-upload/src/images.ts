import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'

const FILE = /^[0-9a-f]{32}\.(?:png|jpg)$/
const MOST_CHARACTERS = 8_000_000
const SIDE = z.number().int().min(1).max(4000)
const START = { png: [0x89, 0x50, 0x4e, 0x47], jpg: [0xff, 0xd8, 0xff] }

export interface StoredImage { id: string, name: string, width: number, height: number }

export const imageId = z.string().regex(FILE, 'Give the id of an image, as get names it')

export const sentImage = z.object({ id: imageId, name: z.string().max(300), width: SIDE, height: SIDE, src: z.string().max(MOST_CHARACTERS).optional() })

type SentImage = z.infer<typeof sentImage>

function dataHome(): string {
  const home = [process.env.BERBERINE_HOME, process.env.DSH_HOME].find((path) => path !== undefined && path.trim() !== '') ?? '~/.berberine'
  return home === '~' || home.startsWith('~/') ? join(homedir(), home.slice(1)) : home
}

function bytesOf({ id, name, src = '' }: SentImage): Uint8Array {
  const bytes = Buffer.from(src.slice(src.indexOf(',') + 1), 'base64')
  const start = id.endsWith('.png') ? START.png : START.jpg
  if (!start.every((byte, at) => bytes[at] === byte)) throw new Error(`${name} has no PNG or JPEG picture.`)
  return bytes
}

export function imageFiles(slug: string) {
  const folder = join(dataHome(), 'berberine', 'widget-files', slug)
  const pathOf = (id: string): string => join(folder, id)

  async function keep(sent: readonly SentImage[], inState: readonly StoredImage[]): Promise<StoredImage[]> {
    const known = new Set(inState.map((image) => image.id))
    const added = sent.filter((image) => !known.has(image.id)).map((image) => ({ path: pathOf(image.id), bytes: bytesOf(image) }))
    await mkdir(folder, { recursive: true, mode: 0o700 })
    const used = new Set([...known, ...sent.map((image) => image.id)])
    const unused = (await readdir(folder)).filter((file) => FILE.test(file) && !used.has(file))
    await Promise.all([
      ...added.map(({ path, bytes }) => writeFile(path, bytes, { mode: 0o600 })),
      ...unused.map((file) => rm(pathOf(file), { force: true })),
    ])
    return sent.map(({ id, name, width, height }) => ({ id, name, width, height }))
  }

  async function read(id: string): Promise<string> {
    const bytes = await readFile(pathOf(id)).catch(() => { throw new Error('The file of this image is gone.') })
    return `data:image/${id.endsWith('.png') ? 'png' : 'jpeg'};base64,${bytes.toString('base64')}`
  }

  return { keep, read, pathOf }
}
