#!/usr/bin/env node
/**
 * Host check of the event-loop stall of the MCP tool widget_describe.
 * Each widget, each page stream, and the MCP server run on the one event loop of the host. Thus a describe must not
 * hold that loop. Before Ronitron007/deepWidgets#257, each describe read each bundle of the profile with sync file
 * calls (`listBundles()` of the plugin manager) and held the loop at each call: with that read back in `source()`,
 * this check measured a median of 283 to 1368 ms. Now the installer reads the
 * manifests of the profile with async file calls (`profileDependencies` in `berberine/mcp/src/creation.ts`).
 * The check boots the CLI host (web profile) on free loopback ports. An MCP SDK client installs the template widget.
 * `monitorEventLoopDelay` runs in the host, over the host inspector. The check reads the longest delay of each call,
 * for three batches of 20 calls:
 * - widget_list, the control: an MCP call that reads no file;
 * - widget_describe of the built-in widget sample, with the first call;
 * - widget_describe of the installed agent widget, with the first call.
 * For each batch, the median of the 20 delays must be at most `LIMIT_MS`. A describe that holds the loop at each call
 * fails here. The load of the machine, which hits some calls only, does not: one long delay does not decide the result
 * (on 2026-11-02 the loop of a healthy host stalled for 2061 ms, `widget_fv.open`). Thus the check does not see a
 * describe that holds the loop at some calls only, such as a first call that fills a cache. The report gives the
 * longest delay of each batch for the reader.
 * First the check holds the loop of the host for 100 ms, and the monitor must see it.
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
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)

/**
 * The limit of the median of the event-loop delays of a batch of 20 calls, in milliseconds.
 * Measured on 2026-12-06 on the Mac of the operator, with `source()` of the built `berberine/mcp/lib/index.js`
 * changed for each bad case. The values are the medians of the two describe batches.
 * - Good host, 3 runs: 1.9 to 2.3 ms, and the control 2.2 to 2.7 ms.
 * - Good host with a busy loop on each of the 8 CPU cores, 3 runs: 3.2 to 5.2 ms, and the control 4.2 to 5.8 ms.
 *   One control call had a delay of 63.5 ms, and the run passed.
 * - Good host on 2026-12-05, while other checks used the machine, 5 runs: 5.3 to 7.2 ms, and the control up to 7.5 ms.
 * - A busy wait of 20 ms in `source()`, 1 run: 25.0 and 26.3 ms.
 * - A busy wait of 50 ms in `source()`, 3 runs: 52.0 to 52.2 ms.
 * - The `listBundles()` read in `source()`, 3 runs: 283 to 1368 ms.
 * - One busy wait of 170 ms at the first describe only, 1 run: 1.8 and 1.7 ms. The run passed, as the limit does not judge
 *   one long delay.
 * The limit is more than 2 times the highest good median and less than the median of the 20 ms case.
 */
const LIMIT_MS = 20
/** The check stops the host and fails after this time, so a call that never answers does not keep the machine lock. */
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

/** Open one inspector connection to the host. `evaluate` gives the value of an expression in the host. */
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

/** Start the delay histogram of the host, with a sample each millisecond. */
const START_MONITOR = `(() => {
  const monitor = (globalThis.__dwDescribeStall ??= process.getBuiltinModule('node:perf_hooks').monitorEventLoopDelay({ resolution: 1 }))
  monitor.enable()
  return true
})()`
/** Drop the samples of the histogram. */
const RESET_MONITOR = '(globalThis.__dwDescribeStall.reset(), true)'
/** The count of samples since the last reset. */
const COUNT_MONITOR = 'globalThis.__dwDescribeStall.count'
/** The longest delay since the last reset, in milliseconds. A histogram with no sample gives 0. */
const READ_MONITOR = '(globalThis.__dwDescribeStall.count === 0 ? 0 : globalThis.__dwDescribeStall.max / 1e6)'
/** Hold the event loop of the host for 100 ms. */
const HOLD_LOOP = '(() => { for (const end = Date.now() + 100; Date.now() < end;) {} return true })()'

/** The handshake of mcp_readme.handshake: a token only from a server that proves the nonce of mcp.json. */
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
  /**
   * Drop the samples of the histogram, then wait for one new sample. The histogram measures from its last timer tick,
   * and a reset drops that tick too (`prev_ = 0` in `Histogram::Reset` of Node). Thus it does not record a hold of the
   * loop that starts before the first tick after a reset: in a test, it gave 3 to 30 ms for a hold of 100 ms.
   */
  const arm = async () => {
    await inspector.evaluate(RESET_MONITOR)
    while (await inspector.evaluate(COUNT_MONITOR) === 0) await new Promise((resolve) => setTimeout(resolve, 1))
  }
  /** Run `CALLS` calls of `name` in a row. Gives the median and the longest of the host delays of the calls, the longest call time, and the last answer. */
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
