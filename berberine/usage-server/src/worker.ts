import type { D1Database, RateLimit } from '@cloudflare/workers-types'
import { USAGE_BATCH_BYTES, usageBatch } from '@berberine/mcp/usage-line'
import { DAY_LINES } from './limits.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const KEEP_MS = 400 * DAY_MS
const LINES_PATH = '/v1/lines'
const INSTALL_PATH = /^\/v1\/installs\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u

export interface Env {
  DB: D1Database
  LIMITER: RateLimit
}

const answer = (status: number): Response => new Response(null, { status, headers: { 'cache-control': 'no-store' } })

function networkOf(address: string): string {
  if (!address.includes(':')) return address
  const [head = [], tail = []] = address.split('::').map((part) => part.split(':').filter((group) => group !== ''))
  return [...head, ...Array<string>(8 - head.length - tail.length).fill('0'), ...tail].slice(0, 4).join(':')
}

async function hasRoomToday(db: D1Database, count: number): Promise<boolean> {
  const total = await db.prepare('INSERT INTO days (day, lines) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET lines = lines + ?2 RETURNING lines')
    .bind(Math.floor(Date.now() / DAY_MS), count).first<number>('lines')
  return total !== null && total <= DAY_LINES
}

async function smallBody(request: Request): Promise<string | undefined> {
  const reader = request.body?.getReader()
  if (reader === undefined) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    size += read.value.byteLength
    if (size > USAGE_BATCH_BYTES) {
      await reader.cancel()
      return undefined
    }
    chunks.push(read.value)
  }
  return new Blob(chunks as BlobPart[]).text()
}

async function storeLines(request: Request, db: D1Database): Promise<Response> {
  const text = await smallBody(request)
  if (text === undefined) return answer(413)
  const body: unknown = await new Response(text).json().catch(() => undefined) // ignore-error: the contract refuses undefined, and the sender gets 400
  const batch = usageBatch.safeParse(body)
  if (!batch.success) return answer(400)
  const { install, lines } = batch.data
  if (!(await hasRoomToday(db, lines.length))) return answer(503)
  await db.prepare('INSERT OR IGNORE INTO lines (install, id, received, line) SELECT ?1, json_extract(value, \'$.id\'), ?2, value FROM json_each(?3)')
    .bind(install, Date.now(), JSON.stringify(lines)).run()
  return answer(204)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    const install = INSTALL_PATH.exec(pathname)?.[1]
    const isStore = pathname === LINES_PATH && request.method === 'POST'
    const isDelete = install !== undefined && request.method === 'DELETE'
    if (!isStore && !isDelete) return answer(404)
    const { success } = await env.LIMITER.limit({ key: networkOf(request.headers.get('cf-connecting-ip') ?? 'none') })
    if (!success) return answer(429)
    if (isStore) return storeLines(request, env.DB)
    await env.DB.prepare('DELETE FROM lines WHERE install = ?1').bind(install).run()
    return answer(204)
  },

  async scheduled(_event: unknown, env: Pick<Env, 'DB'>): Promise<void> {
    await env.DB.prepare('DELETE FROM lines WHERE received < ?1').bind(Date.now() - KEEP_MS).run()
  },
}
