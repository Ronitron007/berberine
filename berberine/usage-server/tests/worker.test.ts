import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import type { PlatformProxy } from 'wrangler'
import { USAGE_BATCH_BYTES, USAGE_BATCH_LINES } from '@berberine/mcp/usage-line'
import { DAY_LINES } from '../src/limits.ts'
import worker from '../src/worker.ts'
import type { Env } from '../src/worker.ts'

const ROOT = join(import.meta.dirname, '..')
const ADDRESS = '203.0.113.77'
const DAY_MS = 24 * 60 * 60 * 1000

let platform: PlatformProxy<Env & Record<string, unknown>>
let env: Env
let isAllowed: boolean
let networks: string[]

beforeAll(async () => {
  platform = await getPlatformProxy({ configPath: join(ROOT, 'wrangler.jsonc'), persist: false })
  env = { DB: platform.env.DB, LIMITER: { limit: ({ key }) => { networks.push(key); return Promise.resolve({ success: isAllowed }) } } }
  const statements = readdirSync(join(ROOT, 'migrations')).sort().flatMap((name) => readFileSync(join(ROOT, 'migrations', name), 'utf8').split(';')).map((text) => text.trim()).filter((text) => text !== '')
  for (const statement of statements) await env.DB.prepare(statement).run()
}, 60_000)

afterAll(() => platform.dispose())

beforeEach(async () => {
  isAllowed = true
  networks = []
  await env.DB.batch([env.DB.prepare('DELETE FROM lines'), env.DB.prepare('DELETE FROM days')])
})

const line = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({ id: randomUUID(), time: '2026-12-26T09:41:07.123Z', version: '0.3.17', kind: 'event', event: 'used', widget: 'canvas', by: 'user', ...extra })

async function send(body: unknown, method = 'POST', path = '/v1/lines', address = ADDRESS): Promise<number> {
  const init = { method, headers: { 'cf-connecting-ip': address, 'user-agent': 'secret agent' }, ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }) }
  return (await worker.fetch(new Request(`https://stats.test${path}`, init), env)).status
}

const rows = async (): Promise<Record<string, unknown>[]> => (await env.DB.prepare('SELECT * FROM lines').all()).results

describe('a batch', () => {
  it('is stored with the install, the line, and the time that it came, and nothing about the sender', async () => {
    const [install, one] = [randomUUID(), line()]
    expect(await send({ install, lines: [one] })).toBe(204)
    const stored = await rows()
    expect(stored).toEqual([{ install, id: one.id, received: expect.any(Number), line: expect.any(String) }])
    expect(JSON.parse(String(stored[0]!.line))).toEqual(one)
    expect(JSON.stringify(stored)).not.toMatch(/203\.0\.113|secret agent/u)
  })

  it('that comes two times counts one time', async () => {
    const batch = { install: randomUUID(), lines: [line(), line()] }
    expect([await send(batch), await send(batch)]).toEqual([204, 204])
    expect(await rows()).toHaveLength(2)
  })

  it('of the largest size fits', async () => {
    expect(await send({ install: randomUUID(), lines: Array.from({ length: USAGE_BATCH_LINES }, () => line()) })).toBe(204)
    expect(await rows()).toHaveLength(USAGE_BATCH_LINES)
  })

  it.each([
    ['an unknown field', { install: randomUUID(), lines: [line(), line({ note: 'Ann' })] }],
    ['the name of an own widget', { install: randomUUID(), lines: [line({ widget: 'divorce' })] }],
    ['an unknown field beside the lines', { install: randomUUID(), lines: [line()], name: 'Ann' }],
    ['a bad install ID', { install: 'Ann', lines: [line()] }],
    ['too many lines', { install: randomUUID(), lines: Array.from({ length: USAGE_BATCH_LINES + 1 }, () => line()) }],
    ['no JSON', 'Ann'],
  ])('with %s is refused in full', async (_name, body) => {
    expect(await send(body)).toBe(400)
    expect(await rows()).toEqual([])
  })

  it('that is too large is refused', async () => {
    expect(await send(`${JSON.stringify({ install: randomUUID(), lines: [line()] })}${' '.repeat(USAGE_BATCH_BYTES)}`)).toBe(413)
    expect(await rows()).toEqual([])
  })
})

describe('a delete', () => {
  it('leaves no row of that install and each row of another one', async () => {
    const [gone, stays] = [randomUUID(), randomUUID()]
    await send({ install: gone, lines: [line(), line()] })
    await send({ install: stays, lines: [line()] })
    expect(await send(undefined, 'DELETE', `/v1/installs/${gone}`)).toBe(204)
    expect((await rows()).map(({ install }) => install)).toEqual([stays])
    expect(await send(undefined, 'DELETE', `/v1/installs/${gone}`)).toBe(204)
  })
})

describe('the server', () => {
  it('gives no data back', async () => {
    const install = randomUUID()
    await send({ install, lines: [line()] })
    expect(await send(undefined, 'GET')).toBe(404)
    expect(await send(undefined, 'GET', `/v1/installs/${install}`)).toBe(404)
    expect(await send(undefined, 'DELETE')).toBe(404)
  })

  it('refuses too many requests', async () => {
    isAllowed = false
    expect(await send({ install: randomUUID(), lines: [line()] })).toBe(429)
    expect(await rows()).toEqual([])
  })

  it.each([
    ['one IPv6 network', ['2001:db8:1:2::1', '2001:db8:1:2:aaaa:bbbb:cccc:dddd'], 1],
    ['two IPv6 networks', ['2001:db8:1:2::1', '2001:db8:1:3::1', '2001:db8::1'], 3],
    ['two IPv4 addresses', ['203.0.113.77', '203.0.113.78'], 2],
  ])('counts the requests of %s together', async (_name, addresses, count) => {
    for (const address of addresses) await send({ install: randomUUID(), lines: [line()] }, 'POST', '/v1/lines', address)
    expect(new Set(networks).size).toBe(count)
  })

  it('stores no more lines on a day than its limit, and takes lines again on the next day', async () => {
    const batch = () => ({ install: randomUUID(), lines: [line(), line()] })
    await send(batch())
    await env.DB.prepare('UPDATE days SET lines = ?1').bind(DAY_LINES - 2).run()
    expect([await send(batch()), await send(batch())]).toEqual([204, 503])
    expect(await rows()).toHaveLength(4)
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + DAY_MS)
    expect(await send(batch())).toBe(204)
    vi.restoreAllMocks()
  })

  it('deletes a row after 400 days', async () => {
    await send({ install: randomUUID(), lines: [line()] })
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 399 * DAY_MS)
    await worker.scheduled({}, env)
    expect(await rows()).toHaveLength(1)
    vi.spyOn(Date, 'now').mockReturnValue(now + 401 * DAY_MS)
    await worker.scheduled({}, env)
    vi.restoreAllMocks()
    expect(await rows()).toEqual([])
  })

  it('keeps no log of a request', () => {
    const config = readFileSync(join(ROOT, 'wrangler.jsonc'), 'utf8')
    expect(JSON.parse(config)).toMatchObject({ observability: { enabled: false }, workers_dev: false, preview_urls: false })
    expect(readFileSync(join(ROOT, 'src/worker.ts'), 'utf8')).not.toContain('console.')
  })
})
