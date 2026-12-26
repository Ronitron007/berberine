#!/usr/bin/env node
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Host, ROOT, checks, short } from '../.agents/skills/widget-state-models/widget_install/replay/lib.mjs'

const SERVER = join(ROOT, 'berberine/usage-server')
const SECRET = 'Zanzibar'
const { getPlatformProxy } = await import(pathToFileURL(createRequire(join(SERVER, 'package.json')).resolve('wrangler')).href)
const { default: worker } = await import(pathToFileURL(join(SERVER, 'src/worker.ts')).href)

const platform = await getPlatformProxy({ configPath: join(SERVER, 'wrangler.jsonc'), persist: false })
const { DB } = platform.env
for (const name of readdirSync(join(SERVER, 'migrations')).sort()) {
  for (const statement of readFileSync(join(SERVER, 'migrations', name), 'utf8').split(';').filter((text) => text.trim() !== '')) await DB.prepare(statement).run()
}
const refused = []
const server = createServer(async (request, answer) => {
  const chunks = await Array.fromAsync(request)
  const { status } = await worker.fetch(new Request(`http://127.0.0.1${request.url}`, { method: request.method, ...(chunks.length > 0 && { body: Buffer.concat(chunks) }) }), { DB, LIMITER: { limit: async () => ({ success: true }) } })
  if (status !== 204) refused.push({ method: request.method, url: request.url, status })
  answer.writeHead(status).end()
})
await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve) })

const work = mkdtempSync(join(process.env.WIDGETS_USAGE_TMP ?? tmpdir(), 'widgets-usage-'))
const host = new Host(work)
const { check, done } = checks('widgets-usage')
const stateFile = join(host.home, 'berberine', 'usage.json')
const env = { BERBERINE_USAGE_SERVER: `http://127.0.0.1:${server.address().port}`, BERBERINE_TEST_FIRST_SEND_MS: '1500' }
const state = () => JSON.parse(readFileSync(stateFile, 'utf8'))
const rows = async () => (await DB.prepare('SELECT install, line FROM lines').all()).results.map(({ install, line }) => ({ install, ...JSON.parse(line) }))
  .sort((one, other) => one.time.localeCompare(other.time))
const panel = (action, args = {}) => fetch(`${host.base}/api/widgets/main/call`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: host.cookie }, body: JSON.stringify({ action, args }) }).then((answer) => answer.json())
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
async function until(read, isRight) {
  for (const end = Date.now() + 15_000; ; await wait(100)) {
    const value = await read()
    if (isRight(value) || Date.now() > end) return value
  }
}
const noticedBefore = (minutes) => { writeFileSync(stateFile, JSON.stringify({ ...state(), noticedAt: Date.now() - minutes * 60_000 })) }

try {
  await host.start()
  check('a CLI host with no server sends nothing and needs no notice', short((await panel('usage')).result) === short({ isAvailable: false, on: false, needsNotice: false, isDeleting: false }))
  await host.stop()

  await host.start(env)
  await host.call('widget_call', { slug: 'sample', action: 'add', args: { by: 2 }, requestId: 'before' })
  const fresh = await panel('usage')
  check('a new home is on and needs the notice', fresh.result?.on === true && fresh.result.needsNotice === true, short(fresh))
  await wait(2_500)
  check('nothing goes before the notice', (await rows()).length === 0)
  const shown = await panel('usageNotice', { did: 'shown' })
  check('the notice is stored', shown.result?.ok === true && typeof state().noticedAt === 'number', short(shown))
  await host.call('widget_call', { slug: 'sample', action: 'add', args: { by: 41 }, requestId: 'after' })
  await host.call('widget_describe', { slug: 'sample' })
  await host.call('widget_call', { slug: SECRET, action: SECRET, args: { text: SECRET } })
  await host.call('widget_list')
  await wait(2_500)
  check('nothing goes in the first 10 minutes', (await rows()).length === 0)
  await host.stop()

  noticedBefore(11)
  const failure = { time: new Date().toISOString(), version: '1.2.3', packaged: true, place: 'host', failure: 'error', cause: 'TypeError', widget: SECRET.toLowerCase(), after: 'restart' }
  writeFileSync(join(host.home, 'berberine', 'failures.jsonl'), `${JSON.stringify(failure)}\n`)
  await host.start(env)
  const sent = await until(rows, (all) => all.some(({ event }) => event === 'failed'))
  const tools = sent.filter(({ kind }) => kind === 'call').map(({ tool, type, result, agent }) => [tool, type ?? null, result, agent])
  check('the calls after the notice go, with the type and with no action', short(tools) === short([['widget_call', 'mutate', 'ok', 'other'], ['widget_describe', null, 'ok', 'other'], ['widget_call', null, 'unknown-widget', 'other'], ['widget_list', null, 'ok', 'other']]), short(tools))
  check('a failure of the app goes, with its cause and a code of the widget', sent.filter(({ event, cause, widget, by }) => event === 'failed' && cause === 'TypeError' && /^w-[0-9a-f]{16}$/u.test(widget) && by === 'app').length === 1, short(sent.at(-1)))
  const text = JSON.stringify(sent)
  check('no line has an input, a custom agent, or a folder', ![SECRET, SECRET.toLowerCase(), 'FV Replay', work, '"action"'].some((word) => text.includes(word)))
  const last = await panel('usageSent')
  check('Show what was sent gives the batch of the server', short(JSON.parse(last.result?.last?.text ?? '{}').lines?.map(({ id }) => id).sort()) === short(sent.map(({ id }) => id).sort()), short(last))

  const [{ install }] = sent
  const off = await panel('setUsage', { on: false })
  check('the switch turns the sending off', off.result?.on === false, short(off))
  check('off deletes each row on the server', (await until(rows, (all) => all.length === 0)).length === 0)
  check('off deletes the install ID on the computer', (await until(() => readFileSync(stateFile, 'utf8'), (now) => !now.includes(install))).includes(install) === false)
  await host.call('widget_list')
  await host.stop()
  await host.start(env)
  await wait(2_500)
  check('nothing goes after a restart while it is off', (await rows()).length === 0)
  check('the server refused no batch', refused.length === 0, short(refused))
} finally {
  await host.stop()
  server.close()
  await platform.dispose()
}
done(work)
