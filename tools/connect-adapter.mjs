#!/usr/bin/env node
/**
 * Host check of the stdio adapter berberine-mcp (connect.adapter). It boots the CLI host (web profile) on a free
 * loopback port with a temp home and runs `node berberine/mcp/lib/adapter.js --app test-app`:
 * process A: tools/list gives widget_list; mcpSettings.lastRequests()['test-app'] is absent before and a time after;
 * a legacy initialize + notifications/initialized and a modern server/discover answer; after a host restart with a new
 * nonce, tools/list works on the same adapter; stdin end exits 0; stdout held only the answer lines and one notice.
 * agent_fixes.app: initialize gives tools.listChanged true. The first host gives no notifications/tools/list_changed, and
 * the host after the restart gives one, before the answer of id 2.
 * first_run.connect.seen: the time of 'test-app' just before the restart is the same time after the restart, on the same
 * DSH_HOME; a tools/list with --app berberine-check gets no time.
 * process B: a fake server with a wrong proof gets zero /mcp POSTs and id 3 gets -32001. No --app exits 2.
 * process C (turn_delivery.acceptance): a widget_await of 45 s with no change gives timeout; a notifications/cancelled
 * during a second wait brings the listener count of the host back; a SIGKILL of the host during a wait gives
 * outcome-unknown, and after the host starts again the same cursor gives reset.
 * Prints `connect-adapter: pass` and exits 0 only when every check passes. Needs `corepack pnpm run build:artifacts` first.
 */
import { spawn } from 'node:child_process'
import { createWriteStream, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pinnedExpression } from './in-host.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const ADAPTER = join(ROOT, 'berberine/mcp/lib/adapter.js')
/** The send budget of one adapter message: the kill case kills the host after it. */
const { SEND_BUDGET_MS } = await import(pathToFileURL(ADAPTER).href)
const work = await mkdtemp(join(process.env.CONNECT_ADAPTER_TMP ?? tmpdir(), 'connect-adapter-'))
const home = join(work, 'home')
const logPath = join(work, 'host.log')
const results = []
const children = []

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

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
async function until(what, test, ms = 30_000) {
  const end = Date.now() + ms
  for (;;) {
    const value = await test()
    if (value) return value
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`)
    await sleep(50)
  }
}

// ---- inspector: the Loader lookup of tools/widgets-runtime.mjs ----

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
    functionDeclaration: 'function () { if (this.length !== 1) throw new Error("Loader instances " + this.length); globalThis.__mcpCheck = { loader: this[0] } }',
  })
  return {
    /** Evaluate an async function body in the host; `mc` is the check scratch object. */
    async run(body) {
      const reply = await session.send('Runtime.evaluate', { expression: pinnedExpression(`(async (mc) => { ${body} })(globalThis.__mcpCheck)`), awaitPromise: true, returnByValue: true })
      return reply.result.value
    },
    close() { session.close() },
  }
}

async function startHost(port, inspectPort) {
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(logPath, { flags: 'a' })
  const child = spawn(process.execPath, [`--inspect=127.0.0.1:${String(inspectPort)}`, BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home, env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.push(child)
  child.stderr.pipe(out)
  await new Promise((resolve, reject) => {
    let text = ''
    const timer = setTimeout(() => reject(new Error('the host did not print its URL in 90 s')), 90_000)
    child.stdout.on('data', (chunk) => {
      out.write(chunk)
      text += chunk
      if (/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/.test(text)) { clearTimeout(timer); resolve() }
    })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the host exited with ${String(code)}`)) })
  })
  return child
}

const portFile = () => { try { return JSON.parse(readFileSync(join(home, 'berberine', 'mcp.json'), 'utf8')) } catch { return undefined } }

function adapter(env, args = ['--app', 'test-app']) {
  const child = spawn(process.execPath, [ADAPTER, ...args], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] })
  children.push(child)
  const lines = []
  let raw = ''
  let err = ''
  child.stdout.on('data', (chunk) => {
    raw += chunk
    for (;;) {
      const i = raw.indexOf('\n')
      if (i === -1) break
      lines.push(raw.slice(0, i))
      raw = raw.slice(i + 1)
    }
  })
  child.stderr.on('data', (chunk) => { err += chunk })
  const exit = new Promise((done) => child.once('exit', (code) => done(code)))
  return { child, lines, exit, err: () => err, send: (m) => child.stdin.write(`${JSON.stringify(m)}\n`) }
}
const parsed = (a) => a.lines.map((line) => { try { return JSON.parse(line) } catch { return { unparsable: line } } })
const answerOf = (a, id) => parsed(a).find((m) => m.id === id)
/** The places of the `notifications/tools/list_changed` lines of an adapter (agent_fixes.app). */
const noticesOf = (a) => parsed(a).flatMap((m, at) => m.method === 'notifications/tools/list_changed' ? [at] : [])

/** agent_fixes.app: the lines of an adapter that served a host, a restart, and the request of id 2 to the next host. */
function noticeCheck(a) {
  const notices = noticesOf(a)
  check('agent_fixes.app: the host after the restart gives one tools/list_changed, before the answer of id 2',
    notices.length === 1 && notices[0] < parsed(a).findIndex((m) => m.id === 2), JSON.stringify(parsed(a).map((m) => m.method ?? m.id)))
  check('stdout held only answer lines and the notice',
    parsed(a).every((m, at) => m.jsonrpc === '2.0' && (m.id !== undefined || at === notices[0])), a.lines.join('\n').slice(0, 300))
}

const LAST = `
  const fiber = mc.loader.ctx.plugin({ name: 'connect-adapter-check', inject: ['mcpSettings'], apply(ctx) { mc.ctx = ctx } })
  await fiber
  const value = mc.ctx.mcpSettings.lastRequests()
  await fiber.dispose()
  return value
`

async function main() {
  // No --app: usage, exit 2.
  const bare = adapter({ BERBERINE_HOME: home, DSH_HOME: home }, [])
  check('no --app exits 2', (await bare.exit) === 2 && bare.lines.length === 0)

  const port = await freePort()
  let inspectPort = await freePort()
  let host = await startHost(port, inspectPort)
  const first = await until('the port file', () => portFile())
  const inspector = await connectInspector(inspectPort)
  const before = await inspector.run(LAST)
  check("lastRequests()['test-app'] is absent before", before['test-app'] === undefined, JSON.stringify(before))

  const a = adapter({ BERBERINE_HOME: home, DSH_HOME: home })
  a.send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
  const one = await until('tools/list id 1', () => answerOf(a, 1))
  check('tools/list -> id 1 has widget_list', one.result?.tools?.some((t) => t.name === 'widget_list'), JSON.stringify(one).slice(0, 200))
  const after = await inspector.run(LAST)
  check("lastRequests()['test-app'] is a finite time after", Number.isFinite(after['test-app']), JSON.stringify(after))

  a.send({ jsonrpc: '2.0', id: 10, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'check', version: '0' } } })
  const init = await until('initialize', () => answerOf(a, 10))
  check('legacy initialize answers', typeof init.result?.protocolVersion === 'string', JSON.stringify(init).slice(0, 200))
  check('agent_fixes.app: initialize tells the chat app that the tools can change', init.result?.capabilities?.tools?.listChanged === true, JSON.stringify(init.result?.capabilities))
  a.send({ jsonrpc: '2.0', method: 'notifications/initialized' })
  a.send({ jsonrpc: '2.0', id: 11, method: 'server/discover', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'check', version: '0' } } } })
  const discover = await until('server/discover', () => answerOf(a, 11))
  check('modern server/discover answers', discover.result !== undefined, JSON.stringify(discover).slice(0, 200))
  check('agent_fixes.app: the first host of a connection gives no tools/list_changed', noticesOf(a).length === 0, a.lines.join('\n').slice(0, 300))
  // The calls above came within 60 s of the first write, so only the write at the stop of the host keeps this time.
  const stopped = (await inspector.run(LAST))['test-app']
  inspector.close()

  // Restart the host on the same home: new nonce, the same adapter works.
  host.kill('SIGTERM')
  await new Promise((done) => host.once('exit', done))
  inspectPort = await freePort()
  host = await startHost(port, inspectPort)
  await until('a port file with a new nonce', () => { const f = portFile(); return f !== undefined && f.nonce !== first.nonce })
  const restarted = await connectInspector(inspectPort)
  const kept = await restarted.run(LAST)
  check("first_run.connect.seen: after a host restart on the same DSH_HOME, lastRequests()['test-app'] is the time before the stop",
    Number.isFinite(stopped) && kept['test-app'] === stopped, JSON.stringify({ stopped, kept }))
  const probe = adapter({ BERBERINE_HOME: home, DSH_HOME: home }, ['--app', 'berberine-check'])
  probe.send({ jsonrpc: '2.0', id: 20, method: 'tools/list', params: {} })
  const probed = await until('tools/list id 20 of berberine-check', () => answerOf(probe, 20))
  probe.child.stdin.end()
  await probe.exit
  const checked = await restarted.run(LAST)
  check("first_run.connect.check: a tools/list of --app berberine-check works and gets no time",
    probed.result?.tools?.some((t) => t.name === 'widget_list') && checked['berberine-check'] === undefined, JSON.stringify(checked))
  restarted.close()
  a.send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
  const two = await until('tools/list id 2', () => answerOf(a, 2), 20_000)
  check('after a host restart tools/list id 2 works on the same adapter', two.result?.tools?.some((t) => t.name === 'widget_list'), JSON.stringify(two).slice(0, 200))
  a.child.stdin.end()
  check('stdin end -> exit 0', (await a.exit) === 0)
  noticeCheck(a)

  // Process B: a wrong proof gets no /mcp POST.
  let mcpPosts = 0
  const fake = createHttpServer((req, res) => {
    if (req.url === '/mcp/token') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ token: 'tok', proof: '0'.repeat(64) })); return }
    mcpPosts += 1
    res.writeHead(500); res.end()
  })
  await new Promise((done) => fake.listen(0, '127.0.0.1', done))
  const fakeHome = join(work, 'fake-home')
  mkdirSync(join(fakeHome, 'berberine'), { recursive: true })
  writeFileSync(join(fakeHome, 'berberine', 'mcp.json'), JSON.stringify({ port: fake.address().port, nonce: 'fixture-nonce', pid: 1, started: 0 }))
  const b = adapter({ BERBERINE_HOME: fakeHome, DSH_HOME: fakeHome })
  b.send({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} })
  const three = await until('id 3', () => answerOf(b, 3), 15_000)
  check('wrong proof -> one -32001 line for id 3 and zero /mcp POSTs', three.error?.code === -32001 && mcpPosts === 0 && b.lines.length === 1, JSON.stringify(three))
  b.child.stdin.end()
  await b.exit
  fake.close()

  host = await heldChecks(host, port, inspectPort)
}

/** turn_delivery.tool: the largest `timeoutMs` of `widget_await`. */
const HELD_MS = 45_000
/**
 * A live slug and a filter that no record of the check matches: nothing changes the program of `sample`. A slug with no
 * live widget gives unknown-widget (`turn_delivery.tool.slugs`).
 */
const QUIET_SLUG = 'sample'
const QUIET_KINDS = ['program']

/** The listener count of the service `widgets` in the host (`listening()`), as `awaitPart` of tools/widgets-mcp.mjs reads it. */
const LISTENING = `
  if (mc.w === undefined) {
    mc.wFiber = mc.loader.ctx.plugin({ name: 'connect-adapter-listening', inject: ['widgets'], apply(ctx) { mc.w = ctx.widgets } })
    await mc.wFiber
  }
  return mc.w.listening()
`

/** The JSON body of a tools/call result line. */
function toolBody(line) {
  const result = line?.result
  if (result?.structuredContent !== undefined) return result.structuredContent
  try { return JSON.parse(result?.content?.[0]?.text ?? 'null') } catch { return null }
}

/**
 * turn_delivery.acceptance, the rows of the stdio adapter with a CLI host: a wait of 45 s with no change gives timeout,
 * a cancel on stdin ends the wait in the host, and a kill of the host during a wait gives outcome-unknown, then reset
 * for the same cursor after the host starts again. The first two run at the same time.
 * @returns the host that runs at the end.
 */
async function heldChecks(host, port, inspectPort) {
  const env = { BERBERINE_HOME: home, DSH_HOME: home }
  const c = adapter(env)
  let id = 100
  const call = (name, args) => {
    id += 1
    c.send({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })
    return id
  }
  const answer = (callId, ms = 30_000) => until(`the answer of id ${String(callId)}`, () => answerOf(c, callId), ms)
  const cursor = async () => toolBody(await answer(call('widget_changes', {})))?.cursor
  let inspector = await connectInspector(inspectPort)
  const listening = () => inspector.run(LISTENING)
  const heldUntil = async (count) => { await until(`${String(count)} listeners`, async () => (await listening()) === count, 10_000); return true }
  try {
    const idle = await listening()
    const since = await cursor()

    // A wait of 45 s with no change, and a cancel on stdin during a second wait, at the same time.
    const started = Date.now()
    const waitId = call('widget_await', { since, slugs: [QUIET_SLUG], kinds: QUIET_KINDS, timeoutMs: HELD_MS })
    const waitAnswer = answer(waitId, HELD_MS + 30_000).then((line) => ({ line, ms: Date.now() - started }))
    await heldUntil(idle + 1)
    const cancelId = call('widget_await', { since, slugs: [QUIET_SLUG], kinds: QUIET_KINDS, timeoutMs: HELD_MS })
    await heldUntil(idle + 2)
    c.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: cancelId, reason: 'connect-adapter check' } })
    let afterCancel
    try { await heldUntil(idle + 1); afterCancel = idle + 1 } catch { afterCancel = await listening() }
    const waited = await waitAnswer
    const body = toolBody(waited.line)
    check('a wait of 45 s with no change through the adapter gives timeout; the 10 s send budget does not end it',
      body?.status === 'timeout' && typeof body.cursor === 'string' && waited.ms >= HELD_MS - 50,
      `after ${String(waited.ms)} ms: ${JSON.stringify(waited.line).slice(0, 300)}`)
    const settled = await listening()
    check('a cancel on stdin during a wait ends the wait in the host: the listener count returns to its old value, and the cancelled id gets no line',
      afterCancel === idle + 1 && settled === idle && answerOf(c, cancelId) === undefined,
      JSON.stringify({ idle, afterCancel, settled, cancelled: answerOf(c, cancelId) }))

    // A kill of the host during a wait.
    const killSince = await cursor()
    const killId = call('widget_await', { since: killSince, slugs: [QUIET_SLUG], kinds: QUIET_KINDS, timeoutMs: HELD_MS })
    await heldUntil(idle + 1)
    // The kill lands after the send budget, so an adapter that gives outcome-unknown only inside the budget fails.
    await sleep(SEND_BUDGET_MS + 1000)
    inspector.close()
    host.kill('SIGKILL')
    await new Promise((done) => { if (host.exitCode !== null || host.signalCode !== null) done(); else host.once('exit', done) })
    const killed = await answer(killId, 15_000)
    // The case starts the host again before the next case.
    inspectPort = await freePort()
    host = await startHost(port, inspectPort)
    inspector = await connectInspector(inspectPort)
    const again = toolBody(await answer(call('widget_await', { since: killSince, slugs: [QUIET_SLUG], kinds: QUIET_KINDS, timeoutMs: 2000 }), 30_000))
    check('a kill of the host during a wait through the adapter gives outcome-unknown; after the host starts again, the same cursor gives reset',
      killed.error?.code === -32002 && killed.error?.data?.reason === 'outcome-unknown' && again?.status === 'reset',
      `${JSON.stringify({ killed: killed.error, again })} adapter log: ${c.err().trim().split('\n').at(-1) ?? ''}`.slice(0, 600))
  } finally {
    inspector.close()
    c.child.stdin.end()
    await c.exit
  }
  return host
}

try {
  await main()
} catch (error) {
  check('the check ran to the end', false, error instanceof Error ? error.stack : String(error))
} finally {
  for (const child of children) if (child.exitCode === null) child.kill('SIGKILL')
  if (process.env.CONNECT_ADAPTER_KEEP !== '1') rmSync(work, { recursive: true, force: true })
}
const failed = results.filter((r) => !r.ok)
if (failed.length === 0) { console.log('connect-adapter: pass'); process.exit(0) }
console.log(`connect-adapter: FAIL (${String(failed.length)} of ${String(results.length)}); host log in ${logPath}`)
process.exit(1)
