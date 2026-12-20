#!/usr/bin/env node
/**
 * Host check of the widget runtime (unit widget.runtime_core).
 * It boots the CLI host (web profile) on free loopback ports, checks each line of
 * widget_mvp.runtime.contract and widget_mvp.runtime.routes, restarts the host once,
 * and checks that a replayed requestId runs once.
 * Prints `widgets-runtime: pass` and exits 0 only when every check passes.
 * Needs `corepack pnpm run build:artifacts` first.
 * In-host calls (register, setProgram, update, the conflict) go over the host inspector,
 * with the Loader lookup of tools/smoke-desktop.mjs.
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
import { subscriptions } from './widget-subscriptions-check.mjs'
const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const work = await mkdtemp(join(process.env.WIDGETS_RUNTIME_TMP ?? tmpdir(), 'widgets-runtime-'))
const home = join(work, 'home')
const logPath = join(work, 'host.log')
const results = []
const children = new Set()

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

// ---- host process ----

async function startHost(port, inspectPort) {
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
  const api = (path, init = {}) => fetch(base + path, { ...init, headers: { cookie, ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...init.headers } })
  const getJson = async (path) => { const r = await api(path); return { status: r.status, body: await r.json().catch(() => null) } }
  const post = async (path, body) => {
    const r = await api(path, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })
    return { status: r.status, body: await r.json().catch(() => null) }
  }
  const stop = () => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve()
    child.once('exit', () => resolve())
    child.kill('SIGTERM')
    setTimeout(() => child.kill('SIGKILL'), 10_000).unref()
  })
  const inspector = await connectInspector(inspectPort)
  return { base, cookie, api, getJson, post, stop, inspector }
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

// ---- server-sent events ----

function openStream(host, path) {
  const frames = []
  const waiters = []
  const controller = new AbortController()
  const done = (async () => {
    const response = await fetch(host.base + path, { headers: { cookie: host.cookie }, signal: controller.signal })
    if (!response.ok) throw new Error(`${path}: ${String(response.status)}`)
    const decoder = new TextDecoder()
    let buffer = ''
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true })
      let index
      while ((index = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, index)
        buffer = buffer.slice(index + 2)
        for (const line of block.split('\n')) {
          if (!line.startsWith('data: ')) continue
          const frame = JSON.parse(line.slice(6))
          frames.push(frame)
          for (const waiter of [...waiters]) if (waiter.test(frame)) { waiters.splice(waiters.indexOf(waiter), 1); waiter.resolve(frame) }
        }
      }
    }
    return 'ended'
  })().catch((error) => (error.name === 'AbortError' ? 'aborted' : `error: ${error.message}`))
  return {
    frames,
    done,
    close: () => controller.abort(),
    next(test, ms = 5_000) {
      const found = frames.find(test)
      if (found) return Promise.resolve(found)
      return new Promise((resolve) => {
        const waiter = { test, resolve }
        waiters.push(waiter)
        setTimeout(() => { const i = waiters.indexOf(waiter); if (i !== -1) { waiters.splice(i, 1); resolve(null) } }, ms)
      })
    },
  }
}

async function waitFor(test, ms = 10_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await test().catch(() => false)) return true
    await sleep(100)
  }
  return false
}

// ---- the checks ----

/** The in-host check widget: actions that probe the queue, the timeout, and the errors. */
const CHECK_WIDGET = `
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  wc.def = {
    slug: 'check', title: 'Check', program: 'root = Card([])', initialState: { n: 0 }, timeoutMs: 2000,
    actions: [
      { name: 'add', kind: 'mutation', handler: async (_args, w) => { const seen = w.state.n; await pause(10); return w.update((s) => ({ ...s, n: seen + 1 })) } },
      { name: 'late', kind: 'mutation', timeoutMs: 300, handler: async (_args, w) => {
        await pause(600)
        wc.lateAborted = w.signal.aborted
        try { await w.update((s) => ({ ...s, n: s.n + 1000 })); wc.late = 'wrote' } catch (error) { wc.late = error.code ?? String(error) }
      } },
      { name: 'leak', kind: 'mutation', timeoutMs: 300, handler: async () => {
        await pause(600)
        try { await wc.ctx.widgets.update('check', (s) => ({ ...s, n: s.n + 1000 })); wc.leak = 'wrote' } catch (error) { wc.leak = error.code ?? String(error) }
      } },
      { name: 'boom', kind: 'mutation', handler: () => { throw new Error('boom on purpose') } },
      { name: 'slow', kind: 'mutation', handler: async (_args, w) => { await pause(800); return w.update((s) => ({ ...s, slow: true })) } },
      { name: 'quick', kind: 'mutation', timeoutMs: 200, handler: (_args, w) => w.update((s) => ({ ...s, quick: true })) },
      { name: 'get', kind: 'query', handler: (_args, w) => w.state },
    ],
  }
  wc.fiber = wc.loader.ctx.plugin({ name: 'widgets-check', inject: ['widgets'], apply(ctx) { wc.ctx = ctx; ctx.widgets.register(wc.def) } })
  await wc.fiber
  return wc.ctx.widgets.list().map((w) => w.slug)
`

async function firstHost(host) {
  const list = await host.getJson('/api/widgets')
  const sample = list.body?.widgets?.find((w) => w.slug === 'sample')
  check('GET /api/widgets lists sample with { slug, title, rev, programRev }', list.status === 200 && sample !== undefined && ['slug', 'title', 'rev', 'programRev'].every((k) => k in sample), JSON.stringify(list.body))

  const program = await host.getJson('/api/widgets/sample/program')
  check('GET program gives { rev, text }', program.status === 200 && program.body.rev === 1 && program.body.text.includes('Mutation("add"'), `rev=${String(program.body?.rev)}`)

  const events = openStream(host, '/api/widgets/events')
  const eventsHello = await events.next((f) => f.type === 'hello')
  check('events stream: first frame hello with slugs', events.frames[0]?.type === 'hello' && eventsHello?.slugs?.includes('sample'), JSON.stringify(eventsHello))

  const stream = openStream(host, '/api/widgets/sample/stream')
  const hello = await stream.next((f) => f.type === 'hello')
  check('slug stream: first frame hello { rev, programRev }', stream.frames[0]?.type === 'hello' && hello.rev === 0 && hello.programRev === 1, JSON.stringify(hello))

  // 10 parallel add calls give +10.
  const adds = await Promise.all(Array.from({ length: 10 }, () => host.post('/api/widgets/sample/call', { action: 'add', args: { by: 1 } })))
  const got = await host.post('/api/widgets/sample/call', { action: 'get' })
  check('sample: 10 parallel add calls give +10', adds.every((a) => a.status === 200 && a.body.ok) && got.body.result.count === 10 && got.body.rev === 10, `count=${String(got.body?.result?.count)} rev=${String(got.body?.rev)}`)
  const data = await stream.next((f) => f.type === 'data' && f.rev === 10)
  check('slug stream: data { rev }', data !== null, JSON.stringify(stream.frames.filter((f) => f.type === 'data').at(-1)))

  const slugs = await host.inspector.run(CHECK_WIDGET)
  const described = await host.inspector.run(`
    const unknown = (() => { try { wc.ctx.widgets.describe('ghost'); return null } catch (error) { return error.code } })()
    return { sample: wc.ctx.widgets.describe('sample'), unknown }`)
  const getAction = described?.sample?.actions?.find((a) => a.name === 'get')
  const addAction = described?.sample?.actions?.find((a) => a.name === 'add')
  check('describe: sample lists get (query, args null) and add (mutation, args with by: number); unknown slug gives unknown-widget',
    described?.sample?.slug === 'sample' && typeof described.sample.rev === 'number' && typeof described.sample.programRev === 'number'
      && getAction?.kind === 'query' && getAction.args === null && getAction.timeoutMs === 5000
      && addAction?.kind === 'mutation' && addAction.args?.properties?.by?.type === 'number' && described.unknown === 'unknown-widget',
    JSON.stringify(described))
  check('register from a plugin fiber', Array.isArray(slugs) && slugs.includes('check'), JSON.stringify(slugs))
  const added = await events.next((f) => f.type === 'added' && f.slug === 'check')
  check('events stream: added', added !== null)
  const checkStream = openStream(host, '/api/widgets/check/stream')
  await checkStream.next((f) => f.type === 'hello')

  // The queue: read-wait-write handlers lose updates without it.
  await Promise.all(Array.from({ length: 10 }, () => host.post('/api/widgets/check/call', { action: 'add' })))
  const n = (await host.post('/api/widgets/check/call', { action: 'get' })).body.result.n
  check('queue: 10 parallel read-wait-write add calls give +10', n === 10, `n=${String(n)}`)

  // The timeout: 504, w.signal aborted, and the later write refused.
  const late = await host.post('/api/widgets/check/call', { action: 'late' })
  await sleep(700)
  const afterLate = (await host.post('/api/widgets/check/call', { action: 'get' })).body.result.n
  const lateFacts = await host.inspector.run('return { late: wc.late, aborted: wc.lateAborted }')
  check('timeout: 504 timeout', late.status === 504 && late.body.error?.code === 'timeout', JSON.stringify(late.body))
  check('timeout: w.signal aborted and the later write is refused', lateFacts.aborted === true && lateFacts.late === 'timeout' && afterLate === 10, `late=${String(lateFacts.late)} aborted=${String(lateFacts.aborted)} n=${String(afterLate)}`)

  // The timeout also refuses a later ctx.widgets.update of that call (not only w.update).
  const leak = await host.post('/api/widgets/check/call', { action: 'leak' })
  await sleep(700)
  const afterLeak = (await host.post('/api/widgets/check/call', { action: 'get' })).body.result.n
  const leakFact = await host.inspector.run('return wc.leak')
  check('timeout: a later ctx.widgets.update of the call is refused', leak.status === 504 && leakFact === 'timeout' && afterLeak === 10, `status=${String(leak.status)} leak=${String(leakFact)} n=${String(afterLeak)}`)

  // busy: a job that waits longer than its timeout fails and does not run.
  const slow = host.post('/api/widgets/check/call', { action: 'slow' })
  await sleep(50)
  const quick = await host.post('/api/widgets/check/call', { action: 'quick' })
  await slow
  const afterBusy = (await host.post('/api/widgets/check/call', { action: 'get' })).body.result
  check('busy: 503 busy and the job did not run', quick.status === 503 && quick.body.error?.code === 'busy' && afterBusy.slow === true && afterBusy.quick === undefined, `${String(quick.status)} ${JSON.stringify(afterBusy)}`)

  // Error codes and their statuses.
  const boom = await host.post('/api/widgets/check/call', { action: 'boom' })
  check('handler-error 500', boom.status === 500 && boom.body.error?.code === 'handler-error', JSON.stringify(boom.body))
  const unknownAction = await host.post('/api/widgets/sample/call', { action: 'nope' })
  check('unknown-action 404', unknownAction.status === 404 && unknownAction.body.error?.code === 'unknown-action')
  const invalid = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 'x' } })
  check('invalid-args 422', invalid.status === 422 && invalid.body.error?.code === 'invalid-args')
  const badJson = await host.post('/api/widgets/sample/call', '{not json')
  const noAction = await host.post('/api/widgets/sample/call', { args: {} })
  check('bad-request 400', badJson.status === 400 && badJson.body.error?.code === 'bad-request' && noAction.status === 400 && noAction.body.error?.code === 'bad-request')
  const ghostRoute = await host.post('/api/widgets/ghost/call', { action: 'get' })
  const ghost = await host.inspector.run(`try { await wc.ctx.widgets.call('ghost', 'get', {}, { caller: 'check' }); return null } catch (error) { return { code: error.code, status: error.status } }`)
  check('unknown-widget 404', ghostRoute.status === 404 && ghost?.code === 'unknown-widget' && ghost.status === 404, JSON.stringify(ghost))
  const first = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 1 }, requestId: 'k1' })
  const reused = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 2 }, requestId: 'k1' })
  const repeat = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 1 }, requestId: 'k1' })
  check('idempotency-conflict 409', first.status === 200 && reused.status === 409 && reused.body.error?.code === 'idempotency-conflict', JSON.stringify(reused.body))
  check('a replayed requestId in one host gives replayed and runs once', repeat.body.replayed === true && repeat.body.rev === first.body.rev, JSON.stringify(repeat.body))
  const parallel = await host.inspector.run(`
    const before = wc.ctx.widgets.get('check').data.n
    const outs = await Promise.all([1, 2, 3].map(() => wc.ctx.widgets.call('check', 'add', {}, { caller: 'check', requestId: 'same' })))
    return { before, after: wc.ctx.widgets.get('check').data.n, revs: outs.map((o) => o.rev), replayed: outs.filter((o) => o.replayed === true).length }`)
  check('3 parallel calls with one requestId run once; two are replayed', parallel.after === parallel.before + 1 && parallel.replayed === 2 && new Set(parallel.revs).size === 1, JSON.stringify(parallel))
  const conflict = await host.inspector.run(`try { wc.ctx.widgets.register(wc.def); return null } catch (error) { return { code: error.code, status: error.status } }`)
  check('conflict 409 on a second live register', conflict?.code === 'conflict' && conflict.status === 409, JSON.stringify(conflict))

  // update() and setProgram() from a plugin, the change feed, and the program frame.
  const cursor = await host.inspector.run(`return wc.ctx.widgets.cursor()`)
  const updated = await host.inspector.run(`return wc.ctx.widgets.update('sample', (s) => ({ count: s.count + 100 }), { by: 'check-timer' })`)
  const changes = await host.inspector.run(`return wc.ctx.widgets.changes(${JSON.stringify(cursor)})`)
  check('update() writes through the queue and the change feed names the writer', updated?.count === 111 && changes.changes.some((c) => c.slug === 'sample' && c.kind === 'state' && c.by === 'check-timer'), JSON.stringify(changes.changes))
  const before = stream.frames.length
  const setProgram = await host.inspector.run(`return wc.ctx.widgets.setProgram('sample', 'root = Card([])', { by: 'check' })`)
  const programFrame = await stream.next((f) => f.type === 'program' && stream.frames.indexOf(f) >= before)
  const programAfter = await host.getJson('/api/widgets/sample/program')
  check('slug stream: program { rev }', setProgram?.rev === 2 && programFrame?.rev === 2 && programAfter.body.text === 'root = Card([])', JSON.stringify(programFrame))

  // removed: the owner fiber ends.
  await host.inspector.run('await wc.fiber.dispose()')
  const removed = await checkStream.next((f) => f.type === 'removed')
  const ended = await Promise.race([checkStream.done, sleep(2_000).then(() => 'still open')])
  const removedEvent = await events.next((f) => f.type === 'removed' && f.slug === 'check')
  const goneRoute = await host.post('/api/widgets/check/call', { action: 'get' })
  check('slug stream: removed, then the stream ends and the routes go', removed !== null && ended === 'ended' && goneRoute.status === 404, `stream=${ended} route=${String(goneRoute.status)}`)
  check('events stream: removed', removedEvent !== null)

  // The sample timer: tickMs > 0 adds 1 at that interval.
  const tickStart = (await host.post('/api/widgets/sample/call', { action: 'get' })).body.result.count
  await host.inspector.run(`const entry = [...wc.loader.entries()].find((e) => e.options.id === 'berberine-widget-sample'); await entry.fiber.update({ tickMs: 100 }, true)`)
  await sleep(700)
  const ticked = (await host.post('/api/widgets/sample/call', { action: 'get' })).body.result.count
  check('sample timer: tickMs 100 adds 1 at that interval', ticked - tickStart >= 3, `count ${String(tickStart)} -> ${String(ticked)}`)
  await host.inspector.run(`const entry = [...wc.loader.entries()].find((e) => e.options.id === 'berberine-widget-sample'); await entry.fiber.update({ tickMs: 0 }, true)`)

  // Drain: a call that runs when the runtime row restarts ends with its write, before the domain closes.
  // The same restart sets requestTtlMs 300 for the TTL check below.
  const drain = await host.inspector.run(`
    wc.fiber = wc.loader.ctx.plugin({ name: 'widgets-check-drain', inject: ['widgets'], apply(ctx) { wc.ctx = ctx; ctx.widgets.register(wc.def) } })
    await wc.fiber
    const service = wc.ctx.widgets
    const before = service.get('check').rev
    const running = service.call('check', 'slow', {}, { caller: 'check' }).then((o) => ({ ok: true, rev: o.rev }), (error) => ({ ok: false, code: error.code, message: String(error.message) }))
    await new Promise((resolve) => setTimeout(resolve, 100))
    const entry = [...wc.loader.entries()].find((e) => e.options.id === 'berberine-widgets')
    await entry.fiber.update({ requestTtlMs: 300 }, true)
    return { before, outcome: await running }`)
  check('drain: a running call ends with its write when the runtime stops', drain?.outcome?.ok === true && drain.outcome.rev === drain.before + 1, JSON.stringify(drain))

  // Drain over HTTP: a call route in flight while the runtime restarts finishes or gets a clean error.
  await waitFor(async () => (await host.getJson('/api/widgets')).body?.widgets?.some((w) => w.slug === 'check'))
  const httpBefore = (await host.post('/api/widgets/check/call', { action: 'get' })).body?.result
  const httpCall = host.post('/api/widgets/check/call', { action: 'slow' })
  await sleep(100)
  await host.inspector.run(`const entry = [...wc.loader.entries()].find((e) => e.options.id === 'berberine-widgets'); await entry.fiber.update({ requestTtlMs: 300 }, true)`)
  const httpOutcome = await httpCall
  const clean = (httpOutcome.status === 200 && httpOutcome.body?.ok === true)
    || (httpOutcome.status === 503 && httpOutcome.body?.error?.code === 'busy')
    || (httpOutcome.status === 404)
  check('drain over HTTP: a call in flight during a runtime restart finishes or gets a clean error', clean && httpBefore !== undefined, `${String(httpOutcome.status)} ${JSON.stringify(httpOutcome.body)}`)

  // The requests TTL: a record older than requestTtlMs is void.
  const back = await waitFor(async () => (await host.getJson('/api/widgets')).body?.widgets?.some((w) => w.slug === 'sample'))
  const ttlFirst = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 1 }, requestId: 'ttl-1' })
  const ttlSoon = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 1 }, requestId: 'ttl-1' })
  await sleep(500)
  const ttlLate = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 1 }, requestId: 'ttl-1' })
  check('requests TTL: a record older than requestTtlMs is void, so the retry runs again', back && ttlSoon.body?.replayed === true && ttlLate.status === 200 && ttlLate.body.replayed === undefined && ttlLate.body.result.count === ttlFirst.body.result.count + 1,
    `first=${JSON.stringify(ttlFirst.body)} soon=${JSON.stringify(ttlSoon.body)} late=${JSON.stringify(ttlLate.body)}`)

  events.close()
  stream.close()
}

/**
 * commit_at_end.acceptance: the test widgets of the cases with a host and no disk patch. A handler that must stop in
 * the middle sets `wc.at` to a step name and waits for `wc.release`, so the check waits on that real signal.
 */
const ATOM_WIDGETS = `
  wc.hold = (step) => new Promise((resolve) => { wc.at = step; wc.release = resolve })
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  wc.runs = {}
  const ran = (name) => { wc.runs[name] = (wc.runs[name] ?? 0) + 1 }
  wc.atom = {
    slug: 'atom', title: 'Atom', program: 'root = Card([])', initialState: { n: 0, list: [] }, timeoutMs: 5000,
    actions: [
      { name: 'two', kind: 'mutation', handler: async (_args, w) => {
        const first = await w.update((s) => ({ ...s, n: s.n + 1, half: true }))
        wc.draftSeen = { returned: first, state: w.state }
        await wc.hold('two')
        return w.update((s) => ({ ...s, n: s.n + 1, half: false }))
      } },
      { name: 'writeThrow', kind: 'mutation', handler: async (_args, w) => { ran('writeThrow'); await w.update((s) => ({ ...s, n: s.n + 100 })); throw new Error('after a write on purpose') } },
      { name: 'writeHang', kind: 'mutation', timeoutMs: 300, handler: async (_args, w) => {
        await w.update((s) => ({ ...s, n: s.n + 1000 }))
        await pause(600)
        try { await w.update((s) => ({ ...s, n: s.n + 1 })); wc.hangLate = 'wrote' } catch (error) { wc.hangLate = error.code ?? String(error) }
      } },
      { name: 'noWrite', kind: 'mutation', handler: (_args, w) => w.state.n },
      { name: 'inPlace', kind: 'mutation', handler: async (_args, w) => {
        await w.update((s) => { s.n += 7; s.list.push('x'); return s })
        throw new Error('after an in-place write on purpose')
      } },
      { name: 'viaService', kind: 'mutation', handler: async (_args, w) => {
        await wc.ctx2.widgets.update('atom', (s) => ({ ...s, n: s.n + 1, via: true }), { by: 'atom-handler' })
        wc.viaState = w.state
        return w.update((s) => ({ ...s, n: s.n + 1 }))
      } },
      { name: 'other', kind: 'mutation', handler: async (_args, w) => {
        await wc.ctx2.widgets.update('atom-other', (s) => ({ ...s, m: s.m + 1 }), { by: 'atom-handler' })
        await w.update((s) => ({ ...s, n: s.n + 10 }))
        throw new Error('after two writes on purpose')
      } },
      { name: 'slowWork', kind: 'mutation', handler: async (_args, w) => {
        await w.update((s) => ({ ...s, status: 'working' }))
        setTimeout(() => {
          wc.ctx2.widgets.update('atom', (s) => ({ ...s, status: 'done' }), { by: 'atom-timer' })
            .then(() => { wc.slowWork = 'wrote' }, (error) => { wc.slowWork = error.code ?? String(error) })
        }, 0)
        return 'started'
      } },
      { name: 'alias', kind: 'mutation', handler: async (_args, w) => {
        const list = w.state.list
        await w.update((s) => ({ ...s, list }))
        await w.update((s) => { s.list.push('alias'); return s })
        throw new Error('after an aliased in-place write on purpose')
      } },
      { name: 'stray', kind: 'mutation', handler: (_args, w) => {
        setTimeout(() => { w.update((s) => ({ ...s, s: 99 })).then(() => { wc.stray = 'wrote' }, (error) => { wc.stray = error.code ?? String(error) }) }, 0)
        return w.update((s) => ({ ...s, s: 1 }))
      } },
      { name: 'get', kind: 'query', handler: (_args, w) => w.state },
    ],
  }
  wc.other = { slug: 'atom-other', title: 'Other', program: 'root = Card([])', initialState: { m: 0 }, actions: [{ name: 'get', kind: 'query', handler: (_args, w) => w.state }] }
  wc.atomFiber = wc.loader.ctx.plugin({ name: 'widgets-check-atom', inject: ['widgets'], apply(ctx) { wc.ctx2 = ctx; ctx.widgets.register(wc.atom); ctx.widgets.register(wc.other) } })
  await wc.atomFiber
  wc.call = (action, extra = {}) => wc.ctx2.widgets.call('atom', action, {}, { caller: 'check', ...extra })
    .then((o) => ({ ok: true, result: o.result, rev: o.rev, replayed: o.replayed }), (error) => ({ ok: false, code: error.code, rev: error.rev, wrote: error.wrote }))
  // The cases of commit_at_end count state records. callRecord checks the call records of turn_delivery.call_record.
  wc.own = (cursor, slug = 'atom') => wc.ctx2.widgets.changes(cursor).changes.filter((c) => c.slug === slug && c.kind === 'state').map(({ kind, action, by, rev }) => ({ kind, action, by, rev }))
  return wc.ctx2.widgets.list().map((w) => w.slug)
`

/** commit_at_end.acceptance: each case of a mutation call that needs a host and no disk patch. */
async function commitAtEnd(host) {
  const slugs = await host.inspector.run(ATOM_WIDGETS)
  check('commit_at_end: the test widgets register', Array.isArray(slugs) && slugs.includes('atom') && slugs.includes('atom-other'), JSON.stringify(slugs))
  const stream = openStream(host, '/api/widgets/atom/stream')
  await stream.next((f) => f.type === 'hello')
  const frames = () => stream.frames.filter((f) => f.type === 'data').map((f) => f.rev)
  const stored = (slug = 'atom') => host.inspector.run(`const s = wc.ctx2.widgets.get('${slug}'); return { rev: s.rev, data: s.data, described: wc.ctx2.widgets.describe('${slug}').rev }`)
  const cursor = () => host.inspector.run('return wc.ctx2.widgets.cursor()')
  const own = (from, slug = 'atom') => host.inspector.run(`return wc.own(${JSON.stringify(from)}, '${slug}')`)
  const until = (expression, ms = 10_000) => waitFor(async () => (await host.inspector.run(`return ${expression}`)) === true, ms)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

  // Two writes with a slow step between them: no reader sees the first write alone.
  {
    const before = await stored()
    const framesBefore = frames().length
    const from = await cursor()
    await host.inspector.run('wc.at = undefined; wc.pending = wc.call("two"); return true')
    const held = await until('wc.at === "two"')
    const mid = await stored()
    const midHttp = await host.post('/api/widgets/atom/call', { action: 'get' })
    const midFeed = await own(from)
    const draft = await host.inspector.run('return wc.draftSeen')
    check('commit_at_end: two writes: during the slow step, the stored state, describe, a query, the change log, and the page do not see the first write',
      held && mid.rev === before.rev && mid.described === before.rev && same(mid.data, before.data)
        && midHttp.status === 200 && midHttp.body.result.half === undefined && midHttp.body.rev === before.rev
        && midFeed.length === 0 && frames().length === framesBefore,
      JSON.stringify({ held, before, mid, midHttp: midHttp.body, midFeed, frames: frames().slice(framesBefore) }))
    check('commit_at_end: w.state after w.update in the same call gives the draft, and w.update resolves with the draft',
      draft?.returned?.n === before.data.n + 1 && draft.returned.half === true && draft.state?.n === before.data.n + 1 && draft.state.half === true, JSON.stringify(draft))
    await host.inspector.run('wc.release(); return true')
    const out = await host.inspector.run('return wc.pending')
    const after = await stored()
    const feed = await own(from)
    const frame = await stream.next((f) => f.type === 'data' && f.rev === before.rev + 1)
    await sleep(200)
    check('commit_at_end: two writes: the call gives the result and rev of its commit; the rev steps by 1, with one state record and one page frame',
      out.ok && out.rev === before.rev + 1 && out.result.n === before.data.n + 2 && out.result.half === false && after.rev === before.rev + 1
        && feed.length === 1 && feed[0].kind === 'state' && feed[0].action === 'two' && feed[0].rev === before.rev + 1
        && frame !== null && same(frames().slice(framesBefore), [before.rev + 1]),
      JSON.stringify({ out, after, feed, frames: frames().slice(framesBefore) }))
  }

  // A write and then a throw: handler-error, and nothing stored.
  {
    const before = await stored()
    const from = await cursor()
    const out = await host.inspector.run('return wc.call("writeThrow")')
    const after = await stored()
    check('commit_at_end: a write and then a throw gives handler-error; the stored state and the rev do not change, and no state record',
      !out.ok && out.code === 'handler-error' && out.wrote === false && after.rev === before.rev && same(after.data, before.data) && (await own(from)).length === 0,
      JSON.stringify({ out, before, after }))
  }

  // A write and then a hang past the limit: timeout, nothing stored, and the later w.update gets timeout.
  {
    const before = await stored()
    const from = await cursor()
    await host.inspector.run('wc.hangLate = undefined; return true')
    const out = await host.inspector.run('return wc.call("writeHang")')
    await sleep(1_000)
    const after = await stored()
    const hangLate = await host.inspector.run('return wc.hangLate')
    check('commit_at_end: a write and then a hang gives timeout; nothing is stored, also 1 s after the answer, and a w.update after the answer gets timeout',
      !out.ok && out.code === 'timeout' && after.rev === before.rev && same(after.data, before.data) && (await own(from)).length === 0 && hangLate === 'timeout',
      JSON.stringify({ out, before, after, hangLate }))
  }

  // A mutation that does not call w.update: no rev step and no state record.
  {
    const before = await stored()
    const from = await cursor()
    const out = await host.inspector.run('return wc.call("noWrite")')
    const after = await stored()
    check('commit_at_end: a mutation with no w.update gives the current rev, the rev does not change, and no state record',
      out.ok && out.rev === before.rev && after.rev === before.rev && (await own(from)).length === 0, JSON.stringify({ out, before, after }))
  }

  // A transform that changes its input in place, and then a throw: the stored state does not change.
  {
    const before = await stored()
    const out = await host.inspector.run('return wc.call("inPlace")')
    const after = await stored()
    check('commit_at_end: a transform that changes its input in place, and then a throw, leaves the stored state as it was',
      !out.ok && out.code === 'handler-error' && after.rev === before.rev && same(after.data, before.data), JSON.stringify({ out, before, after }))
  }

  // A keyed mutation that throws keeps no request record: the retry runs the handler again.
  {
    const runs = await host.inspector.run('return wc.runs.writeThrow ?? 0')
    const first = await host.post('/api/widgets/atom/call', { action: 'writeThrow', requestId: 'commit-throw' })
    const retry = await host.post('/api/widgets/atom/call', { action: 'writeThrow', requestId: 'commit-throw' })
    const after = await host.inspector.run('return wc.runs.writeThrow ?? 0')
    check('commit_at_end: a keyed mutation that throws, retried with the same requestId, runs the handler a second time',
      first.status === 500 && retry.status === 500 && retry.body?.error?.code === 'handler-error' && retry.body?.replayed === undefined && after === runs + 2,
      JSON.stringify({ first: first.body, retry: retry.body, runs, after }))
  }

  // A w.update after the handler returned: handler-error, and the call commits only its own write.
  {
    const before = await stored()
    const out = await host.inspector.run('wc.stray = undefined; return wc.call("stray")')
    const ended = await until('wc.stray !== undefined')
    const stray = await host.inspector.run('return wc.stray')
    const after = await stored()
    check('commit_at_end: a w.update after the handler returned gets handler-error and changes nothing',
      out.ok && ended && stray === 'handler-error' && after.rev === before.rev + 1 && after.data.s === 1, JSON.stringify({ out, stray, after }))
  }

  // A ctx.widgets.update of the slug of the call, inside the handler: part of the commit.
  {
    const before = await stored()
    const from = await cursor()
    const out = await host.inspector.run('wc.viaState = undefined; return wc.call("viaService")')
    const after = await stored()
    const feed = await own(from)
    const via = await host.inspector.run('return wc.viaState')
    check('commit_at_end: a ctx.widgets.update of the slug of the call, in the handler, is part of the commit; the rev steps by 1',
      out.ok && via?.via === true && after.rev === before.rev + 1 && after.data.n === before.data.n + 2 && after.data.via === true && feed.length === 1 && feed[0].action === 'viaService',
      JSON.stringify({ out, via, before, after, feed }))
  }

  // commit_at_end.author: the pattern for slow work. The action commits a status, and a timer that the handler started
  // writes the result with ctx.widgets.update after the handler returned. That write is a write outside a call.
  {
    const before = await stored()
    const from = await cursor()
    const out = await host.inspector.run('wc.slowWork = undefined; return wc.call("slowWork")')
    const done = await until('wc.slowWork !== undefined')
    const slowWork = await host.inspector.run('return wc.slowWork')
    const after = await stored()
    const feed = await own(from)
    check('commit_at_end: a ctx.widgets.update of the own slug from a timer of a call, after the handler returned, is its own commit: two state records and rev +2',
      out.ok && out.rev === before.rev + 1 && done && slowWork === 'wrote' && after.rev === before.rev + 2 && after.data.status === 'done'
        && feed.length === 2 && feed.every((c) => c.kind === 'state') && feed[0].action === 'slowWork' && feed[1].by === 'atom-timer',
      JSON.stringify({ out, slowWork, before: before.rev, after, feed }))
  }

  // The draft starts at the first read of w.state, so a part of w.state that a transform returns is not the live object.
  {
    const before = await stored()
    const out = await host.inspector.run('return wc.call("alias")')
    const after = await stored()
    check('commit_at_end: a transform that returns a part of w.state, a later in-place transform, and a throw leave the stored state as it was',
      !out.ok && out.code === 'handler-error' && after.rev === before.rev && same(after.data, before.data), JSON.stringify({ out, before, after }))
  }

  // A ctx.widgets.update of another slug, and then a throw: the write to the other slug stays.
  {
    const before = await stored()
    const otherBefore = await stored('atom-other')
    const out = await host.inspector.run('return wc.call("other")')
    const after = await stored()
    const otherAfter = await stored('atom-other')
    check('commit_at_end: a ctx.widgets.update of another slug, and then a throw: the other write stays, and the own state does not change',
      !out.ok && out.code === 'handler-error' && otherAfter.rev === otherBefore.rev + 1 && otherAfter.data.m === otherBefore.data.m + 1 && after.rev === before.rev,
      JSON.stringify({ out, before: before.rev, after: after.rev, otherBefore, otherAfter }))
  }

  // A timer write commits at once, with one state record.
  {
    const before = await stored()
    const from = await cursor()
    await host.inspector.run(`wc.timerDone = false; setTimeout(() => { wc.ctx2.widgets.update('atom', (s) => ({ ...s, tick: (s.tick ?? 0) + 1 }), { by: 'check-timer' }).finally(() => { wc.timerDone = true }) }, 10); return true`)
    const done = await until('wc.timerDone === true')
    const after = await stored()
    const feed = await own(from)
    check('commit_at_end: a timer write commits at once, with one state record',
      done && after.rev === before.rev + 1 && after.data.tick === (before.data.tick ?? 0) + 1 && feed.length === 1 && feed[0].kind === 'state' && feed[0].by === 'check-timer',
      JSON.stringify({ before, after, feed }))
  }
  stream.close()
  await host.inspector.run('await wc.atomFiber.dispose()')
}

/**
 * turn_delivery.call_record: the test widget of the call records, a listener that reads the log in a microtask when it
 * gets a state record, and a listener that throws.
 */
const CALL_WIDGET = `
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  wc.turn = {
    slug: 'turn', title: 'Turn', program: 'root = Card([])', initialState: { n: 0 }, timeoutMs: 5000,
    actions: [
      { name: 'twice', kind: 'mutation', handler: async (_args, w) => { await w.update((s) => ({ ...s, n: s.n + 1 })); await pause(20); return w.update((s) => ({ ...s, n: s.n + 1 })) } },
      { name: 'writeThrow', kind: 'mutation', handler: async (_args, w) => { await w.update((s) => ({ ...s, n: s.n + 100 })); throw new Error('after a write on purpose') } },
      { name: 'noWrite', kind: 'mutation', handler: (_args, w) => w.state.n },
      { name: 'hang', kind: 'mutation', timeoutMs: 200, handler: async () => { await pause(500); return 'late' } },
      { name: 'slow', kind: 'mutation', handler: async (_args, w) => { await pause(800); return w.update((s) => ({ ...s, slow: true })) } },
      { name: 'quick', kind: 'mutation', timeoutMs: 200, handler: (_args, w) => w.update((s) => ({ ...s, quick: true })) },
      { name: 'get', kind: 'query', handler: (_args, w) => w.state },
    ],
  }
  wc.turnOther = { slug: 'turn-other', title: 'Turn other', program: 'root = Card([])', initialState: { m: 0 }, actions: [{ name: 'get', kind: 'query', handler: (_args, w) => w.state }] }
  wc.turnFiber = wc.loader.ctx.plugin({ name: 'widgets-check-turn', inject: ['widgets'], apply(ctx) { wc.ctx3 = ctx; ctx.widgets.register(wc.turn); ctx.widgets.register(wc.turnOther) } })
  await wc.turnFiber
  const w = wc.ctx3.widgets
  wc.turnOwn = (cursor) => w.changes(cursor).changes.filter((c) => c.slug === 'turn').map(({ kind, action, by, outcome, rev }) => ({ kind, action, by, outcome, rev }))
  wc.turnCall = async (action) => {
    const from = w.cursor()
    wc.turnFrom = from
    wc.micro = []
    const answer = await w.call('turn', action, {}, { caller: 'turn-check' }).then((o) => ({ ok: true, rev: o.rev }), (error) => ({ ok: false, code: error.code, rev: error.rev }))
    await pause(50)
    return { answer, changes: wc.turnOwn(from), micro: wc.micro }
  }
  wc.listeningBefore = w.listening()
  wc.turnSeen = []
  // The listener that throws comes first, so a throw must not stop the listeners after it.
  wc.badOff = w.listen(() => { throw new Error('a listener throws on purpose') })
  wc.turnOff = w.listen((change) => {
    if (change.slug !== 'turn') return
    wc.turnSeen.push(change.kind)
    if (change.kind === 'state') queueMicrotask(() => { wc.micro.push(wc.turnOwn(wc.turnFrom).map((c) => c.kind).join(',')) })
  })
  return { before: wc.listeningBefore, after: w.listening() }
`

/** turn_delivery.call_record: one call record when a mutation call ends, and the listeners of the service. */
async function callRecord(host) {
  const counts = await host.inspector.run(CALL_WIDGET)
  check('call record: listen adds two listeners, and listening() counts them', counts?.after === counts?.before + 2, JSON.stringify(counts))
  const run = (action) => host.inspector.run(`return wc.turnCall(${JSON.stringify(action)})`)
  const kinds = (changes) => (changes ?? []).map((c) => c.kind).join(',')
  const text = (value) => JSON.stringify(value)

  // Seed the records of the slug, so no case waits on the seed write.
  await run('get')

  const twice = await run('twice')
  const [state, call] = twice?.changes ?? []
  check('call record: an action that calls w.update two times gives one state record and then one call record with outcome ok, while a listener added before the good one throws',
    twice?.answer?.ok === true && kinds(twice.changes) === 'state,call' && call.outcome === 'ok' && call.action === 'twice' && call.by === 'turn-check'
      && state.action === 'twice' && call.rev === state.rev && call.rev === twice.answer.rev, text(twice))
  check('call record: the listener after the listener that throws gets the state record, and its microtask read of the log finds the call record',
    text(twice?.micro) === text(['state,call']), text(twice?.micro))

  const thrown = await run('writeThrow')
  check('call record: an action that writes and then throws gives a call record with outcome handler-error and no state record',
    thrown?.answer?.code === 'handler-error' && kinds(thrown.changes) === 'call' && thrown.changes[0].outcome === 'handler-error' && thrown.changes[0].rev === twice?.answer?.rev, text(thrown))

  const none = await run('noWrite')
  check('call record: an action with no w.update gives a call record with outcome ok alone',
    none?.answer?.ok === true && kinds(none.changes) === 'call' && none.changes[0].outcome === 'ok' && none.changes[0].rev === none.answer.rev, text(none))

  const hang = await run('hang')
  await sleep(500)
  const hangAfter = await host.inspector.run(`return wc.turnOwn(${JSON.stringify(await host.inspector.run('return wc.turnFrom'))})`)
  check('call record: an action that runs past its limit gives a call record with outcome timeout, and nothing more after the handler ends',
    hang?.answer?.code === 'timeout' && kinds(hangAfter) === 'call' && hangAfter[0].outcome === 'timeout', text({ hang, hangAfter }))

  const query = await run('get')
  check('call record: a query gives no call record', query?.answer?.ok === true && kinds(query.changes) === '', text(query))

  const refused = await host.inspector.run(`
    const from = wc.ctx3.widgets.cursor()
    const code = await wc.ctx3.widgets.call('turn', 'nope', {}, { caller: 'turn-check' }).then(() => 'ok', (error) => error.code)
    return { code, changes: wc.turnOwn(from) }`)
  check('call record: a refused call (unknown-action) gives no call record', refused?.code === 'unknown-action' && kinds(refused.changes) === '', text(refused))

  const busy = await host.inspector.run(`
    const w = wc.ctx3.widgets
    const from = w.cursor()
    const slow = w.call('turn', 'slow', {}, { caller: 'turn-check' }).then(() => 'ok', (error) => error.code)
    await new Promise((resolve) => setTimeout(resolve, 50))
    const quick = await w.call('turn', 'quick', {}, { caller: 'turn-check' }).then(() => 'ok', (error) => error.code)
    const slowEnd = await slow
    await new Promise((resolve) => setTimeout(resolve, 50))
    return { quick, slow: slowEnd, changes: wc.turnOwn(from).map(({ kind, action, outcome }) => kind + ':' + action + ':' + (outcome ?? '')) }`)
  check('call record: a call that ends busy gives no call record; the call before it gives its own',
    busy?.quick === 'busy' && busy.slow === 'ok' && text(busy.changes) === text(['state:slow:', 'call:slow:ok']), text(busy))

  const timer = await host.inspector.run(`
    const w = wc.ctx3.widgets
    const from = w.cursor()
    await new Promise((resolve) => setTimeout(() => { w.update('turn', (s) => ({ ...s, tick: (s.tick ?? 0) + 1 }), { by: 'turn-timer' }).then(resolve, resolve) }, 10))
    await new Promise((resolve) => setTimeout(resolve, 50))
    return wc.turnOwn(from)`)
  check('call record: a timer write gives a state record and no call record', kinds(timer) === 'state' && timer[0].by === 'turn-timer', text(timer))

  // A listener runs outside the async context of the writer (listener_runs_in_call_context).
  const outside = await host.inspector.run(`
    const w = wc.ctx3.widgets
    const from = w.cursor()
    const got = []
    const jobs = []
    let once = false
    const off = w.listen((c) => {
      if (c.slug === 'turn' && c.kind === 'call' && c.outcome === 'timeout') {
        jobs.push(w.update('turn-other', (s) => ({ ...s, m: s.m + 1 }), { by: 'turn-listener' }).then(() => 'wrote', (e) => e.code))
      }
      if (c.slug === 'turn' && c.kind === 'state' && c.by === 'turn-outside' && !once) {
        once = true
        jobs.push(w.update('turn', (s) => ({ ...s, n: s.n + 1 }), { by: 'turn-listener' }).then(() => 'wrote', (e) => e.code))
      }
    })
    const hang = await w.call('turn', 'hang', {}, { caller: 'turn-check' }).then(() => 'ok', (e) => e.code)
    await w.update('turn', (s) => ({ ...s, n: s.n + 1 }), { by: 'turn-outside' })
    got.push(...(await Promise.all(jobs)))
    await new Promise((resolve) => setTimeout(resolve, 600))
    off()
    const recs = w.changes(from).changes.filter((c) => c.slug === 'turn' || c.slug === 'turn-other').map((c) => c.slug + ':' + c.kind + ':' + c.by + (c.outcome ? ':' + c.outcome : ''))
    return { hang, got, recs }`)
  check('call record: a listener that writes another widget at the call record of a timed-out call gets its own write with its own by',
    outside?.hang === 'timeout' && outside.got?.[0] === 'wrote' && outside.recs.includes('turn-other:state:turn-listener'), text(outside))
  check('call record: a listener that writes the same widget at the state record of a write outside a call gets its own write with its own by',
    outside?.got?.[1] === 'wrote' && text(outside.recs.filter((r) => r.startsWith('turn:state:'))) === text(['turn:state:turn-outside', 'turn:state:turn-listener']), text(outside))

  // A listener of a plugin leaves when the fiber of the plugin ends (listener_outlives_plugin).
  const leak = await host.inspector.run(`
    const w = wc.ctx3.widgets
    let got = 0
    const before = w.listening()
    const fiber = wc.loader.ctx.plugin({ name: 'widgets-check-listen', inject: ['widgets'], apply(ctx) { wc.leakOff = ctx.widgets.listen(() => { got += 1 }) } })
    await fiber
    const during = w.listening()
    await fiber.dispose()
    const afterDispose = w.listening()
    got = 0
    await w.call('turn', 'noWrite', {}, { caller: 'turn-check' })
    const calledAfter = got
    wc.leakOff()
    wc.leakOff()
    const twice = w.listening()
    const off = w.listen(() => {})
    const added = w.listening()
    off()
    off()
    return { before, during, afterDispose, calledAfter, twice, added, after: w.listening() }`)
  check('call record: a listener leaves when the fiber of its plugin ends, and two runs of a disposer are safe',
    leak?.during === leak?.before + 1 && leak.afterDispose === leak.before && leak.calledAfter === 0 && leak.twice === leak.before
      && leak.added === leak.before + 1 && leak.after === leak.before, text(leak))

  // An async listener that rejects (async_listener_kills_host). Last, because without the fix it ends the host.
  const rejects = await host.inspector.run(`
    const w = wc.ctx3.widgets
    const off = w.listen(async () => { throw new Error('an async listener rejects on purpose') })
    const answer = await w.call('turn', 'twice', {}, { caller: 'turn-check' }).then(() => 'ok', (e) => e.code)
    await new Promise((resolve) => setTimeout(resolve, 300))
    off()
    return { answer }`).catch((error) => ({ inspectorError: String(error) }))
  await sleep(300)
  const alive = await host.post('/api/widgets/turn/call', { action: 'get' }).then((r) => r.status, (e) => `fetch failed: ${e.message}`)
  check('call record: an async listener that rejects does not fail the write and does not end the host', rejects?.answer === 'ok' && alive === 200, text({ rejects, alive }))

  const seen = await host.inspector.run(`wc.turnOff(); wc.badOff(); return { seen: wc.turnSeen.length, before: wc.listeningBefore, after: wc.ctx3.widgets.listening() }`)
  check('call record: after the disposers run, listening() gives the count from before', seen?.seen > 0 && seen.after === seen.before, text(seen))
  await host.inspector.run('await wc.turnFiber.dispose()')
}

async function main() {
  const port = await freePort()
  const inspectPort = await freePort()
  console.log(`widgets-runtime: work folder ${work}, port ${String(port)}, inspector ${String(inspectPort)}`)
  let host = await startHost(port, inspectPort)
  let replay
  try {
    // commit_at_end runs first, while requestTtlMs has its default, so a request record can not expire during a case.
    await commitAtEnd(host)
    await callRecord(host)
    await subscriptions(host, check)
    await firstHost(host)
    replay = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 5 }, requestId: 'restart-1' })
  } finally {
    host.inspector.close()
    await host.stop()
  }

  host = await startHost(port, inspectPort)
  try {
    const count = (await host.post('/api/widgets/sample/call', { action: 'get' })).body.result.count
    const again = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 5 }, requestId: 'restart-1' })
    const after = (await host.post('/api/widgets/sample/call', { action: 'get' })).body.result.count
    check('state survives the restart', count === replay.body.result.count, `before=${JSON.stringify(replay.body.result)} after=${String(count)}`)
    check('restart: a replayed requestId gives replayed: true and runs once', again.status === 200 && again.body.replayed === true && again.body.rev === replay.body.rev && after === count, `answer=${JSON.stringify(again.body)} count ${String(count)} -> ${String(after)}`)
    const other = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 6 }, requestId: 'restart-1' })
    check('restart: the same requestId with other args gives idempotency-conflict', other.status === 409 && other.body.error?.code === 'idempotency-conflict')
  } finally {
    host.inspector.close()
    await host.stop()
  }
}

let exitCode = 1
try {
  await main()
  const failed = results.filter((r) => !r.ok).length
  if (failed === 0 && results.length > 0) {
    console.log('widgets-runtime: pass')
    exitCode = 0
  } else {
    console.log(`widgets-runtime: fail: ${String(failed)} of ${String(results.length)} checks failed (host log ${logPath})`)
  }
} catch (error) {
  console.log(`widgets-runtime: fail: ${error instanceof Error ? error.stack : String(error)} (host log ${logPath})`)
} finally {
  for (const child of children) child.kill('SIGKILL')
}
process.exit(exitCode)
