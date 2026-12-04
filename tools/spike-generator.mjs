#!/usr/bin/env node
/**
 * Host check of the spike `generator` (branch rohan/spike-generator), on top of `commit_at_end`.
 * A mutation handler can be a generator: each yield sends a `progress` frame and commits nothing; the return commits
 * once. A throw or a timeout commits nothing, and the page gets a frame that drops the progress.
 * It boots the CLI host (web profile) as tools/spike-commit-at-end.mjs does, and checks each semantic with a test widget.
 * Prints `spike-generator: pass` and exits 0 only when every check passes.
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
const work = await mkdtemp(join(process.env.WIDGETS_RUNTIME_TMP ?? tmpdir(), 'spike-generator-'))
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
 * The test widget `gen`. A handler that must stop in the middle sets `wc.at` to a step name and waits for
 * `wc.release`, so the check waits on that real signal, not on a fixed sleep. `ref` is the reference shape of the
 * shared harness, with the planted slow work as a hold.
 */
const GEN_WIDGETS = `
  wc.hold = (step) => new Promise((resolve) => { wc.at = step; wc.release = resolve })
  const never = () => new Promise(() => {})
  wc.gen = {
    slug: 'gen', title: 'Gen', program: 'root = Card([])', initialState: { n: 0 }, timeoutMs: 5000,
    actions: [
      { name: 'ref', kind: 'mutation', handler: async function* ({ choice }, w) {
        yield { ...w.state, choice }
        wc.refSeen = w.state
        await wc.hold('ref')
        return { ...w.state, choice, status: 'complete' }
      } },
      { name: 'refSlow', kind: 'mutation', handler: async function* ({ choice }, w) {
        yield { ...w.state, choice }
        await new Promise((resolve) => { wc.ctx.timeout(resolve, 200) })
        return { ...w.state, choice, status: 'complete' }
      } },
      { name: 'throwy', kind: 'mutation', handler: async function* (_args, w) {
        try {
          yield { ...w.state, bad: 1 }
          await wc.hold('throwy')
          throw new Error('after a yield on purpose')
        } finally { wc.finallyThrow = true }
      } },
      { name: 'hang', kind: 'mutation', timeoutMs: 300, handler: async function* (_args, w) {
        try {
          yield { ...w.state, hung: 1 }
          await never()
          return { ...w.state, hung: 2 }
        } finally { wc.finallyHang = true }
      } },
      { name: 'slowLoop', kind: 'mutation', timeoutMs: 300, handler: async function* (_args, w) {
        try {
          for (let i = 0; ; i++) {
            yield { ...w.state, loop: i }
            await new Promise((resolve) => { wc.ctx.timeout(resolve, 100) })
          }
        } finally { wc.finallyLoop = true }
      } },
      { name: 'bare', kind: 'mutation', handler: async function* (_args, w) {
        await w.update((s) => ({ ...s, b: (s.b ?? 0) + 1 }))
        yield
        await wc.hold('bare')
      } },
      { name: 'sync', kind: 'mutation', handler: function* (_args, w) {
        yield { ...w.state, sy: 1 }
        return { ...w.state, sy: 2 }
      } },
      { name: 'plain', kind: 'mutation', handler: (_args, w) => w.update((s) => ({ ...s, n: s.n + 1 })) },
      { name: 'get', kind: 'query', handler: (_args, w) => w.state },
    ],
  }
  wc.fiber = wc.loader.ctx.plugin({ name: 'spike-generator', inject: ['widgets', 'timer'], apply(ctx) { wc.ctx = ctx; ctx.widgets.register(wc.gen) } })
  await wc.fiber
  wc.call = (action, args = {}, extra = {}) => wc.ctx.widgets.call('gen', action, args, { caller: 'spike', ...extra })
    .then((o) => ({ ok: true, result: o.result, rev: o.rev }), (error) => ({ ok: false, code: error.code, rev: error.rev, wrote: error.wrote }))
  wc.own = (cursor) => wc.ctx.widgets.changes(cursor).changes.filter((c) => c.slug === 'gen').map(({ kind, action, by, outcome, rev }) => ({ kind, action, by, outcome, rev }))
  return wc.ctx.widgets.list().map((w) => w.slug)
`

/** Wait until the in-host value of `expression` is true, or `ms` passes. */
const until = (host, expression, ms = 10_000) => waitFor(async () => (await host.inspector.run(`return ${expression}`)) === true, ms)
const stored = (host) => host.inspector.run(`return wc.ctx.widgets.get('gen')`)
const kinds = (changes) => (changes ?? []).map((change) => change.kind).join(',')
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const cursorOf = (host) => host.inspector.run('return wc.ctx.widgets.cursor()')
const feedOf = (host, cursor) => host.inspector.run(`return wc.own(${JSON.stringify(cursor)})`)

async function checks(host) {
  const slugs = await host.inspector.run(GEN_WIDGETS)
  check('the test widget registers', Array.isArray(slugs) && slugs.includes('gen'), JSON.stringify(slugs))
  const stream = openStream(host, '/api/widgets/gen/stream')
  const hello = await stream.next((f) => f.type === 'hello')
  check('the slug stream opens', hello !== null, JSON.stringify(hello))
  const mark = () => stream.frames.length
  const since = (start) => stream.frames.slice(start)
  /** The next frame after index `start` that passes `test`. */
  const after = (start, test, ms) => stream.next((f) => stream.frames.indexOf(f) >= start && test(f), ms)

  // Reference shape: the yield is progress only; the return is the one commit.
  {
    const before = await stored(host)
    const start = mark()
    const cursor = await cursorOf(host)
    await host.inspector.run('wc.at = undefined; wc.pending = wc.call("ref", { choice: "b" }); return true')
    const progress = await after(start, (f) => f.type === 'progress')
    const held = await until(host, 'wc.at === "ref"')
    check('ref: the handler reached its slow work', held)
    check('ref: the page stream gets a progress frame with the yielded state, marked draft, at the old rev',
      progress !== null && progress.draft === true && progress.rev === before.rev && same(progress.state, { ...before.data, choice: 'b' }), JSON.stringify(progress))
    const mid = await stored(host)
    const midHttp = await host.post('/api/widgets/gen/call', { action: 'get' })
    const midFeed = await feedOf(host, cursor)
    const seen = await host.inspector.run('return wc.refSeen')
    check('ref: during the call, stored state and rev do not change', mid.rev === before.rev && same(mid.data, before.data), JSON.stringify({ before, mid }))
    check('ref: during the call, a query over HTTP reads the stored state', midHttp.status === 200 && same(midHttp.body.result, before.data) && midHttp.body.rev === before.rev, JSON.stringify(midHttp.body))
    check('ref: the yield has no change record', kinds(midFeed) === '', JSON.stringify(midFeed))
    check('ref: no data frame during the call', since(start).every((f) => f.type !== 'data'), JSON.stringify(since(start)))
    check('ref: after the yield, w.state reads the yielded state', same(seen, { ...before.data, choice: 'b' }), JSON.stringify(seen))
    await host.inspector.run('wc.release(); return true')
    const out = await host.inspector.run('return wc.pending')
    const done = await stored(host)
    const feed = await feedOf(host, cursor)
    const expect = { ...before.data, choice: 'b', status: 'complete' }
    check('ref: the caller gets the returned value, one rev step', out.ok && same(out.result, expect) && out.rev === before.rev + 1 && done.rev === before.rev + 1 && same(done.data, expect), JSON.stringify({ out, done }))
    check('ref: one state record with the action, then one call record with outcome ok',
      kinds(feed) === 'state,call' && feed[0].action === 'ref' && feed[0].rev === before.rev + 1 && feed[1].outcome === 'ok', JSON.stringify(feed))
    const data = await after(start, (f) => f.type === 'data' && f.rev === before.rev + 1)
    const types = since(start).map((f) => `${f.type}${f.type === 'progress' ? `:${String(f.draft)}` : ''}`)
    check('ref: the page gets one progress frame and then one data frame', data !== null && same(types, ['progress:true', 'data']), JSON.stringify(types))
  }

  // Reference shape verbatim, with ctx.timeout as the slow work.
  {
    const before = await stored(host)
    const start = mark()
    const out = await host.inspector.run('return wc.call("refSlow", { choice: "c" })')
    await after(start, (f) => f.type === 'data' && f.rev === before.rev + 1)
    const types = since(start).map((f) => f.type)
    check('refSlow: the reference shape with ctx.timeout commits once and sends progress first',
      out.ok && out.rev === before.rev + 1 && out.result.status === 'complete' && out.result.choice === 'c' && types[0] === 'progress', JSON.stringify({ out, types }))
  }

  // Yield, then throw: nothing commits, the finally runs, the page gets the drop frame.
  {
    const before = await stored(host)
    const start = mark()
    const cursor = await cursorOf(host)
    await host.inspector.run('wc.at = undefined; wc.finallyThrow = false; wc.pending = wc.call("throwy"); return true')
    await until(host, 'wc.at === "throwy"')
    const progress = await after(start, (f) => f.type === 'progress' && f.draft === true)
    await host.inspector.run('wc.release(); return true')
    const out = await host.inspector.run('return wc.pending')
    const done = await stored(host)
    const feed = await feedOf(host, cursor)
    const fin = await host.inspector.run('return wc.finallyThrow')
    const drop = await after(start, (f) => f.type === 'progress' && f.draft === false)
    check('throw: handler-error, nothing commits, only a call record',
      !out.ok && out.code === 'handler-error' && done.rev === before.rev && same(done.data, before.data) && kinds(feed) === 'call' && feed[0].outcome === 'handler-error',
      JSON.stringify({ out, done, feed }))
    check('throw: the finally of the generator ran', fin === true)
    check('throw: progress, then a drop frame (draft: false) with the stored state and rev',
      progress !== null && drop !== null && stream.frames.indexOf(drop) > stream.frames.indexOf(progress) && drop.rev === before.rev && same(drop.state, before.data),
      JSON.stringify(since(start)))
  }

  // Yield, then hang past timeoutMs: timeout, nothing commits, the drop frame comes.
  {
    const before = await stored(host)
    const start = mark()
    const cursor = await cursorOf(host)
    const t0 = Date.now()
    const out = await host.inspector.run('wc.finallyHang = false; return wc.call("hang")')
    const ms = Date.now() - t0
    const done = await stored(host)
    const feed = await feedOf(host, cursor)
    const drop = await after(start, (f) => f.type === 'progress' && f.draft === false)
    check('hang: timeout, nothing commits, only a call record',
      !out.ok && out.code === 'timeout' && done.rev === before.rev && same(done.data, before.data) && kinds(feed) === 'call' && feed[0].outcome === 'timeout',
      JSON.stringify({ out, ms, done, feed }))
    check('hang: the page gets the drop frame', drop !== null && drop.rev === before.rev && same(drop.state, before.data), JSON.stringify(since(start)))
    // An await that never ends holds the generator: return() queues behind it, so its finally cannot run.
    const fin = await host.inspector.run('return wc.finallyHang')
    console.log(`INFO hang: the call answered in ${String(ms)} ms; finally ran: ${String(fin)} (expected false: return() waits behind the open await)`)
  }

  // Yield in a loop with slow work between yields, past timeoutMs: timeout, and return() reaches the finally.
  {
    const before = await stored(host)
    const out = await host.inspector.run('wc.finallyLoop = false; return wc.call("slowLoop")')
    const fin = await until(host, 'wc.finallyLoop === true', 3_000)
    const done = await stored(host)
    check('slow loop: timeout, nothing commits, and the bounded return() runs the finally',
      !out.ok && out.code === 'timeout' && done.rev === before.rev && fin, JSON.stringify({ out, fin, done }))
  }

  // w.update, then a bare yield: progress is the draft; the return of undefined commits the draft.
  {
    const before = await stored(host)
    const start = mark()
    await host.inspector.run('wc.at = undefined; wc.pending = wc.call("bare"); return true')
    await until(host, 'wc.at === "bare"')
    const progress = await after(start, (f) => f.type === 'progress')
    const mid = await stored(host)
    check('bare yield: the progress frame carries the draft of w.update, and nothing is stored',
      progress !== null && progress.draft === true && progress.state?.b === (before.data.b ?? 0) + 1 && mid.rev === before.rev, JSON.stringify({ progress, mid }))
    await host.inspector.run('wc.release(); return true')
    const out = await host.inspector.run('return wc.pending')
    const done = await stored(host)
    check('bare yield: the draft commits once at the end', out.ok && done.rev === before.rev + 1 && done.data.b === (before.data.b ?? 0) + 1, JSON.stringify({ out, done }))
  }

  // A sync generator.
  {
    const before = await stored(host)
    const start = mark()
    const cursor = await cursorOf(host)
    const out = await host.inspector.run('return wc.call("sync")')
    await after(start, (f) => f.type === 'data' && f.rev === before.rev + 1)
    const done = await stored(host)
    const feed = await feedOf(host, cursor)
    const progress = since(start).find((f) => f.type === 'progress')
    check('sync generator: progress with the yield, one commit of the return',
      out.ok && out.result.sy === 2 && done.rev === before.rev + 1 && done.data.sy === 2 && progress?.state?.sy === 1 && kinds(feed) === 'state,call', JSON.stringify({ out, progress, feed }))
  }

  // A plain handler works as before.
  {
    const before = await stored(host)
    const start = mark()
    const cursor = await cursorOf(host)
    const out = await host.inspector.run('return wc.call("plain")')
    const feed = await feedOf(host, cursor)
    const data = await after(start, (f) => f.type === 'data' && f.rev === before.rev + 1)
    check('plain handler: one commit, no progress frame',
      out.ok && out.result.n === before.data.n + 1 && out.rev === before.rev + 1 && kinds(feed) === 'state,call' && data !== null && since(start).every((f) => f.type !== 'progress'),
      JSON.stringify({ out, feed }))
  }
  stream.close()
}

async function main() {
  const port = await freePort()
  const inspectPort = await freePort()
  console.log(`spike-generator: work folder ${work}, port ${String(port)}, inspector ${String(inspectPort)}`)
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
    console.log('spike-generator: pass')
    exitCode = 0
  } else {
    console.log(`spike-generator: fail: ${String(failed)} of ${String(results.length)} checks failed (host log ${logPath})`)
  }
} catch (error) {
  console.log(`spike-generator: fail: ${error instanceof Error ? error.stack : String(error)} (host log ${logPath})`)
} finally {
  for (const child of children) child.kill('SIGKILL')
}
process.exit(exitCode)
