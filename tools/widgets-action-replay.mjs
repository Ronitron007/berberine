#!/usr/bin/env node
/**
 * Replays of the `action_contract` model paths (spec widget_fv.action, unit widget.action_settle), with the one
 * commit of a mutation call (spec commit_at_end, unit commit.runtime). It boots the CLI host (web profile) on free
 * loopback ports, as tools/widgets-runtime.mjs does, and runs these replays:
 *
 * - `late`: the commit is on a slow disk when the timeout fires. The call waits for the commit and
 *   gives `timeout-after-write` with the rev, not `timeout`. A retry gives that answer again and
 *   does not run the handler.
 * - `natural`: 400 calls that write close to their timeout, with no slow disk. No call that
 *   gives `timeout` writes (rule NoLateWrite). Each `timeout-after-write` call wrote once.
 * - `overlap`: call A commits to a slow disk past its timeout. Call B reads, waits, and writes.
 *   No update is lost (rule OneAtATime).
 * - `crash`: SIGKILL after the commit and before the request record. The retry gives
 *   `replayed: true` and `resultLost: true`, and the state changed once (rule AtMostOnce).
 * - `precommit`: SIGKILL while the handler runs, before the commit. Nothing is stored, and the
 *   retry runs the handler. The state changes once (commit_at_end.request).
 * - `nested`: a handler writes, then a nested ctx.widgets.call of another slug gives
 *   `timeout-after-write`. The outer call gives `handler-error` and stores nothing, and a retry
 *   runs it again.
 * - `hang`: a handler writes, then hangs. The call gives `timeout` and stores nothing. The next
 *   mutation of the slug runs, the later write of the hung handler is refused, and a retry runs
 *   the handler again.
 *
 * - `lateCall`: the commit is on a slow disk when the timeout fires. The change log has the `state` record and then
 *   the `call` record with `outcome: timeout-after-write`, the code that the call gives (turn_delivery.call_record).
 * - `failCall`: the storage write of the commit fails. The change log has no `state` record and one `call` record
 *   with `outcome: handler-error`, the code that the call gives (turn_delivery.call_record).
 *
 * Set WIDGETS_ACTION_REPLAY to a comma list of replay names to run only those.
 * Prints `widgets-action-replay: pass` and exits 0 only when every check passes.
 * Needs `corepack pnpm run build:artifacts` first.
 */
import { spawn } from 'node:child_process'
import { createWriteStream, mkdirSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { pinnedExpression } from './in-host.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const work = await mkdtemp(join(process.env.WIDGETS_RUNTIME_TMP ?? tmpdir(), 'widgets-action-replay-'))
const logPath = join(work, 'host.log')
const results = []
const children = new Set()
/** The port of the operator's app. A replay never binds it. */
const USER_APP_PORT = 47615

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${detail}`}`)
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

function portFree(port) {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
  })
}

// ---- inspector: Loader lookup as in tools/smoke-desktop.mjs ----

function cdpSession(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    const waiting = new Map()
    let next = 0
    socket.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          next += 1
          const id = next
          socket.send(JSON.stringify({ id, method, params }))
          return new Promise((done, fail) => { waiting.set(id, { resolve: done, reject: fail }) })
        },
        close() { socket.close() },
      })
    })
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data))
      const item = waiting.get(message.id)
      if (item === undefined) return
      waiting.delete(message.id)
      if (message.error) item.reject(new Error(message.error.message ?? 'cdp error'))
      else if (message.result?.exceptionDetails) {
        const details = message.result.exceptionDetails
        item.reject(new Error(details.exception?.description ?? details.text ?? 'evaluate failed'))
      } else item.resolve(message.result)
    })
    socket.addEventListener('error', () => {
      for (const item of waiting.values()) item.reject(new Error('debugger connection failed'))
      reject(new Error('debugger connection failed'))
    })
  })
}

async function connectInspector(inspectPort) {
  const targets = await (await fetch(`http://127.0.0.1:${String(inspectPort)}/json/list`)).json()
  if (typeof targets[0]?.webSocketDebuggerUrl !== 'string') throw new Error('the inspector has no target')
  const session = await cdpSession(targets[0].webSocketDebuggerUrl)
  const proto = await session.send('Runtime.evaluate', { expression: 'Function.prototype' })
  const functions = await session.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId })
  const loaderProto = await session.send('Runtime.callFunctionOn', {
    objectId: functions.objects.objectId,
    functionDeclaration: 'function () { const found = this.filter((fn) => fn.name === "Loader" && typeof fn.prototype?.showLog === "function" && typeof fn.prototype?.locate === "function"); if (found.length !== 1) throw new Error("Loader functions " + found.length); return found[0].prototype }',
  })
  const loaders = await session.send('Runtime.queryObjects', { prototypeObjectId: loaderProto.result.objectId })
  await session.send('Runtime.callFunctionOn', {
    objectId: loaders.objects.objectId,
    functionDeclaration: 'function () { if (this.length !== 1) throw new Error("Loader instances " + this.length); globalThis.__widgetsCheck = { loader: this[0] } }',
  })
  return {
    /** Evaluate an async function body in the host; `wc` is the check scratch object. */
    async run(body) {
      const reply = await session.send('Runtime.evaluate', {
        expression: pinnedExpression(`(async (wc) => { ${body} })(globalThis.__widgetsCheck)`),
        awaitPromise: true,
        returnByValue: true,
      })
      return reply.result.value
    },
    close() { session.close() },
  }
}

// ---- host process ----

/** Start a host with its home in `home`. `kill` sends SIGKILL, so nothing drains. */
async function startHost(home) {
  const port = await freePort()
  const inspectPort = await freePort()
  if (port === USER_APP_PORT || inspectPort === USER_APP_PORT) throw new Error(`port ${String(USER_APP_PORT)} belongs to the operator's app`)
  for (const p of [port, inspectPort]) if (!(await portFree(p))) throw new Error(`port ${String(p)} is taken`)
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(logPath, { flags: 'a' })
  const child = spawn(process.execPath, [`--inspect=127.0.0.1:${String(inspectPort)}`, BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.add(child)
  child.once('exit', () => children.delete(child))
  child.stderr.pipe(out)
  const url = await new Promise((resolve, reject) => {
    let text = ''
    const timer = setTimeout(() => reject(new Error('the host did not print its URL in 90 s')), 90_000)
    child.stdout.on('data', (chunk) => {
      out.write(chunk)
      text += chunk
      const match = text.match(/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/)
      if (match) { clearTimeout(timer); resolve(match[1]) }
    })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the host exited with ${String(code)}`)) })
  })
  const login = await fetch(url, { redirect: 'manual' })
  const cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
  if (cookie === '') throw new Error(`the login gave no cookie (${String(login.status)})`)
  const base = `http://127.0.0.1:${String(port)}`
  /** A call that gets no answer in 15 s gives status 0, so a hung call fails a check and does not hang the replay. */
  const post = async (path, body) => {
    try {
      const r = await fetch(base + path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
      return { status: r.status, body: await r.json().catch(() => null) }
    } catch (error) {
      if (error?.name === 'TimeoutError') return { status: 0, body: { error: 'no answer in 15 s' } }
      throw error
    }
  }
  const kill = () => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve()
    child.once('exit', () => resolve())
    child.kill('SIGKILL')
  })
  const inspector = await connectInspector(inspectPort)
  const close = async () => { inspector.close(); await kill() }
  return { post, kill, close, inspector }
}

// ---- the replay widget and the slow disk ----

const WIDGET = `
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  wc.def = {
    slug: 'fv', title: 'FV', program: 'root = Card([])', initialState: { n: 0 }, timeoutMs: 5000,
    actions: [
      { name: 'writeThenWait', kind: 'mutation', timeoutMs: 10000, handler: async (_a, w) => {
        wc.waitRuns = (wc.waitRuns ?? 0) + 1
        await w.update((s) => ({ ...s, n: s.n + 1 })); wc.waiting = true; await pause(3000); return 'done' } },
      { name: 'writeOnce', kind: 'mutation', timeoutMs: 10000, handler: (_a, w) => w.update((s) => ({ ...s, n: s.n + 1 })) },
      { name: 'quickWrite', kind: 'mutation', timeoutMs: 300, handler: async (_a, w) => {
        wc.quickRuns = (wc.quickRuns ?? 0) + 1
        wc.quickStart = Date.now(); await w.update((s) => ({ ...s, n: s.n + 1 })); return 'done' } },
      { name: 'rmw', kind: 'mutation', handler: async (_a, w) => {
        wc.rmwStart = Date.now(); wc.rmwSeen = w.state.n; const seen = w.state.n; await pause(10)
        await w.update((s) => ({ ...s, n: seen + 1 })); return 'done' } },
      { name: 'nearEdge', kind: 'mutation', timeoutMs: 200, handler: async (args, w) => {
        await pause(args.wait); await w.update((s) => ({ ...s, n: s.n + 1 })); return 'done' } },
      { name: 'writeThenHang', kind: 'mutation', timeoutMs: 300, handler: async (_a, w) => {
        wc.hangRuns = (wc.hangRuns ?? 0) + 1
        await w.update((s) => ({ ...s, n: s.n + 1 })); await pause(600)
        try { await w.update((s) => ({ ...s, n: s.n + 100 })); wc.hangLate = 'wrote' } catch (error) { wc.hangLate = error.code ?? String(error) }
        await new Promise(() => {}) } },
      { name: 'nestedAfterWrite', kind: 'mutation', handler: async (_a, w) => {
        await w.update((s) => ({ ...s, n: s.n + 1 }))
        return wc.ctx.widgets.call('fv2', 'slowWrite', {}, { caller: 'nested' }) } },
      { name: 'get', kind: 'query', handler: (_a, w) => w.state },
    ],
  }
  wc.def2 = {
    slug: 'fv2', title: 'FV2', program: 'root = Card([])', initialState: { n: 0 }, timeoutMs: 5000,
    actions: [
      { name: 'bump', kind: 'mutation', handler: (_a, w) => w.update((s) => ({ ...s, n: s.n + 1 })) },
      { name: 'get', kind: 'query', handler: (_a, w) => w.state },
      { name: 'slowWrite', kind: 'mutation', timeoutMs: 200, handler: async (_a, w) => {
        await w.update((s) => ({ ...s, n: s.n + 1 })); return 'done' } },
    ],
  }
  wc.fiber = wc.loader.ctx.plugin({ name: 'fv-check', inject: ['widgets', 'storageDomain'], apply(ctx) { wc.ctx = ctx; ctx.widgets.register(wc.def); ctx.widgets.register(wc.def2) } })
  await wc.fiber
  return wc.ctx.widgets.get('fv')
`

/** Test-only async barrier and failure hook around `KvUnit.putRecord` (`perf_storage.tests`). */
const SLOW_DISK = `
  const unit = wc.ctx.storageDomain.get('widgets').unit
  if (!globalThis.__fvPut) {
    globalThis.__fvPut = unit.putRecord.bind(unit)
    unit.putRecord = async (table, key, value) => {
      if (globalThis.__fvFailTable === table && globalThis.__fvFail > 0) {
        globalThis.__fvFail -= 1
        throw Object.assign(new Error('ENOSPC: the replay fails this putRecord on purpose'), { code: 'ENOSPC' })
      }
      if (globalThis.__fvSlow > 0 && (!globalThis.__fvSlowTable || globalThis.__fvSlowTable === table)) await new Promise((r) => setTimeout(r, globalThis.__fvSlow))
      return globalThis.__fvPut(table, key, value)
    }
  }
  return 'patched'
`

/** Wait until both slugs have their seed records, so no seed write waits on the slow disk. */
async function seeded(host) {
  for (const slug of ['fv', 'fv2']) {
    const r = await host.post(`/api/widgets/${slug}/call`, { action: 'get' })
    if (r.status !== 200) throw new Error(`the seed of ${slug} failed: ${JSON.stringify(r.body)}`)
  }
}

const state = (host) => host.inspector.run(`const s = wc.ctx.widgets.get('fv'); return { rev: s.rev, n: s.data.n }`)

async function waitFor(test, ms = 15_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await test().catch(() => false)) return true
    await sleep(20)
  }
  return false
}

// ---- the replays ----

/** NoLateWrite, slow disk: the write is on disk when the timeout fires. */
async function late() {
  const host = await startHost(join(work, 'late'))
  try {
    await host.inspector.run(WIDGET)
    await seeded(host)
    await host.inspector.run(SLOW_DISK)
    await host.inspector.run(`globalThis.__fvSlowTable = 'state'; globalThis.__fvSlow = 1000`)
    const a = await host.post('/api/widgets/fv/call', { action: 'quickWrite', requestId: 'r2' })
    await sleep(1500)
    const after = await state(host)
    const timedOutAndWrote = a.body?.error?.code === 'timeout' && after.rev > 0
    check('late: a call whose commit is on disk at the timeout gives timeout-after-write with rev 1', !timedOutAndWrote && a.status === 504 && a.body?.error?.code === 'timeout-after-write' && a.body.error.rev === 1 && after.n === 1,
      `answer ${String(a.status)} ${JSON.stringify(a.body)}; state ${JSON.stringify(after)}`)
    await host.inspector.run('globalThis.__fvSlow = 0')
    const runs = await host.inspector.run('return wc.quickRuns')
    const retry = await host.post('/api/widgets/fv/call', { action: 'quickWrite', requestId: 'r2' })
    const again = await state(host)
    const rerun = await host.inspector.run('return wc.quickRuns')
    check('late: the retry gives the recorded answer, does not run the handler, and does not commit again', retry.status === 504 && retry.body?.error?.code === 'timeout-after-write' && retry.body.error.rev === 1 && again.n === 1 && rerun === runs,
      `retry ${JSON.stringify(retry.body)}; state ${JSON.stringify(again)}; handler runs ${String(runs)} -> ${String(rerun)}`)
  } finally {
    await host.close()
  }
}

/** NoLateWrite, no slow disk: many writes close to the timeout. */
async function natural() {
  const host = await startHost(join(work, 'natural'))
  try {
    await host.inspector.run(WIDGET)
    const calls = 400
    let timeouts = 0
    let lateWrites = 0
    let okWrites = 0
    let afterWrite = 0
    let other = 0
    for (let i = 0; i < calls; i += 1) {
      const before = (await state(host)).rev
      const r = await host.post('/api/widgets/fv/call', { action: 'nearEdge', args: { wait: 190 + (i % 12) } })
      // A refused write settles at once. Wait past it before the rev is read.
      await sleep(60)
      const after = (await state(host)).rev
      const code = r.body?.error?.code
      if (code === 'timeout') {
        timeouts += 1
        if (after > before) lateWrites += 1
      } else if (code === 'timeout-after-write' && after === before + 1 && r.body.error.rev === after) afterWrite += 1
      else if (r.status === 200 && after === before + 1) okWrites += 1
      else other += 1
    }
    check(`natural: of ${String(calls)} calls, no call that gives timeout writes`, calls >= 300 && lateWrites === 0 && other === 0,
      `${String(timeouts)} gave timeout, ${String(lateWrites)} of them wrote; ${String(afterWrite)} gave timeout-after-write and wrote once; ${String(okWrites)} gave ok and wrote once; ${String(other)} other`)
  } finally {
    await host.close()
  }
}

/** OneAtATime: B must not run while the write of A is on disk. */
async function overlap() {
  const host = await startHost(join(work, 'overlap'))
  try {
    await host.inspector.run(WIDGET)
    await seeded(host)
    await host.inspector.run(SLOW_DISK)
    await host.inspector.run(`globalThis.__fvSlowTable = 'state'; globalThis.__fvSlow = 1000`)
    const a = host.post('/api/widgets/fv/call', { action: 'quickWrite' })
    await sleep(50)
    const b = host.post('/api/widgets/fv/call', { action: 'rmw' })
    const [ra, rb] = await Promise.all([a, b])
    await host.inspector.run('globalThis.__fvSlow = 0')
    await sleep(1500)
    const s = await state(host)
    const facts = await host.inspector.run('return { rmwSeen: wc.rmwSeen, rmwStartMs: wc.rmwStart - wc.quickStart }')
    check('overlap: no lost update (two writes, n is 2)', s.rev === 2 && s.n === 2 && facts.rmwSeen === 1,
      `A ${String(ra.status)} ${JSON.stringify(ra.body)}; B ${String(rb.status)} ${JSON.stringify(rb.body)}; B read n=${String(facts.rmwSeen)} at +${String(facts.rmwStartMs)} ms; state ${JSON.stringify(s)}`)
  } finally {
    await host.close()
  }
}

/** AtMostOnce: SIGKILL between the commit and the request record. */
async function crash() {
  const home = join(work, 'crash')
  let host = await startHost(home)
  try {
    await host.inspector.run(WIDGET)
    await seeded(host)
    await host.inspector.run(SLOW_DISK)
    // Hold only the `requests` write after the `state` commit lands, so SIGKILL hits between them.
    await host.inspector.run(`globalThis.__fvSlowTable = 'requests'; globalThis.__fvSlow = 5000`)
    const pending = host.post('/api/widgets/fv/call', { action: 'writeOnce', requestId: 'r1' }).catch((error) => ({ error: error.message }))
    const landed = await waitFor(async () => (await state(host)).rev === 1)
    await host.kill()
    await pending
    host.inspector.close()
    check('crash: the commit landed before the SIGKILL, and the request record did not', landed)
  } catch (error) {
    await host.close()
    throw error
  }
  host = await startHost(home)
  try {
    await host.inspector.run(WIDGET)
    const retry = await host.post('/api/widgets/fv/call', { action: 'writeOnce', requestId: 'r1' })
    const after = await state(host)
    check('crash: the retry after the SIGKILL gives replayed: true, resultLost: true, and n is 1', retry.status === 200 && retry.body?.replayed === true && retry.body.resultLost === true && retry.body.result === null && retry.body.rev === 1 && after.n === 1,
      `retry ${String(retry.status)} ${JSON.stringify(retry.body)}; state ${JSON.stringify(after)}`)
    const other = await host.post('/api/widgets/fv/call', { action: 'quickWrite', requestId: 'r1' })
    check('crash: the same requestId on another action gives idempotency-conflict', other.status === 409 && other.body?.error?.code === 'idempotency-conflict', JSON.stringify(other.body))
  } finally {
    await host.close()
  }
}

/** commit_at_end.request: SIGKILL before the commit. Nothing is stored, so the retry runs the handler. */
async function precommit() {
  const home = join(work, 'precommit')
  let host = await startHost(home)
  try {
    await host.inspector.run(WIDGET)
    const pending = host.post('/api/widgets/fv/call', { action: 'writeThenWait', requestId: 'p1' }).catch((error) => ({ error: error.message }))
    // The handler waits 3 s after its w.update, so the kill lands before the commit.
    const waiting = await waitFor(async () => (await host.inspector.run('return wc.waiting === true')) === true)
    const before = await state(host)
    await host.kill()
    await pending
    host.inspector.close()
    check('precommit: the handler staged its write, and nothing was stored before the SIGKILL', waiting && before.rev === 0 && before.n === 0, JSON.stringify(before))
  } catch (error) {
    await host.close()
    throw error
  }
  host = await startHost(home)
  try {
    await host.inspector.run(WIDGET)
    const kept = await state(host)
    const retry = await host.post('/api/widgets/fv/call', { action: 'writeThenWait', requestId: 'p1' })
    const after = await state(host)
    const runs = await host.inspector.run('return wc.waitRuns')
    check('precommit: after the SIGKILL nothing is stored; the retry runs the handler, and the state changes one time', kept.rev === 0 && kept.n === 0 && retry.status === 200 && retry.body?.replayed === undefined && retry.body.rev === 1 && after.n === 1 && runs === 1,
      `kept ${JSON.stringify(kept)}; retry ${String(retry.status)} ${JSON.stringify(retry.body)}; state ${JSON.stringify(after)}; runs ${String(runs)}`)
  } finally {
    await host.close()
  }
}

/** widget_fv.action, commit_at_end.rules: a handler that hangs after its w.update stores nothing and never holds the slot. */
async function hang() {
  const host = await startHost(join(work, 'hang'))
  try {
    await host.inspector.run(WIDGET)
    const hung = await host.post('/api/widgets/fv/call', { action: 'writeThenHang', requestId: 'h1' })
    const stored = await state(host)
    check('hang: the call gives 504 timeout and stores nothing', hung.status === 504 && hung.body?.error?.code === 'timeout' && hung.body.error.rev === undefined && stored.rev === 0 && stored.n === 0,
      `${String(hung.status)} ${JSON.stringify(hung.body)}; state ${JSON.stringify(stored)}`)
    const next = await host.post('/api/widgets/fv/call', { action: 'quickWrite' })
    check('hang: the next mutation of the slug runs and does not get busy', next.status === 200 && next.body?.rev === 1, `${String(next.status)} ${JSON.stringify(next.body)}`)
    await sleep(800)
    const facts = await host.inspector.run('return wc.hangLate')
    const s = await state(host)
    check('hang: the later w.update of the hung handler is refused with timeout and stores nothing', facts === 'timeout' && s.rev === 1 && s.n === 1, `later write ${String(facts)}; state ${JSON.stringify(s)}`)
    const runs = await host.inspector.run('return wc.hangRuns')
    const retry = await host.post('/api/widgets/fv/call', { action: 'writeThenHang', requestId: 'h1' })
    const after = await state(host)
    const rerun = await host.inspector.run('return wc.hangRuns')
    check('hang: the call kept no request record, so the retry runs the handler again, gives timeout, and stores nothing', retry.status === 504 && retry.body?.error?.code === 'timeout' && rerun === runs + 1 && after.rev === 1,
      `${String(retry.status)} ${JSON.stringify(retry.body)}; state ${JSON.stringify(after)}; handler runs ${String(runs)} -> ${String(rerun)}`)
  } finally {
    await host.close()
  }
}

/** widget_fv.action: the code and rev of a nested call do not pass through the outer call. */
async function nested() {
  const host = await startHost(join(work, 'nested'))
  try {
    await host.inspector.run(WIDGET)
    await seeded(host)
    for (let i = 0; i < 3; i += 1) await host.post('/api/widgets/fv2/call', { action: 'bump' })
    // The commit of the nested call waits on the disk past its 200 ms limit, so it gives timeout-after-write.
    await host.inspector.run(SLOW_DISK)
    await host.inspector.run(`globalThis.__fvSlowTable = 'state'; globalThis.__fvSlow = 600`)
    const outer = await host.post('/api/widgets/fv/call', { action: 'nestedAfterWrite', requestId: 'n1' })
    const s = await state(host)
    const other = await host.inspector.run(`return wc.ctx.widgets.get('fv2').rev`)
    check('nested: a nested timeout-after-write gives the outer call handler-error; the outer call stores nothing, and the nested commit stays', outer.status === 500 && outer.body?.error?.code === 'handler-error' && outer.body.error.message.includes('timeout-after-write') && outer.body.error.rev === undefined && s.rev === 0 && other === 4,
      `${String(outer.status)} ${JSON.stringify(outer.body)}; fv ${JSON.stringify(s)}; fv2 rev ${String(other)}`)
    const retry = await host.post('/api/widgets/fv/call', { action: 'nestedAfterWrite', requestId: 'n1' })
    const after = await state(host)
    const otherAfter = await host.inspector.run(`return wc.ctx.widgets.get('fv2').rev`)
    await host.inspector.run('globalThis.__fvSlow = 0')
    check('nested: the outer call kept no request record, so the retry runs again and the outer call stores nothing', retry.status === 500 && retry.body?.error?.code === 'handler-error' && retry.body.error.rev === undefined && after.rev === 0 && otherAfter === 5,
      `${String(retry.status)} ${JSON.stringify(retry.body)}; fv ${JSON.stringify(after)}; fv2 rev ${String(otherAfter)}`)
  } finally {
    await host.close()
  }
}

/** turn_delivery.call_record: one call on the replay widget, with its answer and the records of `fv` that it logged. */
const CALL_RECORDS = (action) => `
  const w = wc.ctx.widgets
  const from = w.cursor()
  const answer = await w.call('fv', ${JSON.stringify(action)}, {}, { caller: 'replay' }).then((o) => ({ ok: true, rev: o.rev }), (error) => ({ ok: false, code: error.code, rev: error.rev }))
  await new Promise((resolve) => setTimeout(resolve, 50))
  return { answer, changes: w.changes(from).changes.filter((c) => c.slug === 'fv').map(({ kind, action, outcome, rev }) => ({ kind, action, outcome, rev })), rev: w.get('fv').rev }
`

/** turn_delivery.call_record, slow disk: the call record of a commit that lands after the timeout. */
async function lateCall() {
  const host = await startHost(join(work, 'lateCall'))
  try {
    await host.inspector.run(WIDGET)
    await seeded(host)
    await host.inspector.run(SLOW_DISK)
    await host.inspector.run(`globalThis.__fvSlowTable = 'state'; globalThis.__fvSlow = 1000`)
    let out
    try {
      out = await host.inspector.run(CALL_RECORDS('quickWrite'))
    } finally {
      await host.inspector.run('globalThis.__fvSlow = 0')
    }
    const [state, call] = out?.changes ?? []
    check('lateCall: a commit on a slow disk at the timeout gives the state record and then the call record with outcome timeout-after-write, the code of the call',
      out?.answer?.code === 'timeout-after-write' && out.changes.length === 2 && state.kind === 'state' && call.kind === 'call' && call.action === 'quickWrite'
        && call.outcome === 'timeout-after-write' && call.rev === state.rev && call.rev === out.answer.rev, JSON.stringify(out))
  } finally {
    await host.close()
  }
}

/** turn_delivery.call_record, failed storage write: the next `state` putRecord throws, as a full disk does. */
async function failCall() {
  const host = await startHost(join(work, 'failCall'))
  try {
    await host.inspector.run(WIDGET); await seeded(host); await host.inspector.run(SLOW_DISK)
    await host.inspector.run(`globalThis.__fvFailTable = 'state'; globalThis.__fvFail = 1`)
    let out
    try { out = await host.inspector.run(CALL_RECORDS('writeOnce')) } finally { await host.inspector.run('globalThis.__fvFail = 0') }
    const after = await state(host)
    check('failCall: a failed storage write of the commit gives no state record and one call record with outcome handler-error, the code of the call',
      out?.answer?.code === 'handler-error' && out.changes.length === 1 && out.changes[0].kind === 'call' && out.changes[0].action === 'writeOnce'
        && out.changes[0].outcome === 'handler-error' && out.changes[0].rev === 0 && after.rev === 0 && after.n === 0, JSON.stringify({ out, after }))
  } finally { await host.close() }
}

/** perf_storage.tests: a real synchronous SQLite statement crossing timeoutMs never gives timeout with a written state. */
async function syncOverrun() {
  const host = await startHost(join(work, 'syncOverrun'))
  try {
    await host.inspector.run(WIDGET); await seeded(host)
    const out = await host.inspector.run(`
      const unit = wc.ctx.storageDomain.get('widgets').unit, db = unit.db
      const probe = (n) => { const t = performance.now(); db.prepare('WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM c WHERE i < ?) SELECT SUM(i) FROM c').get(n); return performance.now() - t }
      let probeSteps = 200000, probeMs = probe(probeSteps)
      while (probeMs < 20 && probeSteps < 5000000) { probeSteps *= 2; probeMs = probe(probeSteps) }
      const steps = Math.min(30000000, Math.max(probeSteps, Math.ceil((450 / probeMs) * probeSteps)))
      db.exec('CREATE TEMP TRIGGER fv_sync_overrun BEFORE UPDATE ON "u_widgets_state" WHEN NEW.key = \\'fv\\' BEGIN SELECT SUM(i) FROM (WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM c WHERE i < ' + steps + ') SELECT i FROM c); END')
      const origPut = unit.putRecord.bind(unit); let stmtMs = 0
      unit.putRecord = (table, key, value) => { const t0 = performance.now(); const r = origPut(table, key, value); if (table === 'state' && key === 'fv') stmtMs = performance.now() - t0; return r }
      try { const res = await (async () => { ${CALL_RECORDS('quickWrite')} })(); return { ...res, stmtMs, steps, probeMs } } finally { unit.putRecord = origPut; db.exec('DROP TRIGGER IF EXISTS fv_sync_overrun') }`)
    const after = await state(host); const [st, call] = out?.changes ?? []
    const okOutcome = (out?.answer?.ok === true && call?.outcome === 'ok') || (out?.answer?.code === 'timeout-after-write' && call?.outcome === 'timeout-after-write')
    check('syncOverrun: a synchronous SQLite write crossing timeoutMs (>300 ms) never returns timeout with a committed state, and call outcome matches answer',
      out?.stmtMs > 300 && okOutcome && st?.kind === 'state' && call?.kind === 'call' && call?.rev === 1 && after.rev === 1 && after.n === 1, JSON.stringify({ out, after }))
  } finally { await host.close() }
}

const REPLAYS = { late, natural, overlap, crash, precommit, nested, hang, lateCall, failCall, syncOverrun }

let exitCode = 1
try {
  const names = (process.env.WIDGETS_ACTION_REPLAY ?? Object.keys(REPLAYS).join(',')).split(',').map((name) => name.trim()).filter((name) => name !== '')
  for (const name of names) if (!(name in REPLAYS)) throw new Error(`no replay ${JSON.stringify(name)}`)
  console.log(`widgets-action-replay: work folder ${work}; replays ${names.join(', ')}`)
  for (const name of names) await REPLAYS[name]()
  const failed = results.filter((r) => !r.ok).length
  if (failed === 0 && results.length > 0) {
    console.log('widgets-action-replay: pass')
    exitCode = 0
  } else {
    console.log(`widgets-action-replay: fail: ${String(failed)} of ${String(results.length)} checks failed (host log ${logPath})`)
  }
} catch (error) {
  console.log(`widgets-action-replay: fail: ${error instanceof Error ? error.stack : String(error)} (host log ${logPath})`)
} finally {
  for (const child of children) child.kill('SIGKILL')
}
process.exit(exitCode)
