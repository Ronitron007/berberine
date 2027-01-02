#!/usr/bin/env node

import { execFile, execFileSync, spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { CHILD, PAGE_CATALOG, PAGE_NOTE, templateText } from './fixtures/page-widget.mjs'
import { writeControlsPage, writeControlsShell, writeSelectPage, writeSelectShell } from './fixtures/ui-sdk-widgets.mjs'
import { readBerberineRelease } from '../apps/desktop/scripts/berberine-release.mjs'
import { omittedPart } from '../scripts/berberine-omitted-parts.mjs'
const ROOT = fileURLToPath(new URL('../', import.meta.url))
const DEFAULT_APP = join(ROOT, 'apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/mac-arm64/berberine.app')
const APP_PATH = resolve(process.env.BERBERINE_SMOKE_APP ?? DEFAULT_APP)
const LOCK_DIR = '/tmp/berberine-smoke.lock'
const SCREENSHOT_DIR = process.env.BERBERINE_PACKAGED_SCREENSHOT_DIR ?? join(tmpdir(), 'berberine-packaged-smoke')

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 1200)}`}`)
  if (!ok) throw new Error(`check failed: ${name}${detail === '' ? '' : `: ${detail}`}`)
}

function capture(command, args, env = process.env) {
  return new Promise((resolvePromise) => {
    execFile(command, args, { encoding: 'utf8', maxBuffer: 1 << 22, env }, (error, stdout, stderr) => {
      const status = error === null ? 0 : typeof error.code === 'number' ? error.code : 1
      resolvePromise({ status, stdout: stdout ?? '', stderr: stderr ?? '' })
    })
  })
}

function freePort() {
  return new Promise((resolvePromise, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => resolvePromise(port))
    })
  })
}

async function acquireLock() {
  if (process.env.BERBERINE_SMOKE_LOCK_HELD === '1') return () => {}
  while (true) {
    try {
      mkdirSync(LOCK_DIR)
      return () => {
        try { rmdirSync(LOCK_DIR) } catch { /* already released */ }
      }
    } catch {
      await delay(5_000)
    }
  }
}

function httpPostJson(port, path, body, headers = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body)
  return new Promise((resolvePromise, reject) => {
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(payload),
          ...headers,
        },
        timeout: 120_000,
      },
      (res) => {
        let text = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => { text += chunk })
        res.on('end', () => resolvePromise({ status: res.statusCode ?? 0, headers: res.headers, text }))
      },
    )
    req.once('timeout', () => req.destroy(new Error(`POST ${path} timed out`)))
    req.once('error', reject)
    req.end(payload)
  })
}

async function createMcpClient(portFile) {
  const raw = JSON.parse(readFileSync(portFile, 'utf8'))
  const mode = statSync(portFile).mode & 0o777
  check('mcp.json mode 0600', mode === 0o600, `mode=0o${mode.toString(8)}`)
  const challenge = randomBytes(16).toString('base64url')
  const tokenRes = await httpPostJson(raw.port, '/mcp/token', { agent: 'packaged-smoke', challenge })
  check('mcp token status 200', tokenRes.status === 200, `status=${String(tokenRes.status)} ${tokenRes.text}`)
  const { token, proof } = JSON.parse(tokenRes.text)
  const expectedProof = createHmac('sha256', raw.nonce).update(challenge).digest('hex')
  check('mcp hmac proof matches', proof === expectedProof)

  let id = 0
  async function rpc(method, params) {
    id += 1
    const res = await httpPostJson(
      raw.port,
      '/mcp',
      { jsonrpc: '2.0', id, method, params },
      {
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${token}`,
        'mcp-protocol-version': '2025-06-18',
      },
    )
    const messages = String(res.headers['content-type'] ?? '').includes('text/event-stream')
      ? res.text.split('\n').filter((line) => line.startsWith('data:')).map((line) => JSON.parse(line.slice(5)))
      : [JSON.parse(res.text)]
    const reply = messages.find((m) => m?.id === id)
    if (reply?.error) throw new Error(`${method} error: ${JSON.stringify(reply.error)}`)
    return reply?.result
  }

  await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'packaged-smoke', version: '1.0.0' },
  })

  return {
    port: raw.port,
    pid: raw.pid,
    async listTools() {
      const res = await rpc('tools/list', {})
      return res.tools.map((t) => t.name)
    },
    async callTool(name, args = {}) {
      const res = await rpc('tools/call', { name, arguments: args })
      const text = res.content?.find((item) => item.type === 'text')?.text ?? ''
      let parsed
      try { parsed = JSON.parse(text) } catch { parsed = text }
      return { isError: Boolean(res.isError), text, parsed }
    },
  }
}

async function cdpEvaluate(wsUrl, expression, awaitPromise = true) {
  return new Promise((resolvePromise, reject) => {
    const socket = new WebSocket(wsUrl)
    const timer = setTimeout(() => {
      try { socket.close() } catch { /* ignore */ }
      reject(new Error(`CDP evaluate timed out: ${expression.slice(0, 80)}`))
    }, 30_000)
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression, awaitPromise, returnByValue: true },
      }))
    })
    socket.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data))
      if (msg.id !== 1) return
      clearTimeout(timer)
      socket.close()
      if (msg.error) reject(new Error(msg.error.message))
      else if (msg.result?.exceptionDetails) {
        reject(new Error(msg.result.exceptionDetails.exception?.description ?? msg.result.exceptionDetails.text ?? 'CDP exception'))
      } else {
        resolvePromise(msg.result?.result?.value)
      }
    })
    socket.addEventListener('error', () => {
      clearTimeout(timer)
      reject(new Error('CDP websocket error'))
    })
  })
}

async function cdpScreenshot(wsUrl, outPath) {
  return new Promise((resolvePromise, reject) => {
    const socket = new WebSocket(wsUrl)
    const timer = setTimeout(() => {
      try { socket.close() } catch { /* ignore */ }
      reject(new Error('CDP screenshot timed out'))
    }, 15_000)
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } }))
    })
    socket.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data))
      if (msg.id !== 1) return
      clearTimeout(timer)
      socket.close()
      if (msg.result?.data) {
        mkdirSync(resolve(outPath, '..'), { recursive: true })
        writeFileSync(outPath, Buffer.from(msg.result.data, 'base64'))
        resolvePromise(outPath)
      } else {
        reject(new Error('CDP screenshot returned no data'))
      }
    })
    socket.addEventListener('error', () => {
      clearTimeout(timer)
      reject(new Error('CDP screenshot websocket error'))
    })
  })
}

async function cdpReloadUntil(wsUrl, expression, want) {
  const socket = new WebSocket(wsUrl)
  const urls = []
  const waiting = new Map()
  let nextId = 0
  await new Promise((resolveOpen, rejectOpen) => {
    socket.addEventListener('open', () => { resolveOpen() })
    socket.addEventListener('error', () => { rejectOpen(new Error('CDP websocket error')) })
  })
  socket.addEventListener('message', (event) => {
    const msg = JSON.parse(String(event.data))
    if (msg.method === 'Network.requestWillBeSent') urls.push(String(msg.params?.request?.url ?? ''))
    const pending = waiting.get(msg.id)
    if (pending === undefined) return
    waiting.delete(msg.id)
    if (msg.error) pending.reject(new Error(msg.error.message))
    else pending.resolve(msg.result)
  })
  const send = (method, params = {}) => new Promise((resolveSend, rejectSend) => {
    nextId += 1
    waiting.set(nextId, { resolve: resolveSend, reject: rejectSend })
    socket.send(JSON.stringify({ id: nextId, method, params }))
  })
  try {
    await send('Network.enable')
    await send('Page.enable')
    await send('Page.reload', { ignoreCache: true })
    let value = ''
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      await delay(300)
      const result = await send('Runtime.evaluate', { expression, returnByValue: true }).catch(() => undefined)
      value = String(result?.result?.value ?? '')
      if (value === want) break
    }
    return { urls, value }
  } finally {
    socket.close()
  }
}

async function withMenuBar(mainInspectPort, declaration) {
  const targets = await listTargets(mainInspectPort)
  if (typeof targets[0]?.webSocketDebuggerUrl !== 'string') throw new Error('main inspector: no target')
  const socket = new WebSocket(targets[0].webSocketDebuggerUrl)
  const waiting = new Map()
  let nextId = 0
  await new Promise((resolveOpen, rejectOpen) => {
    socket.addEventListener('open', () => { resolveOpen() })
    socket.addEventListener('error', () => { rejectOpen(new Error('main inspector websocket error')) })
  })
  socket.addEventListener('message', (event) => {
    const msg = JSON.parse(String(event.data))
    const pending = waiting.get(msg.id)
    if (pending === undefined) return
    waiting.delete(msg.id)
    if (msg.error) pending.reject(new Error(msg.error.message))
    else pending.resolve(msg.result)
  })
  const send = (method, params = {}) => new Promise((resolveSend, rejectSend) => {
    nextId += 1
    waiting.set(nextId, { resolve: resolveSend, reject: rejectSend })
    socket.send(JSON.stringify({ id: nextId, method, params }))
  })
  try {
    const proto = await send('Runtime.evaluate', { expression: 'Function.prototype' })
    const functions = await send('Runtime.queryObjects', { prototypeObjectId: proto?.result?.objectId })
    const classProto = await send('Runtime.callFunctionOn', {
      objectId: functions?.objects?.objectId,
      functionDeclaration: 'function () { const found = this.filter((fn) => fn.name === "DesktopMenuBar" && typeof fn.prototype?.open === "function"); if (found.length !== 1) throw new Error("DesktopMenuBar classes " + found.length); return found[0].prototype }',
    })
    if (typeof classProto?.result?.objectId !== 'string') throw new Error('main: no DesktopMenuBar prototype')
    const instances = await send('Runtime.queryObjects', { prototypeObjectId: classProto.result.objectId })
    const call = await send('Runtime.callFunctionOn', {
      objectId: instances?.objects?.objectId,
      awaitPromise: true,
      returnByValue: true,
      functionDeclaration: `function () { if (this.length !== 1) throw new Error("DesktopMenuBar instances " + this.length); return (${declaration}).call(this[0]) }`,
    })
    if (call?.exceptionDetails) throw new Error(String(call.exceptionDetails.exception?.description ?? call.exceptionDetails.text ?? 'main call failed'))
    return call?.result?.value
  } finally {
    socket.close()
  }
}

const CLICK_ICON = "function () { this.tray.emit('click', { altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, triggeredByAccessibility: false }, this.tray.getBounds()); return true }"
const PANEL_SHOWN = 'function () { return this.menubar.window?.isVisible() === true }'
const READ_UPDATE_FEED = `async function () {
  const { autoUpdater } = process.getBuiltinModule('node:module').createRequire(process.resourcesPath + '/app.asar/package.json')('electron-updater')
  autoUpdater.autoDownload = false
  autoUpdater.setFeedURL({ provider: 'generic', url: 'https://dl.berberine.app/updates/', channel: 'stable' })
  try { return { version: (await autoUpdater.checkForUpdates())?.updateInfo.version } } catch (error) { return { error: String(error) } }
}`
const DSH_WINDOW_HIDDEN = `function () {
  const { BrowserWindow } = process.getBuiltinModule('node:module').createRequire(process.resourcesPath + '/app.asar/package.json')('electron')
  return BrowserWindow.getAllWindows().some((window) => window.webContents.getURL() === 'dsh-app://app/' && !window.isVisible())
}`

async function listTargets(port) {
  const res = await fetch(`http://127.0.0.1:${String(port)}/json/list`, { signal: AbortSignal.timeout(3_000) })
  if (!res.ok) return []
  return res.json()
}

async function waitForTarget(port, predicate, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const targets = await listTargets(port)
      const found = targets.find(predicate)
      if (found?.webSocketDebuggerUrl) return found
    } catch { /* retry */ }
    await delay(300)
  }
  const latest = await listTargets(port).catch(() => [])
  throw new Error(`timed out waiting for target; saw: ${JSON.stringify(latest.map((t) => t.url))}`)
}

async function descendantPids(rootPid) {
  const seen = new Set([String(rootPid)])
  let frontier = [String(rootPid)]
  while (frontier.length > 0) {
    const next = []
    for (const pid of frontier) {
      const res = await capture('pgrep', ['-P', pid])
      if (res.status !== 0) continue
      for (const child of res.stdout.split('\n').map((s) => s.trim()).filter(Boolean)) {
        if (!seen.has(child)) {
          seen.add(child)
          next.push(child)
        }
      }
    }
    frontier = next
  }
  return [...seen]
}

function writeHostOnlyWidget(dir, slug) {
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'index.ts'), `import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

export const name = 'widget-${slug}'
export const inject = ['widgets']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'Packaged Counter', about: 'A widget for a check of berberine.',
    program: 'root = Stack([CardHeader("Packaged Counter", s.label), TextContent(s.label)])\\ns = Query("get", {}, {count: 0, label: "count: 0"})\\n',
    initialState: { count: 0, label: 'count: 0' },
    actions: [
      { name: 'get', kind: 'query', description: 'Give the state.', handler: (_args, w) => w.state },
      {
        name: 'bump',
        kind: 'mutation', description: 'Add to the count.',
        args: z.object({ step: z.number().int().default(1) }),
        handler: ({ step }, w) => w.update((prev) => {
          const next = prev.count + step
          return { count: next, label: \`count: \${String(next)}\` }
        }),
      },
    ],
  })
}
`)
}

function writeCustomPageWidget(dir, slug, useDateFns = true) {
  mkdirSync(join(dir, 'src'), { recursive: true })
  mkdirSync(join(dir, 'page'), { recursive: true })
  writeFileSync(join(dir, 'src', 'index.ts'), `import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

const PROGRAM = \`root = Stack([CardHeader("Packaged Page", s.note), Note(s.note)])
s = Query("get", {}, {count: 0, note: "loading"})
\`

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'Packaged Page', about: 'A widget for a check of berberine.',
    catalog: '${PAGE_CATALOG}',
    program: PROGRAM,
    initialState: { count: 0, note: '${PAGE_NOTE}' },
    actions: [
      { name: 'get', kind: 'query', description: 'Give the state.', handler: (_args, w) => w.state },
      {
        name: 'add',
        kind: 'mutation', description: 'Add to the count.',
        args: z.object({ by: z.number().int().default(1) }),
        handler: ({ by }, w) => w.update((s) => ({ ...s, count: s.count + by })),
      },
    ],
  })
}
`)
  writeFileSync(join(dir, 'page', 'index.html'), templateText('index.html'))
  writeFileSync(join(dir, 'page', 'main.tsx'), templateText('main.tsx'))
  writeFileSync(join(dir, 'page', 'styles.css'), templateText('styles.css'))
  writeFileSync(join(dir, 'page', 'child.tsx'), CHILD)
  const extraImport = useDateFns ? "import { format } from 'date-fns'\n" : ''
  const extraSuffix = useDateFns ? " + ' [' + format(new Date(2026, 10, 28), 'yyyy-MM-dd') + ']'" : ''
  writeFileSync(join(dir, 'page', 'library.tsx'), `import { createLibrary, defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { CardHeader } from '@berberine/shell/components/card-header.tsx'
${extraImport}
const Note = defineComponent({
  name: 'Note',
  description: 'One line of text.',
  props: z.object({ text: z.string() }),
  component: ({ props }) => <p className="text-xs font-medium" data-brne="note">{props.text${extraSuffix}}</p>,
})

const Stack = defineComponent({
  name: 'Stack',
  description: 'Children from top to bottom.',
  props: z.object({ children: z.array(z.union([CardHeader.ref, Note.ref])) }),
  component: ({ props, renderNode }) => <div className="flex flex-col gap-2">{renderNode(props.children)}</div>,
})

export const pageLibrary = createLibrary({ root: 'Stack', components: [Stack, CardHeader, Note] })
`)
}

async function launchPackagedApp(appBundlePath, { home, userData, logsDir, logPath }) {
  const executable = join(appBundlePath, 'Contents', 'MacOS', 'berberine')
  const mainInspectPort = await freePort()
  const rendererPort = await freePort()
  const logFd = openSync(logPath, 'a')
  const child = spawn(
    executable,
    [
      `--user-data-dir=${userData}`,
      `--remote-debugging-port=${String(rendererPort)}`,
      `--inspect=127.0.0.1:${String(mainInspectPort)}`,
    ],
    {
      cwd: home,
      env: {
        ...process.env,
        BERBERINE_HOME: home, DSH_HOME: home,
        BERBERINE_MCP_PORT: '0',
        BERBERINE_USAGE: 'off', BERBERINE_SAMPLE: '0',
        BERBERINE_LOGS_DIR: logsDir,
      },
      stdio: ['ignore', logFd, logFd],
    },
  )
  return { child, mainInspectPort, rendererPort }
}

async function quitPackagedApp(child) {
  const tracked = await descendantPids(child.pid)
  if (child.exitCode === null) {
    child.kill('SIGTERM')
  }
  const exited = await Promise.race([
    new Promise((r) => child.once('exit', (code, signal) => r({ code, signal }))),
    delay(20_000).then(() => null),
  ])
  if (exited === null) {
    for (const pid of tracked) {
      try { process.kill(Number(pid), 'SIGKILL') } catch { /* gone */ }
    }
    throw new Error('packaged app did not exit within 20s after SIGTERM')
  }
  await delay(500)
  const survivors = []
  for (const pid of tracked) {
    try {
      process.kill(Number(pid), 0)
      survivors.push(pid)
    } catch { /* gone */ }
  }
  return { exited, survivors }
}

async function checkAdapterPath(home, appPath, label) {
  const script = join(home, 'bin', 'berberine-mcp')
  const writtenBy = join(realpathSync(appPath), 'Contents', 'MacOS', 'berberine')
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline && !(existsSync(script) && readFileSync(script, 'utf8').includes(writtenBy))) await delay(250)
  check(`${label}: fixed path names this app binary`, existsSync(script) && readFileSync(script, 'utf8').includes(writtenBy), script)
  const mode = statSync(script).mode & 0o777
  check(`${label}: fixed path has mode 0755`, mode === 0o755, `mode=0o${mode.toString(8)}`)
  const child = spawn(script, ['--app', 'packaged-smoke'], { stdio: ['pipe', 'pipe', 'pipe'], env: { HOME: process.env.HOME ?? '', PATH: '/usr/bin:/bin' } })
  let out = ''
  let err = ''
  child.stdout.on('data', (chunk) => { out += chunk.toString() })
  child.stderr.on('data', (chunk) => { err += chunk.toString() })
  const exited = new Promise((done) => { child.once('exit', (code) => { done(code) }); child.once('error', (error) => { done(`spawn error: ${error.message}`) }) })
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`)
  const lineDeadline = Date.now() + 30_000
  while (Date.now() < lineDeadline && !out.includes('\n')) await delay(100)
  child.stdin.end()
  const code = await Promise.race([exited, delay(10_000).then(() => 'timeout')])
  if (code === 'timeout') child.kill('SIGKILL')
  const lines = out.split('\n').filter(Boolean)
  let answer
  try { answer = JSON.parse(lines[0] ?? '') } catch { answer = undefined }
  const names = (answer?.result?.tools ?? []).map((tool) => tool.name)
  check(`${label}: the fixed path answers tools/list with widget_list`, lines.length === 1 && answer?.id === 1 && names.includes('widget_list'), `${out.slice(0, 300)} ${err.slice(-300)}`)
  check(`${label}: the adapter exits 0 at stdin end`, code === 0, String(code))
}

async function callMainAction(mainPageWs, action, args = {}) {
  const res = await cdpEvaluate(
    mainPageWs,
    `fetch('/api/widgets/main/call', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(${JSON.stringify({ action, args })}),
    }).then(async (r) => ({ status: r.status, body: await r.json() }))`,
  )
  if (res?.status !== 200 || res?.body?.ok !== true) {
    throw new Error(`main.${action} failed: ${JSON.stringify(res)}`)
  }
  return res.body.result
}

const work = await mkdtemp(join(tmpdir(), 'smoke-packaged-app-'))
const releaseLock = await acquireLock()
let activeApp = null
let movedApp = null

function moveBack() {
  if (movedApp === null) return true
  try {
    execFileSync('/bin/mv', [movedApp, APP_PATH])
    movedApp = null
    return true
  } catch (error) {
    console.error(`smoke-packaged-app: could not move ${movedApp} back to ${APP_PATH}: ${String(error)}`)
    return false
  }
}

try {
  check('berberine.app exists', existsSync(APP_PATH), APP_PATH)
  const executable = join(APP_PATH, 'Contents', 'MacOS', 'berberine')
  check('Contents/MacOS/berberine executable exists', existsSync(executable), executable)

  const plistRes = await capture('/usr/bin/plutil', ['-convert', 'json', '-o', '-', join(APP_PATH, 'Contents', 'Info.plist')])
  check('Info.plist parses via plutil', plistRes.status === 0, plistRes.stderr)
  const plist = JSON.parse(plistRes.stdout)
  check('CFBundleIdentifier is com.rohanmalik.berberine', plist.CFBundleIdentifier === 'com.rohanmalik.berberine', plist.CFBundleIdentifier)
  check('CFBundleName is berberine', plist.CFBundleName === 'berberine', plist.CFBundleName)
  check('CFBundleExecutable is berberine', plist.CFBundleExecutable === 'berberine', plist.CFBundleExecutable)
  check('LSUIElement is true', plist.LSUIElement === true, String(plist.LSUIElement))
  const release = readBerberineRelease()
  check('native product version matches the release file', plist.CFBundleShortVersionString === release.version, plist.CFBundleShortVersionString)
  check('native build matches the release file', plist.CFBundleVersion === String(release.build), plist.CFBundleVersion)
  const schemes = plist.CFBundleURLTypes?.[0]?.CFBundleURLSchemes ?? []
  check('URL scheme is berberine://', JSON.stringify(schemes) === JSON.stringify(['berberine']), JSON.stringify(schemes))
  for (const [name, ok, detail] of await (await import('../apps/desktop/scripts/berberine-icon.mjs')).packagedIconChecks(APP_PATH, plist)) check(name, ok, detail)

  const codesignRes = await capture('/usr/bin/codesign', ['--verify', '--deep', '--strict', APP_PATH])
  check('codesign --verify --deep --strict passes', codesignRes.status === 0, `${codesignRes.stdout}${codesignRes.stderr}`)

  const resources = join(APP_PATH, 'Contents', 'Resources')
  for (const file of ['trayTemplate.png', 'trayTemplate@2x.png']) check(`${file} shipped`, existsSync(join(resources, file)))
  const signature = await capture('/usr/bin/codesign', ['-dvv', APP_PATH])
  const signed = signature.stderr.includes('Authority=Developer ID Application')
  check(`app-update.yml is ${signed ? 'in the signed' : 'not in the unsigned'} build`, existsSync(join(resources, 'app-update.yml')) === signed)

  const connector = join(resources, 'runtime', 'mcp', 'berberine-mcp')
  const connectorRes = await capture(connector, ['--check'])
  check('the native connector ships and starts', connectorRes.status === 0, connectorRes.stderr)

  const unpackedModules = join(resources, 'app.asar.unpacked', 'dsh', 'node_modules')
  check('unpacked @berberine/mcp exists', existsSync(join(unpackedModules, '@berberine', 'mcp', 'package.json')))
  check('unpacked @berberine/widget-kit/src exists', existsSync(join(unpackedModules, '@berberine', 'widget-kit', 'src', 'index.tsx')))
  check('unpacked @berberine/shell/dist/tokens exists', existsSync(join(unpackedModules, '@berberine', 'shell', 'dist', 'tokens', 'base.css')))
  check('retained zod .d.ts in app.asar.unpacked', existsSync(join(unpackedModules, 'zod', 'index.d.ts')))
  check('retained @types/react .d.ts in app.asar.unpacked', existsSync(join(unpackedModules, '@types', 'react', 'index.d.ts')))
  check('typescript is unpacked into app.asar.unpacked', existsSync(join(unpackedModules, 'typescript')))

  const { readAsar } = createRequire(new URL('../apps/desktop/package.json', import.meta.url))('app-builder-lib/out/asar/asar.js')
  const sealed = JSON.parse((await (await readAsar(join(resources, 'app.asar'))).readFile('dsh/desktop-runtime.json')).toString('utf8'))
  const shippedParts = [...new Set(sealed.files.map(({ path }) => omittedPart(path.replace(/^node_modules\//u, ''))).filter(Boolean))]
  check('no omitted part in the app', shippedParts.length === 0, shippedParts.join(', '))
  const primary = join(resources, 'runtime', 'primary-runtime')
  const payload = [primary, join(primary, 'dependencies')].map((folder) => readdirSync(folder).join())
  check('primary-runtime has only pnpm', payload.join(' > ') === 'dependencies > pnpm', payload.join(' > '))

  check('no installer of the dsh command', !existsSync(join(resources, 'runtime', 'cli')))
  const languages = readdirSync(join(resources, '..', 'Frameworks', 'Electron Framework.framework', 'Resources')).filter((name) => name.endsWith('.lproj'))
  check('only the English language files', languages.includes('en.lproj') && languages.every((name) => /^en(?:_|\.)/u.test(name)), languages.join(', '))

  const fakeOsHome = join(work, 'fake-os-home')
  mkdirSync(fakeOsHome, { recursive: true })
  const homeEnv = { ...process.env, HOME: fakeOsHome, USERPROFILE: fakeOsHome, ELECTRON_RUN_AS_NODE: '1' }
  delete homeEnv.DSH_HOME
  delete homeEnv.BERBERINE_HOME
  const homePathsEntry = join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-home-paths', 'lib', 'index.js')
  const defaultHomeRes = await capture(executable, [
    '--input-type=module',
    '-e',
    `import { defaultDshHome, DEFAULT_DSH_HOME_DISPLAY } from ${JSON.stringify(homePathsEntry)}; console.log(JSON.stringify({ home: defaultDshHome(), display: DEFAULT_DSH_HOME_DISPLAY }));`,
  ], homeEnv)
  check('defaultDshHome executes under packaged binary', defaultHomeRes.status === 0, defaultHomeRes.stderr)
  const parsedHome = JSON.parse(defaultHomeRes.stdout.trim())
  check('default home is ~/.berberine', parsedHome.home === join(fakeOsHome, '.berberine') && parsedHome.display === '~/.berberine', JSON.stringify(parsedHome))

  const home = join(work, 'dsh-home')
  const userData = join(work, 'user-data')
  const logsDir = join(work, 'logs')
  const logPath = join(work, 'app.log')
  mkdirSync(home, { recursive: true })
  mkdirSync(userData, { recursive: true })
  mkdirSync(logsDir, { recursive: true })
  mkdirSync(join(home, 'berberine'), { recursive: true })
  writeFileSync(join(home, 'berberine', 'connect-seen'), '')

  activeApp = await launchPackagedApp(APP_PATH, { home, userData, logsDir, logPath })
  const portFile = join(home, 'berberine', 'mcp.json')
  const portDeadline = Date.now() + 90_000
  while (Date.now() < portDeadline && !existsSync(portFile)) {
    if (activeApp.child.exitCode !== null) {
      throw new Error(`packaged app exited early (${String(activeApp.child.exitCode)}): ${readFileSync(logPath, 'utf8').slice(-2000)}`)
    }
    await delay(250)
  }
  check('mcp.json written on boot', existsSync(portFile), portFile)

  const mcp = await createMcpClient(portFile)
  check('mcp.json pid is Electron main pid', mcp.pid === activeApp.child.pid, `mcp.pid=${String(mcp.pid)} app.pid=${String(activeApp.child.pid)}`)
  const tools = await mcp.listTools()
  check('MCP exposes widget_install and widget_template, and no library_template', tools.includes('widget_install') && tools.includes('widget_template') && !tools.includes('library_template'), tools.join(','))
  await checkAdapterPath(home, APP_PATH, 'packaged app')

  const lsapp = await capture('/usr/bin/lsappinfo', ['info', '-only', 'ApplicationType', `-pid`, String(activeApp.child.pid)])
  check('lsappinfo reports UIElement (no Dock icon)', lsapp.stdout.includes('UIElement'), lsapp.stdout.trim())

  const mainTarget = await waitForTarget(activeApp.rendererPort, (t) => String(t.url).startsWith('dsh-app://w-main.widget/widget/main.html'))
  check('main panel loaded at w-main.widget', Boolean(mainTarget.url), mainTarget.url)
  const canvasTarget = await waitForTarget(activeApp.rendererPort, (t) => String(t.url).startsWith('dsh-app://w-canvas.widget/widget/canvas/'), 180_000).catch((error) => ({ url: '', error: String(error) }))
  check('the seed install loads the canvas page at w-canvas.widget at the first start', Boolean(canvasTarget.url), canvasTarget.url || canvasTarget.error)
  let listed = []
  for (const deadline = Date.now() + 180_000; listed.length < 4 && Date.now() < deadline; await delay(1000)) listed = (await mcp.callTool('widget_list', {})).parsed?.widgets ?? []
  check('the first start gives the four default widgets in the dock, and no sample', JSON.stringify(listed.map((row) => row.slug).sort()) === JSON.stringify(['canvas', 'handoff', 'morning', 'scene-slot']) && listed.every((row) => row.minimised === true), JSON.stringify(listed.map(({ slug, status, minimised }) => ({ slug, status, minimised }))))

  const dshTarget = await waitForTarget(activeApp.rendererPort, (t) => t.url === 'dsh-app://app/')
  let hello = ''
  for (const deadline = Date.now() + 30_000; hello !== 'hello' && Date.now() < deadline; await delay(300)) {
    hello = await cdpEvaluate(dshTarget.webSocketDebuggerUrl, "document.querySelector('[data-berberine-hello]')?.textContent ?? ''").catch(() => '')
  }
  check('the DSH window shows its page', hello === 'hello', hello)
  check('the DSH window is hidden', await withMenuBar(activeApp.mainInspectPort, DSH_WINDOW_HIDDEN) === true)
  const feed = await withMenuBar(activeApp.mainInspectPort, READ_UPDATE_FEED)
  check('the updater of the packaged app reads the update feed', typeof feed?.version === 'string', JSON.stringify(feed))

  const hideOnBlur = await withMenuBar(activeApp.mainInspectPort, "function () { const value = this.menubar.getOption('hideOnBlur'); this.menubar.setOption('hideOnBlur', false); return value ?? null }")
  await withMenuBar(activeApp.mainInspectPort, CLICK_ICON)
  const mainReadyDeadline = Date.now() + 30_000
  let mainText = ''
  let canvasRow = false
  while (Date.now() < mainReadyDeadline) {
    const page = await cdpEvaluate(mainTarget.webSocketDebuggerUrl, `(() => {
      const row = document.querySelector('[data-brne=widget-list] > [data-brne=widget-row][data-slug="canvas"]')
      return { text: document.body?.innerText ?? '', group: row?.dataset.group ?? null, title: row?.querySelector('[data-brne=row]')?.innerText ?? '' }
    })()`).catch(() => undefined)
    mainText = String(page?.text ?? '')
    canvasRow = page?.group === 'minimised' && String(page?.title).includes('Canvas')
    if (canvasRow) break
    await delay(300)
  }
  check('main panel opens from the menu bar icon', await withMenuBar(activeApp.mainInspectPort, PANEL_SHOWN) === true)
  check('main panel renders the row of canvas in Minimised', canvasRow, mainText.slice(0, 200))
  mkdirSync(SCREENSHOT_DIR, { recursive: true })
  await cdpScreenshot(mainTarget.webSocketDebuggerUrl, join(SCREENSHOT_DIR, 'packaged-main-panel.png'))
  await withMenuBar(activeApp.mainInspectPort, CLICK_ICON)
  await withMenuBar(activeApp.mainInspectPort, `function () { this.menubar.setOption('hideOnBlur', ${JSON.stringify(hideOnBlur)} ?? undefined); return true }`)
  const closedDeadline = Date.now() + 10_000
  let panelShown = true
  while (Date.now() < closedDeadline) {
    panelShown = await withMenuBar(activeApp.mainInspectPort, PANEL_SHOWN)
    if (!panelShown) break
    await delay(200)
  }
  check('main panel closes from a second click on the menu bar icon', !panelShown)
  await callMainAction(mainTarget.webSocketDebuggerUrl, 'open', { slug: 'canvas' })
  const opened = await mcp.callTool('window_get', { slug: 'canvas' })
  check('Open of main brings the canvas window out of the dock', opened.parsed?.window?.minimised === false, opened.text)
  await cdpScreenshot(canvasTarget.webSocketDebuggerUrl, join(SCREENSHOT_DIR, 'packaged-canvas-window.png'))

  let settings = await callMainAction(mainTarget.webSocketDebuggerUrl, 'settings')
  check('loginItem.settable is true in packaged app', settings.loginItem?.settable === true && settings.loginItem?.reason === undefined, JSON.stringify(settings.loginItem))
  const connect = await callMainAction(mainTarget.webSocketDebuggerUrl, 'connectApps')
  const connectIds = (connect?.apps ?? []).map((app) => app.id)
  check('packaged app: connectApps gives the 10 named agents with the fixed path in each preview',
    JSON.stringify(connectIds) === JSON.stringify(['claude-desktop', 'claude-code', 'cursor', 'vscode', 'codex', 'hermes', 'gemini-cli', 'zed', 'windsurf', 'lm-studio'])
      && connect.apps.every((app) => app.preview.includes(join(home, 'bin', 'berberine-mcp'))), JSON.stringify(connect))

  const kitDeadline = Date.now() + 90_000
  while (Date.now() < kitDeadline && settings.kit?.status === 'starting') {
    await delay(500)
    settings = await callMainAction(mainTarget.webSocketDebuggerUrl, 'settings')
  }
  check('widget kit reaches status ready', settings.kit?.status === 'ready', JSON.stringify(settings.kit))
  const lockedCore = settings.kit?.core ?? []
  check('widget kit reports 10 locked core packages', lockedCore.length === 10, lockedCore.map((p) => p.name).join(','))

  const realAppUnpacked = realpathSync(join(APP_PATH, 'Contents', 'Resources', 'app.asar.unpacked', 'dsh', 'node_modules'))
  const kitVersionDir = join(home, 'berberine', 'kit', 'versions', String(settings.kit.version), 'core')
  for (const pkg of lockedCore) {
    const linkPath = join(kitVersionDir, ...pkg.name.split('/'))
    const stat = lstatSync(linkPath)
    const target = realpathSync(linkPath)
    check(`kit core/${pkg.name} symlink resolves into app.asar.unpacked`, stat.isSymbolicLink() && target.startsWith(realAppUnpacked), target)
  }

  await callMainAction(mainTarget.webSocketDebuggerUrl, 'kitAdd', { spec: 'date-fns@^4' })
  const addDeadline = Date.now() + 120_000
  while (Date.now() < addDeadline) {
    await delay(500)
    settings = await callMainAction(mainTarget.webSocketDebuggerUrl, 'settings')
    if (settings.kit?.status === 'ready') break
  }
  const hasDateFns = (settings.kit?.extras ?? []).some((p) => p.name === 'date-fns')
  check('kitAdd(date-fns@^4) succeeded in packaged app', hasDateFns, JSON.stringify(settings.kit))

  const hostWidgetDir = join(work, 'pkg-counter')
  writeHostOnlyWidget(hostWidgetDir, 'pkg-counter')
  const hostInstall = await mcp.callTool('widget_install', { dir: hostWidgetDir })
  check('host-only widget_install succeeded (4/4 gates)', !hostInstall.isError && hostInstall.parsed?.slug === 'pkg-counter', hostInstall.text)
  check('host-only widget_install has 0 warnings', (hostInstall.parsed?.warnings ?? []).length === 0, JSON.stringify(hostInstall.parsed?.warnings))

  const bumpCall = await mcp.callTool('widget_call', { slug: 'pkg-counter', action: 'bump', args: { step: 5 } })
  check('widget_call mutation works on packaged host-only widget', !bumpCall.isError && bumpCall.parsed?.result?.count === 5, bumpCall.text)
  const dbPath = join(home, 'storages', 'widgets.db')
  const db = new DatabaseSync(dbPath, { readOnly: true })
  const wal = String(db.prepare('PRAGMA journal_mode').get()?.journal_mode ?? '').toLowerCase()
  db.close()
  check('packaged app routes widgets to storages/widgets.db (WAL) with no widgets.json', existsSync(dbPath) && !existsSync(join(home, 'storages', 'widgets.json')) && wal === 'wal', `db=${String(existsSync(dbPath))}, wal=${wal}`)
  const removeHostWidget = await mcp.callTool('widget_remove', { slug: 'pkg-counter' })
  check('widget_remove cleaned up host-only widget', !removeHostWidget.isError, removeHostWidget.text)

  const pageWidgetDir = join(work, 'pkg-page')
  writeCustomPageWidget(pageWidgetDir, 'pkg-page', true)
  const pageInstall = await mcp.callTool('widget_install', { dir: pageWidgetDir })
  check('custom-page widget_install succeeded', !pageInstall.isError && pageInstall.parsed?.slug === 'pkg-page', pageInstall.text)
  const gateNames = (pageInstall.parsed?.gates ?? []).map((g) => `${g.gate}:${String(g.ok)}`)
  check(
    'all 8 gates (compile, lint, output, test, page-files, page-types, page-build, page-render) passed',
    JSON.stringify(gateNames) === JSON.stringify([
      'compile:true',
      'lint:true',
      'output:true',
      'test:true',
      'page-files:true',
      'page-types:true',
      'page-build:true',
      'page-render:true',
    ]),
    gateNames.join(', '),
  )
  check('custom-page widget_install has 0 warnings (no fence or skipped-render warning)', (pageInstall.parsed?.warnings ?? []).length === 0, JSON.stringify(pageInstall.parsed?.warnings))

  const pageTarget = await waitForTarget(
    activeApp.rendererPort,
    (t) => String(t.url).startsWith('dsh-app://w-pkg-page.widget/widget/pkg-page/'),
  )
  const expectedNote = `${PAGE_NOTE} [2026-11-28]`
  let renderedNote = ''
  const noteDeadline = Date.now() + 30_000
  while (Date.now() < noteDeadline) {
    renderedNote = String(
      await cdpEvaluate(pageTarget.webSocketDebuggerUrl, 'document.querySelector("[data-brne=note]")?.textContent ?? ""').catch(() => ''),
    )
    if (renderedNote === expectedNote) break
    await delay(300)
  }
  check('live custom-page window rendered Note with date-fns output', renderedNote === expectedNote, renderedNote)
  await cdpScreenshot(pageTarget.webSocketDebuggerUrl, join(SCREENSHOT_DIR, 'packaged-custom-page-window.png'))

  const removePageWidget = await mcp.callTool('widget_remove', { slug: 'pkg-page' })
  check('widget_remove cleaned up custom-page widget', !removePageWidget.isError, removePageWidget.text)

  const selectTemplate = await mcp.callTool('widget_template', { slug: 'pkg-select', title: 'Pkg select', brief: { summary: 'A widget with a page', needs: ['a select control'] } })
  check('widget_template gives the page files for the Select page', !selectTemplate.isError && Array.isArray(selectTemplate.parsed?.files), selectTemplate.text)
  const selectDir = writeSelectPage(join(work, 'pkg-select'), 'pkg-select', selectTemplate.parsed.files)
  let selectInstall = await mcp.callTool('widget_install', { dir: selectDir })
  if (selectInstall.isError && selectInstall.parsed?.error?.gate === 'test' && (selectInstall.parsed?.error?.diagnostics ?? []).some((line) => String(line).startsWith('stall:'))) {
    console.log(`the test gate stalled, so the install of the Select page runs one more time: ${selectInstall.text.slice(0, 300)}`)
    selectInstall = await mcp.callTool('widget_install', { dir: selectDir })
  }
  check(
    'Select page widget_install passes all 8 gates',
    !selectInstall.isError && JSON.stringify((selectInstall.parsed?.gates ?? []).map((g) => `${g.gate}:${String(g.ok)}`)) === JSON.stringify([
      'compile:true',
      'lint:true',
      'output:true',
      'test:true',
      'page-files:true',
      'page-types:true',
      'page-build:true',
      'page-render:true',
    ]),
    selectInstall.text,
  )
  check('Select page widget_install has 0 warnings', (selectInstall.parsed?.warnings ?? []).length === 0, JSON.stringify(selectInstall.parsed?.warnings))
  const selectTarget = await waitForTarget(
    activeApp.rendererPort,
    (t) => String(t.url).startsWith('dsh-app://w-pkg-select.widget/widget/pkg-select/'),
  )
  const selectTexts = 'JSON.stringify([...document.querySelectorAll("[data-brne=select]")].map((root) => root.querySelector("[data-brne=select-value]")?.textContent ?? ""))'
  const waitSelects = async (want) => {
    let texts = ''
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      texts = String(await cdpEvaluate(selectTarget.webSocketDebuggerUrl, selectTexts).catch(() => ''))
      if (texts === JSON.stringify(want)) break
      await delay(300)
    }
    return texts
  }
  const shownSelects = await waitSelects(['Neutral', 'One'])
  check('the Select page window shows the Select of the catalog and the agent component on the part', shownSelects === JSON.stringify(['Neutral', 'One']), shownSelects)
  await cdpScreenshot(selectTarget.webSocketDebuggerUrl, join(SCREENSHOT_DIR, 'packaged-select-window.png'))
  const toneWrite = await mcp.callTool('widget_call', { slug: 'pkg-select', action: 'setTone', args: { tone: 'terse' } })
  const writtenSelects = await waitSelects(['Terse', 'One'])
  check('a widget_call write shows in the Select of the packaged page', !toneWrite.isError && writtenSelects === JSON.stringify(['Terse', 'One']), `${toneWrite.text.slice(0, 300)} ${writtenSelects}`)
  const removeSelectWidget = await mcp.callTool('widget_remove', { slug: 'pkg-select' })
  check('widget_remove cleaned up the Select page widget', !removeSelectWidget.isError, removeSelectWidget.text)

  const selectShellDir = writeSelectShell(join(work, 'pkg-select-shell'), 'pkg-select-shell')
  let selectShellInstall = await mcp.callTool('widget_install', { dir: selectShellDir })
  if (selectShellInstall.isError && selectShellInstall.parsed?.error?.gate === 'test' && (selectShellInstall.parsed?.error?.diagnostics ?? []).some((line) => String(line).startsWith('stall:'))) {
    console.log(`the test gate stalled, so the install of the Select shell widget runs one more time: ${selectShellInstall.text.slice(0, 300)}`)
    selectShellInstall = await mcp.callTool('widget_install', { dir: selectShellDir })
  }
  check('Select shell widget_install succeeded', !selectShellInstall.isError && selectShellInstall.parsed?.slug === 'pkg-select-shell', selectShellInstall.text)
  check('Select shell widget_install has 0 warnings', (selectShellInstall.parsed?.warnings ?? []).length === 0, JSON.stringify(selectShellInstall.parsed?.warnings))
  const selectShellTarget = await waitForTarget(
    activeApp.rendererPort,
    (t) => String(t.url).startsWith('dsh-app://w-pkg-select-shell.widget/widget/') && !String(t.url).startsWith('dsh-app://w-pkg-select-shell.widget/widget/pkg-select-shell/'),
  )
  const shellSelects = 'JSON.stringify({ triggers: document.querySelectorAll("[data-brne=select-trigger]").length, texts: [...document.querySelectorAll("[data-brne=select]")].map((root) => root.querySelector("[data-brne=select-value]")?.textContent ?? "") })'
  const shellWant = JSON.stringify({ triggers: 3, texts: ['Neutral', 'auto', 'M'] })
  const shellLoad = await cdpReloadUntil(selectShellTarget.webSocketDebuggerUrl, shellSelects, shellWant)
  check('the Select shell window renders three Select triggers with their values', shellLoad.value === shellWant, shellLoad.value)
  const lazySelect = /^dsh-app:\/\/w-pkg-select-shell\.widget\/widget\/assets\/select-[^/]+\.js$/
  const selectChunks = shellLoad.urls.filter((url) => lazySelect.test(url))
  check('the Select shell window loads the lazy chunk select-*.js from the packaged app', selectChunks.length > 0, JSON.stringify(shellLoad.urls))
  const startLoad = String(await cdpEvaluate(
    selectShellTarget.webSocketDebuggerUrl,
    'fetch(location.href).then((res) => res.text()).then((html) => JSON.stringify([...new DOMParser().parseFromString(html, "text/html").querySelectorAll("script[src], link[rel=modulepreload]")].map((node) => new URL(node.getAttribute("src") ?? node.getAttribute("href"), location.href).href)))',
  ).catch((error) => `error: ${error instanceof Error ? error.message : String(error)}`))
  const startFiles = startLoad.startsWith('[') ? JSON.parse(startLoad) : []
  check('the start load of the shell names its entry and no select-*.js', startFiles.some((url) => /\/widget\/assets\/index-[^/]+\.js$/.test(url)) && !startFiles.some((url) => lazySelect.test(url)), startLoad)
  await cdpScreenshot(selectShellTarget.webSocketDebuggerUrl, join(SCREENSHOT_DIR, 'packaged-select-shell-window.png'))
  const removeSelectShell = await mcp.callTool('widget_remove', { slug: 'pkg-select-shell' })
  check('widget_remove cleaned up the Select shell widget', !removeSelectShell.isError, removeSelectShell.text)

  const controlsWant = (tone, level) => JSON.stringify({ combos: [tone, 'M'], level, dialog: 'Details', popover: 'More' })
  const controlsRead = 'JSON.stringify({ combos: [...document.querySelectorAll("[data-brne=combobox-input]")].map((el) => el.value), level: document.querySelector("[data-brne=slider] [role=slider]")?.getAttribute("aria-valuetext") ?? null, dialog: document.querySelector("[data-brne=dialog-trigger]")?.textContent ?? null, popover: document.querySelector("[data-brne=popover-trigger]")?.textContent ?? null })'
  for (const { slug, kind } of [{ slug: 'pkg-controls-shell', kind: 'shell' }, { slug: 'pkg-controls-page', kind: 'page' }]) {
    let controlsDir
    if (kind === 'shell') {
      controlsDir = writeControlsShell(join(work, slug), slug)
    } else {
      const controlsTemplate = await mcp.callTool('widget_template', { slug, title: 'Pkg controls', brief: { summary: 'A widget with a page', needs: ['a select control'] } })
      check('widget_template gives the page files for the controls page', !controlsTemplate.isError && Array.isArray(controlsTemplate.parsed?.files), controlsTemplate.text)
      controlsDir = writeControlsPage(join(work, slug), slug, controlsTemplate.parsed.files)
    }
    let controlsInstall = await mcp.callTool('widget_install', { dir: controlsDir })
    if (controlsInstall.isError && controlsInstall.parsed?.error?.gate === 'test' && (controlsInstall.parsed?.error?.diagnostics ?? []).some((line) => String(line).startsWith('stall:'))) {
      console.log(`the test gate stalled, so the install of the controls ${kind} widget runs one more time: ${controlsInstall.text.slice(0, 300)}`)
      controlsInstall = await mcp.callTool('widget_install', { dir: controlsDir })
    }
    const controlsGates = (controlsInstall.parsed?.gates ?? []).map((g) => `${g.gate}:${String(g.ok)}`)
    check(`controls ${kind} widget_install succeeded${kind === 'page' ? ' through all 8 gates' : ''}`,
      !controlsInstall.isError && controlsInstall.parsed?.slug === slug && controlsGates.every((gate) => gate.endsWith(':true')) && (kind === 'shell' || controlsGates.length === 8),
      controlsInstall.text)
    check(`controls ${kind} widget_install has 0 warnings`, (controlsInstall.parsed?.warnings ?? []).length === 0, JSON.stringify(controlsInstall.parsed?.warnings))
    const origin = `dsh-app://w-${slug}.widget/widget/`
    const controlsTarget = await waitForTarget(
      activeApp.rendererPort,
      (t) => kind === 'page' ? String(t.url).startsWith(`${origin}${slug}/`) : String(t.url).startsWith(origin) && !String(t.url).startsWith(`${origin}${slug}/`),
    )
    const controlsLoad = await cdpReloadUntil(controlsTarget.webSocketDebuggerUrl, controlsRead, controlsWant('Neutral', '2'))
    check(`the controls ${kind} window shows the Combobox, the Slider, the Dialog, and the Popover with their values`, controlsLoad.value === controlsWant('Neutral', '2'), controlsLoad.value)
    const assets = kind === 'page' ? `${origin}${slug}/assets/` : `${origin}assets/`
    const controlsStart = String(await cdpEvaluate(
      controlsTarget.webSocketDebuggerUrl,
      'fetch(location.href).then((res) => res.text()).then((html) => JSON.stringify([...new DOMParser().parseFromString(html, "text/html").querySelectorAll("script[src], link[rel=modulepreload]")].map((node) => new URL(node.getAttribute("src") ?? node.getAttribute("href"), location.href).href)))',
    ).catch((error) => `error: ${error instanceof Error ? error.message : String(error)}`))
    const controlsStartFiles = controlsStart.startsWith('[') ? JSON.parse(controlsStart) : []
    for (const part of ['combobox', 'slider', 'dialog', 'popover']) {
      const chunk = (url) => url.startsWith(assets) && new RegExp(`^${part}-[^/]+\\.js$`).test(url.slice(assets.length))
      check(`the controls ${kind} window loads the lazy chunk ${part}-*.js, and the start load does not name it`,
        controlsLoad.urls.some(chunk) && controlsStartFiles.length > 0 && !controlsStartFiles.some(chunk), JSON.stringify({ urls: controlsLoad.urls, start: controlsStartFiles }))
    }
    await cdpScreenshot(controlsTarget.webSocketDebuggerUrl, join(SCREENSHOT_DIR, `packaged-controls-${kind}-window.png`))
    const toneWrite = await mcp.callTool('widget_call', { slug, action: 'setTone', args: { tone: 'warm' } })
    const levelWrite = await mcp.callTool('widget_call', { slug, action: 'setLevel', args: { level: 6 } })
    let written = ''
    const writeDeadline = Date.now() + 10_000
    while (Date.now() < writeDeadline) {
      written = String(await cdpEvaluate(controlsTarget.webSocketDebuggerUrl, controlsRead).catch(() => ''))
      if (written === controlsWant('Warm', '6')) break
      await delay(200)
    }
    check(`widget_call writes show in the Combobox and the Slider of the controls ${kind} window`, !toneWrite.isError && !levelWrite.isError && written === controlsWant('Warm', '6'),
      `${toneWrite.text.slice(0, 200)} ${levelWrite.text.slice(0, 200)} ${written}`)
    const removeControls = await mcp.callTool('widget_remove', { slug })
    check(`widget_remove cleaned up the controls ${kind} widget`, !removeControls.isError, removeControls.text)
  }

  await callMainAction(mainTarget.webSocketDebuggerUrl, 'kitRemove', { name: 'date-fns' })
  const removeDeadline = Date.now() + 120_000
  while (Date.now() < removeDeadline) {
    await delay(500)
    settings = await callMainAction(mainTarget.webSocketDebuggerUrl, 'settings')
    if (settings.kit?.status === 'ready') break
  }
  check('kitRemove(date-fns) succeeded in packaged app', !(settings.kit?.extras ?? []).some((p) => p.name === 'date-fns'), JSON.stringify(settings.kit))

  const firstShutdown = await quitPackagedApp(activeApp.child, activeApp.mainInspectPort)
  activeApp = null
  check('first packaged app exited cleanly with 0 survivor processes', firstShutdown.survivors.length === 0, JSON.stringify(firstShutdown))

  const movedParent = join(work, 'Moved Location')
  mkdirSync(movedParent, { recursive: true })
  const movedAppPath = join(movedParent, 'berberine.app')
  const moveRes = await capture('/bin/mv', [APP_PATH, movedAppPath])
  check('moved berberine.app to relocated directory', moveRes.status === 0, moveRes.stderr)
  movedApp = movedAppPath
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
    process.once(signal, () => {
      if (activeApp !== null && activeApp.child.exitCode === null) activeApp.child.kill('SIGKILL')
      if (!moveBack()) console.error(`smoke-packaged-app: the bundle stays at ${movedAppPath}`)
      releaseLock()
      process.exit(code)
    })
  }
  check('original berberine.app path is gone during the relocated boot', !existsSync(APP_PATH), APP_PATH)

  rmSync(portFile, { force: true })
  activeApp = await launchPackagedApp(movedAppPath, { home, userData, logsDir, logPath })
  const movedDeadline = Date.now() + 90_000
  while (Date.now() < movedDeadline && !existsSync(portFile)) await delay(250)
  const movedMcp = await createMcpClient(portFile)
  await checkAdapterPath(home, movedAppPath, 'relocated app')
  const movedMainTarget = await waitForTarget(
    activeApp.rendererPort,
    (t) => String(t.url).startsWith('dsh-app://w-main.widget/widget/main.html'),
  )
  let movedSettings = null
  const movedKitDeadline = Date.now() + 60_000
  while (Date.now() < movedKitDeadline) {
    movedSettings = await callMainAction(movedMainTarget.webSocketDebuggerUrl, 'settings').catch(() => null)
    if (movedSettings !== null && movedSettings.kit?.status !== 'starting') break
    await delay(400)
  }
  check('relocated app kit reaches ready', movedSettings?.kit?.status === 'ready', JSON.stringify(movedSettings?.kit))

  const movedRealUnpacked = realpathSync(join(movedAppPath, 'Contents', 'Resources', 'app.asar.unpacked', 'dsh', 'node_modules'))
  const movedKitCoreDir = join(home, 'berberine', 'kit', 'versions', String(movedSettings.kit.version), 'core')
  check('relocated app still reports 10 core packages', (movedSettings.kit?.core ?? []).length === 10, JSON.stringify(movedSettings.kit))
  for (const pkg of movedSettings.kit?.core ?? []) {
    const target = realpathSync(join(movedKitCoreDir, ...pkg.name.split('/')))
    check(`relocated kit core/${pkg.name} re-anchored to moved app.asar.unpacked`, target.startsWith(movedRealUnpacked), target)
  }

  const movedPageDir = join(work, 'pkg-moved-page')
  writeCustomPageWidget(movedPageDir, 'pkg-moved', false)
  const movedInstall = await movedMcp.callTool('widget_install', { dir: movedPageDir })
  check('relocated app passes all 8 gates on custom-page widget_install', !movedInstall.isError && movedInstall.parsed?.gates?.length === 8, movedInstall.text)
  await movedMcp.callTool('widget_remove', { slug: 'pkg-moved' })

  const secondShutdown = await quitPackagedApp(activeApp.child, activeApp.mainInspectPort)
  activeApp = null
  check('relocated packaged app exited cleanly with 0 survivor processes', secondShutdown.survivors.length === 0, JSON.stringify(secondShutdown))

  console.log(`smoke-packaged-app: pass (${String(results.length)} checks, screenshots in ${SCREENSHOT_DIR})`)
} finally {
  if (activeApp !== null) {
    await quitPackagedApp(activeApp.child, activeApp.mainInspectPort).catch(() => undefined)
  }
  const back = moveBack()
  releaseLock()
  if (back) rmSync(work, { recursive: true, force: true })
  else {
    console.error(`smoke-packaged-app: kept ${work}, which holds the bundle`)
    process.exitCode = 1
  }
}
