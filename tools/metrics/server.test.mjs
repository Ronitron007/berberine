import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { BUILT_IN_WIDGETS } from './built-in.mjs'
import { installsReport } from './installs.mjs'
import { readAllRows, readKey, readOtherRows, serverQuery } from './server.mjs'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const START = Date.parse('2027-01-04T10:00:00Z')
const MIGRATIONS = new URL('../../berberine/usage-server/migrations/', import.meta.url)
const SEEDS = new URL('../../berberine/mcp/widget/seed/', import.meta.url)
const KEY = 'the-key-of-the-operator'

async function fakeServer(t) {
  const root = await mkdtemp(join(tmpdir(), 'berberine-server-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const table = new DatabaseSync(':memory:')
  for (const name of readdirSync(MIGRATIONS).sort()) table.exec(readFileSync(new URL(name, MIGRATIONS), 'utf8'))
  const asked = { rows: 0 }
  const query = async (sql, params = []) => {
    const rows = table.prepare(sql).all(...params)
    if (sql.includes('line FROM')) asked.rows += rows.length
    return rows
  }
  const add = (install, id, received = START) => table.prepare('INSERT INTO lines (install, id, received, line) VALUES (?, ?, ?, ?)').run(install, id, received, JSON.stringify({ id }))
  const file = join(root, 'metrics', 'server.db')
  const read = async (options = {}) => {
    asked.rows = 0
    const rows = await readOtherRows({ query, file, own: 'mine', now: START + DAY, ...options })
    return rows.map(({ install, id }) => `${install} ${id}`).sort()
  }
  return { table, query, asked, add, read, file }
}

test('the first read takes all rows of other people, and the next one only the new rows', async (t) => {
  const { add, read, asked } = await fakeServer(t)
  for (let at = 0; at < 5_001; at += 1) add('one', `a${String(at).padStart(5, '0')}`)
  add('mine', 'x')
  assert.equal((await read()).length, 5_001)
  add('two', 'b', START + 60 * MINUTE)
  assert.equal((await read()).length, 5_002)
  await read()
  assert.equal(asked.rows, 1)
})

test('a row that the server stored late, with an earlier time, still comes', async (t) => {
  const { add, read } = await fakeServer(t)
  add('one', 'a', START)
  await read()
  add('one', 'late', START - MINUTE)
  assert.deepEqual(await read(), ['one a', 'one late'])
})

test('an install that the server deleted leaves the copy, and a row older than 400 days too', async (t) => {
  const { table, add, read } = await fakeServer(t)
  add('gone', 'a')
  add('one', 'old', START - 399 * DAY)
  add('one', 'b')
  assert.equal((await read()).length, 3)
  table.exec("DELETE FROM lines WHERE install = 'gone'")
  assert.deepEqual(await read({ now: START + 2 * DAY }), ['one b'])
  table.exec('DELETE FROM lines')
  assert.deepEqual(await read(), [])
})

test('a read that fails in the middle keeps the copy, and only the user can read its file', async (t) => {
  const { add, read, query, file } = await fakeServer(t)
  add('one', 'a')
  await read()
  await assert.rejects(read({ query: async () => { throw new Error('away') } }), /away/u)
  assert.deepEqual(await read({ query }), ['one a'])
  assert.equal(statSync(file).mode & 0o777, 0o600)
})

test('with the own install, each row comes', async (t) => {
  const { add, query } = await fakeServer(t)
  add('mine', 'x')
  add('one', 'a')
  assert.equal((await readAllRows(query)).length, 2)
})

test('each failure of the server has its code, and no message has the key', async () => {
  const codeOf = async (answer) => {
    const error = await serverQuery(KEY, answer)('SELECT 1').catch((reason) => reason)
    assert.doesNotMatch(error.message, new RegExp(KEY, 'u'))
    return error.code
  }
  assert.equal(await codeOf(async () => new Response('{}', { status: 401 })), 'bad-key')
  assert.equal(await codeOf(async () => new Response('{}', { status: 403 })), 'bad-key')
  assert.equal(await codeOf(async () => new Response('', { status: 503 })), 'server')
  assert.equal(await codeOf(async () => { throw new TypeError(KEY) }), 'offline')
  assert.equal(await codeOf(async () => new Response('{"result":')), 'offline')
  const sent = await serverQuery(KEY, async (_url, { headers }) => Response.json({ result: [{ results: [headers.authorization] }] }))('SELECT 1')
  assert.deepEqual(sent, [`Bearer ${KEY}`])
})

test('a keychain with no key gives no-key, and the key has no line end', async () => {
  await assert.rejects(readKey(async () => { throw Object.assign(new Error(KEY), { code: 44 }) }), { code: 'no-key' })
  await assert.rejects(readKey(async () => { throw Object.assign(new Error(KEY), { code: 1 }) }), { code: 'keychain', message: 'the keychain did not give the key' })
  assert.equal(await readKey(async () => ({ stdout: `${KEY}\n` })), KEY)
})

test('the built-in widgets are the ones that the app ships', () => {
  assert.deepEqual([...BUILT_IN_WIDGETS].sort(), ['main', 'sample', ...readdirSync(SEEDS)].sort())
})

test('people counts today, the last 7 days, and who came back', () => {
  const now = new Date(2027, 0, 20, 12).getTime()
  const used = (install, back, by = 'user', event = 'used') => ({ install, line: JSON.stringify({ kind: 'event', event, by, widget: 'canvas', version: '1', time: new Date(now - back * DAY).toISOString() }) })
  const rows = [used('daily', 0), used('daily', 1), used('daily', 8), used('left', 9), used('new', 6), used('open', 0, 'app', 'shown')]
  const { people, each } = installsReport({ rows, now, builtIn: BUILT_IN_WIDGETS })
  const { days, ...counts } = people
  assert.deepEqual(counts, { total: 4, today: 1, week: 2, before: 2, back: 1 })
  assert.deepEqual(days.map(({ inUse }) => inUse), [0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 1, 1])
  assert.deepEqual(each.map(({ install, minutes, lastUse }) => [install, minutes, lastUse === null]).sort(), [['daily', 3, false], ['left', 1, false], ['new', 1, false], ['open', 0, true]])
  assert.deepEqual(installsReport({ rows: [], now, builtIn: BUILT_IN_WIDGETS }).people.total, 0)
})
