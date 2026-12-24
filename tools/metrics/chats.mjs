import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { basename, dirname, join, sep } from 'node:path'
import { Worker } from 'node:worker_threads'

const CACHE_FORMAT = 1
const MAX_WORKERS = 6

const isGone = (error) => error.code === 'ENOENT'

async function chatFiles(root) {
  const names = await readdir(root, { recursive: true }).catch((error) => {
    if (isGone(error)) return []
    throw error
  })
  const found = await Promise.all(names.filter((name) => name.endsWith('.jsonl')).map(async (name) => {
    const path = join(root, name)
    try {
      const { size, mtimeMs, ino } = await stat(path)
      return { path, stamp: `${String(ino)} ${String(size)} ${String(mtimeMs)}`, size }
    } catch (error) {
      if (isGone(error)) return undefined
      throw error
    }
  }))
  return found.filter((file) => file !== undefined)
}

async function readCache(file) {
  try {
    const cache = JSON.parse(await readFile(file, 'utf8'))
    if (cache.format === CACHE_FORMAT) return new Map(Object.entries(cache.files))
  } catch (error) {
    if (!isGone(error) && !(error instanceof SyntaxError)) throw error
  }
  return new Map()
}

async function writeCache(file, files) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temp = `${file}.${String(process.pid)}.tmp`
  await writeFile(temp, JSON.stringify({ format: CACHE_FORMAT, files: Object.fromEntries(files) }), { mode: 0o600 })
  await rename(temp, file)
}

function readAll(paths, onChat) {
  const queue = [...paths]
  const workers = Math.min(MAX_WORKERS, availableParallelism(), queue.length)
  const work = () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./chat-worker.mjs', import.meta.url))
    const next = () => {
      const path = queue.shift()
      if (path === undefined) worker.terminate().then(() => { resolve() }, reject)
      else worker.postMessage(path)
    }
    worker.on('message', (answer) => {
      onChat(answer)
      next()
    })
    worker.on('error', reject)
    next()
  })
  return Promise.all(Array.from({ length: workers }, work))
}

function chatIdOf(path) {
  const folders = path.split(sep)
  const at = folders.lastIndexOf('subagents')
  return at > 0 ? folders[at - 1] : basename(path, '.jsonl')
}

function joinChats(files) {
  const chats = new Map()
  const seen = new Set()
  let unreadable = 0
  for (const [path, { chat }] of [...files].sort(([a], [b]) => a < b ? -1 : 1)) {
    if (chat === null) continue
    unreadable += chat.unreadable
    const id = chatIdOf(path)
    const joined = chats.get(id) ?? { id, asks: [], calls: [] }
    joined.asks.push(...chat.asks)
    joined.calls.push(...chat.calls.filter((call) => !seen.has(call.id)))
    for (const call of chat.calls) seen.add(call.id)
    chats.set(id, joined)
  }
  const inOrder = [...chats.values()].filter(({ calls }) => calls.length > 0)
  for (const chat of inOrder) {
    chat.asks.sort((a, b) => a.at - b.at)
    chat.calls.sort((a, b) => a.from - b.from)
  }
  return { chats: inOrder, unreadable }
}

export async function loadChats(root, cacheFile) {
  const files = await readCache(cacheFile)
  const changed = (await chatFiles(root)).filter(({ path, stamp }) => files.get(path)?.stamp !== stamp)
  const stamps = new Map(changed.map(({ path, stamp }) => [path, stamp]))
  const failed = []
  await readAll(changed.sort((a, b) => b.size - a.size).map(({ path }) => path), ({ path, chat, failed: reason }) => {
    if (reason === undefined) files.set(path, { stamp: stamps.get(path), chat })
    else failed.push(reason)
  })
  if (changed.length > 0) await writeCache(cacheFile, files)
  return { ...joinChats(files), failed: failed.length, readNow: changed.length }
}
