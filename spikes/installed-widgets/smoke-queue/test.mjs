// Runs src/index.ts of the widget `smoke-queue` with a fake ctx, a temporary lock folder, and a `ps` that shows only
// the processes of this test. Then runs wait.mjs against a fake MCP adapter. Exit 0 when each check passes.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const ZOD = process.env.SMOKE_QUEUE_ZOD ?? '/Users/rohanmalik/deepWidgets/node_modules/zod/index.js'
const tmp = mkdtempSync(join(tmpdir(), 'smoke-queue-test-'))
const MARK = `sqtest${String(process.pid)}x${String(Date.now())}`
const LOCK = join(tmp, 'lock')
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const procs = new Set()
let failed = 0

writeFileSync(join(tmp, 'ps'), `#!/bin/sh\n/bin/ps "$@" | /usr/bin/grep -- '${MARK}'\nexit 0\n`)
chmodSync(join(tmp, 'ps'), 0o755)

let src = readFileSync(join(here, 'src', 'index.ts'), 'utf8')
const swap = (from, to) => { assert.ok(src.includes(from), `index.ts has ${from}`); src = src.replace(from, to) }
swap(`const LOCK = '/tmp/berberine-smoke.lock'`, `const LOCK = ${JSON.stringify(LOCK)}`)
swap(`const OWNER = '/tmp/berberine-smoke.lock.owner'`, `const OWNER = ${JSON.stringify(join(tmp, 'owner'))}`)
swap(`const PS = '/bin/ps'`, `const PS = ${JSON.stringify(join(tmp, 'ps'))}`)
swap(`from 'zod'`, `from ${JSON.stringify(pathToFileURL(ZOD).href)}`)
swap('let busy = false', 'let busy = false\n  ;(globalThis as Record<string, unknown>).__sqBusy = (): boolean => busy')
assert.ok(!src.includes("'/tmp/berberine-smoke.lock"), 'the copy names no real lock path')
writeFileSync(join(tmp, 'index.ts'), src)
const mod = await import(pathToFileURL(join(tmp, 'index.ts')).href)

/** A process that `ps` shows with the command `argv0 300`. */
async function fake(argv0) {
  const p = spawn('/bin/bash', ['-c', `exec -a '${argv0}' sleep 300`], { stdio: 'ignore' })
  procs.add(p)
  await sleep(300)
  return async () => {
    procs.delete(p)
    if (p.exitCode === null && p.signalCode === null) { const done = new Promise((r) => p.once('exit', r)); p.kill(); await done }
  }
}
const runner = () => fake(`/x/${MARK}/bin/Runner.Worker`)
const smoke = () => fake(`node tools/smoke-desktop.mjs ${MARK}`)

// The stored state of the widget before the tickets: no ticket field.
let state = {
  allowed: true, hold: null, lock: 'free', lockText: 'Free', lockNote: '', note: 'Agents can take the lock.', waiting: [], running: [],
  chip: 'allowed', windows: [{ start: '01:00', end: '08:00' }], noAsk: false, windowText: '', windowOptions: ['01:00–08:00'],
}
let rev = 0
let def
let tickCallback
const disposers = []
const ctx = {
  logger: { debug() {}, info() {}, warn(...args) { console.error('warn', ...args) }, error(...args) { console.error('error', ...args) } },
  timeout: () => () => {},
  interval: (cb) => { tickCallback = cb; return () => {} },
  effect: (execute) => { disposers.push(execute()); return async () => {} },
  widgets: {
    register: (d) => { def = d; return async () => {} },
    update: async (_slug, fn) => { state = fn(state); rev++; return state },
    attention: async () => {},
  },
}

/** Run one action as the runtime does: parse the args, and store the draft when the handler ends with success. */
async function call(name, args = {}) {
  const action = def.actions.find((a) => a.name === name)
  assert.ok(action, `action ${name} exists`)
  const parsed = action.args === undefined ? args : action.args.parse(args)
  let draft = state
  const w = {
    get state() { return draft },
    update: async (fn) => { assert.equal(action.kind, 'mutation', `${name} writes only as a mutation`); draft = fn(draft); return draft },
    signal: new AbortController().signal,
    attention() {},
  }
  const result = await action.handler(parsed, w)
  if (draft !== state) { state = draft; rev++ }
  return result
}
const refused = async (name, args, pattern) => { await assert.rejects(call(name, args), pattern, `${name} ${JSON.stringify(args)} is refused`) }
async function tick() {
  tickCallback()
  while (globalThis.__sqBusy()) await sleep(5)
}
const inode = () => statSync(LOCK).ino
const realNow = Date.now
let skew = 0
Date.now = () => realNow() + skew
const ask = (by, extra = {}) => call('request', { by, mode: 'master', branch: 'rohan/x', sha: 'abc1234', commands: ['node tools/widgets-main.mjs'], minutes: 1, ...extra })

async function check(name, fn) {
  try { await fn(); console.log(`ok   ${name}`) } catch (error) { failed++; console.log(`FAIL ${name}\n     ${error.message.split('\n')[0]}`) }
}

mod.apply(ctx)
await check('only the process itself counts as a release job or a run, not a shell that names one', async () => {
  const ps = (command) => [{ pid: 1, ppid: 1, etime: '0:01', command }]
  assert.ok(mod.releaseJob(ps('/Users/x/actions-runner/bin/Runner.Worker spawnclient 1 2')))
  assert.ok(!mod.releaseJob(ps("/bin/zsh -c grep /x/bin/Runner.Worker log")))
  for (const c of ['node tools/kit-service.mjs', '/opt/homebrew/bin/node tools/canvas.mjs', 'node /x/corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned']) assert.equal(mod.smokeRuns(ps(c)).length, 1, c)
  assert.equal(mod.smokeRuns(ps("/bin/zsh -c node tools/smoke-desktop.mjs")).length, 0)
  for (const c of ['node tools/name-check.mjs', 'node tools/slop-check.mjs', 'node tools/generate.mjs']) assert.equal(mod.smokeRuns(ps(c)).length, 0, c)
})
await check('the gate run (each action that takes {}, then ticks) with custody off makes no lock', async () => {
  for (const a of def.actions) if (a.args === undefined || a.args.safeParse({}).success) await call(a.name, {})
  assert.ok(!def.actions.find((a) => a.name === 'custody').args.safeParse({}).success, 'custody needs its args')
  for (let i = 0; i < 3; i++) await tick()
  assert.ok(!existsSync(LOCK), 'no lock folder')
  assert.deepEqual(state.tickets, [], 'an old state gets the ticket fields')
  assert.equal(state.custody, false)
})
await check('a tick with no change writes nothing', async () => {
  await tick()
  const before = rev
  await tick()
  await tick()
  assert.equal(rev, before)
})
await check('custody on takes the lock folder and records it', async () => {
  await call('custody', { on: true, confirm: true })
  await tick()
  assert.ok(existsSync(LOCK), 'lock folder exists')
  assert.equal(state.hold?.ino, inode())
  assert.equal(state.lock, 'blocked')
})
await check('a plain rmdir of another agent cannot remove the held folder', async () => {
  assert.throws(() => rmdirSync(LOCK), /ENOTEMPTY/)
  assert.ok(existsSync(LOCK))
})
await check('request validates and gives ids, position, and next', async () => {
  await refused('request', { by: 'a', mode: 'master', branch: 'b', sha: 'xyz', commands: ['x'], minutes: 1 })
  await refused('request', { by: 'a', mode: 'master', branch: 'b', sha: 'abc1234', commands: [], minutes: 1 })
  const t1 = await ask('a')
  assert.equal(t1.id, 'T1')
  assert.equal(t1.position, 1)
  assert.equal(t1.masterSeen, '< 1 min ago', 'the gate run called beat')
  assert.match(t1.next, /wait\.mjs ticket T1/)
  assert.equal((await ask('b')).id, 'T2')
  assert.equal((await ask('c', { mode: 'own' })).id, 'T3')
  assert.match(state.chip, /3 queued/)
})
await check('queue orders by priority, then age', async () => {
  await call('prioritize', { id: 'T3', priority: 0 })
  await call('prioritize', { id: 'T2', priority: 1 })
  const q = await call('queue')
  assert.deepEqual(q.queued.map((t) => t.id), ['T3', 'T2', 'T1'])
  assert.deepEqual(q.queued.map((t) => t.position), [1, 2, 3])
  assert.notEqual(q.masterSeen, 'never')
  await refused('prioritize', { id: 'T3', priority: 4 })
})
await check('a blocked widget refuses a grant', async () => {
  await call('block', { confirm: true })
  await refused('grant', { id: 'T3' }, /blocked/)
  await call('allow', { confirm: true })
})
await check('a visible smoke run refuses a grant', async () => {
  const stop = await smoke()
  try { await refused('grant', { id: 'T3' }, /smoke run/) } finally { await stop() }
})
await check('one grant at a time, with the env for the requester', async () => {
  const t = await call('grant', { id: 'T3' })
  assert.equal(t.status, 'granted')
  assert.equal(t.env, 'BERBERINE_SMOKE_LOCK_HELD=1')
  await refused('grant', { id: 'T2' }, /granted/)
  await refused('custody', { on: false, confirm: true }, /granted/)
  assert.equal((await call('ticket', { id: 'T3' })).status, 'granted')
})
await check('a release job does not free the lock of a granted ticket', async () => {
  const stop = await runner()
  try {
    await tick()
    assert.ok(existsSync(LOCK), 'lock kept')
    assert.equal(state.hold?.ino, inode())
  } finally { await stop() }
})
await check('a stop of the widget keeps the lock of a granted ticket', async () => {
  for (const d of disposers) d()
  await sleep(200)
  assert.ok(existsSync(LOCK), 'lock kept')
})
await check('finish keeps the lock folder', async () => {
  const ino = inode()
  await refused('finish', { id: 'T2', verdict: 'pass', report: '' }, /granted/)
  const t = await call('finish', { id: 'T3', verdict: 'pass', report: 'ok' })
  assert.equal(t.status, 'done')
  await tick()
  assert.ok(existsSync(LOCK), 'lock kept')
  assert.equal(inode(), ino)
})
await check('a release job frees an idle lock, and the widget takes it back after', async () => {
  const stop = await runner()
  try {
    await tick()
    assert.ok(!existsSync(LOCK), 'lock freed for the release job')
    await refused('grant', { id: 'T2' }, /does not hold the lock/)
  } finally { await stop() }
  await tick()
  assert.ok(existsSync(LOCK), 'lock taken again')
  assert.equal(state.hold?.ino, inode())
})
await check('a grant expires after minutes + 5 with no smoke run', async () => {
  await call('grant', { id: 'T2' })
  skew = 5.9 * 60_000
  await tick()
  assert.equal((await call('ticket', { id: 'T2' })).status, 'granted', 'not before minutes + 5')
  skew = 7 * 60_000
  const stop = await smoke()
  try {
    await tick()
    assert.equal((await call('ticket', { id: 'T2' })).status, 'granted', 'not while a smoke run shows')
  } finally { await stop() }
  await tick()
  assert.equal((await call('ticket', { id: 'T2' })).status, 'granted', 'not in the gap between two runs')
  skew = 11.9 * 60_000
  await tick()
  assert.equal((await call('ticket', { id: 'T2' })).status, 'granted', 'not before 5 min with no run')
  skew = 12.1 * 60_000
  await tick()
  assert.equal((await call('ticket', { id: 'T2' })).status, 'expired')
  assert.ok(existsSync(LOCK), 'lock kept')
  skew = 0
})
await check('reject and cancel close only open tickets', async () => {
  await call('reject', { id: 'T1', reason: 'not a head.commands check' })
  await refused('cancel', { id: 'T1' }, /rejected/)
  await refused('ticket', { id: 'T99' }, /no ticket/)
})
await check('the widget keeps open tickets and the last 20 closed', async () => {
  const open = await ask('keep')
  for (let i = 0; i < 25; i++) await call('cancel', { id: (await ask(`n${String(i)}`)).id })
  assert.equal(state.tickets.filter((t) => t.status !== 'queued' && t.status !== 'granted').length, 20)
  assert.equal((await call('ticket', { id: open.id })).status, 'queued')
  const view = await call('get')
  assert.equal(view.results.length, 5)
  assert.equal(view.queue[0].id, open.id)
})
await check('a marked folder with no record is adopted, an unmarked one is not', async () => {
  rmSync(LOCK, { recursive: true })
  mkdirSync(LOCK)
  await tick()
  assert.equal(state.hold, null, 'a folder of another run')
  assert.equal(state.lock, 'held')
  writeFileSync(join(LOCK, 'held-by-smoke-queue-do-not-remove'), '')
  await tick()
  assert.equal(state.hold?.ino, inode())
  assert.equal(state.lock, 'blocked')
})
await check('a stop with no grant frees the lock', async () => {
  for (const d of disposers) d()
  await sleep(200)
  assert.ok(!existsSync(LOCK), 'lock freed')
})

// wait.mjs against a fake MCP adapter.
const home = join(tmp, 'home')
mkdirSync(join(home, 'bin'), { recursive: true })
writeFileSync(join(home, 'fake.mjs'), `
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
const dir = ${JSON.stringify(home)}
const scene = readFileSync(dir + '/scene', 'utf8').trim()
let n = 0; try { n = Number(readFileSync(dir + '/spawns', 'utf8')) } catch {}
n++; writeFileSync(dir + '/spawns', String(n))
const out = (id, body, isError = false) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: { isError, structuredContent: body, content: [{ type: 'text', text: JSON.stringify(body) }] } }) + '\\n')
createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line)
  if (m.method === 'initialize') { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18', capabilities: {} } }) + '\\n'); return }
  if (m.method !== 'tools/call') return
  const { name, arguments: a } = m.params
  appendFileSync(dir + '/calls', n + ' ' + name + ' ' + (a.action ?? '') + '\\n')
  if (name === 'widget_list') return out(m.id, { cursor: n + ':0', widgets: [] })
  if (name === 'widget_call' && a.action === 'ticket') return out(m.id, { result: { id: a.args.id, mode: 'own', status: n === 1 ? 'queued' : 'granted' }, rev: 1 })
  if (name === 'widget_call' && a.action === 'queue') return out(m.id, { result: { allowed: true, queued: [], granted: null, masterSeen: 'never' }, rev: 1 })
  if (name === 'widget_call' && a.action === 'beat') return out(m.id, { result: {}, rev: 1 })
  if (name === 'widget_await' && scene === 'ticket' && n === 1) process.exit(1)
  if (name === 'widget_await' && scene === 'ticket') return out(m.id, { status: 'timeout', cursor: n + ':1' })
  if (name === 'widget_await') return out(m.id, { status: 'changed', cursor: n + ':2', changes: [{ kind: 'call', action: 'request', outcome: 'ok' }] })
  out(m.id, { error: { code: 'unknown', message: name } }, true)
})
`)
writeFileSync(join(home, 'bin', 'berberine-mcp'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(home, 'fake.mjs'))}\n`)
chmodSync(join(home, 'bin', 'berberine-mcp'), 0o755)
function runWait(scene, args) {
  writeFileSync(join(home, 'scene'), scene)
  rmSync(join(home, 'spawns'), { force: true })
  rmSync(join(home, 'calls'), { force: true })
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [join(here, 'wait.mjs'), ...args], { env: { ...process.env, BERBERINE_HOME: home, SMOKE_WAIT_GIVE_UP_MS: '20000' }, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    p.stdout.on('data', (d) => { stdout += d })
    p.stderr.on('data', () => {})
    const timer = setTimeout(() => p.kill(), 30_000)
    p.on('exit', (code) => { clearTimeout(timer); resolve({ code, stdout, calls: readFileSync(join(home, 'calls'), 'utf8') }) })
  })
}
await check('wait.mjs ticket survives an adapter restart and ends at granted in mode own', async () => {
  const r = await runWait('ticket', ['ticket', 'T7'])
  assert.equal(r.code, 0)
  assert.equal(JSON.parse(r.stdout).status, 'granted')
  assert.match(r.calls, /^2 widget_call ticket$/m, 'a second adapter answered')
})
await check('wait.mjs master beats and ends at a new request', async () => {
  const r = await runWait('master', ['master'])
  assert.equal(r.code, 0)
  assert.equal(JSON.parse(r.stdout).event, 'changed')
  assert.match(r.calls, /widget_call beat/)
})

for (const p of procs) p.kill()
rmSync(tmp, { recursive: true, force: true })
console.log(failed === 0 ? 'all checks pass' : `${String(failed)} check(s) failed`)
process.exit(failed === 0 ? 0 : 1)
