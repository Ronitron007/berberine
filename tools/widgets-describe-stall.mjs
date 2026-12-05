#!/usr/bin/env node
/**
 * Host check of the event-loop stall of the MCP tool widget_describe.
 * Each widget, each page stream, and the MCP server run on the one event loop of the host. Thus a describe must not
 * hold that loop. Before Ronitron007/deepWidgets#257, each describe read each bundle of the profile with sync file
 * calls (`listBundles()` of the plugin manager) and held the loop for 166 to 405 ms. Now the installer reads the
 * manifests of the profile with async file calls (`profileDependencies` in `deepwidgets/mcp/src/creation.ts`).
 * The check boots the CLI host (web profile) on free loopback ports. An MCP SDK client installs the template widget.
 * `monitorEventLoopDelay` runs in the host, over the host inspector. The check reads its longest delay for:
 * - 20 calls of widget_list, the control: the delay of an MCP call that reads no file;
 * - 20 calls of widget_describe of the built-in widget sample, with the first call;
 * - 20 calls of widget_describe of the installed agent widget, with the first call.
 * Each describe batch must have a longest delay of at most `LIMIT_MS`.
 * It also checks the `source` of describe: none for sample, the install folder for the agent widget, the same folder
 * after widget_reload, the new folder after a widget_install from another folder, and unknown-widget after
 * widget_remove.
 * Prints `widgets-describe-stall: pass` and exits 0 only when every check passes.
 * Needs `corepack pnpm run build:artifacts` first. It needs the machine lock of the smoke checks.
 */
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { cpSync, createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const requireFromMcp = createRequire(join(ROOT, 'deepwidgets/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)

/**
 * The longest event-loop delay that a batch of 20 describes can have, in milliseconds.
 * Measured on 2026-12-05 on the Mac of the operator, 3 runs each. With the `listBundles()` read in `source()`, the
 * describe batches gave 166 to 405 ms. Without it they gave 3.3 to 4.9 ms, and the control gave 2.7 to 4.0 ms. The
 * limit is 12 times the longest good value and about a third of the shortest bad value, so machine load does not
 * fail a good host.
 */
const LIMIT_MS = 60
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
    env: { ...process.env, DSH_HOME: home },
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

/** Evaluate `expression` in the host, over the inspector, and give its value. */
async function inHost(expression) {
  const targets = await (await fetch(`http://127.0.0.1:${String(inspectPort)}/json/list`)).json()
  const url = targets[0]?.webSocketDebuggerUrl
  if (typeof url !== 'string') throw new Error('the inspector has no target')
  const socket = new WebSocket(url)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve); socket.addEventListener('error', () => reject(new Error('inspector connection failed'))) })
  try {
    return await new Promise((resolve, reject) => {
      socket.addEventListener('message', (event) => {
        const message = JSON.parse(String(event.data))
        if (message.id !== 1) return
        if (message.error) reject(new Error(message.error.message))
        else if (message.result?.exceptionDetails) reject(new Error(message.result.exceptionDetails.exception?.description ?? 'evaluate failed'))
        else resolve(message.result.result.value)
      })
      socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
    })
  } finally {
    socket.close()
  }
}

/** Start the delay histogram of the host, with a sample each millisecond. */
const startMonitor = () => inHost(`(() => {
  const monitor = (globalThis.__dwDescribeStall ??= process.getBuiltinModule('node:perf_hooks').monitorEventLoopDelay({ resolution: 1 }))
  monitor.enable()
  return true
})()`)

/** Drop the samples of the histogram. The inspector connection of this call closes before the next batch starts. */
const resetMonitor = () => inHost('(globalThis.__dwDescribeStall.reset(), true)')

/** The longest delay since the last reset, in milliseconds, and the count of samples. */
const readMonitor = () => inHost('({ maxMs: globalThis.__dwDescribeStall.max / 1e6, samples: globalThis.__dwDescribeStall.count })')

/** The handshake of mcp_readme.handshake: a token only from a server that proves the nonce of mcp.json. */
async function connect() {
  const portFile = join(home, 'deepwidgets', 'mcp.json')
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

  const template = await call('widget_template', { slug: SLUG, title: 'Describe Stall Check' })
  const dir = join(work, 'agent', SLUG)
  for (const file of template.body?.files ?? []) {
    mkdirSync(dirname(join(dir, file.path)), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  const installed = await call('widget_install', { dir })
  check('widget_install of the template applies', !installed.isError && installed.body?.application === 'applied', JSON.stringify(installed.body))

  /** Run `CALLS` calls of `name` in a row. Gives the longest host delay, the sample count, the longest call time, and the last answer. */
  const batch = async (name, args) => {
    await resetMonitor()
    let last
    let longestCallMs = 0
    for (let i = 0; i < CALLS; i += 1) {
      const start = performance.now()
      last = await call(name, args)
      longestCallMs = Math.max(longestCallMs, performance.now() - start)
      if (last.isError) throw new Error(`${name} ${JSON.stringify(args)} failed: ${JSON.stringify(last.body)}`)
    }
    return { ...await readMonitor(), longestCallMs, last }
  }
  const report = (label, measured) => `${label}: longest event-loop delay ${measured.maxMs.toFixed(1)} ms in ${String(measured.samples)} samples, longest call ${measured.longestCallMs.toFixed(1)} ms`

  await startMonitor()
  const control = await batch('widget_list', {})
  console.log(report(`control, ${String(CALLS)} widget_list`, control))
  check('the delay histogram of the host has samples', control.samples > 0, String(control.samples))

  const sample = await batch('widget_describe', { slug: 'sample' })
  check(`${String(CALLS)} widget_describe of sample hold the event loop for at most ${String(LIMIT_MS)} ms`, sample.maxMs <= LIMIT_MS, report('sample', sample))
  check('widget_describe gives no source for the built-in widget sample', sample.last.body !== null && !Object.hasOwn(sample.last.body, 'source'), JSON.stringify(sample.last.body?.source))

  const agent = await batch('widget_describe', { slug: SLUG })
  check(`${String(CALLS)} widget_describe of an agent widget hold the event loop for at most ${String(LIMIT_MS)} ms`, agent.maxMs <= LIMIT_MS, report('agent widget', agent))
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
