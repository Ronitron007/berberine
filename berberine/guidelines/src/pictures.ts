import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cacheFolder } from './cache.ts'

export const PICTURE_WIDTHS = { small: 480, large: 1200 } as const
export type PictureSize = keyof typeof PICTURE_WIDTHS
export interface PictureAddress { url: string; type: string }

const HOSTS = ['developer.apple.com', 'lh3.googleusercontent.com', 'firebasestorage.googleapis.com']
const FETCH_LIMIT_MS = 15_000
const TOOL_LIMIT_MS = 20_000
const LARGEST_BYTES = 40_000_000
const AT_ONCE = 6
const JPEG = ['-s', 'format', 'jpeg', '-s', 'formatOptions', '80']
const PNG = ['-s', 'format', 'png']

function lanes(count: number): <T>(job: () => Promise<T>) => Promise<T> {
  let free = count
  const waiting: (() => void)[] = []
  return async (job) => {
    if (free > 0) free -= 1
    else await new Promise<void>((go) => { waiting.push(go) })
    try {
      return await job()
    } finally {
      const next = waiting.shift()
      if (next === undefined) free += 1
      else next()
    }
  }
}

const tool = (file: string, args: readonly string[]): Promise<void> => new Promise((done, fail) => {
  execFile(file, args, { timeout: TOOL_LIMIT_MS }, (error) => { if (error === null) done(); else fail(new Error(`${file} could not make the picture: ${error.message}`)) })
})

async function bytesOf(answer: Response): Promise<Uint8Array> {
  const reader = answer.body?.getReader()
  const parts: BlobPart[] = []
  let size = 0
  for (let part = await reader?.read(); part?.value !== undefined; part = await reader?.read()) {
    size += part.value.length
    if (size > LARGEST_BYTES) {
      await reader?.cancel()
      throw new Error('the picture is too large')
    }
    parts.push(part.value)
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer())
}

async function download(url: string): Promise<Uint8Array> {
  const address = new URL(url)
  if (address.protocol !== 'https:' || !HOSTS.includes(address.host)) throw new Error(`${address.host} is not a host of the two guides`)
  const ask = (): Promise<Response> => fetch(address, { redirect: 'error', signal: AbortSignal.timeout(FETCH_LIMIT_MS) })
  const answer = await ask().catch(ask)
  if (!answer.ok) throw new Error(`the guide gave ${String(answer.status)} for its picture`)
  return bytesOf(answer)
}

async function firstFrame(file: string, folder: string): Promise<string> {
  await tool('/usr/bin/qlmanage', ['-t', '-s', String(PICTURE_WIDTHS.large), '-o', folder, file])
  return `${file}.png`
}

const keepsClear = ({ url }: PictureAddress): boolean => new URL(url).pathname.endsWith('.png')

async function make(address: PictureAddress, size: PictureSize, file: string): Promise<void> {
  const work = `${file}.${String(process.pid)}.${String(Date.now())}`
  await mkdir(work, { recursive: true })
  try {
    const { url, type } = address
    const original = join(work, type === 'video' ? 'original.mp4' : 'original')
    await writeFile(original, await download(url))
    const picture = type === 'video' ? await firstFrame(original, work) : original
    const small = join(work, 'small')
    await tool('/usr/bin/sips', [...(keepsClear(address) ? PNG : JPEG), '--resampleWidth', String(PICTURE_WIDTHS[size]), picture, '--out', small])
    await rename(small, file)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

export interface Pictures { file: (address: PictureAddress, size: PictureSize) => Promise<string>; data: (address: PictureAddress, size: PictureSize) => Promise<string> }

export function openPictures(folder = join(cacheFolder(), 'pictures')): Pictures {
  const making = new Map<string, Promise<void>>()
  const inLane = lanes(AT_ONCE)
  const file: Pictures['file'] = async (address, size) => {
    const name = join(folder, `${createHash('sha256').update(address.url).digest('hex').slice(0, 24)}-${size}.${keepsClear(address) ? 'png' : 'jpg'}`)
    if (existsSync(name)) return name
    const job = making.get(name) ?? inLane(() => make(address, size, name)).finally(() => { making.delete(name) })
    making.set(name, job)
    await job
    return name
  }
  return { file, data: async (address, size) => `data:image/${keepsClear(address) ? 'png' : 'jpeg'};base64,${(await readFile(await file(address, size))).toString('base64')}` }
}
