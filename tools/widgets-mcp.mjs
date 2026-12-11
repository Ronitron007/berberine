#!/usr/bin/env node
/**
 * Host check of the MCP server for widgets (unit widget.mcp).
 * It boots the CLI host (web profile) on a free loopback port and, with the MCP SDK client, checks:
 * widget_list names sample, widget_call add adds 1, widget_changes shows the change with `by` set
 * to the agent, a request with an Origin header gets 403, a request with no token gets 401, and a
 * bad token gets 401. It also checks the token file mode.
 * Modes (spec modes): the instructions line, berberine_modes with interact, create, and library, the settings file
 * read at each call (an unparseable file turns no mode off), a guide for each mode, and no source for sample.
 * The mode library (agent_library.guide): its setting modes.library and its tool library_template, the page guide in
 * at most 8,000 characters, and library_template returns mode-off when modes.library is false.
 * The tool widget_screenshot (window_manager.tools) is in interact. On this CLI host, main gives unknown-widget, and
 * sample gives screenshot-unavailable or no-window, because a CLI host has no Electron main.
 * The tool widget_await (turn_delivery.acceptance): each row that needs no desktop app, on test widgets that the check
 * registers in the host, and a widget_call replay that gives one call record.
 * Prints `widgets-mcp: pass` and exits 0 only when every check passes.
 * Needs `corepack pnpm run build:artifacts` first.
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { request as httpRequest } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pinnedExpression } from './in-host.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
// The SDK client is a devDependency of @berberine/mcp; resolve it from there.
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)

const work = await mkdtemp(join(process.env.WIDGETS_MCP_TMP ?? tmpdir(), 'widgets-mcp-'))
const home = join(work, 'home')
const logPath = join(work, 'host.log')
const results = []
let child
/** The host cookie of the token URL, for the window route and the events route. */
let cookie = ''

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${detail}`}`)
}

/** A token request challenge (widget_phase2.mcp_port): 16 random bytes as base64url. */
const challenge = () => randomBytes(16).toString('base64url')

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

/**
 * Call the real /mcp prefix route handler in the host with a fake socket address
 * (fence.non_loopback_bind): a LAN peer is not practical in a check.
 */
const CALL_ROUTE = `
  const fiber = mc.loader.ctx.plugin({ name: 'widgets-mcp-check', inject: ['webServer'], apply(ctx) { mc.ctx = ctx } })
  await fiber
  // prefixes is a TypeScript-private field of WebServer; the check reads the registered route from it.
  const route = mc.ctx.webServer.prefixes.get('/mcp')
  await fiber.dispose()
  if (route === undefined || typeof route.handler !== 'function') throw new Error('no /mcp prefix route')
  const call = (path, remoteAddress, host, body) => new Promise((resolve, reject) => {
    const chunks = body === undefined ? [] : [Buffer.from(body)]
    const req = {
      url: path, method: 'POST', socket: { remoteAddress },
      headers: { host, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk },
    }
    let status
    const res = {
      headersSent: false,
      writeHead(code) { status = code; this.headersSent = true; return this },
      setHeader() {}, write() { return true }, on() { return this }, once() { return this },
      end() { resolve(status) },
    }
    Promise.resolve(route.handler(req, res)).catch(reject)
  })
  return {
    lanMcp: await call('/mcp', '192.168.1.5', HOST, '{}'),
    lanToken: await call('/mcp/token', '192.168.1.5', HOST, JSON.stringify({ agent: 'lan', challenge: CHALLENGE })),
    mappedMcp: await call('/mcp', '::ffff:127.0.0.1', HOST, '{}'),
    mappedToken: await call('/mcp/token', '::ffff:127.0.0.1', HOST, JSON.stringify({ agent: 'mapped', challenge: CHALLENGE })),
  }
`

let inspectPort

async function startHost(port) {
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(logPath, { flags: 'a' })
  child = spawn(process.execPath, [`--inspect=127.0.0.1:${String(inspectPort)}`, BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stderr.pipe(out)
  const url = await new Promise((resolve, reject) => {
    let text = ''
    const timer = setTimeout(() => reject(new Error('the host did not print its URL in 90 s')), 90_000)
    child.stdout.on('data', (chunk) => {
      out.write(chunk)
      text += chunk
      const match = /http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/.exec(text)
      if (match !== null) { clearTimeout(timer); resolve(match[0]) }
    })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the host exited with ${String(code)}`)) })
  })
  const login = await fetch(url, { redirect: 'manual' })
  cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
}

/** One request over node:http, which can set any Host header. Gives the status. */
function rawHttp(url, headers, payload = '') {
  return new Promise((resolve, reject) => {
    const req = httpRequest(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers } }, (res) => { res.resume(); resolve(res.statusCode) })
    req.once('error', reject)
    req.end(payload)
  })
}

/** Unit check of the fence predicates (fence.non_loopback_bind, fence.host_userinfo): a real LAN socket is not practical here. */
async function predicateChecks() {
  const mod = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/index.js')).href)
  const addr = mod.isLoopbackAddress
  const host = mod.isLoopbackHost
  const loopAddrs = ['127.0.0.1', '127.8.9.10', '::1', '::ffff:127.0.0.1', '::ffff:127.200.1.1']
  const otherAddrs = [undefined, '', '10.0.0.5', '192.168.1.20', '::ffff:192.168.1.20', 'fe80::1', '::', '0.0.0.0', '128.0.0.1', '::ffff:10.0.0.1']
  check('isLoopbackAddress: loopback remote addresses pass, others fail',
    typeof addr === 'function' && loopAddrs.every((a) => addr(a) === true) && otherAddrs.every((a) => addr(a) === false),
    typeof addr === 'function' ? JSON.stringify([...loopAddrs, ...otherAddrs].map((a) => [a, addr(a)])) : 'not exported')
  const goodHosts = ['127.0.0.1', '127.0.0.1:8080', 'localhost', 'LOCALHOST:1', '[::1]', '[::1]:65535']
  const badHosts = [undefined, '', 'evil.com@127.0.0.1', 'evil.com@127.0.0.1:80', '127.0.0.1.evil.com', 'localhost.', '127.1', 'evil.com', '127.0.0.1:', '127.0.0.1:123456', 'user@localhost', '[::1]x']
  check('isLoopbackHost: only 127.0.0.1, localhost, [::1] with an optional port pass',
    typeof host === 'function' && goodHosts.every((h) => host(h) === true) && badHosts.every((h) => host(h) === false),
    typeof host === 'function' ? JSON.stringify([...goodHosts, ...badHosts].map((h) => [h, host(h)])) : 'not exported')
}

/** One change of the window data through POST /api/widget-windows/<slug>, as Electron main sends it for the operator. */
async function windowRoute(base, slug, change) {
  const answer = await fetch(`${base}/api/widget-windows/${slug}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(change) })
  return { status: answer.status, body: await answer.json().catch(() => null) }
}

/** One action of the main widget through its call route, as the panel calls it, with the host cookie. */
async function mainRoute(base, action, args) {
  const answer = await fetch(`${base}/api/widgets/main/call`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ action, args }) })
  return { status: answer.status, body: await answer.json().catch(() => null) }
}

/** Open GET /api/widgets/events and keep its frames. `next` waits for a frame that `test` takes. */
async function openEvents(base) {
  const controller = new AbortController()
  const answer = await fetch(`${base}/api/widgets/events`, { headers: { cookie, accept: 'text/event-stream' }, signal: controller.signal })
  const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader()
  const frames = []
  let text = ''
  const pump = (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) return
        text += value
        for (let cut = text.indexOf('\n\n'); cut >= 0; cut = text.indexOf('\n\n')) {
          for (const line of text.slice(0, cut).split('\n')) if (line.startsWith('data: ')) frames.push(JSON.parse(line.slice(6)))
          text = text.slice(cut + 2)
        }
      }
    } catch { /* the stream was closed */ }
  })()
  return {
    async next(test, ms = 10_000) {
      for (const until = Date.now() + ms; Date.now() < until; await new Promise((resolve) => setTimeout(resolve, 50))) {
        const found = frames.find(test)
        if (found !== undefined) return found
      }
      return undefined
    },
    close() {
      controller.abort()
      return pump
    },
  }
}

/** Parse the JSON body of one tool answer. */
function body(result) {
  if (result.structuredContent !== undefined) return result.structuredContent
  try { return JSON.parse(result.content?.[0]?.text ?? 'null') } catch { return null }
}

async function main() {
  const port = await freePort()
  inspectPort = await freePort()
  const base = `http://127.0.0.1:${String(port)}`
  console.log(`widgets-mcp: work folder ${work}, port ${String(port)}`)
  await predicateChecks()
  await startHost(port)

  // The bundles load after the URL prints; wait for the /mcp route.
  let tokenAnswer
  for (let i = 0; i < 60; i += 1) {
    tokenAnswer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Check Agent', challenge: challenge() }) })
    if (tokenAnswer.status !== 404) break
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  const issued = await tokenAnswer.json().catch(() => null)
  check('POST /mcp/token gives a token and an agentId', tokenAnswer.status === 200 && typeof issued?.token === 'string' && typeof issued?.agentId === 'string', `${String(tokenAnswer.status)} ${JSON.stringify(issued?.agentId)}`)
  const { token, agentId } = issued ?? {}
  const tokenFile = join(home, 'berberine', 'mcp-tokens.json')
  let mode
  try { mode = statSync(tokenFile).mode & 0o777 } catch { mode = undefined }
  check('the token file is $DSH_HOME/berberine/mcp-tokens.json with mode 0600', mode === 0o600, mode === undefined ? 'missing' : mode.toString(8))

  const client = new Client({ name: 'widgets-mcp-check', version: '0.0.0' })
  const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${String(token)}` } } })
  await client.connect(transport)
  try {
    const listed = (await client.listTools()).tools
    const tools = listed.map((tool) => tool.name).sort()
    const callSchema = listed.find((tool) => tool.name === 'widget_call')?.inputSchema
    check('tools/list advertises the input schema of widget_call', callSchema?.properties?.slug?.type === 'string' && callSchema?.properties?.args?.type === 'object' && callSchema?.required?.includes('action'), JSON.stringify(callSchema))
    const interact = ['widget_await', 'widget_call', 'widget_changes', 'widget_describe', 'widget_list', 'widget_screenshot']
    const create = ['widget_guide', 'widget_install', 'widget_reload', 'widget_remove', 'widget_template']
    const window = ['window_get', 'window_set']
    check('tools are berberine_modes, the interact tools widget_await, widget_call, widget_changes, widget_describe, widget_list, widget_screenshot, the create tools of widget.creation, library_template, and the window tools window_get and window_set', JSON.stringify(tools) === JSON.stringify(['berberine_modes', ...interact, ...create, 'library_template', ...window].sort()), JSON.stringify(tools))

    // modes.instructions, modes.tool, modes.guide, modes.source, modes.settings.
    check('the server instructions point to berberine_modes, widget_guide, and the widget_await cursor loop without mutable mode state', client.getInstructions() === 'Call berberine_modes first, then widget_guide for the mode you use. To monitor or wait continuously for widget changes, call widget_await in a loop passing the returned cursor as since on each timeout; do not poll or set external timers.', JSON.stringify(client.getInstructions()))
    const modesTool = listed.find((tool) => tool.name === 'berberine_modes')
    check('berberine_modes has readOnlyHint and takes no arguments', modesTool?.annotations?.readOnlyHint === true && Object.keys(modesTool?.inputSchema?.properties ?? {}).length === 0, JSON.stringify(modesTool))
    const settingsFile = join(home, 'berberine', 'settings.json')
    const modes = body(await client.callTool({ name: 'berberine_modes', arguments: {} }))
    const byName = new Map((modes?.modes ?? []).map((mode) => [mode.name, mode]))
    check('berberine_modes lists interact, create, library, and window, each on with no settings file, and the settings file path',
      JSON.stringify((modes?.modes ?? []).map((mode) => mode.name)) === JSON.stringify(['interact', 'create', 'library', 'window']) && [...byName.values()].every((mode) => mode.on === true) && modes?.settingsFile === settingsFile && modes?.settingsError === undefined,
      JSON.stringify(modes))
    const interactMode = byName.get('interact')
    const createMode = byName.get('create')
    const libraryMode = byName.get('library')
    const windowMode = byName.get('window')
    check('each mode gives its goal, setting, tools, and guide',
      typeof interactMode?.goal === 'string' && interactMode?.setting === null && JSON.stringify(interactMode?.tools) === JSON.stringify(['widget_describe', 'widget_call', 'widget_changes', 'widget_await', 'widget_screenshot']) && interactMode?.guide?.tool === 'widget_guide' && interactMode?.guide?.args?.mode === 'interact'
        && typeof createMode?.goal === 'string' && createMode?.setting === 'modes.create' && JSON.stringify(createMode?.tools) === JSON.stringify(['widget_template', 'widget_install', 'widget_reload', 'widget_remove']) && createMode?.guide?.args?.mode === 'create'
        && typeof libraryMode?.goal === 'string' && libraryMode?.setting === 'modes.library' && JSON.stringify(libraryMode?.tools) === JSON.stringify(['library_template']) && libraryMode?.guide?.args?.mode === 'library'
        && typeof windowMode?.goal === 'string' && windowMode?.setting === 'modes.window' && JSON.stringify(windowMode?.tools) === JSON.stringify(['window_get', 'window_set']) && windowMode?.guide?.args?.mode === 'window',
      JSON.stringify(modes?.modes))

    // The settings file is read at each call: an unparseable file turns no mode off, and the error is reported.
    mkdirSync(join(home, 'berberine'), { recursive: true })
    writeFileSync(settingsFile, '{ "modes": { "create": fal')
    const broken = body(await client.callTool({ name: 'berberine_modes', arguments: {} }))
    check('a settings file that does not parse turns no mode off, and berberine_modes reports the error',
      broken?.modes?.every((mode) => mode.on === true) === true && typeof broken?.settingsError === 'string' && broken.settingsError !== '',
      JSON.stringify(broken))
    writeFileSync(settingsFile, JSON.stringify({ modes: { create: 'no' } }))
    const wrongType = body(await client.callTool({ name: 'berberine_modes', arguments: {} }))
    check('a settings file with a value that is not a boolean turns no mode off, and berberine_modes reports the error',
      wrongType?.modes?.every((mode) => mode.on === true) === true && /modes\.create|create/.test(wrongType?.settingsError ?? ''),
      JSON.stringify(wrongType))
    for (const content of [{}, { modes: {} }]) {
      writeFileSync(settingsFile, JSON.stringify(content))
      const missingKey = body(await client.callTool({ name: 'berberine_modes', arguments: {} }))
      check(`a settings file ${JSON.stringify(content)} with no create key turns no mode off and reports no error`,
        missingKey?.modes?.every((mode) => mode.on === true) === true && missingKey?.settingsError === undefined,
        JSON.stringify(missingKey))
    }
    writeFileSync(settingsFile, JSON.stringify({ modes: { create: false } }))
    const off = body(await client.callTool({ name: 'berberine_modes', arguments: {} }))
    const offByName = new Map((off?.modes ?? []).map((mode) => [mode.name, mode]))
    check('with modes.create false, berberine_modes shows create off and interact on, with no restart',
      offByName.get('create')?.on === false && offByName.get('interact')?.on === true && off?.settingsError === undefined,
      JSON.stringify(off?.modes))
    const offTools = (await client.listTools()).tools.map((tool) => tool.name).sort()
    check('the create tools stay listed when create is off', JSON.stringify(offTools) === JSON.stringify(tools), JSON.stringify(offTools))
    // agent_library.guide.mode: modes.library false turns library off, and library_template returns mode-off.
    writeFileSync(settingsFile, JSON.stringify({ modes: { library: false } }))
    const libraryOff = body(await client.callTool({ name: 'berberine_modes', arguments: {} }))
    const libraryOffByName = new Map((libraryOff?.modes ?? []).map((mode) => [mode.name, mode]))
    const offTemplate = await client.callTool({ name: 'library_template', arguments: { slug: 'mcp-check' } })
    const offError = body(offTemplate)?.error
    check('with modes.library false, berberine_modes shows library off and create on, and library_template returns mode-off naming the mode library and its setting',
      libraryOffByName.get('library')?.on === false && libraryOffByName.get('create')?.on === true && offTemplate.isError === true && offError?.code === 'mode-off' && offError?.mode === 'library' && offError?.setting === 'modes.library' && offError?.settingsFile === settingsFile,
      JSON.stringify([libraryOff?.modes, body(offTemplate)]))
    rmSync(settingsFile)
    const onTemplate = body(await client.callTool({ name: 'library_template', arguments: { slug: 'mcp-check' } }))
    check('with no settings file, library_template gives five page files', JSON.stringify(onTemplate?.files?.map((file) => file.path)) === JSON.stringify(['page/index.html', 'page/main.tsx', 'page/styles.css', 'page/child.tsx', 'page/library.tsx']),
      JSON.stringify(onTemplate?.error ?? onTemplate?.files?.map((file) => file.path)))

    const interactGuide = body(await client.callTool({ name: 'widget_guide', arguments: { mode: 'interact' } }))
    const createGuide = body(await client.callTool({ name: 'widget_guide', arguments: { mode: 'create' } }))
    const libraryGuide = body(await client.callTool({ name: 'widget_guide', arguments: { mode: 'library' } }))
    const iText = interactGuide?.guide ?? ''
    const cText = createGuide?.guide ?? ''
    const lText = libraryGuide?.guide ?? ''
    check('widget_guide gives a different guide for each mode: interact has the requestId and cursor rules, create has the widget API',
      iText !== '' && cText !== '' && iText !== cText && /requestId/.test(iText) && /widget_changes/.test(iText) && /cursor/.test(iText) && !iText.includes('interface WidgetContext') && cText.includes('interface WidgetContext'),
      `interact ${String(iText.length)} characters, create ${String(cText.length)} characters`)
    // commit_at_end.author.text: the create guide says that a mutation stores its state one time, and the types say it too.
    check('widget_guide with mode create says that a mutation stores its state one time, at the end, and that a throw or a timeout stores nothing',
      cText.includes('A mutation stores its state one time, when its handler ends.') && cText.includes('If the handler throws or runs past its limit, the call stores nothing.')
        && cText.includes('The state of this call: the stored state with the changes of this call.') && cText.includes('Write the state outside a call, for example from a timer.'),
      `create ${String(cText.length)} characters`)
    // agent_library.guide.text: each part of the page guide, in at most 8,000 characters, with no copy of the create guide.
    const parts = {
      folder: lText.includes('page/index.html') && lText.includes('page/main.tsx') && lText.includes('brne-core'),
      contract: lText.includes('ChildProps') && lText.includes('CATALOG_ID') && lText.includes('catalog'),
      imports: lText.includes('@berberine/shell/library') && lText.includes('@berberine/shell/ui/*') && lText.includes('zod'),
      component: lText.includes('defineComponent') && lText.includes('z.object('),
      gates: ['page-files', 'page-types', 'page-build', 'page-render', 'render-error', 'not-ready', 'lost-core-styles', 'wrong-catalog', 'load-failed', 'no height', 'wider than the window'].every((word) => lText.includes(word)),
      see: lText.includes('widget_describe') && lText.includes('window'),
      create: lText.includes('widget_guide with mode "create"') && !lText.includes('interface WidgetContext'),
    }
    check('widget_guide with mode library gives the page guide with each part, in at most 8,000 characters', !libraryGuide?.error && lText.length > 0 && lText.length <= 8000 && Object.values(parts).every(Boolean),
      `${String(lText.length)} characters, parts ${JSON.stringify(parts)}`)
    const windowGuide = body(await client.callTool({ name: 'widget_guide', arguments: { mode: 'window' } }))?.guide ?? ''
    check('widget_guide with mode window gives the window guide: the tools, chosen, operator-choice, and the size limits; the interact guide names the mode window',
      ['window_get', 'window_set', 'chosen', 'operator-choice', 'resizable', '80 to 4096'].every((word) => windowGuide.includes(word)) && !windowGuide.includes('interface WidgetContext') && iText.includes('mode window'),
      `${String(windowGuide.length)} characters`)
    const noMode = await client.callTool({ name: 'widget_guide', arguments: {} })
    check('widget_guide with no mode gives invalid-args with a nextStep that names the modes', noMode.isError === true && body(noMode)?.error?.code === 'invalid-args' && /interact/.test(body(noMode)?.error?.nextStep ?? ''), JSON.stringify(body(noMode)))

    const list = body(await client.callTool({ name: 'widget_list', arguments: {} }))
    check('widget_list names sample', list?.widgets?.some((widget) => widget.slug === 'sample'), JSON.stringify(list?.widgets))

    const described = body(await client.callTool({ name: 'widget_describe', arguments: { slug: 'sample' } }))
    const actions = new Map((described?.actions ?? []).map((action) => [action.name, action]))
    const addArgs = actions.get('add')?.args
    check('widget_describe sample lists get and add with the args schema of add',
      actions.get('get')?.kind === 'query' && actions.get('add')?.kind === 'mutation' && addArgs?.type === 'object' && addArgs?.properties?.by?.type === 'number' && typeof described?.state?.count === 'number',
      JSON.stringify(described?.actions))
    check('widget_describe gives no source for the built-in widget sample', described !== null && !Object.hasOwn(described, 'source'), JSON.stringify(described?.source))

    const before = body(await client.callTool({ name: 'widget_call', arguments: { slug: 'sample', action: 'get' } }))
    const added = body(await client.callTool({ name: 'widget_call', arguments: { slug: 'sample', action: 'add', args: { by: 1 }, requestId: 'mcp-check-1' } }))
    const after = body(await client.callTool({ name: 'widget_call', arguments: { slug: 'sample', action: 'get' } }))
    check('widget_call add adds 1', typeof before?.result?.count === 'number' && after?.result?.count === before.result.count + 1 && added?.rev === after?.rev, `${String(before?.result?.count)} -> ${String(after?.result?.count)}`)

    const changes = body(await client.callTool({ name: 'widget_changes', arguments: { since: list.cursor } }))
    const change = changes?.changes?.find((item) => item.slug === 'sample' && item.kind === 'state' && item.action === 'add')
    check('widget_changes shows the change with by set to the agent', change !== undefined && change.by === agentId, JSON.stringify(changes?.changes))

    const badArgs = await client.callTool({ name: 'widget_call', arguments: { slug: 'sample', action: 'add', args: [1] } })
    const badSlug = await client.callTool({ name: 'widget_describe', arguments: { slug: 5 } })
    const schemaErrors = [badArgs, badSlug].map((answer) => ({ isError: answer.isError, error: body(answer)?.error ?? answer.content?.[0]?.text }))
    check('tool input that fails the schema gives invalid-args with message and a nextStep to widget_describe',
      schemaErrors.every(({ isError, error }) => isError === true && error?.code === 'invalid-args' && typeof error.message === 'string' && error.message !== '' && /widget_describe/.test(error.nextStep ?? '')),
      JSON.stringify(schemaErrors))

    const unknown = await client.callTool({ name: 'widget_call', arguments: { slug: 'ghost', action: 'get' } })
    const error = body(unknown)?.error
    check('a tool error gives code, message, and nextStep', unknown.isError === true && error?.code === 'unknown-widget' && typeof error.message === 'string' && typeof error.nextStep === 'string', JSON.stringify(error))

    // window_manager.tools: widget_screenshot on a CLI host. main is a slug that does not exist. A CLI host has no
    // Electron main, so sample has no window to capture.
    const screenshotTool = listed.find((tool) => tool.name === 'widget_screenshot')
    check('widget_screenshot has readOnlyHint and takes a slug', screenshotTool?.annotations?.readOnlyHint === true && screenshotTool?.inputSchema?.properties?.slug?.type === 'string', JSON.stringify(screenshotTool))
    const mainShot = await client.callTool({ name: 'widget_screenshot', arguments: { slug: 'main' } })
    check('widget_screenshot of main gives unknown-widget', mainShot.isError === true && body(mainShot)?.error?.code === 'unknown-widget', JSON.stringify(body(mainShot)))
    const sampleShot = await client.callTool({ name: 'widget_screenshot', arguments: { slug: 'sample' } })
    const sampleShotError = body(sampleShot)?.error
    check('widget_screenshot of sample on a CLI host gives screenshot-unavailable or no-window with a nextStep, and no image',
      sampleShot.isError === true && ['screenshot-unavailable', 'no-window'].includes(sampleShotError?.code) && typeof sampleShotError?.nextStep === 'string' && !sampleShot.content?.some((item) => item.type === 'image'),
      JSON.stringify(sampleShotError ?? sampleShot.content))

    await windowPart(client, base, settingsFile)
    await awaitPart(client, base, token, agentId)
  } finally {
    await client.close()
  }

  const initialize = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'raw', version: '0' } } })
  const raw = (headers) => fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: initialize })
  const withOrigin = await raw({ authorization: `Bearer ${String(token)}`, origin: base })
  check('a request with an Origin header gets 403', withOrigin.status === 403, String(withOrigin.status))
  const withFetchSite = await raw({ authorization: `Bearer ${String(token)}`, 'sec-fetch-site': 'same-origin' })
  check('a request with a Sec-Fetch-Site header gets 403', withFetchSite.status === 403, String(withFetchSite.status))
  const noToken = await raw({})
  check('a request with no token gets 401', noToken.status === 401, String(noToken.status))
  const badToken = await raw({ authorization: 'Bearer not-a-token' })
  check('a bad token gets 401', badToken.status === 401, String(badToken.status))
  // fetch cannot set Host; node:http can.
  const auth = { authorization: `Bearer ${String(token)}` }
  const badHost = await rawHttp(`${base}/mcp`, { ...auth, host: 'evil.example' }, initialize)
  check('a request whose Host is not loopback gets 403', badHost === 403, String(badHost))
  const badHostToken = await rawHttp(`${base}/mcp/token`, { host: 'evil.example' }, JSON.stringify({ agent: 'x' }))
  check('POST /mcp/token whose Host is not loopback gets 403', badHostToken === 403, String(badHostToken))
  const userinfo = await rawHttp(`${base}/mcp`, { ...auth, host: 'evil.com@127.0.0.1' }, initialize)
  const userinfoToken = await rawHttp(`${base}/mcp/token`, { host: 'evil.com@127.0.0.1' }, JSON.stringify({ agent: 'x' }))
  check('Host evil.com@127.0.0.1 gets 403 on /mcp and /mcp/token', userinfo === 403 && userinfoToken === 403, `/mcp ${String(userinfo)}, /mcp/token ${String(userinfoToken)}`)
  const tokenWithOrigin = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://evil.example' }, body: JSON.stringify({ agent: 'x' }) })
  check('POST /mcp/token with an Origin header gets 403', tokenWithOrigin.status === 403, String(tokenWithOrigin.status))

  // fence.non_loopback_bind: the real route handler, in the host, with a fake peer address.
  const inspector = await connectInspector(inspectPort)
  let peers
  try {
    peers = await inspector.run(CALL_ROUTE.replaceAll('HOST', JSON.stringify(`127.0.0.1:${String(port)}`)).replaceAll('CHALLENGE', JSON.stringify(challenge())))
  } finally {
    inspector.close()
  }
  check('the route handler refuses a peer 192.168.1.5 with 403 on /mcp and /mcp/token', peers?.lanMcp === 403 && peers?.lanToken === 403, JSON.stringify(peers))
  check('the route handler lets a peer ::ffff:127.0.0.1 through (/mcp 401 with no token, /mcp/token 200)', peers?.mappedMcp === 401 && peers?.mappedToken === 200, JSON.stringify(peers))

  // token.unbounded: the file keeps the newest 64 agents; the oldest token is dropped.
  const more = []
  for (let i = 0; i < 64; i += 1) {
    const answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: `cap-${String(i)}`, challenge: challenge() }) })
    more.push((await answer.json().catch(() => null))?.token)
  }
  let rows
  try { rows = Object.keys(JSON.parse(readFileSync(tokenFile, 'utf8'))).length } catch { rows = undefined }
  const oldest = await raw({ authorization: `Bearer ${String(token)}` })
  const keptOldest = await raw({ authorization: `Bearer ${String(more[0])}` })
  const newest = await raw({ authorization: `Bearer ${String(more.at(-1))}` })
  check('65 tokens keep the newest 64: the first token gets 401, the others work, the file has 64 rows',
    more.every((t) => typeof t === 'string') && oldest.status === 401 && keptOldest.status !== 401 && newest.status !== 401 && rows === 64,
    `first ${String(oldest.status)}, second ${String(keptOldest.status)}, last ${String(newest.status)}, rows ${String(rows)}`)

  await mcpOffPart(base)
}

/**
 * window_manager.agent_choices and window_manager.tools on sample. The first window_set overrides an operator choice.
 * With protectChoices on, a chosen field gives operator-choice. A lock still stops a move. A size gives not-resizable.
 */
async function windowPart(client, base, settingsFile) {
  const tool = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  const events = await openEvents(base)
  try {
    const hello = await events.next((frame) => frame.type === 'hello')
    const first = await tool('window_get', { slug: 'sample' })
    const data = first.body?.window
    check('window_get of sample gives the hello window and protectChoices false',
      !first.isError && first.body?.protectChoices === false && first.body?.slug === 'sample' && data !== undefined
        && JSON.stringify(data) === JSON.stringify(hello?.windows?.sample) && JSON.stringify(data.chosen) === '[]',
      JSON.stringify({ answer: first.body, hello: hello?.windows?.sample }))

    // The first window_set overrides an operator choice, so a runtime that still refuses while protection is off fails here.
    const routeBoth = await windowRoute(base, 'sample', { locked: true, layer: 'top' })
    const override = await tool('window_set', { slug: 'sample', locked: false, layer: 'normal' })
    const frame = await events.next((item) => item.type === 'window' && item.slug === 'sample' && item.window?.layer === 'normal' && item.window?.locked === false)
    check('with protection off, window_set of locked false and layer normal changes both, and chosen names neither',
      routeBoth.status === 200 && JSON.stringify(routeBoth.body?.window?.chosen) === '["layer","locked"]' && !override.isError
        && override.body?.window?.locked === false && override.body.window.layer === 'normal' && JSON.stringify(override.body.window.chosen) === '[]'
        && frame !== undefined && JSON.stringify(frame.window.chosen) === '[]',
      JSON.stringify({ routeBoth: routeBoth.body?.window, override: override.body, frame }))

    writeFileSync(settingsFile, JSON.stringify({ window: { protectChoices: true } }))
    const protectedGet = await tool('window_get', { slug: 'sample' })
    const routeLayer = await windowRoute(base, 'sample', { layer: 'top' })
    const both = await tool('window_set', { slug: 'sample', layer: 'normal', locked: true })
    const held = await windowRoute(base, 'sample', { locked: true })
    const heldMove = await tool('window_set', { slug: 'sample', x: 8, y: 8 })
    const afterHeld = (await tool('window_get', { slug: 'sample' })).body
    check('with protectChoices on, a chosen field gives operator-choice and changes nothing, and an operator lock asks the user',
      protectedGet.body?.protectChoices === true && routeLayer.status === 200 && both.isError && both.body?.error?.code === 'operator-choice'
        && /Ask the user/.test(both.body.error.nextStep ?? '') && held.status === 200 && heldMove.isError
        && heldMove.body?.error?.code === 'window-locked' && /Ask the user to unlock/.test(heldMove.body.error.nextStep ?? '')
        && !/locked false/.test(heldMove.body.error.nextStep) && afterHeld?.window?.layer === 'top' && afterHeld.window.locked === true && !('x' in afterHeld.window),
      JSON.stringify({ protectedGet: protectedGet.body, both: both.body, heldMove: heldMove.body, afterHeld }))

    writeFileSync(settingsFile, JSON.stringify({ window: { protectChoices: false } }))
    const move = await tool('window_set', { slug: 'sample', x: 400, y: 300 })
    const afterMove = (await tool('window_get', { slug: 'sample' })).body?.window
    check('with protection off, x and y on a window the operator locked give window-locked, and the next step names locked false',
      move.isError && move.body?.error?.code === 'window-locked' && /locked false/.test(move.body.error.nextStep ?? '') && !/An agent locked/.test(move.body.error.nextStep)
        && afterMove !== undefined && !('x' in afterMove) && afterMove.locked === true && afterMove.layer === 'top',
      JSON.stringify({ move: move.body, afterMove }))
    const routeUnlock = await windowRoute(base, 'sample', { locked: false })
    const free = await tool('window_set', { slug: 'sample', x: 400, y: 300 })
    check('after the route unlocks the window, window_set of x and y moves it, and chosen keeps the operator fields',
      routeUnlock.status === 200 && !free.isError && free.body?.window?.x === 400 && free.body.window.y === 300
        && JSON.stringify(free.body.window.chosen) === '["layer","locked"]',
      JSON.stringify({ routeUnlock: routeUnlock.body?.window, free: free.body }))
    const agentLayer = await tool('window_set', { slug: 'sample', layer: 'normal' })
    check('an agent change of the layer drops only that name from chosen',
      !agentLayer.isError && agentLayer.body?.window?.layer === 'normal' && JSON.stringify(agentLayer.body.window.chosen) === '["locked"]',
      JSON.stringify(agentLayer.body))
    writeFileSync(settingsFile, JSON.stringify({ window: { protectChoices: true } }))
    const routePlace = await windowRoute(base, 'sample', { x: 200, y: 150 })
    const place = await tool('window_set', { slug: 'sample', x: 500, y: 350 })
    check('with protectChoices on, after the route sets a position, window_set of x and y gives operator-choice and changes nothing',
      routePlace.status === 200 && place.isError && place.body?.error?.code === 'operator-choice' && place.body?.window === undefined
        && (await tool('window_get', { slug: 'sample' })).body?.window?.x === 200,
      JSON.stringify({ routePlace: routePlace.body?.window, place: place.body }))
    writeFileSync(settingsFile, '{}')
    await resizablePart(tool, base, settingsFile)

    const size = await tool('window_set', { slug: 'sample', width: 400, height: 250, layer: 'top' })
    const afterSize = (await tool('window_get', { slug: 'sample' })).body?.window
    check('a size and the layer for sample give not-resizable, change no field, and the next step says that the call changed no field',
      size.isError && size.body?.error?.code === 'not-resizable' && /changed no field/.test(size.body.error.nextStep ?? '') && !/still change/.test(size.body.error.nextStep)
        && afterSize?.width === 320 && afterSize.height === 300 && afterSize.layer === 'normal',
      JSON.stringify({ size: size.body, afterSize }))
    const reset = await tool('window_set', { slug: 'sample', reset: true })
    const lone = await tool('window_set', { slug: 'sample', x: 5 })
    check('window_set refuses reset with invalid-args, and a lone x with bad-request of the runtime parse',
      reset.isError && reset.body?.error?.code === 'invalid-args' && lone.isError && lone.body?.error?.code === 'bad-request',
      JSON.stringify({ reset: reset.body, lone: lone.body }))
    const unknown = await Promise.all(['main', 'ghost'].flatMap((slug) => [tool('window_get', { slug }), tool('window_set', { slug, layer: 'top' })]))
    const [mainGet, mainSet, ghostGet, ghostSet] = unknown.map((answer) => answer.body?.error)
    check('window_get and window_set treat main as a slug that does not exist: unknown-widget with the text of a slug that does not exist',
      unknown.every((answer) => answer.isError && answer.body?.error?.code === 'unknown-widget')
        && mainGet.message === 'no widget "main"' && mainSet.message === mainGet.message && ghostGet.message === 'no widget "ghost"' && ghostSet.message === ghostGet.message,
      JSON.stringify(unknown.map((answer) => answer.body)))
    writeFileSync(settingsFile, JSON.stringify({ modes: { window: false } }))
    const modes = body(await client.callTool({ name: 'berberine_modes', arguments: {} }))?.modes ?? []
    const offSet = await tool('window_set', { slug: 'sample', layer: 'top' })
    const offGet = await tool('window_get', { slug: 'sample' })
    rmSync(settingsFile)
    const afterOn = (await tool('window_get', { slug: 'sample' })).body?.window
    check('with "window": false in the settings file, berberine_modes shows window off, and window_set and window_get give mode-off and change nothing',
      modes.find((mode) => mode.name === 'window')?.on === false && [offSet, offGet].every((answer) => answer.isError && answer.body?.error?.code === 'mode-off' && answer.body.error.setting === 'modes.window')
        && afterOn?.layer === 'normal' && afterOn.protectChoices === undefined,
      JSON.stringify({ modes, offSet: offSet.body, offGet: offGet.body, afterOn }))
  } finally {
    await events.close()
  }
}

/** The slugs of the test widgets of {@link awaitPart}. */
const AWAIT_A = 'await-a'
const AWAIT_B = 'await-b'

/** In-host setup of {@link awaitPart}: two test widgets, each in its own fiber, and a timer of the second one. */
const AWAIT_SETUP = `
  const A = ${JSON.stringify(AWAIT_A)}
  const B = ${JSON.stringify(AWAIT_B)}
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  mc.defA = {
    slug: A, title: 'Await A', program: 'root = Card([])', initialState: { n: 0 }, timeoutMs: 5000,
    actions: [
      { name: 'poke', kind: 'mutation', handler: (_args, w) => w.update((s) => ({ ...s, n: s.n + 1 })) },
      { name: 'submit', kind: 'mutation', handler: async (_args, w) => { await w.update((s) => ({ ...s, n: s.n + 1 })); await pause(20); return w.update((s) => ({ ...s, n: s.n + 1 })) } },
      { name: 'fail', kind: 'mutation', handler: async (_args, w) => { await w.update((s) => ({ ...s, n: s.n + 1 })); throw new Error('fail on purpose') } },
      { name: 'noWrite', kind: 'mutation', handler: (_args, w) => w.state.n },
      { name: 'slow', kind: 'mutation', handler: async (_args, w) => { await pause(800); return w.update((s) => ({ ...s, slow: (s.slow ?? 0) + 1 })) } },
      { name: 'quick', kind: 'mutation', timeoutMs: 200, handler: (_args, w) => w.update((s) => ({ ...s, quick: true })) },
    ],
  }
  mc.defB = { slug: B, title: 'Await B', program: 'root = Card([])', initialState: { n: 0 }, actions: [] }
  mc.fiberA = mc.loader.ctx.plugin({ name: 'widgets-mcp-await-a', inject: ['widgets'], apply(ctx) { mc.w = ctx.widgets; ctx.widgets.register(mc.defA) } })
  mc.fiberB = mc.loader.ctx.plugin({ name: 'widgets-mcp-await-b', inject: ['widgets'], apply(ctx) {
    ctx.widgets.register(mc.defB)
    mc.startB = () => { mc.timerB = setInterval(() => { ctx.widgets.update(B, (s) => ({ n: s.n + 1 }), { by: 'await-timer' }).catch(() => {}) }, 50) }
    mc.stopB = () => { clearInterval(mc.timerB) }
    ctx.effect(() => () => { clearInterval(mc.timerB) })
  } })
  await mc.fiberA
  await mc.fiberB
  for (let i = 0; i < 100 && !mc.w.list().some((w) => w.slug === B); i += 1) await pause(50)
  return mc.w.list().map((w) => w.slug)
`

/**
 * turn_delivery.acceptance: widget_await on a CLI host, for each row that needs no desktop app. The page is the call
 * route with the host cookie, so its changes have by "page".
 */
async function awaitPart(client, base, token, agentId) {
  const tool = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  const timed = async (name, args) => {
    const started = Date.now()
    const answer = await tool(name, args)
    return { ...answer, ms: Date.now() - started }
  }
  const page = async (slug, action) => {
    const answer = await fetch(`${base}/api/widgets/${slug}/call`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ action, args: {} }) })
    return answer.status
  }
  const cursor = async () => (await tool('widget_changes', {})).body?.cursor
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shape = (changes) => (changes ?? []).map(({ slug, kind, action, by, outcome }) => ({ slug, kind, action, by: by === agentId ? 'agent' : by, outcome }))
  const inspector = await connectInspector(inspectPort)
  try {
    const slugs = await inspector.run(AWAIT_SETUP)
    const listening = () => inspector.run('return mc.w.listening()')
    /** Start a wait and give it once its listener is in place, so the event of the case lands during a held wait. */
    const holdWait = async (args) => {
      const idle = await listening()
      const wait = timed('widget_await', args)
      let held = idle
      for (let i = 0; i < 100 && held === idle; i += 1) { await pause(20); held = await listening() }
      return { wait, held: held === idle + 1 }
    }
    check('the await test widgets register', Array.isArray(slugs) && slugs.includes(AWAIT_A) && slugs.includes(AWAIT_B), JSON.stringify(slugs))
    const idle = await listening()

    // The description of widget_await in tools/list.
    const awaitTool = (await client.listTools()).tools.find((item) => item.name === 'widget_await')
    check('widget_await has readOnlyHint, takes since, slugs, kinds, actions, excludeSelf, and timeoutMs, and its description names kinds ["call"] with actions and looping on timeout with the returned cursor',
      awaitTool?.annotations?.readOnlyHint === true && ['since', 'slugs', 'kinds', 'actions', 'excludeSelf', 'timeoutMs'].every((key) => key in (awaitTool.inputSchema?.properties ?? {}))
        && awaitTool.description.includes('set kinds to ["call"] and actions to its name') && /call widget_await in a loop/.test(awaitTool.description) && /since/.test(awaitTool.description),
      JSON.stringify({ description: awaitTool?.description, schema: awaitTool?.inputSchema }))

    // A write lands before the wait starts, after the cursor.
    const before = await cursor()
    await tool('widget_call', { slug: AWAIT_A, action: 'poke', requestId: 'await-poke-1' })
    const early = await timed('widget_await', { since: before, slugs: [AWAIT_A], timeoutMs: 2000 })
    check('a write before the wait starts gives changed at once', early.body?.status === 'changed' && early.ms < 1000 && early.body.changes.some((change) => change.kind === 'state' && change.action === 'poke'),
      JSON.stringify({ ms: early.ms, body: early.body }))

    // The submit writes two times and ends ok, during a held wait with no kinds filter.
    const submitWait = await holdWait({ since: await cursor(), slugs: [AWAIT_A], timeoutMs: 5000 })
    const submitted = await tool('widget_call', { slug: AWAIT_A, action: 'submit', requestId: 'await-submit-1' })
    const submitHeld = await submitWait.wait
    check('a submit that calls w.update two times and ends ok, during a held wait with no kinds filter, gives one state record and one call record with outcome ok in one changed result',
      submitWait.held && !submitted.isError && submitHeld.body?.status === 'changed' && JSON.stringify(shape(submitHeld.body.changes)) === JSON.stringify([
        { slug: AWAIT_A, kind: 'state', action: 'submit', by: 'agent' }, { slug: AWAIT_A, kind: 'call', action: 'submit', by: 'agent', outcome: 'ok' }])
        && submitHeld.body.changes[1].rev === submitted.body?.rev,
      JSON.stringify({ held: submitWait.held, submitted: submitted.body, ms: submitHeld.ms, body: submitHeld.body }))

    // A submit calls w.update and then throws.
    const failCursor = await cursor()
    const failWait = await holdWait({ since: failCursor, slugs: [AWAIT_A], kinds: ['state'], actions: ['fail'], timeoutMs: 1500 })
    const failed = await tool('widget_call', { slug: AWAIT_A, action: 'fail', requestId: 'await-fail-1' })
    const failHeld = await failWait.wait
    const failAll = await tool('widget_await', { since: failCursor, slugs: [AWAIT_A], timeoutMs: 1000 })
    check('a submit that calls w.update and then throws gives a call record with outcome handler-error and no state record',
      failed.isError && failed.body?.error?.code === 'handler-error' && failAll.body?.status === 'changed' && JSON.stringify(shape(failAll.body.changes)) === JSON.stringify([
        { slug: AWAIT_A, kind: 'call', action: 'fail', by: 'agent', outcome: 'handler-error' }]),
      JSON.stringify({ failed: failed.body?.error?.code, all: failAll.body }))
    check('a submit that throws, during a held wait with kinds ["state"] and its action name, gives no match',
      failWait.held && failHeld.body?.status === 'timeout' && failHeld.ms >= 1400,
      JSON.stringify({ held: failWait.held, ms: failHeld.ms, body: failHeld.body }))

    // A mutation that calls no w.update ends.
    const noWriteCursor = await cursor()
    const noWrite = await tool('widget_call', { slug: AWAIT_A, action: 'noWrite', requestId: 'await-nowrite-1' })
    const noWriteAll = await tool('widget_await', { since: noWriteCursor, slugs: [AWAIT_A], timeoutMs: 1000 })
    check('a mutation that calls no w.update gives a call record with outcome ok and no state record',
      !noWrite.isError && noWriteAll.body?.status === 'changed' && JSON.stringify(shape(noWriteAll.body.changes)) === JSON.stringify([
        { slug: AWAIT_A, kind: 'call', action: 'noWrite', by: 'agent', outcome: 'ok' }]),
      JSON.stringify(noWriteAll.body))

    // A timer of the same widget writes during a held wait.
    const timerWait = await holdWait({ since: await cursor(), slugs: [AWAIT_A], timeoutMs: 5000 })
    await inspector.run(`await mc.w.update(${JSON.stringify(AWAIT_A)}, (s) => ({ ...s, n: s.n + 1 }), { by: 'await-timer' })`)
    const timerHeld = await timerWait.wait
    check('a timer write of the same widget during a held wait with no kinds filter gives changed with one state record that has no action name',
      timerWait.held && timerHeld.body?.status === 'changed' && timerHeld.ms < 1500 && JSON.stringify(shape(timerHeld.body.changes)) === JSON.stringify([{ slug: AWAIT_A, kind: 'state', by: 'await-timer' }]),
      JSON.stringify({ held: timerWait.held, ms: timerHeld.ms, body: timerHeld.body }))

    // The timer of a second widget writes.
    await inspector.run('mc.stopB(); mc.startB()')
    const otherWait = await tool('widget_await', { since: await cursor(), slugs: [AWAIT_A], timeoutMs: 800 })
    const timerAny = await tool('widget_await', { since: otherWait.body?.cursor, timeoutMs: 800 })
    await inspector.run('mc.stopB()')
    check('the timer of a second widget gives no match for a filter on the first widget, and a wait with no filter sees it',
      otherWait.body?.status === 'timeout' && timerAny.body?.status === 'changed' && timerAny.body.changes.every((change) => change.slug === AWAIT_B && change.kind === 'state' && change.by === 'await-timer'),
      JSON.stringify({ otherWait: otherWait.body, timerAny: shape(timerAny.body?.changes) }))

    // turn_delivery.tool.place: during a held wait on the first widget, a second widget writes 1100 times, more than the
    // 1000 records of the log. Then a submit of the first widget ends.
    const writeB = (count) => inspector.run(`const started = Date.now(); for (let i = 0; i < ${String(count)}; i += 1) await mc.w.update(${JSON.stringify(AWAIT_B)}, (s) => ({ n: s.n + 1 }), { by: 'await-burst' }); return Date.now() - started`)
    const burstWait = await holdWait({ since: await cursor(), slugs: [AWAIT_A], kinds: ['call'], actions: ['submit'], timeoutMs: 40_000 })
    const burstMs = await writeB(1100)
    const burstSubmit = await tool('widget_call', { slug: AWAIT_A, action: 'submit', requestId: 'await-burst-1' })
    const burstHeld = await burstWait.wait
    check('during a held wait on the first widget, 1100 writes of a second widget and then a submit of the first widget give changed with the call record of the submit, not reset',
      burstWait.held && !burstSubmit.isError && burstHeld.body?.status === 'changed' && JSON.stringify(shape(burstHeld.body.changes)) === JSON.stringify([{ slug: AWAIT_A, kind: 'call', action: 'submit', by: 'agent', outcome: 'ok' }]),
      JSON.stringify({ held: burstWait.held, burstMs, ms: burstHeld.ms, body: burstHeld.body }))
    // The same burst with no change of the first widget: the time limit is longer than the burst.
    const quietLimit = Math.max(3000, burstMs * 2 + 2000)
    const quietWait = await holdWait({ since: await cursor(), slugs: [AWAIT_A], timeoutMs: quietLimit })
    const quietBurstMs = await writeB(1100)
    const quietHeld = await quietWait.wait
    const quietNext = await tool('widget_await', { since: quietHeld.body?.cursor, slugs: [AWAIT_A], timeoutMs: 200 })
    check('during a held wait on the first widget, 1100 writes of a second widget and no change of the first widget give timeout with a cursor that a next call accepts, not reset',
      quietWait.held && quietBurstMs < quietLimit && quietHeld.body?.status === 'timeout' && quietHeld.ms >= quietLimit - 100 && quietNext.body?.status === 'timeout',
      JSON.stringify({ held: quietWait.held, quietLimit, quietBurstMs, ms: quietHeld.ms, body: quietHeld.body, next: quietNext.body }))

    // An agent writes and waits with excludeSelf.
    const selfWait = await holdWait({ since: await cursor(), slugs: [AWAIT_A], excludeSelf: true, timeoutMs: 5000 })
    await tool('widget_call', { slug: AWAIT_A, action: 'poke', requestId: 'await-self-1' })
    await pause(400)
    const pageStatus = await page(AWAIT_A, 'poke')
    const selfHeld = await selfWait.wait
    check('with excludeSelf, the own records of the agent do not match, and a write of the page matches with by page',
      selfWait.held && pageStatus === 200 && selfHeld.body?.status === 'changed' && selfHeld.ms >= 400 && selfHeld.body.changes.length > 0 && selfHeld.body.changes.every((change) => change.by === 'page'),
      JSON.stringify({ ms: selfHeld.ms, changes: shape(selfHeld.body?.changes) }))

    // A call ends busy.
    const busyCursor = await cursor()
    const busyWait = await holdWait({ since: busyCursor, slugs: [AWAIT_A], kinds: ['call'], actions: ['quick'], timeoutMs: 2000 })
    const slow = tool('widget_call', { slug: AWAIT_A, action: 'slow', requestId: 'await-slow-1' })
    await pause(100)
    const quick = await tool('widget_call', { slug: AWAIT_A, action: 'quick', requestId: 'await-quick-1' })
    const slowEnd = await slow
    const busyHeld = await busyWait.wait
    const busyAll = await tool('widget_changes', { since: busyCursor })
    check('a call that ends busy gives no call record',
      busyWait.held && quick.isError && quick.body?.error?.code === 'busy' && !slowEnd.isError && busyHeld.body?.status === 'timeout'
        && JSON.stringify(shape(busyAll.body?.changes).filter((change) => change.slug === AWAIT_A).map((change) => `${change.kind}:${change.action}`)) === JSON.stringify(['state:slow', 'call:slow']),
      JSON.stringify({ quick: quick.body?.error?.code, wait: busyHeld.body, all: shape(busyAll.body?.changes) }))

    // The review of turn.call_record: a replay of a requestId gives no second call record.
    const replayCursor = await cursor()
    const firstRun = await tool('widget_call', { slug: AWAIT_A, action: 'poke', requestId: 'await-replay-1' })
    const replay = await tool('widget_call', { slug: AWAIT_A, action: 'poke', requestId: 'await-replay-1' })
    const replayAll = await tool('widget_await', { since: replayCursor, slugs: [AWAIT_A], kinds: ['call'], actions: ['poke'], timeoutMs: 1000 })
    check('a widget_call and its replay with the same requestId give exactly one call record',
      !firstRun.isError && replay.body?.replayed === true && replayAll.body?.status === 'changed' && replayAll.body.changes.length === 1 && replayAll.body.changes[0].outcome === 'ok',
      JSON.stringify({ first: firstRun.body, replay: replay.body, all: replayAll.body }))

    // changed_cursor_untested: a consumer chain against a writer. Each next wait starts from the cursor of the result
    // before, also of a changed result. Each record of the first widget must arrive one time, in order, with no reset.
    const chainStart = await cursor()
    await inspector.run(`
      const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      mc.chainDone = false
      mc.chain = (async () => {
        for (let i = 0; i < 30; i += 1) {
          const pick = i % 3
          if (pick === 0) await mc.w.update(${JSON.stringify(AWAIT_A)}, (s) => ({ ...s, n: s.n + 1 }), { by: 'await-timer' })
          else if (pick === 1) await mc.w.call(${JSON.stringify(AWAIT_A)}, 'poke', {}, { caller: 'await-chain' })
          else await mc.w.call(${JSON.stringify(AWAIT_A)}, 'noWrite', {}, { caller: 'await-chain' })
          await pause(Math.floor(Math.random() * 12))
        }
        mc.chainDone = true
      })()
      return true`)
    const chainSeqs = []
    let chainCursor = chainStart
    let chainResets = 0
    let chainChanged = 0
    for (let round = 0; round < 200; round += 1) {
      const doneBefore = await inspector.run('return mc.chainDone')
      const answer = await tool('widget_await', { since: chainCursor, slugs: [AWAIT_A], timeoutMs: 400 })
      if (answer.body?.status === 'reset') chainResets += 1
      if (answer.body?.status === 'changed') { chainChanged += 1; chainSeqs.push(...answer.body.changes.map((change) => change.seq)) }
      chainCursor = answer.body?.cursor
      if (answer.body?.status === 'timeout' && doneBefore === true) break
    }
    const chainTruth = await inspector.run(`return mc.w.changes(${JSON.stringify(chainStart)}).changes.filter((change) => change.slug === ${JSON.stringify(AWAIT_A)}).map((change) => change.seq)`)
    check('a consumer chain that waits from the cursor of each result, also of a changed result, gets each record of the widget one time, in order, with no reset',
      chainTruth.length === 40 && chainChanged > 1 && chainResets === 0 && JSON.stringify(chainSeqs) === JSON.stringify(chainTruth),
      JSON.stringify({ got: chainSeqs.length, truth: chainTruth.length, changed: chainChanged, resets: chainResets, missing: chainTruth.filter((seq) => !chainSeqs.includes(seq)).slice(0, 10), doubled: chainSeqs.filter((seq, index) => chainSeqs.indexOf(seq) !== index).slice(0, 10) }))

    await installedAwait(tool, base, holdWait, shape)

    // No change in the time limit.
    const quiet = await timed('widget_await', { since: await cursor(), slugs: [AWAIT_A], timeoutMs: 500 })
    const next = await tool('widget_await', { since: quiet.body?.cursor, slugs: [AWAIT_A], timeoutMs: 200 })
    const tooLong = await tool('widget_await', { since: quiet.body?.cursor, timeoutMs: 45_001 })
    check('no change in the time limit gives timeout with a cursor that a next call accepts and a nextStep to loop with since; timeoutMs above 45000 gives invalid-args',
      quiet.body?.status === 'timeout' && quiet.ms >= 450 && typeof quiet.body.cursor === 'string' && /widget_await.*since/.test(quiet.body.nextStep ?? '') && next.body?.status === 'timeout' && tooLong.isError && tooLong.body?.error?.code === 'invalid-args',
      JSON.stringify({ quiet, next: next.body, tooLong: tooLong.body }))

    // A cursor from before a host start: a cursor of another epoch.
    const epoch = String(quiet.body?.cursor ?? '').split(':')[0]
    const old = await timed('widget_await', { since: `${epoch === 'deadbeef' ? 'feedface' : 'deadbeef'}:1`, timeoutMs: 2000 })
    check('a cursor from before a host start gives reset at once with a cursor for now and a nextStep to call widget_list', old.body?.status === 'reset' && old.ms < 1000 && String(old.body.cursor).startsWith(`${epoch}:`) && /widget_list/.test(old.body.nextStep ?? ''),
      JSON.stringify({ ms: old.ms, body: old.body }))

    // The client closes during a wait.
    const closer = new Client({ name: 'widgets-mcp-await-close', version: '0.0.0' })
    await closer.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${String(token)}` } } }))
    const abandoned = closer.callTool({ name: 'widget_await', arguments: { since: await cursor(), slugs: [AWAIT_A], kinds: ['program'], timeoutMs: 45_000 } }).catch((error) => String(error))
    let held = idle
    for (let i = 0; i < 40 && held === idle; i += 1) { await pause(50); held = await listening() }
    await closer.close()
    let after = held
    for (let i = 0; i < 60 && after !== idle; i += 1) { await pause(50); after = await listening() }
    await Promise.race([abandoned, pause(1000)])
    check('a close of the client during a wait removes the listener: the count returns to its value before the wait', held === idle + 1 && after === idle, JSON.stringify({ idle, held, after }))

    // A widget_call during a held wait of the same agent.
    const heldCall = timed('widget_await', { since: await cursor(), slugs: [AWAIT_A], kinds: ['program'], timeoutMs: 2000 })
    await pause(200)
    const during = await timed('widget_call', { slug: AWAIT_A, action: 'poke', requestId: 'await-during-1' })
    const heldCallEnd = await heldCall
    check('a widget_call during a held wait of the same agent answers in at most 200 ms',
      !during.isError && during.ms <= 200 && heldCallEnd.body?.status === 'timeout' && heldCallEnd.ms >= 1900,
      JSON.stringify({ call: during.ms, wait: heldCallEnd.ms, status: heldCallEnd.body?.status }))

    // The slug main.
    const mainSlug = await tool('widget_await', { since: await cursor(), slugs: ['main'], timeoutMs: 200 })
    const mainCursor = await cursor()
    const heldMain = tool('widget_await', { since: mainCursor, timeoutMs: 800 })
    await pause(200)
    await inspector.run(`await mc.w.update('main', (s) => s, { by: 'await-check' })`)
    const mainHeld = await heldMain
    const raw = await inspector.run(`return mc.w.changes(${JSON.stringify(mainCursor)}).changes.map((change) => change.slug + ':' + change.kind)`)
    const mainLater = await tool('widget_await', { since: mainCursor, timeoutMs: 200 })
    check('the slug main gives unknown-widget, a change of main does not end a wait, and no record of main is in a result',
      mainSlug.isError && mainSlug.body?.error?.code === 'unknown-widget' && Array.isArray(raw) && raw.includes('main:state') && mainHeld.body?.status === 'timeout' && mainLater.body?.status === 'timeout',
      JSON.stringify({ mainSlug: mainSlug.body, raw, mainHeld: mainHeld.body, mainLater: mainLater.body }))
    check('after the waits, no listener is left', await listening() === idle, String(await listening()))
  } finally {
    await inspector.run('mc.stopB?.(); await mc.fiberA?.dispose(); await mc.fiberB?.dispose()').catch(() => {})
    inspector.close()
  }
}

/** The slug of the installed test widget of {@link installedAwait}. */
const AWAIT_INSTALLED = 'await-c'

/** turn_delivery.acceptance: a reload and a Turn off of an installed widget during a held wait. */
async function installedAwait(tool, base, holdWait, shape) {
  const template = await tool('widget_template', { slug: AWAIT_INSTALLED, title: 'Await C' })
  const dir = join(work, AWAIT_INSTALLED)
  for (const file of template.body?.files ?? []) {
    mkdirSync(dirname(join(dir, file.path)), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  const installed = await tool('widget_install', { dir })
  check('the installed await test widget installs', !installed.isError && installed.body?.application === 'applied', JSON.stringify(installed.body?.error ?? installed.body?.application))
  const cursor = async () => (await tool('widget_changes', {})).body?.cursor
  const kinds = (answer) => JSON.stringify(shape(answer.body?.changes).map((change) => `${change.slug}:${change.kind}`))

  const reloadWait = await holdWait({ since: await cursor(), slugs: [AWAIT_INSTALLED], timeoutMs: 30_000 })
  const reloaded = await tool('widget_install', { dir })
  const reloadHeld = await reloadWait.wait
  check('an install over the widget, with a standby, during a held wait gives removed and then added in one result',
    reloadWait.held && !reloaded.isError && reloadHeld.body?.status === 'changed' && kinds(reloadHeld) === JSON.stringify([`${AWAIT_INSTALLED}:removed`, `${AWAIT_INSTALLED}:added`]),
    JSON.stringify({ held: reloadWait.held, reloaded: reloaded.body?.error ?? reloaded.body?.application, ms: reloadHeld.ms, body: reloadHeld.body }))

  const offWait = await holdWait({ since: await cursor(), slugs: [AWAIT_INSTALLED], timeoutMs: 30_000 })
  const off = await mainRoute(base, 'turnOff', { slug: AWAIT_INSTALLED })
  const offHeld = await offWait.wait
  check('a Turn off of the widget during a held wait gives removed alone',
    offWait.held && off.body?.result?.ok === true && offHeld.body?.status === 'changed' && kinds(offHeld) === JSON.stringify([`${AWAIT_INSTALLED}:removed`]),
    JSON.stringify({ held: offWait.held, off: off.body, ms: offHeld.ms, body: offHeld.body }))
  const on = await mainRoute(base, 'turnOn', { slug: AWAIT_INSTALLED })
  const removed = await tool('widget_remove', { slug: AWAIT_INSTALLED })
  check('the installed await test widget turns on and is removed', on.body?.result?.ok === true && !removed.isError, JSON.stringify({ on: on.body, removed: removed.body?.error ?? 'removed' }))
}

/**
 * turn_delivery.ends: a Turn off of the row @berberine/mcp during a held wait ends the wait in at most 2 s with the tool
 * error server-stopped, and its listener goes. Then the row turns on again.
 */
async function mcpOffPart(base) {
  const inspector = await connectInspector(inspectPort)
  try {
    await inspector.run(`
      const fiber = mc.loader.ctx.plugin({ name: 'widgets-mcp-off-check', inject: ['widgets'], apply(ctx) { mc.offWidgets = ctx.widgets } })
      await fiber
      mc.offFiber = fiber`)
    const listening = () => inspector.run('return mc.offWidgets.listening()')
    const answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Off Check', challenge: challenge() }) })
    const { token } = await answer.json()
    const offClient = new Client({ name: 'widgets-mcp-off', version: '0.0.0' })
    await offClient.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${String(token)}` } } }))
    const since = body(await offClient.callTool({ name: 'widget_changes', arguments: {} }))?.cursor
    const idle = await listening()
    let ended
    const wait = offClient.callTool({ name: 'widget_await', arguments: { since, slugs: ['sample'], kinds: ['program'], timeoutMs: 40_000 } })
      .then((result) => ({ result: body(result), isError: result.isError === true }), (error) => ({ error: String(error).slice(0, 200) }))
      .then((outcome) => { ended = Date.now(); return outcome })
    let held = idle
    for (let i = 0; i < 100 && held === idle; i += 1) { await new Promise((resolve) => setTimeout(resolve, 20)); held = await listening() }
    const toggle = (enabled) => inspector.run(`
      const manager = mc.loader.ctx.get('pluginManager')
      const hmr = mc.loader.ctx.get('hmr')
      const rows = (await manager.listPlugins()).filter((row) => row.moduleName === '@berberine/mcp')
      if (rows.length !== 1) return 'rows ' + rows.length
      const run = async () => (await manager.setPluginEnabled(rows[0].entryId, ${String(enabled)})).application
      return hmr === undefined ? await run() : await hmr.executing.exit(run)`)
    const offAt = Date.now()
    const offApplied = await toggle(false)
    const outcome = await Promise.race([wait, new Promise((resolve) => setTimeout(() => resolve('still held'), 5_000))])
    const after = await listening()
    const endMs = ended === undefined ? undefined : ended - offAt
    console.log(`widgets-mcp: the MCP row turned off during a held wait; the wait ended after ${String(endMs)} ms`)
    check('a Turn off of the MCP row during a held wait ends the wait in at most 2 s with server-stopped, and the listener count returns to its value before the wait',
      held === idle + 1 && offApplied === 'applied' && endMs !== undefined && endMs <= 2_000 && after === idle && outcome?.isError === true && outcome.result?.error?.code === 'server-stopped',
      JSON.stringify({ idle, held, offApplied, endMs, after, outcome }))
    const onApplied = await toggle(true)
    check('the MCP row turns on again', onApplied === 'applied', String(onApplied))
    await offClient.close().catch(() => {})
  } finally {
    await inspector.run('await mc.offFiber?.dispose()').catch(() => {})
    inspector.close()
  }
}

/** The slug of the resizable test widget of {@link resizablePart}. */
const RESIZABLE_SLUG = 'mcp-window'

/**
 * window_manager.tools on a resizable test widget, which widget_install installs from widget_template with
 * window { resizable: true }. A lock of the route does not stop a size of an agent (window_manager.provisional).
 */
async function resizablePart(tool, base, settingsFile) {
  const template = await tool('widget_template', { slug: RESIZABLE_SLUG, title: 'MCP window' })
  const dir = join(work, RESIZABLE_SLUG)
  for (const file of template.body?.files ?? []) {
    let text = file.text
    if (file.path === 'src/index.ts') {
      text = text.replace('    program: PROGRAM,\n', '    program: PROGRAM,\n    window: { resizable: true },\n')
      if (text === file.text) throw new Error('the template has no line "program: PROGRAM,"')
    }
    mkdirSync(dirname(join(dir, file.path)), { recursive: true })
    writeFileSync(join(dir, file.path), text)
  }
  const installed = await tool('widget_install', { dir })
  const fresh = (await tool('window_get', { slug: RESIZABLE_SLUG })).body?.window
  check('the test widget with window { resizable: true } installs, and window_get gives resizable true',
    !installed.isError && installed.body?.application === 'applied' && fresh?.resizable === true && JSON.stringify(fresh.chosen) === '[]',
    JSON.stringify({ installed: installed.body?.error ?? installed.body?.application, fresh }))
  // window_locked_next_step_on_agent_lock: an agent lock has no operator choice, so the next step tells the agent to undo it.
  const agentLock = await tool('window_set', { slug: RESIZABLE_SLUG, locked: true })
  const agentLocked = await tool('window_set', { slug: RESIZABLE_SLUG, x: 300, y: 200 })
  const agentUnlock = await tool('window_set', { slug: RESIZABLE_SLUG, locked: false })
  const agentMoved = await tool('window_set', { slug: RESIZABLE_SLUG, x: 300, y: 200 })
  check('a lock of an agent gives window-locked with a next step to unlock it with window_set; then the agent unlocks the window and moves it',
    !agentLock.isError && agentLocked.isError && agentLocked.body?.error?.code === 'window-locked' && /locked false first/.test(agentLocked.body.error.nextStep ?? '') && !/Ask the user/.test(agentLocked.body.error.nextStep)
      && !agentUnlock.isError && !agentMoved.isError && agentMoved.body?.window?.x === 300 && JSON.stringify(agentMoved.body.window.chosen) === '[]',
    JSON.stringify({ agentLock: agentLock.body?.error ?? 'ok', agentLocked: agentLocked.body, agentUnlock: agentUnlock.body?.error ?? 'ok', agentMoved: agentMoved.body }))
  const lock = await windowRoute(base, RESIZABLE_SLUG, { locked: true })
  const sized = await tool('window_set', { slug: RESIZABLE_SLUG, width: 400, height: 250 })
  check('a lock of the route does not stop a size of an agent, and the size is not in chosen',
    lock.status === 200 && !sized.isError && sized.body?.window?.width === 400 && sized.body.window.height === 250 && sized.body.window.locked === true && JSON.stringify(sized.body.window.chosen) === '["locked"]',
    JSON.stringify({ lock, sized: sized.body }))
  const routeSize = await windowRoute(base, RESIZABLE_SLUG, { width: 500, height: 300 })
  const resized = await tool('window_set', { slug: RESIZABLE_SLUG, width: 600, height: 400 })
  const afterResize = (await tool('window_get', { slug: RESIZABLE_SLUG })).body?.window
  check('with protection off, after the route sets a size, window_set of the size changes it and drops the names from chosen',
    routeSize.status === 200 && !resized.isError && afterResize?.width === 600 && afterResize.height === 400
      && !afterResize.chosen.includes('width') && !afterResize.chosen.includes('height'),
    JSON.stringify({ routeSize: routeSize.body?.window, resized: resized.body, afterResize }))
  const events = await openEvents(base)
  try {
    const down = await tool('window_set', { slug: RESIZABLE_SLUG, minimised: true })
    const framed = await events.next((item) => item.type === 'window' && item.slug === RESIZABLE_SLUG && item.window?.minimised === true)
    const up = await tool('window_set', { slug: RESIZABLE_SLUG, minimised: false })
    writeFileSync(settingsFile, JSON.stringify({ window: { protectChoices: true } }))
    const routeMin = await windowRoute(base, RESIZABLE_SLUG, { minimised: true })
    const refusedMin = await tool('window_set', { slug: RESIZABLE_SLUG, minimised: false })
    writeFileSync(settingsFile, '{}')
    const hide = await mainRoute(base, 'hide', { slug: RESIZABLE_SLUG })
    const hidden = await tool('window_set', { slug: RESIZABLE_SLUG, minimised: false })
    check('an agent sets minimised with no choice, protection refuses a chosen one, and a hidden window stays hidden',
      !down.isError && down.body?.window?.minimised === true && down.body.window.locked === true && !down.body.window.chosen.includes('minimised')
        && framed?.window?.minimised === true && !up.isError && up.body?.window?.minimised === false && routeMin.status === 200
        && refusedMin.body?.error?.code === 'operator-choice' && hide.body?.result?.window === 'hidden'
        && hidden.body?.window?.shown === false && hidden.body.window.minimised === false,
      JSON.stringify({ down: down.body?.window, up: up.body?.window, refusedMin: refusedMin.body?.error, hide: hide.body?.result, hidden: hidden.body?.window }))
  } finally { await events.close() }

  // turned_off_gives_unknown_widget: a slug that is turned off or removed gives no-window, as the route gives it.
  const listed = async (want) => {
    for (let i = 0; i < 100; i += 1) {
      const slugs = (await tool('widget_list', {})).body?.widgets?.map((widget) => widget.slug) ?? []
      if (slugs.includes(RESIZABLE_SLUG) === want) return true
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    return false
  }
  const off = await mainRoute(base, 'turnOff', { slug: RESIZABLE_SLUG })
  const gone = await listed(false)
  const offAnswers = [await tool('window_get', { slug: RESIZABLE_SLUG }), await tool('window_set', { slug: RESIZABLE_SLUG, layer: 'normal' })]
  const on = await mainRoute(base, 'turnOn', { slug: RESIZABLE_SLUG })
  const back = await listed(true)
  const onAnswer = await tool('window_get', { slug: RESIZABLE_SLUG })
  const removed = await tool('widget_remove', { slug: RESIZABLE_SLUG })
  const removedAnswer = await tool('window_get', { slug: RESIZABLE_SLUG })
  check('window_get and window_set give no-window for a turned-off slug and for a removed slug, with a next step to tell the user',
    off.body?.result?.ok === true && gone && offAnswers.every((answer) => answer.isError && answer.body?.error?.code === 'no-window' && /Tell the user/.test(answer.body.error.nextStep ?? ''))
      && on.body?.result?.ok === true && back && !onAnswer.isError && onAnswer.body?.window?.width === 600
      && !removed.isError && removedAnswer.isError && removedAnswer.body?.error?.code === 'no-window',
    JSON.stringify({ off: off.body, gone, offAnswers: offAnswers.map((answer) => answer.body), on: on.body, back, onAnswer: onAnswer.body, removed: removed.body?.error ?? 'removed', removedAnswer: removedAnswer.body }))
}

let exitCode = 1
try {
  await main()
  const failed = results.filter((r) => !r.ok).length
  if (failed === 0 && results.length > 0) {
    console.log('widgets-mcp: pass')
    exitCode = 0
  } else {
    console.log(`widgets-mcp: fail: ${String(failed)} of ${String(results.length)} checks failed (host log ${logPath})`)
  }
} catch (error) {
  console.log(`widgets-mcp: fail: ${error instanceof Error ? error.stack : String(error)} (host log ${logPath})`)
} finally {
  child?.kill('SIGKILL')
}
process.exit(exitCode)
