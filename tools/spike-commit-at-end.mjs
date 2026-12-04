#!/usr/bin/env node
/**
 * Host check of the spike `commit_at_end` (branch rohan/spike-commit-at-end).
 * A mutation call is one atomic state change: its `w.update` calls apply to a draft, and the runtime commits the draft
 * in one write when the handler ends with success. It boots the CLI host (web profile) as tools/widgets-runtime.mjs
 * does, and checks each semantic of the spike with a test widget.
 * Prints `spike-commit-at-end: pass` and exits 0 only when every check passes.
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
const work = await mkdtemp(join(process.env.WIDGETS_RUNTIME_TMP ?? tmpdir(), 'spike-commit-at-end-'))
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
    env: { ...process.env, DSH_HOME: home },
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

/**
 * The test widgets. `atom` has the handlers of the checks. A handler that must stop in the middle sets `wc.at` to a
 * step name and waits for `wc.release`, so the check waits on that real signal, not on a fixed sleep.
 */
const ATOM_WIDGETS = `
  wc.hold = (step) => new Promise((resolve) => { wc.at = step; wc.release = resolve })
  const never = () => new Promise(() => {})
  wc.atom = {
    slug: 'atom', title: 'Atom', program: 'root = Card([])', initialState: { n: 0 }, timeoutMs: 5000,
    actions: [
      { name: 'one', kind: 'mutation', handler: (_args, w) => w.update((s) => ({ ...s, n: s.n + 1 })) },
      { name: 'two', kind: 'mutation', handler: async (_args, w) => {
        const first = await w.update((s) => ({ ...s, n: s.n + 1, half: true }))
        wc.draftSeen = { returned: first, state: w.state }
        await wc.hold('two')
        return w.update((s) => ({ ...s, n: s.n + 1, half: false }))
      } },
      { name: 'writeThrow', kind: 'mutation', handler: async (_args, w) => { await w.update((s) => ({ ...s, n: s.n + 100 })); throw new Error('after a write on purpose') } },
      { name: 'writeHang', kind: 'mutation', timeoutMs: 300, handler: async (_args, w) => { await w.update((s) => ({ ...s, n: s.n + 1000 })); await never() } },
      { name: 'other', kind: 'mutation', handler: async (_args, w) => {
        await wc.ctx.widgets.update('atom-other', (s) => ({ ...s, m: s.m + 1 }), { by: 'atom-handler' })
        await w.update((s) => ({ ...s, n: s.n + 10 }))
        throw new Error('after two writes on purpose')
      } },
      { name: 'stray', kind: 'mutation', handler: (_args, w) => {
        setTimeout(() => { w.update((s) => ({ ...s, s: 99 })).then(() => { wc.stray = 'wrote' }, (error) => { wc.stray = error.code ?? String(error) }) }, 0)
        return w.update((s) => ({ ...s, s: 1 }))
      } },
      { name: 'get', kind: 'query', handler: (_args, w) => w.state },
    ],
  }
  wc.other = { slug: 'atom-other', title: 'Other', program: 'root = Card([])', initialState: { m: 0 }, actions: [{ name: 'get', kind: 'query', handler: (_args, w) => w.state }] }
  wc.fiber = wc.loader.ctx.plugin({ name: 'spike-commit-at-end', inject: ['widgets'], apply(ctx) { wc.ctx = ctx; ctx.widgets.register(wc.atom); ctx.widgets.register(wc.other) } })
  await wc.fiber
  wc.call = (action, extra = {}) => wc.ctx.widgets.call('atom', action, {}, { caller: 'spike', ...extra })
    .then((o) => ({ ok: true, result: o.result, rev: o.rev, replayed: o.replayed }), (error) => ({ ok: false, code: error.code, rev: error.rev, wrote: error.wrote }))
  wc.own = (cursor, slug = 'atom') => wc.ctx.widgets.changes(cursor).changes.filter((c) => c.slug === slug).map(({ kind, action, by, outcome, rev }) => ({ kind, action, by, outcome, rev }))
  return wc.ctx.widgets.list().map((w) => w.slug)
`

/** Wait until the in-host value of `expression` is true, or `ms` passes. */
const until = (host, expression, ms = 10_000) => waitFor(async () => (await host.inspector.run(`return ${expression}`)) === true, ms)
const stored = (host, slug = 'atom') => host.inspector.run(`return wc.ctx.widgets.get('${slug}')`)
const kinds = (changes) => (changes ?? []).map((change) => change.kind).join(',')

async function checks(host) {
  const slugs = await host.inspector.run(ATOM_WIDGETS)
  check('the test widgets register', Array.isArray(slugs) && slugs.includes('atom') && slugs.includes('atom-other'), JSON.stringify(slugs))
  const stream = openStream(host, '/api/widgets/atom/stream')
  const hello = await stream.next((f) => f.type === 'hello')
  check('the slug stream opens', hello !== null, JSON.stringify(hello))
  const frames = () => stream.frames.filter((f) => f.type === 'data').length

  // A one-write handler behaves as before: its result is the new state, one rev step, one state record.
  {
    const before = await stored(host)
    const cursor = await host.inspector.run('return wc.ctx.widgets.cursor()')
    const out = await host.inspector.run('return wc.call("one")')
    const after = await stored(host)
    const feed = await host.inspector.run(`return wc.own(${JSON.stringify(cursor)})`)
    check('one write: the result is the new state, one rev step, a state record and then a call record',
      out.ok && out.result.n === before.data.n + 1 && after.rev === before.rev + 1 && out.rev === after.rev && kinds(feed) === 'state,call' && feed[0].action === 'one' && feed[1].outcome === 'ok',
      JSON.stringify({ before, out, after, feed }))
    const frame = await stream.next((f) => f.type === 'data' && f.rev === after.rev)
    check('one write: the page gets one data frame', frame !== null)
  }

  // Two writes with slow work between them: no reader sees the half-done state, then one rev step and one state record.
  {
    const before = await stored(host)
    const framesBefore = frames()
    const cursor = await host.inspector.run('return wc.ctx.widgets.cursor()')
    await host.inspector.run('wc.at = undefined; wc.pending = wc.call("two"); return true')
    const held = await until(host, 'wc.at === "two"')
    check('two writes: the handler reached the slow work between its writes', held)
    const mid = await stored(host)
    const midHttp = await host.post('/api/widgets/atom/call', { action: 'get' })
    const midFeed = await host.inspector.run(`return wc.own(${JSON.stringify(cursor)})`)
    const draft = await host.inspector.run('return wc.draftSeen')
    check('two writes: during the call, the stored state and rev do not change',
      mid.rev === before.rev && JSON.stringify(mid.data) === JSON.stringify(before.data), JSON.stringify({ before, mid }))
    check('two writes: during the call, a query over HTTP reads the old state', midHttp.status === 200 && midHttp.body.result.half === undefined && midHttp.body.result.n === before.data.n && midHttp.body.rev === before.rev, JSON.stringify(midHttp.body))
    check('two writes: during the call, the change log has no record of the call', kinds(midFeed) === '', JSON.stringify(midFeed))
    check('two writes: during the call, the page got no data frame', frames() === framesBefore, `${String(framesBefore)} -> ${String(frames())}`)
    check('two writes: w.update gives the draft value, and w.state reads the draft',
      draft?.returned?.n === before.data.n + 1 && draft.returned.half === true && draft.state?.n === before.data.n + 1 && draft.state.half === true, JSON.stringify(draft))

    // An outside write while the call holds the slot waits in the queue and commits after the call.
    await host.inspector.run(`wc.outside = wc.ctx.widgets.update('atom', (s) => ({ ...s, t: (s.t ?? 0) + 1 }), { by: 'spike-timer' }); return true`)
    const queued = await stored(host)
    check('outside write during the call: it waits in the queue', queued.rev === before.rev, JSON.stringify(queued))

    await host.inspector.run('wc.release(); return true')
    const out = await host.inspector.run('return wc.pending')
    await host.inspector.run('await wc.outside; return true')
    const after = await stored(host)
    const feed = await host.inspector.run(`return wc.own(${JSON.stringify(cursor)})`)
    check('two writes: one rev step, one state record, one call record; then the outside write',
      out.ok && out.rev === before.rev + 1 && out.result.n === before.data.n + 2 && out.result.half === false
        && kinds(feed) === 'state,call,state' && feed[0].action === 'two' && feed[0].rev === before.rev + 1 && feed[1].outcome === 'ok' && feed[2].by === 'spike-timer' && feed[2].rev === before.rev + 2
        && after.rev === before.rev + 2,
      JSON.stringify({ out, feed, after }))
    const frame = await stream.next((f) => f.type === 'data' && f.rev === before.rev + 2)
    const dataRevs = stream.frames.filter((f) => f.type === 'data').slice(framesBefore).map((f) => f.rev)
    check('two writes: the page got one frame for the call and one for the outside write', frame !== null && JSON.stringify(dataRevs) === JSON.stringify([before.rev + 1, before.rev + 2]), JSON.stringify(dataRevs))
  }

  // Write, then throw: nothing commits. The call record gives handler-error.
  {
    const before = await stored(host)
    const cursor = await host.inspector.run('return wc.ctx.widgets.cursor()')
    const out = await host.inspector.run('return wc.call("writeThrow")')
    const after = await stored(host)
    const feed = await host.inspector.run(`return wc.own(${JSON.stringify(cursor)})`)
    check('write then throw: handler-error, the state and rev stay, only a call record',
      !out.ok && out.code === 'handler-error' && out.wrote === false && after.rev === before.rev && JSON.stringify(after.data) === JSON.stringify(before.data)
        && kinds(feed) === 'call' && feed[0].outcome === 'handler-error' && feed[0].rev === before.rev,
      JSON.stringify({ out, before, after, feed }))
  }

  // Write, then hang past the limit: timeout, nothing commits.
  {
    const before = await stored(host)
    const cursor = await host.inspector.run('return wc.ctx.widgets.cursor()')
    const out = await host.inspector.run('return wc.call("writeHang")')
    const after = await stored(host)
    const feed = await host.inspector.run(`return wc.own(${JSON.stringify(cursor)})`)
    check('write then hang: timeout (not timeout-after-write), the state and rev stay, only a call record',
      !out.ok && out.code === 'timeout' && after.rev === before.rev && JSON.stringify(after.data) === JSON.stringify(before.data)
        && kinds(feed) === 'call' && feed[0].outcome === 'timeout',
      JSON.stringify({ out, before, after, feed }))
  }

  // An outside timer write with no call running commits at once.
  {
    const before = await stored(host)
    const cursor = await host.inspector.run('return wc.ctx.widgets.cursor()')
    await host.inspector.run(`wc.timerDone = false; setTimeout(() => { wc.ctx.widgets.update('atom', (s) => ({ ...s, tick: (s.tick ?? 0) + 1 }), { by: 'spike-timer' }).finally(() => { wc.timerDone = true }) }, 10); return true`)
    const done = await until(host, 'wc.timerDone === true')
    const after = await stored(host)
    const feed = await host.inspector.run(`return wc.own(${JSON.stringify(cursor)})`)
    check('timer write: commits at once with one state record and no call record',
      done && after.rev === before.rev + 1 && after.data.tick === (before.data.tick ?? 0) + 1 && kinds(feed) === 'state' && feed[0].by === 'spike-timer',
      JSON.stringify({ before, after, feed }))
  }

  // requestId: the replay gives the first answer and does not write again.
  {
    const before = await stored(host)
    const first = await host.post('/api/widgets/atom/call', { action: 'one', requestId: 'spike-r1' })
    const again = await host.post('/api/widgets/atom/call', { action: 'one', requestId: 'spike-r1' })
    const after = await stored(host)
    check('requestId: the replay gives the first answer with replayed: true and does not write again',
      first.status === 200 && again.status === 200 && again.body.replayed === true && again.body.rev === first.body.rev && JSON.stringify(again.body.result) === JSON.stringify(first.body.result)
        && after.rev === before.rev + 1,
      JSON.stringify({ first: first.body, again: again.body, before: before.rev, after: after.rev }))
    // A failed call wrote nothing, so no request record holds it, and a retry runs again.
    const thrown = await host.post('/api/widgets/atom/call', { action: 'writeThrow', requestId: 'spike-r2' })
    const retry = await host.post('/api/widgets/atom/call', { action: 'writeThrow', requestId: 'spike-r2' })
    const still = await stored(host)
    check('requestId: a call that threw wrote nothing, so its retry runs again and writes nothing',
      thrown.status === 500 && retry.status === 500 && retry.body.error?.code === 'handler-error' && still.rev === after.rev, JSON.stringify({ thrown: thrown.body, retry: retry.body, rev: still.rev }))
  }

  // Another slug: a write of another slug from a handler commits at once in the queue of that slug, as today.
  // The write of its own slug is a draft, so it goes when the handler throws.
  {
    const before = await stored(host)
    const otherBefore = await stored(host, 'atom-other')
    const out = await host.inspector.run('return wc.call("other")')
    const after = await stored(host)
    const otherAfter = await stored(host, 'atom-other')
    check('another slug: its write stays after the handler throws; the own-slug draft goes',
      !out.ok && out.code === 'handler-error' && otherAfter.rev === otherBefore.rev + 1 && otherAfter.data.m === otherBefore.data.m + 1 && after.rev === before.rev,
      JSON.stringify({ out, before: before.rev, after: after.rev, otherBefore, otherAfter }))
  }

  // A w.update that the handler starts after it ended is refused, not dropped in silence.
  {
    const before = await stored(host)
    const out = await host.inspector.run('wc.stray = undefined; return wc.call("stray")')
    const ended = await until(host, 'wc.stray !== undefined')
    const stray = await host.inspector.run('return wc.stray')
    const after = await stored(host)
    check('a write after the handler ended is refused with handler-error; the call commits its own write only',
      out.ok && ended && stray === 'handler-error' && after.rev === before.rev + 1 && after.data.s === 1, JSON.stringify({ out, stray, after }))
  }
  stream.close()
}

async function main() {
  const port = await freePort()
  const inspectPort = await freePort()
  console.log(`spike-commit-at-end: work folder ${work}, port ${String(port)}, inspector ${String(inspectPort)}`)
  const host = await startHost(port, inspectPort)
  try {
    await checks(host)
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
    console.log('spike-commit-at-end: pass')
    exitCode = 0
  } else {
    console.log(`spike-commit-at-end: fail: ${String(failed)} of ${String(results.length)} checks failed (host log ${logPath})`)
  }
} catch (error) {
  console.log(`spike-commit-at-end: fail: ${error instanceof Error ? error.stack : String(error)} (host log ${logPath})`)
} finally {
  for (const child of children) child.kill('SIGKILL')
}
process.exit(exitCode)
