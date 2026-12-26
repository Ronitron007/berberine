import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { widgetsDomain } from '../src/index.ts'
import type { WidgetAction, WidgetDef, WidgetRecordsService, WidgetsService } from '../src/index.ts'
import * as StorageSqlite from '../src/storage-sqlite.ts'
import { moveBadRowsAside } from '../src/storage-aside.ts'

vi.mock('node:worker_threads', async original => ({
  ...await original<typeof import('node:worker_threads')>(),
  Worker: class { unref(): void {} on(): void {} postMessage(): void {} terminate(): void {} },
}))

let home: string
let db: string
let sent: number
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'berberine-bad-record-'))
  db = join(home, 'storages', 'widgets.db')
  mkdirSync(dirname(db), { recursive: true })
  sent = 0
  vi.stubEnv('BERBERINE_HOME', home)
  vi.stubEnv('DSH_HOME', home)
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

interface Host { widgets: WidgetsService, records: WidgetRecordsService }
interface Count { n: number }

const action = (name: string, kind: 'query' | 'mutation', handler: WidgetAction<unknown>['handler']): WidgetAction<unknown> => ({ name, kind, handler })
const define = (slug: string, initialState: unknown = { n: 0 }): WidgetDef<unknown> => ({
  slug, title: slug, program: 'root = Card([])', initialState, window: { chip: 'n' },
  actions: [
    action('add', 'mutation', (_, w) => w.update((state) => ({ n: (state as Count).n + 1 }))),
    action('get', 'query', (_, w) => w.state),
    action('send', 'mutation', () => { sent += 1; return () => sent }),
  ],
})

async function host<T>(run: (host: Host) => Promise<T>, slugs = ['alpha', 'beta']): Promise<T> {
  const ctx = new Context()
  try {
    await ctx.plugin(Storage)
    await ctx.plugin(StorageSqlite, { path: db, home }).await()
    const domains = new DomainFacility(ctx, { backend: 'sqlite', routes: {} })
    ctx.storage.mount('domain', domains)
    ctx.provide('storageDomain', domains)
    ctx.provide('connection', { fetch: { register: () => () => Promise.resolve() } } as never)
    await ctx.plugin(await import('../src/index.ts'), { requestTtlMs: 60_000 }).await()
    for (const slug of slugs) ctx.widgets.register(define(slug))
    for (const slug of slugs) await ctx.widgetRecords.stateRecord(slug)
    return await run({ widgets: ctx.widgets, records: ctx.widgetRecords })
  } finally {
    await ctx.fiber.dispose()
  }
}

function sql(text: string, ...values: string[]): Record<string, unknown>[] {
  const raw = new DatabaseSync(db)
  try {
    return raw.prepare(text).all(...values) as Record<string, unknown>[]
  } finally {
    raw.close()
  }
}
const put = (table: string, key: string, text: string): unknown => sql(`INSERT OR REPLACE INTO u_widgets_${table} (key, value) VALUES (?, ?)`, key, text)
const aside = (): { table: string, key: string, text: string, bytes?: string, reason: string }[] => sql('SELECT value FROM u_widgets_aside').map((row) => JSON.parse(String(row.value)) as never)
const act = (widgets: WidgetsService, slug: string, name: string, requestId?: string) => widgets.call(slug, name, {}, { caller: 'test', ...(requestId === undefined ? {} : { requestId }) })
const both = (): Promise<unknown> => host(async ({ widgets }) => { await act(widgets, 'alpha', 'add'); await act(widgets, 'beta', 'add') })

it.each([
  ['state', '{"rev":"x","data":{"n":1}}'],
  ['state', '{"rev":4}'],
  ['state', '{"rev":4,"data":'],
  ['program', '{"rev":1}'],
  ['windows', '{"updatedAt":1,"shown":true,"tint":"x"}'],
  ['notes', '{"notes":[{"id":"a","text":"written by a person"}]}'],
  ['memories', '{"notes":[{"id":"a","text":"wanted by the user"}]}'],
  ['requests', '{"hash":"a"}'],
])('a bad row of %s, %s, stops no other widget, and its text stays', async (table, text) => {
  await both()
  put(table, 'alpha', text)
  await host(async ({ widgets }) => {
    expect((await act(widgets, 'beta', 'get')).result).toEqual({ n: 1 })
    const alpha = act(widgets, 'alpha', 'get')
    if (table === 'state') await expect(alpha).rejects.toMatchObject({ code: 'data-held' })
    else expect((await alpha).result).toEqual({ n: 1 })
  })
  expect(aside()).toEqual([expect.objectContaining({ table, key: 'alpha', text })])
})

it('no path of a held widget writes, and each one tells the reason', async () => {
  await both()
  const text = '{"rev":"x","data":{"precious":1}}'
  put('state', 'alpha', text)
  await host(async ({ widgets, records }) => {
    const held = { code: 'data-held', message: expect.stringContaining('its saved data cannot be read') }
    await expect(act(widgets, 'alpha', 'add')).rejects.toMatchObject(held)
    await expect((async () => widgets.update('alpha', () => ({ n: 9 })))()).rejects.toMatchObject(held)
    await expect((async () => widgets.setProgram('alpha', 'root = Y()'))()).rejects.toMatchObject(held)
    expect(() => widgets.get('alpha')).toThrow(expect.objectContaining(held))
    expect(widgets.list()).toEqual([
      expect.objectContaining({ slug: 'alpha', dataHeld: true, failed: expect.stringContaining('rev') }),
      expect.not.objectContaining({ failed: expect.anything() }),
    ])
    expect(await records.stateRecord('alpha')).toBeUndefined()
    expect(records.windowChip('alpha')).toEqual({ title: 'alpha' })
  })
  expect(aside()).toEqual([expect.objectContaining({ text })])
  expect(sql(`SELECT key FROM u_widgets_state WHERE key = 'alpha'`)).toEqual([])
})

it('stays held over a restart, and comes back when the record can be read again', async () => {
  await both()
  put('state', 'alpha', '{"rev":4,"data":')
  for (let start = 0; start < 2; start += 1) {
    await host(async ({ widgets }) => { await expect(act(widgets, 'alpha', 'get')).rejects.toMatchObject({ code: 'data-held' }) })
  }
  const [row] = sql('SELECT key, value FROM u_widgets_aside')
  put('aside', String(row!.key), JSON.stringify({ ...JSON.parse(String(row!.value)) as object, text: '{"rev":4,"data":{"n":4}}' }))
  expect(await host(({ widgets }) => act(widgets, 'alpha', 'get'))).toMatchObject({ result: { n: 4 }, rev: 4 })
  expect(aside()).toEqual([])
})

it('starts fresh after a release, stays fresh over restarts, and keeps the old text', async () => {
  await both()
  const text = '{"rev":4,"data":'
  put('state', 'alpha', text)
  await host(async ({ records }) => {
    expect(await records.heldReason('alpha')).toContain('its saved data cannot be read')
    expect(await records.releaseHeld('alpha')).toBe(true)
    expect(await records.releaseHeld('alpha')).toBe(false)
  })
  for (const n of [1, 2]) expect((await host(({ widgets }) => act(widgets, 'alpha', 'add'))).result).toEqual({ n })
  expect(aside()).toEqual([expect.objectContaining({ table: 'state', key: 'alpha', text, released: expect.any(Number) })])
})

it('a release of a widget that works changes nothing', async () => {
  await both()
  put('aside', 'state:alpha:1', JSON.stringify({ table: 'state', key: 'alpha', text: '{"rev":', reason: 'r', at: 1 }))
  await host(async ({ records }) => { expect(await records.releaseHeld('alpha')).toBe(false) })
  expect(aside()).toEqual([expect.not.objectContaining({ released: expect.anything() })])
})

const hex = (text: string): string => Buffer.from(text).toString('hex')
const putBytes = (key: string, bytes: string): unknown => sql(`INSERT OR REPLACE INTO u_widgets_state (key, value) VALUES (?, CAST(unhex(?) AS TEXT))`, key, bytes)
const storedBytes = (key: string): unknown => sql('SELECT hex(CAST(value AS BLOB)) AS bytes FROM u_widgets_state WHERE key = ?', key)[0]?.bytes

it.each([
  ['a zero byte in the middle', `${hex('{"rev":4,"data":{"n":"before')}0000${hex('after"}}')}`],
  ['a zero byte after a record that is complete', `${hex('{"rev":"x","data":{"n":7}}')}00${hex('after')}`],
  ['bytes that are not UTF-8', `${hex('{"rev":"x","data":{"n":"')}ff80c3${hex('"}}')}`],
])('keeps each byte of a bad record with %s', async (_, bytes) => {
  await both()
  putBytes('alpha', bytes)
  await host(async ({ widgets }) => { await expect(act(widgets, 'alpha', 'get')).rejects.toMatchObject({ code: 'data-held' }) })
  expect(storedBytes('alpha')).toBeUndefined()
  expect(aside().map((record) => Buffer.from(record.bytes ?? '', 'base64').toString('hex'))).toEqual([bytes])
})

it.each([
  ['a zero byte', `${hex('{"rev":4,"data":{"n":7}}')}00${hex('after')}`],
  ['bytes that are not UTF-8', `${hex('{"rev":4,"data":{"n":"')}ff80c3${hex('"}}')}`],
  ['plain text', hex('{"rev":4,"data":{"n":"é 🙂"}}')],
])('a record with %s goes back with the same bytes when a later app can read it', async (_, bytes) => {
  await both()
  putBytes('alpha', bytes)
  const older = vi.spyOn(widgetsDomain.tables.state.valueSchema, 'safeParse').mockReturnValue(z.never().safeParse(1))
  expect(moveBadRowsAside(db).moved).toHaveLength(2)
  older.mockRestore()
  expect(moveBadRowsAside(db).returned).toContainEqual({ table: 'state', key: 'alpha' })
  expect(String(storedBytes('alpha')).toLowerCase()).toBe(bytes)
  expect(aside()).toEqual([])
})

it('moves a bad row whose key has a zero byte, and the next start finds nothing more to move', async () => {
  await both()
  sql(`INSERT INTO u_widgets_state (key, value) VALUES (CAST(unhex('6162006364') AS TEXT), '{'), (CAST(unhex('6162006566') AS TEXT), '[')`)
  expect(moveBadRowsAside(db).moved).toHaveLength(2)
  expect(moveBadRowsAside(db).moved).toEqual([])
  expect(aside().map((record) => record.text).sort()).toEqual(['[', '{'])
})

it('a release keeps each byte of the old record', async () => {
  await both()
  const bytes = `${hex('{"rev":4,"data":')}00${hex('after')}`
  putBytes('alpha', bytes)
  await host(async ({ records }) => { expect(await records.releaseHeld('alpha')).toBe(true) })
  expect(aside()).toEqual([expect.objectContaining({ bytes: Buffer.from(bytes, 'hex').toString('base64'), released: expect.any(Number) })])
})

it('gives back only the newest record of a widget, and never over a live one', async () => {
  await both()
  const kept = (at: number, text: string): unknown => put('aside', `state:alpha:${String(at)}`, JSON.stringify({ table: 'state', key: 'alpha', text, reason: 'r', at }))
  kept(1, '{"rev":1,"data":{"n":100}}')
  expect(await host(({ widgets }) => act(widgets, 'alpha', 'get'))).toMatchObject({ result: { n: 1 } })
  put('state', 'alpha', '{"rev":')
  await host(async ({ widgets }) => { await expect(act(widgets, 'alpha', 'get')).rejects.toMatchObject({ code: 'data-held' }) })
  await host(async ({ widgets }) => { await expect(act(widgets, 'alpha', 'get')).rejects.toMatchObject({ code: 'data-held' }) })
  expect(aside()).toHaveLength(2)
})

it('a bad row of the table aside stops no widget', async () => {
  await both()
  put('aside', 'state:gone:1', '{"table":')
  expect(await host(({ widgets }) => act(widgets, 'alpha', 'get'))).toMatchObject({ result: { n: 1 } })
  expect(aside()).toEqual([expect.objectContaining({ table: 'aside', key: 'state:gone:1', text: '{"table":' })])
})

it('the panel is never held', async () => {
  await host(() => Promise.resolve(), ['main'])
  put('state', 'main', '{"rev":"x"}')
  expect(await host(({ widgets }) => act(widgets, 'main', 'get'), ['main'])).toMatchObject({ result: { n: 0 } })
})

it('touches no row of a database of another version', async () => {
  await both()
  sql(`UPDATE units SET version = 2 WHERE name = 'widgets'`)
  put('state', 'alpha', '{"rev":1,"shape":"new"}')
  expect(moveBadRowsAside(db)).toEqual({ moved: [], returned: [] })
  expect(sql(`SELECT value FROM u_widgets_state WHERE key = 'alpha'`)).toEqual([{ value: '{"rev":1,"shape":"new"}' }])
})

it.each([['undefined', undefined], ['a function', () => 1], ['a symbol', Symbol('x')], ['a toJSON that gives nothing', { toJSON: () => undefined }]])('refuses %s as a new state, and saves nothing', async (_, value) => {
  await both()
  await host(async ({ widgets }) => { await expect(widgets.update('alpha', () => value)).rejects.toThrow('nothing was saved') })
  expect(await host(({ widgets }) => act(widgets, 'alpha', 'get'))).toMatchObject({ result: { n: 1 }, rev: 1 })
})

it('refuses a function as the initial state', async () => {
  await host(({ widgets }) => {
    expect(() => widgets.register(define('gamma', () => ({ n: 0 })))).toThrow('must be a JSON value')
    return Promise.resolve()
  }, [])
})

it('does not run a call again when its result has no JSON form, or when its stored answer cannot be read', async () => {
  await host(({ widgets }) => act(widgets, 'alpha', 'send', 'r1'))
  expect(await host(({ widgets }) => act(widgets, 'alpha', 'send', 'r1'))).toMatchObject({ result: null, replayed: true })
  sql(`UPDATE u_widgets_requests SET value = '{"hash":'`)
  expect(await host(({ widgets }) => act(widgets, 'alpha', 'send', 'r1'))).toMatchObject({ result: null, replayed: true, resultLost: true })
  expect(sent).toBe(1)
})

const wish = (records: WidgetRecordsService, text: string) => records.changeMemories('alpha', { op: 'add', text }, 'claude-1')
const BAD_WISH = '{"notes":[{"id":"a1","text":"wanted by the user"}]}'
const unreadable = { code: 'memories-unreadable', message: expect.stringContaining('the data is kept') }

it('gives no mark for personal memories that can not be read, over restarts, and refuses an edit and a remove', async () => {
  const mark = await host(async ({ records }) => (await wish(records, 'wanted by the user')).memories.mark)
  put('memories', 'alpha', BAD_WISH)
  for (let start = 0; start < 2; start += 1) {
    await host(async ({ records }) => {
      await expect(records.memories('alpha')).rejects.toMatchObject(unreadable)
      await expect(records.changeMemories('alpha', { op: 'edit', id: 'a1', text: 'x' }, 'x')).rejects.toMatchObject(unreadable)
      await expect(records.changeMemories('alpha', { op: 'remove', id: 'a1' }, 'x')).rejects.toMatchObject(unreadable)
      expect((await records.memories('beta')).items).toEqual([])
      expect(await records.notes('alpha')).toEqual([])
    })
  }
  const [row] = sql('SELECT key, value FROM u_widgets_aside')
  put('aside', String(row!.key), JSON.stringify({ ...JSON.parse(String(row!.value)) as object, text: '{"notes":[{"id":"a1","text":"wanted by the user","by":"claude-1","at":1}]}' }))
  expect((await host(({ records }) => records.memories('alpha'))).mark).toBe(mark)
})

it('a new personal memory starts a new list with a valid mark, also after its remove and a restart, and the old text stays', async () => {
  await both()
  put('memories', 'alpha', BAD_WISH)
  const [added, next] = await host(async ({ records }) => [await wish(records, 'a new wish'), await wish(records, 'one more')] as const)
  expect([added.olderLost, next.olderLost]).toEqual([true, undefined])
  expect(added.memories.items.map((item) => item.text)).toEqual(['a new wish'])
  await host(async ({ records }) => {
    expect(await records.memories('alpha')).toEqual(next.memories)
    for (const { id } of next.memories.items) await records.changeMemories('alpha', { op: 'remove', id }, 'x')
  })
  await host(async ({ records }) => { expect((await records.memories('alpha')).items).toEqual([]) })
  expect(aside()).toEqual([expect.objectContaining({ table: 'memories', key: 'alpha', text: BAD_WISH, released: expect.any(Number) })])
})

it('gives the panel the reason and the limits in place of a list, and the new list after an add', async () => {
  await both()
  put('memories', 'alpha', BAD_WISH)
  await host(async ({ records }) => {
    expect(await records.memoryList('alpha')).toEqual({ unreadable: expect.stringContaining('the data is kept'), max: 5, textMax: 200 })
    const { memory } = await wish(records, 'a new wish')
    expect(await records.memoryList('alpha')).toEqual({ items: [memory], max: 5, textMax: 200 })
  })
})

it('a forget of the personal memories starts fresh too, and keeps the old text', async () => {
  await both()
  put('memories', 'alpha', BAD_WISH)
  await host(async ({ records }) => {
    await records.forgetNotes('alpha', 'when')
    expect((await records.memories('alpha')).items).toEqual([])
  })
  expect(aside()).toEqual([expect.objectContaining({ text: BAD_WISH, released: expect.any(Number) })])
})
