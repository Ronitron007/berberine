#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { cpSync, createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)

const LIMIT_MS = 20
const RUN_LIMIT_MS = 240_000
const CALLS = 20
const SLUG = 'describe-stall'

const work = await mkdtemp(join(process.env.WIDGETS_DESCRIBE_STALL_TMP ?? tmpdir(), 'widgets-describe-stall-'))
const home = join(work, 'home')
const logPath = join(work, 'host.log')
const results = []
let child
let base = ''
let inspectPort = 0

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 600)}`}`)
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

async function startHost(port) {
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(logPath, { flags: 'a' })
  child = spawn(process.execPath, [`--inspect=127.0.0.1:${String(inspectPort)}`, BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_SAMPLE: '1', DSH_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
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
}

async function openInspector() {
  const targets = await (await fetch(`http://127.0.0.1:${String(inspectPort)}/json/list`)).json()
  const url = targets[0]?.webSocketDebuggerUrl
  if (typeof url !== 'string') throw new Error('the inspector has no target')
  const socket = new WebSocket(url)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve); socket.addEventListener('error', () => reject(new Error('inspector connection failed'))) })
  let next = 0
  const waiting = new Map()
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data))
    const item = waiting.get(message.id)
    if (item === undefined) return
    waiting.delete(message.id)
    if (message.error) item.reject(new Error(message.error.message))
    else if (message.result?.exceptionDetails) item.reject(new Error(message.result.exceptionDetails.exception?.description ?? 'evaluate failed'))
    else item.resolve(message.result.result.value)
  })
  socket.addEventListener('close', () => {
    for (const item of waiting.values()) item.reject(new Error('the inspector connection closed with no answer'))
    waiting.clear()
  })
  return {
    evaluate: (expression) => new Promise((resolve, reject) => {
      next += 1
      waiting.set(next, { resolve, reject })
      socket.send(JSON.stringify({ id: next, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
    }),
    close: () => socket.close(),
  }
}

const START_MONITOR = `(() => {
  const monitor = (globalThis.__dwDescribeStall ??= process.getBuiltinModule('node:perf_hooks').monitorEventLoopDelay({ resolution: 1 }))
  monitor.enable()
  return true
})()`
const RESET_MONITOR = '(globalThis.__dwDescribeStall.reset(), true)'
const COUNT_MONITOR = 'globalThis.__dwDescribeStall.count'
const READ_MONITOR = '(globalThis.__dwDescribeStall.count === 0 ? 0 : globalThis.__dwDescribeStall.max / 1e6)'
const HOLD_LOOP = '(() => { for (const end = Date.now() + 100; Date.now() < end;) {} return true })()'

async function connect() {
  const portFile = join(home, 'berberine', 'mcp.json')
  let answer
  for (let i = 0; i < 120; i += 1) {
    const challenge = randomBytes(16).toString('base64url')
    answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Describe Stall Check', challenge }) }).catch(() => undefined)
    if (answer?.status === 200) {
      const issued = await answer.json()
      const { nonce } = JSON.parse(readFileSync(portFile, 'utf8'))
      if (createHmac('sha256', nonce).update(challenge).digest('hex') !== issued.proof) throw new Error('the server did not prove the nonce of mcp.json')
      const client = new Client({ name: 'widgets-describe-stall-check', version: '0.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
      return client
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`no token: ${String(answer?.status)}`)
}

function body(result) {
  if (result.structuredContent !== undefined) return result.structuredContent
  try { return JSON.parse(result.content?.[0]?.text ?? 'null') } catch { return null }
}

async function hostPart() {
  const port = await freePort()
  inspectPort = await freePort()
  base = `http://127.0.0.1:${String(port)}`
  console.log(`widgets-describe-stall: work folder ${work}, port ${String(port)}`)
  await startHost(port)
  const client = await connect()
  const call = async (name, args = {}) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }

  const template = legacyTemplate(SLUG, 'Describe Stall Check')
  const dir = join(work, 'agent', SLUG)
  for (const file of template.body?.files ?? []) {
    mkdirSync(dirname(join(dir, file.path)), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  const installed = await call('widget_install', { dir })
  check('widget_install of the template applies', !installed.isError && installed.body?.application === 'applied', JSON.stringify(installed.body))

  const inspector = await openInspector()
  const arm = async () => {
    await inspector.evaluate(RESET_MONITOR)
    while (await inspector.evaluate(COUNT_MONITOR) === 0) await new Promise((resolve) => setTimeout(resolve, 1))
  }
  const batch = async (name, args) => {
    const delays = []
    let last
    let longestCallMs = 0
    for (let i = 0; i < CALLS; i += 1) {
      await arm()
      const start = performance.now()
      last = await call(name, args)
      longestCallMs = Math.max(longestCallMs, performance.now() - start)
      if (last.isError) throw new Error(`${name} ${JSON.stringify(args)} failed: ${JSON.stringify(last.body)}`)
      delays.push(await inspector.evaluate(READ_MONITOR))
    }
    const sorted = delays.toSorted((a, b) => a - b)
    return { typicalMs: sorted[CALLS / 2], longestMs: sorted[CALLS - 1], longestCallMs, last }
  }
  const report = (label, measured) => `${label}: event-loop delay of a call, median ${measured.typicalMs.toFixed(1)} ms, longest ${measured.longestMs.toFixed(1)} ms; longest call ${measured.longestCallMs.toFixed(1)} ms`
  const withinLimit = (measured) => measured.typicalMs <= LIMIT_MS
  const limit = `a median delay of at most ${String(LIMIT_MS)} ms`

  await inspector.evaluate(START_MONITOR)
  await arm()
  await inspector.evaluate(HOLD_LOOP)
  await new Promise((resolve) => setTimeout(resolve, 50))
  const held = await inspector.evaluate(READ_MONITOR)
  check('the monitor sees a hold of the event loop for 100 ms', held >= 90, `${held.toFixed(1)} ms`)

  const control = await batch('widget_list', {})
  check(`control: ${String(CALLS)} widget_list give ${limit} (else the load of the machine hides the result)`, withinLimit(control), report('control', control))

  const sample = await batch('widget_describe', { slug: 'sample' })
  check(`${String(CALLS)} widget_describe of sample give ${limit}`, withinLimit(sample), report('sample', sample))
  check('widget_describe gives no source for the built-in widget sample', sample.last.body !== null && !Object.hasOwn(sample.last.body, 'source'), JSON.stringify(sample.last.body?.source))

  const agent = await batch('widget_describe', { slug: SLUG })
  check(`${String(CALLS)} widget_describe of an agent widget give ${limit}`, withinLimit(agent), report('agent widget', agent))
  inspector.close()
  check('widget_describe gives the install folder as the source of the agent widget', agent.last.body?.source === dir, JSON.stringify(agent.last.body?.source))

  const reloaded = await call('widget_reload', { slug: SLUG })
  const afterReload = await call('widget_describe', { slug: SLUG })
  check('after widget_reload, the source is the same folder', !reloaded.isError && afterReload.body?.source === dir, JSON.stringify({ reload: reloaded.body?.error ?? reloaded.body?.application, source: afterReload.body?.source }))

  const moved = join(work, 'agent-moved', SLUG)
  cpSync(dir, moved, { recursive: true })
  const replaced = await call('widget_install', { dir: moved })
  const afterReplace = await call('widget_describe', { slug: SLUG })
  check('after a widget_install from another folder, the source is the new folder', !replaced.isError && afterReplace.body?.source === moved, JSON.stringify({ install: replaced.body?.error ?? replaced.body?.application, source: afterReplace.body?.source }))

  const removed = await call('widget_remove', { slug: SLUG })
  const afterRemove = await call('widget_describe', { slug: SLUG })
  check('after widget_remove, widget_describe gives unknown-widget', !removed.isError && afterRemove.isError && afterRemove.body?.error?.code === 'unknown-widget', JSON.stringify({ remove: removed.body, describe: afterRemove.body }))
}

let exitCode = 1
setTimeout(() => {
  console.log(`widgets-describe-stall: fail: the check did not end in ${String(RUN_LIMIT_MS / 1000)} s (host log ${logPath})`)
  child?.kill('SIGKILL')
  process.exit(1)
}, RUN_LIMIT_MS).unref()
try {
  await hostPart()
  const failed = results.filter((r) => !r.ok).length
  if (failed === 0 && results.length > 0) {
    console.log('widgets-describe-stall: pass')
    exitCode = 0
  } else {
    console.log(`widgets-describe-stall: fail: ${String(failed)} of ${String(results.length)} checks failed (host log ${logPath})`)
  }
} catch (error) {
  console.log(`widgets-describe-stall: fail: ${error instanceof Error ? error.stack : String(error)} (host log ${logPath})`)
} finally {
  child?.kill('SIGKILL')
}
process.exit(exitCode)
