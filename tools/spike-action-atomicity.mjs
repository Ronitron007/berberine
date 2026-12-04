#!/usr/bin/env node
/**
 * Spike `spike.atomicity`: measure how a widget action that writes more than once shows to its readers.
 *
 *   node tools/spike-action-atomicity.mjs --label <name> --out <file.json>
 *
 * The script measures. It does not assume which design is better. It runs the same scenarios against the design that
 * this checkout holds (`call_record`, `commit_at_end`, or `generator`), prints a table, and writes a JSON file.
 * It starts one CLI host (web profile) with a new DSH_HOME on free loopback ports, as tools/widgets-action-replay.mjs
 * does, registers the test widgets `review` and `review-gen` in the host over the inspector, and talks to the host with
 * scripted MCP clients (no model run). Each scenario runs RUNS times. A time gives the median, the minimum, and the
 * maximum. A count gives each value.
 *
 * It exits 0 when every scenario ran, also when a scenario shows a bad property. It exits 1 only when the harness
 * itself fails. It refuses to overwrite the out file. Needs `corepack pnpm run build:artifacts` first, and the machine
 * lock of CLAUDE.md `head.commands`.
 */
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pinnedExpression } from './in-host.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const requireFromMcp = createRequire(join(ROOT, 'deepwidgets/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)

/** Runs of each scenario. Each time gives the median, the minimum, and the maximum of these runs. */
const RUNS = 5
/** Calls of each throughput series. */
const THROUGHPUT_CALLS = 100
/** The operator's app port. The script never binds it. */
const USER_APP_PORT = 47615
/** Limit on a wait for a stream frame of a known rev. The frame is the signal; this only stops a hang. */
const FRAME_WAIT_LIMIT_MS = 3_000
/** Limit on a wait for the end signal of the `hangs` handler. */
const HANG_END_LIMIT_MS = 5_000
/** The brief asks for the state 1 s after the caller got the answer of `hangs`. A measuring point, not a wait for an event. */
const AFTER_ANSWER_MS = 1_000
/** The interval of the in-host stored-state reader. */
const STORED_SAMPLE_MS = 1
/** timeoutMs of widget_await in the await scenarios. A wait that reaches it gives status timeout, which is recorded. */
const AWAIT_LIMIT_MS = 15_000

// ---- arguments ----

const argv = process.argv.slice(2)
const flag = (name) => { const i = argv.indexOf(`--${name}`); return i === -1 ? undefined : argv[i + 1] }
const label = flag('label')
const outArg = flag('out')
if (typeof label !== 'string' || typeof outArg !== 'string') {
  console.error('usage: node tools/spike-action-atomicity.mjs --label <name> --out <file.json>')
  process.exit(2)
}
const outPath = resolve(outArg)
if (existsSync(outPath)) {
  console.error(`spike-action-atomicity: ${outPath} exists; each run writes a new file`)
  process.exit(2)
}

const work = await mkdtemp(join(process.env.SPIKE_ATOMICITY_TMP ?? tmpdir(), 'spike-atomicity-'))
const logPath = join(work, 'host.log')
const children = new Set()

// ---- host: the pattern of tools/widgets-action-replay.mjs ----

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer()
    server.once('error', fail)
    server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => done(port)) })
  })
}

function cdpSession(url) {
  return new Promise((done, fail) => {
    const socket = new WebSocket(url)
    const waiting = new Map()
    let next = 0
    socket.addEventListener('open', () => {
      done({
        send(method, params = {}) {
          next += 1
          const id = next
          socket.send(JSON.stringify({ id, method, params }))
          return new Promise((ok, no) => { waiting.set(id, { resolve: ok, reject: no }) })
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
      fail(new Error('debugger connection failed'))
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
    functionDeclaration: 'function () { if (this.length !== 1) throw new Error("Loader instances " + this.length); globalThis.__atomSpike = { loader: this[0] } }',
  })
  return {
    /** Evaluate an async function body in the host; `ws` is the spike scratch object. */
    async run(body) {
      const reply = await session.send('Runtime.evaluate', {
        expression: pinnedExpression(`(async (ws) => { ${body} })(globalThis.__atomSpike)`),
        awaitPromise: true,
        returnByValue: true,
      })
      return reply.result.value
    },
    close() { session.close() },
  }
}

async function startHost(home) {
  const port = await freePort()
  const inspectPort = await freePort()
  if (port === USER_APP_PORT || inspectPort === USER_APP_PORT) throw new Error(`port ${String(USER_APP_PORT)} belongs to the operator's app`)
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(logPath, { flags: 'a' })
  const child = spawn(process.execPath, [`--inspect=127.0.0.1:${String(inspectPort)}`, BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home, env: { ...process.env, DSH_HOME: home }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.add(child)
  child.once('exit', () => children.delete(child))
  child.stderr.pipe(out)
  const url = await new Promise((done, fail) => {
    let text = ''
    const timer = setTimeout(() => fail(new Error('the host did not print its URL in 90 s')), 90_000)
    child.stdout.on('data', (chunk) => {
      out.write(chunk)
      text += chunk
      const match = text.match(/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/)
      if (match) { clearTimeout(timer); done(match[1]) }
    })
    child.once('exit', (code) => { clearTimeout(timer); fail(new Error(`the host exited with ${String(code)}`)) })
  })
  const login = await fetch(url, { redirect: 'manual' })
  const cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
  if (cookie === '') throw new Error(`the login gave no cookie (${String(login.status)})`)
  const base = `http://127.0.0.1:${String(port)}`
  const inspector = await connectInspector(inspectPort)
  const stop = () => new Promise((done) => {
    inspector.close()
    if (child.exitCode !== null || child.signalCode !== null) return done()
    child.once('exit', () => done())
    child.kill('SIGTERM')
    setTimeout(() => child.kill('SIGKILL'), 10_000).unref()
  })
  return { base, cookie, inspector, stop }
}

// ---- MCP: the pattern of tools/widgets-mcp.mjs ----

function body(result) {
  if (result.structuredContent !== undefined) return result.structuredContent
  try { return JSON.parse(result.content?.[0]?.text ?? 'null') } catch { return null }
}

async function mcpClient(host, agent) {
  let answer
  // The bundles load after the URL prints; wait for the /mcp route. The 404 answer is the signal.
  for (let i = 0; i < 120; i += 1) {
    answer = await fetch(`${host.base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent, challenge: randomBytes(16).toString('base64url') }) })
    if (answer.status !== 404) break
    await sleep(500)
  }
  const issued = await answer.json().catch(() => null)
  if (typeof issued?.token !== 'string') throw new Error(`no MCP token for ${agent}: ${String(answer.status)}`)
  const client = new Client({ name: agent, version: '0.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${host.base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
  const tool = async (name, args) => body(await client.callTool({ name, arguments: args }))
  return { client, tool, agentId: issued.agentId }
}

// ---- the page stream: the reader of tools/widgets-runtime.mjs ----

function openStream(host, path, onFrame) {
  const frames = []
  const waiters = []
  const controller = new AbortController()
  const done = (async () => {
    const response = await fetch(host.base + path, { headers: { cookie: host.cookie, accept: 'text/event-stream' }, signal: controller.signal })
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
          const frame = { at: performance.now(), frame: JSON.parse(line.slice(6)) }
          frames.push(frame)
          onFrame?.(frame)
          for (const waiter of [...waiters]) if (waiter.test(frame.frame)) { waiters.splice(waiters.indexOf(waiter), 1); waiter.resolve(frame) }
        }
      }
    }
    return 'ended'
  })().catch((error) => (error.name === 'AbortError' ? 'aborted' : `error: ${error.message}`))
  return {
    frames,
    done,
    close: () => controller.abort(),
    next(test, after, ms) {
      const found = frames.slice(after).find((f) => test(f.frame))
      if (found) return Promise.resolve(found)
      return new Promise((done2) => {
        const waiter = { test, resolve: done2 }
        waiters.push(waiter)
        setTimeout(() => { const i = waiters.indexOf(waiter); if (i !== -1) { waiters.splice(i, 1); done2(null) } }, ms)
      })
    },
  }
}

// ---- the test widgets ----

const WIDGETS = `
  const pause = (ms) => new Promise((done) => setTimeout(done, ms))
  // SLOW_WORK_MS: a planted delay. It stands in for slow work of a handler between two writes, such as a fetch or a model call.
  const SLOW_WORK_MS = 300
  // HANG_MS: a planted delay past the timeoutMs (300) of the action hangs, so the handler outlives its call.
  const HANG_MS = 1000
  const pending = { choice: null, status: 'pending' }
  ws.def = {
    slug: 'review', title: 'Review', program: 'root = Card([])', initialState: pending, timeoutMs: 5000,
    actions: [
      { name: 'reset', kind: 'mutation', handler: (_a, w) => w.update(() => ({ choice: null, status: 'pending' })) },
      { name: 'one', kind: 'mutation', handler: async (a, w) => { await w.update((s) => ({ ...s, choice: a.choice, status: 'complete' })); return 'done' } },
      { name: 'two', kind: 'mutation', handler: async (a, w) => {
        await w.update((s) => ({ ...s, choice: a.choice })); await pause(SLOW_WORK_MS)
        await w.update((s) => ({ ...s, status: 'complete' })); return 'done' } },
      { name: 'throws', kind: 'mutation', handler: async (a, w) => {
        await w.update((s) => ({ ...s, choice: a.choice })); throw new Error('throws on purpose after a write') } },
      { name: 'hangs', kind: 'mutation', timeoutMs: 300, handler: async (a, w) => {
        try { await w.update((s) => ({ ...s, choice: a.choice })); await pause(HANG_MS) } finally { ws.hangEnd?.(Date.now()) } } },
      { name: 'twoFast', kind: 'mutation', handler: async (a, w) => {
        await w.update((s) => ({ ...s, choice: a.choice })); await w.update((s) => ({ ...s, status: 'complete' })); return 'done' } },
      { name: 'get', kind: 'query', handler: (_a, w) => w.state },
    ],
  }
  // The generator form. A separate widget, so a refusal does not stop the other scenarios.
  ws.genDef = {
    slug: 'review-gen', title: 'Review gen', program: 'root = Card([])', initialState: pending, timeoutMs: 5000,
    actions: [
      { name: 'reset', kind: 'mutation', handler: (_a, w) => w.update(() => ({ choice: null, status: 'pending' })) },
      { name: 'gen', kind: 'mutation', handler: async function* (a, w) {
        yield { ...w.state, choice: a.choice }
        await pause(SLOW_WORK_MS)
        return { ...w.state, choice: a.choice, status: 'complete' } } },
      { name: 'get', kind: 'query', handler: (_a, w) => w.state },
    ],
  }
  ws.fiber = ws.loader.ctx.plugin({ name: 'spike-atomicity', inject: ['widgets'], apply(ctx) {
    ws.ctx = ctx
    ctx.widgets.register(ws.def)
    try { ctx.widgets.register(ws.genDef); ws.genRegistered = true } catch (error) { ws.genRegistered = false; ws.genRegisterError = String(error?.message ?? error) }
  } })
  await ws.fiber
  return { slugs: ws.ctx.widgets.list().map((w) => w.slug), genRegistered: ws.genRegistered, genRegisterError: ws.genRegisterError ?? null,
    node: process.versions.node, electron: process.versions.electron ?? null }
`

// ---- measures ----

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2 }
const round = (x) => Math.round(x * 10) / 10
const time = (values) => ({ type: 'time', unit: 'ms', median: round(median(values)), min: round(Math.min(...values)), max: round(Math.max(...values)), runs: values.map(round) })
const count = (values) => ({ type: 'count', values, ...(values.every((v) => v === values[0]) ? { value: values[0] } : { varies: true }) })
const bool = (values) => ({ type: 'bool', values, any: values.some(Boolean), all: values.every(Boolean) })
const value = (values) => ({ type: 'value', values, ...(values.every((v) => JSON.stringify(v) === JSON.stringify(values[0])) ? { value: values[0] } : { varies: true }) })
const unsupported = (reason) => ({ type: 'unsupported', reason })

const halfDone = (state, choice) => state?.choice === choice && state?.status === 'pending'
const classify = (state, choice) => halfDone(state, choice) ? 'half_done' : state?.choice === choice && state?.status === 'complete' ? 'complete' : `other:${JSON.stringify(state)}`
const recordView = (change) => ({ kind: change.kind, ...(change.action === undefined ? {} : { action: change.action }), ...(change.outcome === undefined ? {} : { outcome: change.outcome }), ...(change.rev === undefined ? {} : { rev: change.rev }) })

let host
let caller
let reader
let waiter
let nextRequest = 0
const requestId = () => { nextRequest += 1; return `spike-${String(nextRequest)}` }

async function describe(slug, client = reader) {
  const d = await client.tool('widget_describe', { slug })
  return { rev: d?.rev, state: d?.state }
}

/** Put the widget back to the pending state, then take a cursor and the rev. */
async function prepare(slug) {
  const reset = await caller.tool('widget_call', { slug, action: 'reset', args: {}, requestId: requestId() })
  if (reset?.error !== undefined) throw new Error(`reset of ${slug} failed: ${JSON.stringify(reset)}`)
  const { cursor } = await reader.tool('widget_changes', {})
  const { rev, state } = await describe(slug)
  if (state?.choice !== null || state?.status !== 'pending') throw new Error(`reset of ${slug} gave ${JSON.stringify(state)}`)
  return { cursor, rev }
}

async function records(slug, cursor) {
  const out = await reader.tool('widget_changes', { since: cursor })
  if (out?.reset === true) throw new Error('widget_changes gave reset inside one run')
  return out.changes.filter((c) => c.slug === slug).map(recordView)
}
const kindCount = (list, kind) => list.filter((r) => r.kind === kind).length

/** Call through MCP as the caller agent. */
async function callAction(slug, action, args) {
  const t0 = performance.now()
  const answer = await caller.tool('widget_call', { slug, action, args, requestId: requestId() })
  return { t0, t1: performance.now(), answer }
}
const answerView = (answer) => answer?.error !== undefined ? { error: answer.error.code, ...(answer.error.rev === undefined ? {} : { rev: answer.error.rev }) } : { result: answer?.result ?? null, rev: answer?.rev }

/**
 * Watch the page stream of `slug` during one call. For each `data` frame, the page runs its query `get`, as the widget
 * page does; the watch keeps that answer. A frame that carries a state itself is checked too.
 */
function pageWatch(stream, slug, choice) {
  const start = stream.frames.length
  const reads = []
  let open = true
  const onFrame = (f) => {
    if (!open) return
    if (halfDone(f.frame.state ?? f.frame.data ?? f.frame.value, choice)) f.halfDoneInFrame = true
    if (f.frame.type === 'data') {
      reads.push(fetch(`${host.base}/api/widgets/${slug}/call`, { method: 'POST', headers: { cookie: host.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'get' }) })
        .then((r) => r.json()).then((b) => { f.pageState = b?.result }).catch(() => undefined))
    }
  }
  stream.listeners.add(onFrame)
  return {
    /** Wait for the frame of `rev` (the signal that the stream caught up), then stop. */
    async end(rev) {
      if (rev !== undefined) await stream.next((frame) => frame.type === 'data' && frame.rev >= rev, start, FRAME_WAIT_LIMIT_MS)
      open = false
      stream.listeners.delete(onFrame)
      await Promise.all(reads)
      const frames = stream.frames.slice(start)
      return {
        frames: frames.length,
        frameTypes: frames.map((f) => f.frame.type),
        halfDone: frames.some((f) => f.halfDoneInFrame === true || halfDone(f.pageState, choice)),
      }
    },
  }
}

/** Sample the state through widget_describe, as often as the reader can, until `stop()`. */
function sampler(slug, choice) {
  let running = true
  let samples = 0
  let seen = false
  const times = []
  const loop = (async () => {
    while (running) {
      const t = performance.now()
      const { state } = await describe(slug)
      times.push(performance.now() - t)
      samples += 1
      if (halfDone(state, choice)) seen = true
    }
  })()
  return { async stop() { running = false; await loop; return { samples, halfDone: seen, describeMs: median(times) } } }
}

/**
 * Sample the stored state in the host: `ctx.widgets.get` reads the storage domain. It reads every STORED_SAMPLE_MS
 * until `stop()`, so it sees each stored state that stays longer than that.
 */
async function storedSampler(slug, choice) {
  await host.inspector.run(`
    const s = ws.stored = { run: true, samples: 0, seen: false }
    s.loop = (async () => {
      while (s.run) {
        const d = ws.ctx.widgets.get(${JSON.stringify(slug)}).data
        s.samples += 1
        if (d?.choice === ${JSON.stringify(choice)} && d?.status === 'pending') s.seen = true
        // STORED_SAMPLE_MS between reads, so the reader does not starve the host and skew the times it measures.
        await new Promise((done) => setTimeout(done, ${String(STORED_SAMPLE_MS)}))
      }
    })()
    return true`)
  return {
    stop: () => host.inspector.run('ws.stored.run = false; await ws.stored.loop; return { samples: ws.stored.samples, halfDone: ws.stored.seen }'),
  }
}

// ---- scenarios ----

async function oneWrite(slug = 'review') {
  const runs = []
  for (let i = 0; i < RUNS; i += 1) {
    const { cursor, rev } = await prepare(slug)
    const { answer } = await callAction(slug, 'one', { choice: `a${String(i)}` })
    const after = await describe(slug)
    const list = await records(slug, cursor)
    runs.push({ revDelta: after.rev - rev, state: kindCount(list, 'state'), call: kindCount(list, 'call'), caller: answerView(answer), records: list })
  }
  return {
    rev_delta: count(runs.map((r) => r.revDelta)), state_records: count(runs.map((r) => r.state)), call_records: count(runs.map((r) => r.call)),
    caller_got: value(runs.map((r) => r.caller)), records: value(runs.map((r) => r.records)),
  }
}

async function twoWrite(stream) {
  const slug = 'review'
  const runs = []
  for (let i = 0; i < RUNS; i += 1) {
    const choice = `b${String(i)}`
    const { cursor, rev } = await prepare(slug)
    const page = pageWatch(stream, slug, choice)
    const stored = await storedSampler(slug, choice)
    const sample = sampler(slug, choice)
    const { t0, t1, answer } = await callAction(slug, 'two', { choice })
    const sampled = await sample.stop()
    const storedSeen = await stored.stop()
    const after = await describe(slug)
    const watched = await page.end(after.rev)
    const list = await records(slug, cursor)
    runs.push({ ms: t1 - t0, sampled, storedSeen, watched, revDelta: after.rev - rev, list, answer: answerView(answer), final: after.state })
  }
  // The same call with no reader: the readers above share the host with the call, so they can stretch its wall time.
  const bare = []
  for (let i = 0; i < RUNS; i += 1) {
    await prepare(slug)
    const { t0, t1 } = await callAction(slug, 'two', { choice: `bn${String(i)}` })
    bare.push(t1 - t0)
  }
  return {
    half_done_seen: bool(runs.map((r) => r.sampled.halfDone)),
    describe_samples: count(runs.map((r) => r.sampled.samples)),
    stored_half_done_seen: bool(runs.map((r) => r.storedSeen.halfDone)),
    stored_samples: count(runs.map((r) => r.storedSeen.samples)),
    rev_delta: count(runs.map((r) => r.revDelta)),
    state_records: count(runs.map((r) => kindCount(r.list, 'state'))),
    call_records: count(runs.map((r) => kindCount(r.list, 'call'))),
    page_frames: count(runs.map((r) => r.watched.frames)),
    page_frame_types: value(runs.map((r) => r.watched.frameTypes)),
    page_half_done_seen: bool(runs.map((r) => r.watched.halfDone)),
    call_wall_with_readers: time(runs.map((r) => r.ms)),
    call_wall_no_readers: time(bare),
    describe_ms_during_call: time(runs.map((r) => r.sampled.describeMs)),
    caller_got: value(runs.map((r) => r.answer)),
    final_state: value(runs.map((r) => classify(r.final, `b${String(runs.indexOf(r))}`))),
    records: value(runs.map((r) => r.list)),
  }
}

async function writeThenThrow() {
  const slug = 'review'
  const runs = []
  for (let i = 0; i < RUNS; i += 1) {
    const choice = `c${String(i)}`
    const { cursor, rev } = await prepare(slug)
    const { answer } = await callAction(slug, 'throws', { choice })
    const after = await describe(slug)
    const list = await records(slug, cursor)
    runs.push({ code: answer?.error?.code ?? 'no-error', kept: after.state?.choice === choice, state: after.state, revDelta: after.rev - rev, list })
  }
  return {
    error_code: value(runs.map((r) => r.code)), choice_kept: bool(runs.map((r) => r.kept)), state_after: value(runs.map((r) => r.state)),
    rev_delta: count(runs.map((r) => r.revDelta)), state_records: count(runs.map((r) => kindCount(r.list, 'state'))),
    call_records: count(runs.map((r) => kindCount(r.list, 'call'))), records: value(runs.map((r) => r.list)),
  }
}

async function writeThenTimeout() {
  const slug = 'review'
  const runs = []
  for (let i = 0; i < RUNS; i += 1) {
    const choice = `d${String(i)}`
    const { cursor, rev } = await prepare(slug)
    await host.inspector.run('ws.hangDone = new Promise((done) => { ws.hangEnd = done }); return true')
    const { t1, answer } = await callAction(slug, 'hangs', { choice })
    const atAnswer = await describe(slug)
    // The real signal: the handler of hangs ended (its finally ran). Bounded, so a hang stops the run.
    const ended = await host.inspector.run(`return await Promise.race([ws.hangDone.then(() => true), new Promise((done) => setTimeout(() => done(false), ${String(HANG_END_LIMIT_MS)}))])`)
    const left = AFTER_ANSWER_MS - (performance.now() - t1)
    if (left > 0) await sleep(left)
    const later = await describe(slug)
    const list = await records(slug, cursor)
    runs.push({ code: answer?.error?.code ?? 'no-error', answer: answerView(answer), atAnswer, later, ended, revDelta: later.rev - rev, list, choice })
  }
  return {
    error_code: value(runs.map((r) => r.code)), caller_got: value(runs.map((r) => r.answer)),
    choice_kept_at_answer: bool(runs.map((r) => r.atAnswer.state?.choice === r.choice)),
    state_at_answer: value(runs.map((r) => r.atAnswer.state)),
    handler_end_signal_seen: bool(runs.map((r) => r.ended)),
    state_1s_after_answer: value(runs.map((r) => r.later.state)),
    choice_kept_1s_after: bool(runs.map((r) => r.later.state?.choice === r.choice)),
    rev_delta: count(runs.map((r) => r.revDelta)), state_records: count(runs.map((r) => kindCount(r.list, 'state'))),
    call_records: count(runs.map((r) => kindCount(r.list, 'call'))), records: value(runs.map((r) => r.list)),
  }
}

async function awaitOn(kind) {
  const slug = 'review'
  const runs = []
  for (let i = 0; i < RUNS; i += 1) {
    const choice = `e${kind}${String(i)}`
    const { cursor } = await prepare(slug)
    let tWait = 0
    const waited = waiter.tool('widget_await', { since: cursor, slugs: [slug], kinds: [kind], actions: ['two'], timeoutMs: AWAIT_LIMIT_MS })
      .then(async (answer) => { tWait = performance.now(); return { answer, after: await describe(slug, waiter) } })
    const { t0, t1 } = await callAction(slug, 'two', { choice })
    const { answer, after } = await waited
    if (answer?.error !== undefined) {
      if (answer.error.code === 'invalid-args') return { unsupported: unsupported(`widget_await refused kinds ['${kind}']: ${answer.error.message}`) }
      throw new Error(`widget_await failed: ${JSON.stringify(answer)}`)
    }
    runs.push({ status: answer.status, fromStart: tWait - t0, fromEnd: tWait - t1, list: (answer.changes ?? []).map(recordView), state: classify(after.state, choice) })
  }
  return {
    wait_status: value(runs.map((r) => r.status)),
    call_start_to_wait_answer: time(runs.map((r) => r.fromStart)),
    call_end_to_wait_answer: time(runs.map((r) => r.fromEnd)),
    records_in_answer: value(runs.map((r) => r.list)),
    describe_after_wait: value(runs.map((r) => r.state)),
  }
}

async function throughput() {
  const slug = 'review'
  const out = {}
  for (const action of ['twoFast', 'one']) {
    const runs = []
    for (let i = 0; i < RUNS; i += 1) {
      const { cursor, rev } = await prepare(slug)
      const t0 = performance.now()
      let failed = 0
      for (let n = 0; n < THROUGHPUT_CALLS; n += 1) {
        const answer = await caller.tool('widget_call', { slug, action, args: { choice: `t${String(n)}` }, requestId: requestId() })
        if (answer?.error !== undefined) failed += 1
      }
      const ms = performance.now() - t0
      const after = await describe(slug)
      const list = await records(slug, cursor)
      runs.push({ ms, revDelta: after.rev - rev, records: list.length, state: kindCount(list, 'state'), call: kindCount(list, 'call'), failed })
    }
    out[action] = {
      calls: { type: 'count', value: THROUGHPUT_CALLS }, wall: time(runs.map((r) => r.ms)), rev_delta: count(runs.map((r) => r.revDelta)),
      records: count(runs.map((r) => r.records)), state_records: count(runs.map((r) => r.state)), call_records: count(runs.map((r) => r.call)),
      failed_calls: count(runs.map((r) => r.failed)),
    }
  }
  return out
}

/** The generator form. Unsupported when the widget did not register, or a call does not end with the returned state. */
async function generatorProgress(genRegistered, genRegisterError, stream) {
  const slug = 'review-gen'
  const names = ['page_saw_yield', 'describe_saw_yield', 'rev_delta', 'state_records', 'call_records', 'half_done_seen', 'records', 'caller_got']
  const none = (reason) => ({ supported: false, reason, ...Object.fromEntries(names.map((n) => [n, unsupported(reason)])) })
  if (!genRegistered) return none(`register refused the generator widget: ${String(genRegisterError)}`)
  const runs = []
  for (let i = 0; i < RUNS; i += 1) {
    const choice = `g${String(i)}`
    const { cursor, rev } = await prepare(slug)
    const page = pageWatch(stream, slug, choice)
    const stored = await storedSampler(slug, choice)
    const sample = sampler(slug, choice)
    const { answer } = await callAction(slug, 'gen', { choice })
    const sampled = await sample.stop()
    const storedSeen = await stored.stop()
    const after = await describe(slug)
    const watched = await page.end(after.rev)
    const list = await records(slug, cursor)
    if (answer?.error !== undefined || after.state?.status !== 'complete' || after.state?.choice !== choice) {
      return none(`the call did not end with the returned state: answer ${JSON.stringify(answerView(answer))}, state ${JSON.stringify(after.state)}, rev delta ${String(after.rev - rev)}, records ${JSON.stringify(list)}`)
    }
    // The stored-state reader (ctx.widgets.get in the host) tells a stored half-done state from a progress view.
    // The sampler of widget_describe shows what an agent sees.
    runs.push({ page: watched.halfDone, describe: sampled.halfDone, stored: storedSeen.halfDone, revDelta: after.rev - rev, list, answer: answerView(answer) })
  }
  return {
    supported: true,
    page_saw_yield: bool(runs.map((r) => r.page)), describe_saw_yield: bool(runs.map((r) => r.describe)),
    rev_delta: count(runs.map((r) => r.revDelta)), state_records: count(runs.map((r) => kindCount(r.list, 'state'))),
    call_records: count(runs.map((r) => kindCount(r.list, 'call'))),
    half_done_seen: bool(runs.map((r) => r.stored)),
    records: value(runs.map((r) => r.list)), caller_got: value(runs.map((r) => r.answer)),
  }
}

async function existingHandlers() {
  const before = await describe('sample')
  const answer = await caller.tool('widget_call', { slug: 'sample', action: 'add', args: { by: 1 }, requestId: requestId() })
  const after = await describe('sample')
  const works = answer?.error === undefined && after.state?.count === (before.state?.count ?? 0) + 1
  return { sample_add_works: { type: 'bool', value: works }, caller_got: { type: 'value', value: answerView(answer) }, rev_delta: { type: 'count', value: after.rev - before.rev } }
}

// ---- table ----

function cell(m) {
  if (m === undefined) return ''
  if (m.type === 'unsupported') return 'unsupported'
  if (m.type === 'time') return `${String(m.median)} ms (${String(m.min)}..${String(m.max)})`
  if (m.type === 'count') return m.value !== undefined ? String(m.value) : `varies ${m.values.join('/')}`
  if (m.type === 'bool') return m.values === undefined ? String(m.value) : m.all ? 'true' : m.any ? `some (${String(m.values.filter(Boolean).length)}/${String(m.values.length)})` : 'false'
  if (m.type === 'value') { const v = m.value !== undefined ? m.value : m.values; const t = JSON.stringify(v); return t.length > 70 ? `${t.slice(0, 67)}...` : t }
  return JSON.stringify(m)
}

function printTable(scenarios) {
  const rows = []
  for (const [scenario, metrics] of Object.entries(scenarios)) {
    const walk = (prefix, obj) => {
      for (const [key, m] of Object.entries(obj)) {
        if (key === 'records' || key === 'page_frame_types' || key === 'supported' || key === 'reason') continue
        if (m !== null && typeof m === 'object' && m.type === undefined) walk(`${prefix}${key}.`, m)
        else rows.push([scenario, `${prefix}${key}`, m?.type ?? '', cell(m)])
      }
    }
    walk('', metrics)
  }
  const widths = [0, 1, 2].map((c) => Math.max(...rows.map((r) => r[c].length), 8))
  for (const r of rows) console.log(`${r[0].padEnd(widths[0])}  ${r[1].padEnd(widths[1])}  ${r[2].padEnd(widths[2])}  ${r[3]}`)
}

// ---- main ----

let exitCode = 1
try {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
  console.log(`spike-action-atomicity: label ${label}, HEAD ${head}, work folder ${work}`)
  host = await startHost(join(work, 'home'))
  const setup = await host.inspector.run(WIDGETS)
  if (!setup.slugs.includes('review')) throw new Error(`the widget review did not register: ${JSON.stringify(setup)}`)
  caller = await mcpClient(host, 'spike-caller')
  reader = await mcpClient(host, 'spike-reader')
  waiter = await mcpClient(host, 'spike-waiter')
  const streams = {}
  for (const slug of ['review', ...(setup.genRegistered ? ['review-gen'] : [])]) {
    streams[slug] = openStream(host, `/api/widgets/${slug}/stream`, (f) => { for (const fn of [...streams[slug].listeners]) fn(f) })
    streams[slug].listeners = new Set()
    if ((await streams[slug].next((f) => f.type === 'hello', 0, 10_000)) === null) throw new Error(`no hello frame on the stream of ${slug}`)
  }

  const scenarios = {}
  const step = async (name, fn) => { console.log(`spike-action-atomicity: ${name}`); scenarios[name] = await fn() }
  await step('one_write', () => oneWrite())
  await step('two_write', () => twoWrite(streams.review))
  await step('write_then_throw', () => writeThenThrow())
  await step('write_then_timeout', () => writeThenTimeout())
  await step('await_on_state', () => awaitOn('state'))
  await step('await_on_call', () => awaitOn('call'))
  await step('throughput', () => throughput())
  await step('generator_progress', () => generatorProgress(setup.genRegistered, setup.genRegisterError, streams['review-gen']))
  await step('existing_handlers', () => existingHandlers())
  for (const s of Object.values(streams)) s.close()

  const result = {
    label, head, at: new Date().toISOString(), runs: RUNS,
    host: { kind: 'cli', node: setup.node, electron: setup.electron, note: setup.electron === null ? 'CLI host: no Electron' : undefined },
    harness_node: process.versions.node,
    planted_delays_ms: { SLOW_WORK_MS: 300, HANG_MS: 1000, hangs_timeoutMs: 300 },
    scenarios,
  }
  printTable(scenarios)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx' })
  console.log(`spike-action-atomicity: wrote ${outPath}`)
  exitCode = 0
} catch (error) {
  console.log(`spike-action-atomicity: harness failed: ${error instanceof Error ? error.stack : String(error)} (host log ${logPath})`)
} finally {
  for (const c of [caller, reader, waiter]) await c?.client.close().catch(() => undefined)
  await host?.stop()
  for (const child of children) child.kill('SIGKILL')
}
process.exit(exitCode)
