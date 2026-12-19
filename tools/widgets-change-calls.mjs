#!/usr/bin/env node
/**
 * Host check of the widget calls after a widget change.
 * It boots the CLI host (web profile) with a new DSH_HOME on free loopback ports. An MCP SDK client installs two
 * widgets from the legacy template, without their page: `steady`, which gets the timed calls, and `subject`, which changes.
 * Each change goes through the plugin manager, which writes the profile `package.json` or the profile patch file and
 * then reconciles the profile. The changes are:
 * - widget_install of `subject`, and widget_install of changed sources (the replace);
 * - setPluginEnabled of the plugin manager turns the row of `subject` off and on again, over the host inspector;
 * - widget_remove of `subject`.
 * After each change, the check times one widget_call `get` of `steady` every 100 ms for 4 s. The HMR watcher reports
 * the write of the profile file about 2 s after the change. No call may take more than 60 ms, and no profile reconcile
 * may start in these 4 s. The check counts the calls of `hmr.reconcileProfile` over the host inspector. Before the fix,
 * the watcher reconciled the profile a second time and blocked the host for 60 ms to 300 ms.
 * An outside edit of the profile patch file must still reconcile: the check writes the patch text with the row of
 * `subject` off, and `subject` must leave widget_list. Then it writes the text with the row on, and `subject` must
 * come back. Each edit must start a profile reconcile.
 * Prints `widgets-change-calls: pass` and exits 0 only when every check passes.
 * Needs `corepack pnpm run build:artifacts` first. It needs the machine lock of the smoke checks.
 */
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { createWriteStream, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pinnedFunction } from './in-host.mjs'
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)

/** The longest widget call that the check allows after a change, in milliseconds. */
const CALL_LIMIT_MS = 60
/** How long the check times calls after each change; the watcher reports a write after about 2 s. */
const WINDOW_MS = 4000
const TICK_MS = 100
const STEADY = 'steady'
const SUBJECT = 'subject'
const ROW = `berberine-agent-${SUBJECT}`

const work = await mkdtemp(join(process.env.WIDGETS_CHANGE_CALLS_TMP ?? tmpdir(), 'widgets-change-calls-'))
const home = join(work, 'home')
const logPath = join(work, 'host.log')
const results = []
let child
let base = ''
let inspectPort = 0

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 800)}`}`)
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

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
    env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home },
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

/**
 * Run `body` in the host with `loader` (the one Loader) and `arg` in scope, over the inspector. Gives the value
 * that `body` returns.
 */
async function inHost(body, arg = null) {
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
    else item.resolve(message.result)
  })
  const send = (method, params) => new Promise((resolve, reject) => { next += 1; waiting.set(next, { resolve, reject }); socket.send(JSON.stringify({ id: next, method, params })) })
  try {
    const proto = await send('Runtime.evaluate', { expression: 'Function.prototype' })
    const functions = await send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId })
    const loaderProto = await send('Runtime.callFunctionOn', {
      objectId: functions.objects.objectId,
      functionDeclaration: 'function () { const found = this.filter((fn) => fn.name === "Loader" && typeof fn.prototype?.showLog === "function" && typeof fn.prototype?.locate === "function"); if (found.length !== 1) throw new Error("Loader functions " + found.length); return found[0].prototype }',
    })
    const loaders = await send('Runtime.queryObjects', { prototypeObjectId: loaderProto.result.objectId })
    const reply = await send('Runtime.callFunctionOn', {
      objectId: loaders.objects.objectId,
      awaitPromise: true,
      returnByValue: true,
      arguments: [{ value: arg }],
      functionDeclaration: pinnedFunction(`async function (arg) { if (this.length !== 1) throw new Error("Loader instances " + this.length); const loader = this[0]; ${body} }`),
    })
    return reply.result.value
  } finally {
    socket.close()
  }
}

/** Turn the row of `subject` on or off with setPluginEnabled, outside the hmr transaction store of the inspector call. */
const toggleRow = (enabled) => inHost(`
  const manager = loader.ctx.get('pluginManager')
  const hmr = loader.ctx.get('hmr')
  if (hmr !== undefined && typeof hmr.executing?.exit !== 'function') throw new Error('the hmr service has no executing.exit')
  const wrap = (fn) => hmr === undefined ? fn() : hmr.executing.exit(fn)
  // A replace installs the sources as the second bundle name of the slug, ${ROW}.b.
  const rows = (await wrap(() => manager.listPlugins())).filter((row) => row.patchId === ${JSON.stringify(ROW)} || row.patchId === ${JSON.stringify(`${ROW}.b`)})
  if (rows.length !== 1) throw new Error('plugin rows of ${ROW}: ' + rows.length)
  const result = await wrap(() => manager.setPluginEnabled(rows[0].entryId, arg))
  return { application: result.application, error: result.error ?? null }`, enabled)

/**
 * Count the calls of `reconcileProfile` of the hmr service in the host, from the first call of this function. Gives the
 * count.
 */
const reconciles = () => inHost(`
  const hmr = loader.ctx.get('hmr')
  let owner = Object.getPrototypeOf(hmr)
  while (owner !== null && !Object.prototype.hasOwnProperty.call(owner, 'reconcileProfile')) owner = Object.getPrototypeOf(owner)
  if (owner === null) throw new Error('the hmr service has no reconcileProfile')
  if (globalThis.__dwChangeCallsReconciles === undefined) {
    globalThis.__dwChangeCallsReconciles = 0
    const original = owner.reconcileProfile
    owner.reconcileProfile = function (...args) { globalThis.__dwChangeCallsReconciles += 1; return original.apply(this, args) }
  }
  return globalThis.__dwChangeCallsReconciles`)

/** The handshake of mcp_readme.handshake: a token only from a server that proves the nonce of mcp.json. */
async function connect() {
  let answer
  for (let i = 0; i < 120; i += 1) {
    const challenge = randomBytes(16).toString('base64url')
    answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Change Calls Check', challenge }) }).catch(() => undefined)
    if (answer?.status === 200) {
      const issued = await answer.json()
      const { nonce } = JSON.parse(readFileSync(join(home, 'berberine', 'mcp.json'), 'utf8'))
      if (createHmac('sha256', nonce).update(challenge).digest('hex') !== issued.proof) throw new Error('the server did not prove the nonce of mcp.json')
      const client = new Client({ name: 'widgets-change-calls-check', version: '0.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
      return client
    }
    await delay(500)
  }
  throw new Error(`no token: ${String(answer?.status)}`)
}

function body(result) {
  if (result.structuredContent !== undefined) return result.structuredContent
  try { return JSON.parse(result.content?.[0]?.text ?? 'null') } catch { return null }
}

async function main() {
  const port = await freePort()
  inspectPort = await freePort()
  base = `http://127.0.0.1:${String(port)}`
  console.log(`widgets-change-calls: work folder ${work}, port ${String(port)}`)
  await startHost(port)
  const client = await connect()
  const call = async (name, args = {}) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  const listed = async (slug) => (await call('widget_list')).body?.widgets?.find((widget) => widget.slug === slug)
  /** Write the template of `slug` without its page, so the install runs no page build. Gives the folder. */
  const writeTemplate = async (slug) => {
    const template = legacyTemplate(slug, `Change Calls ${slug}`)
    const dir = join(work, 'agent', slug)
    for (const file of template.body?.files ?? []) {
      if (file.path.startsWith('page/')) continue
      mkdirSync(dirname(join(dir, file.path)), { recursive: true })
      writeFileSync(join(dir, file.path), file.text)
    }
    return dir
  }
  /**
   * Time one call of `steady` every TICK_MS for WINDOW_MS. Check that none took more than CALL_LIMIT_MS, and that no
   * profile reconcile started.
   */
  const timeCalls = async (label) => {
    const before = await reconciles()
    const timings = []
    const failures = []
    const start = performance.now()
    while (performance.now() - start < WINDOW_MS) {
      const tick = performance.now()
      const answer = await call('widget_call', { slug: STEADY, action: 'get' })
      const at = Math.round(tick - start)
      const ms = Math.round(performance.now() - tick)
      timings.push({ at, ms })
      if (answer.isError) failures.push({ at, error: answer.body?.error })
      await delay(Math.max(0, tick + TICK_MS - performance.now()))
    }
    const slow = timings.filter((timing) => timing.ms > CALL_LIMIT_MS)
    const max = Math.max(...timings.map((timing) => timing.ms))
    check(`${label}: no call of ${STEADY} takes more than ${String(CALL_LIMIT_MS)} ms for ${String(WINDOW_MS / 1000)} s`,
      slow.length === 0 && failures.length === 0,
      `max ${String(max)} ms of ${String(timings.length)} calls${slow.length > 0 ? `, slow ${JSON.stringify(slow)}` : ''}${failures.length > 0 ? `, errors ${JSON.stringify(failures)}` : ''}`)
    const started = await reconciles() - before
    check(`${label}: no profile reconcile starts in the ${String(WINDOW_MS / 1000)} s`, started === 0, `${String(started)} started`)
  }
  /** Poll until `test` gives true, for at most `ms`. */
  const waitFor = async (test, ms) => {
    const until = Date.now() + ms
    while (Date.now() < until) {
      if (await test()) return true
      await delay(200)
    }
    return test()
  }

  await reconciles()
  const steady = await call('widget_install', { dir: await writeTemplate(STEADY) })
  check(`widget_install of ${STEADY} applies`, !steady.isError && steady.body?.application === 'applied', JSON.stringify(steady.body))
  // The watcher report of that install comes within the window below, so this window is not checked.
  await delay(WINDOW_MS)
  await timeCalls('with no change')

  const subjectDir = await writeTemplate(SUBJECT)
  const installed = await call('widget_install', { dir: subjectDir })
  check(`widget_install of ${SUBJECT} applies`, !installed.isError && installed.body?.application === 'applied', JSON.stringify(installed.body))
  await timeCalls('after the install')

  const source = join(subjectDir, 'src', 'index.ts')
  writeFileSync(source, `${readFileSync(source, 'utf8')}\n// widgets-change-calls: changed sources\n`)
  const replaced = await call('widget_install', { dir: subjectDir })
  check(`widget_install of changed sources of ${SUBJECT} applies`, !replaced.isError && replaced.body?.application === 'applied', JSON.stringify(replaced.body))
  await timeCalls('after the replace')

  const patchPath = await inHost(`return loader.ctx.get('profileContext').patchPath`)
  const off = await toggleRow(false)
  check('setPluginEnabled off applies', off.application === 'applied' && off.error === null, JSON.stringify(off))
  const offText = readFileSync(patchPath, 'utf8')
  await timeCalls('after the turn-off')
  const on = await toggleRow(true)
  check('setPluginEnabled on applies', on.application === 'applied' && on.error === null, JSON.stringify(on))
  const onText = readFileSync(patchPath, 'utf8')
  await timeCalls('after the turn-on')

  check('the patch file changes with the row', offText !== onText && offText.includes(ROW), JSON.stringify([offText.length, onText.length]))
  const beforeOff = await reconciles()
  writeFileSync(patchPath, offText)
  check(`an outside edit of the patch file that turns the row off takes ${SUBJECT} out of widget_list`,
    await waitFor(async () => await listed(SUBJECT) === undefined, 15_000))
  const beforeOn = await reconciles()
  check('the outside edit that turns the row off starts a profile reconcile', beforeOn > beforeOff, JSON.stringify([beforeOff, beforeOn]))
  writeFileSync(patchPath, onText)
  check(`an outside edit of the patch file that turns the row on brings ${SUBJECT} back`,
    await waitFor(async () => { const item = await listed(SUBJECT); return item !== undefined && item.off === undefined }, 15_000))
  const afterOn = await reconciles()
  check('the outside edit that turns the row on starts a profile reconcile', afterOn > beforeOn, JSON.stringify([beforeOn, afterOn]))
  // The watcher report of the second edit comes about 2 s after the write.
  await delay(WINDOW_MS)

  const removed = await call('widget_remove', { slug: SUBJECT })
  check(`widget_remove of ${SUBJECT} applies`, !removed.isError, JSON.stringify(removed.body))
  await timeCalls('after the remove')
  await client.close().catch(() => {})
}

try {
  await main()
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
} finally {
  child?.kill('SIGKILL')
}
const failed = results.filter((result) => !result.ok)
if (failed.length === 0) rmSync(work, { recursive: true, force: true })
else console.log(`widgets-change-calls: the files of the run are in ${work} (host log ${logPath})`)
console.log(failed.length === 0 ? 'widgets-change-calls: pass' : `widgets-change-calls: fail (${String(failed.length)} of ${String(results.length)})`)
process.exit(failed.length === 0 ? 0 : 1)
