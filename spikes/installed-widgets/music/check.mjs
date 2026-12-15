#!/usr/bin/env node
/**
 * The check of the widget `music`. It boots a CLI host of the deepWidgets build `BUILD` with a new temporary DSH_HOME
 * (never ~/.deepwidgets), installs this bundle over MCP with widget_install, and calls each action, also each refusal.
 * With KIT_EXTRAS=1 (the default) it then adds the page packages to the kit of the temporary host, to prove that the
 * kit takes them. It never starts the desktop app.
 * Usage: node check.mjs   (BUILD defaults to the build worktree of the running app)
 * Prints `music-check: pass` and exits 0 only when every check passes.
 */
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const BUILD = process.env.BUILD ?? '/Users/rohanmalik/deepWidgets/.worktrees/build-3c52089c99'
const BUNDLE = dirname(fileURLToPath(import.meta.url))
const HOST = join(BUILD, 'tools/fixtures/kit-host.mjs')
const { pinnedFunction } = await import(pathToFileURL(join(BUILD, 'tools/in-host.mjs')).href)
const requireFromMcp = createRequire(join(BUILD, 'deepwidgets/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)
/** The packages that the page needs from the kit. */
export const PAGE_EXTRAS = ['@strudel/core@1.3.0', '@strudel/mini@1.3.0', '@strudel/tonal@1.3.0', '@strudel/webaudio@1.4.0', 'acorn@8.15.0']

const work = await mkdtemp(join(tmpdir(), 'music-check-'))
const home = join(work, 'home')
const results = []
let child
let inspectPort = 0

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || detail === '' ? '' : `: ${String(detail).slice(0, 1500)}`}`)
}

const freePort = () => new Promise((resolve, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)) })
})

async function startHost(port) {
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(join(work, 'host.log'), { flags: 'a' })
  child = spawn(process.execPath, [`--inspect=127.0.0.1:${String(inspectPort)}`, HOST, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home, env: { ...process.env, DSH_HOME: home }, stdio: ['ignore', 'pipe', 'pipe'],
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

async function stopHost() {
  if (child === undefined || child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGTERM')
  const timer = setTimeout(() => child.kill('SIGKILL'), 10_000)
  await exited
  clearTimeout(timer)
}

/** Run `body` in the host with `loader` and `arg` in scope, over the inspector (as tools/widgets-create.mjs does). */
async function inHost(body, arg = null) {
  const targets = await (await fetch(`http://127.0.0.1:${String(inspectPort)}/json/list`)).json()
  const socket = new WebSocket(targets[0].webSocketDebuggerUrl)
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
      objectId: loaders.objects.objectId, awaitPromise: true, returnByValue: true, arguments: [{ value: arg }],
      functionDeclaration: pinnedFunction(`async function (arg) { if (this.length !== 1) throw new Error("Loader instances " + this.length); const loader = this[0]; ${body} }`),
    })
    return reply.result.value
  } finally {
    socket.close()
  }
}

async function connect(base) {
  const portFile = join(home, 'deepwidgets', 'mcp.json')
  let answer
  for (let i = 0; i < 120; i += 1) {
    const challenge = randomBytes(16).toString('base64url')
    answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Music Check', challenge }) }).catch(() => undefined)
    if (answer?.status === 200) {
      const issued = await answer.json()
      const { nonce } = JSON.parse(readFileSync(portFile, 'utf8'))
      if (createHmac('sha256', nonce).update(challenge).digest('hex') !== issued.proof) throw new Error('the server did not prove the nonce of mcp.json')
      const client = new Client({ name: 'music-check', version: '0.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
      return client
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`no token: ${String(answer?.status)}`)
}

const bodyOf = (result) => {
  if (result.structuredContent !== undefined) return result.structuredContent
  try { return JSON.parse(result.content?.[0]?.text ?? 'null') } catch { return result.content?.[0]?.text ?? null }
}

try {
  const port = await freePort()
  inspectPort = await freePort()
  await startHost(port)
  const client = await connect(`http://127.0.0.1:${String(port)}`)
  const call = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); return { isError: r.isError === true, body: bodyOf(r) } }
  let req = 0
  const act = (action, args) => call('widget_call', { slug: 'music', action, ...(args === undefined ? {} : { args }), requestId: `music-${String(++req)}` })
  const text = (r) => JSON.stringify(r.body)

  // The page gates need the page packages in the kit: add them first, as the operator does in the Settings tab.
  const addExtra = (spec) => inHost(`
    const kit = loader.ctx.get('kit')
    if (kit === undefined) return { ok: false, code: 'no-service' }
    try { await kit.add(arg); return { ok: true } }
    catch (error) { return { ok: false, code: error.code, message: String(error.message).slice(-600) } }`, spec)
  for (const spec of PAGE_EXTRAS) {
    let r = await addExtra(spec)
    for (let i = 0; i < 3 && r?.ok !== true && /time limit|unavailable|starting/.test(String(r?.message ?? r?.code)); i += 1) r = await addExtra(spec)
    check(`the kit of the temporary host takes ${spec}`, r?.ok === true, JSON.stringify(r))
  }
  const kitFolders = await inHost("return (await loader.ctx.get('kit').folders()).extras")

  const installed = await call('widget_install', { dir: BUNDLE })
  const gates = installed.body?.gates ?? []
  check('widget_install applies the bundle', !installed.isError && installed.body?.application === 'applied', text(installed))
  for (const g of ['compile', 'lint', 'test', 'page-files', 'page-types', 'page-build']) check(`the gate ${g} passes`, gates.some((x) => x.gate === g && x.ok), JSON.stringify(gates))
  const render = gates.find((x) => x.gate === 'page-render')
  console.log(`  page-render (no Electron main in a CLI host): ${JSON.stringify(render)}`)
  check('the page link points at a build of the page', existsSync(join(home, 'profiles', 'web', 'deepwidgets-widgets', 'music', 'page', 'index.html')), join(home, 'profiles', 'web', 'deepwidgets-widgets', 'music'))
  console.log(`  install warnings: ${JSON.stringify(gates.flatMap((g) => g.warnings ?? []))}`)

  const guide = await act('guide')
  check('guide teaches mini-notation with 3 examples', !guide.isError && /Example 1/.test(guide.body?.result?.guide) && /Example 3/.test(guide.body?.result?.guide), text(guide))

  const first = await act('getCode')
  const r0 = first.body?.result
  check('getCode gives the example code, the tempo, and 4 blocks', !first.isError && r0?.code.includes('$:') && r0?.blocks.length === 4 && r0?.cps === 0.5 && r0?.playing === false, text(first))

  const CODE = 'setcpm(110/4)\n$: note("<c2 a1 f1 g1>*4").s("sawtooth").lpf(sine.range(300, 1200).slow(4)).decay(.15).sustain(0)\n$: note("<[c4,e4,g4] [a3,c4,e4]>").s("square").gain(.2)\n'
  const set = await act('setCode', { code: CODE, note: 'agent changed the bass line' })
  check('setCode evaluates good code and bumps rev', !set.isError && set.body?.result?.rev === 1 && set.body?.result?.blocks.length === 2 && set.body?.result?.events > 0 && Math.abs(set.body?.result?.cps - 110 / 4 / 60) < 1e-9, text(set))

  const refusals = [
    ['a syntax error', 'note("c3".s("sine")', /syntax/],
    ['an unknown function', 'foo("c3")', /foo is not a Strudel function/],
    ['a mini-notation error', 'note("c3 [e3").s("sine")', /mini/],
    ['a sample sound', 's("bd sd")', /not built in/],
    ['a worklet control', 'note("c3").s("sine").crush(4)', /AudioWorklet/],
    ['the Function constructor', 'note("c3").constructor.constructor("return 1")()', /not allowed/],
    ['a loop', 'while (true) {}', /not part of the Strudel subset/],
    ['samples()', 'samples("github:tidalcycles/dirt-samples")', /samples\(\) is not available/],
  ]
  for (const [what, code, pattern] of refusals) {
    const r = await act('setCode', { code })
    check(`setCode refuses ${what} with the error and a next step`, r.isError && pattern.test(text(r)) && /Next step/.test(text(r)), text(r))
  }
  const after = await act('getCode')
  check('a refused code does not change the state', after.body?.result?.code === CODE && after.body?.result?.rev === 1, text(after))

  const patched = await act('patch', { cpm: 30, mute: [0] })
  const pc = patched.body?.result?.code ?? ''
  check('patch sets the tempo line and mutes block 0', !patched.isError && pc.startsWith('setcps(0.5)') && pc.includes('\n_$: note("<c2') && patched.body?.result?.blocks[0]?.muted === true, text(patched))
  const unmuted = await act('patch', { unmute: [0] })
  check('patch unmutes block 0', !unmuted.isError && unmuted.body?.result?.blocks[0]?.muted === false, text(unmuted))
  const badPatch = await act('patch', { mute: [9] })
  check('patch refuses a block that does not exist', badPatch.isError && /no \$: block 9/.test(text(badPatch)), text(badPatch))

  const play = await act('play')
  check('play sets playing', !play.isError && play.body?.result?.playing === true, text(play))
  const stop = await act('stop')
  check('stop sets playing false', !stop.isError && stop.body?.result?.playing === false, text(stop))

  const op = await act('operator', { op: 'code', code: 'note("c4 e4 g4").s("triangle")', base: 0 })
  const opPlay = await act('operator', { op: 'play' })
  const opBad = await act('operator', { op: 'code', code: 'note("c4").s("piano")' })
  const opPatch = await act('operator', { op: 'patch', patch: { cps: 1 } })
  const final = await act('getCode')
  const log = final.body?.result?.log ?? []
  check('operator edits evaluate and show for the agent', !op.isError && !opPlay.isError && opBad.isError && !opPatch.isError && final.body?.result?.code.startsWith('setcps(1)\nnote("c4 e4 g4")') && final.body?.result?.playing === true, text(final))
  check('the change log names agent and operator changes', log.some((e) => e.by === 'agent' && e.text === 'agent changed the bass line') && log.some((e) => e.by === 'operator' && e.text === 'evaluated the code over an agent change') && log.some((e) => e.by === 'operator' && e.text === 'play'), JSON.stringify(log))


  // The tune of the coordinator, and the drum recipes of the guide: each one must pass setCode.
  const TUNE = 'setcps(130/60/4)\nstack(note("c1*4").s("sine").decay(.2).sustain(0), s("white*8").decay(.03).sustain(0).gain(.4), note("<c2 c2 ab1 bb1>*8").s("sawtooth").lpf(sine.range(400,1800).slow(8)).decay(.15).sustain(0), n("<0 3 7 10>*4").scale("C:minor").s("triangle").delay(.5).room(.5).gain(.5), note("<[c4,eb4,g4] [ab3,c4,eb4] [bb3,d4,f4] [g3,bb3,d4]>").s("sawtooth").lpf(1200).attack(.3).release(1).gain(.3))'
  const tune = await act('setCode', { code: TUNE, note: 'electronic tune' })
  check('setCode takes the electronic tune', !tune.isError && tune.body?.result?.events > 0 && ['sine', 'white', 'sawtooth', 'triangle'].every((x) => tune.body?.result?.sounds.includes(x)), text(tune))
  const DRUMS = ['note("c2*4").s("sine").penv(24).pdecay(.04).decay(.25).sustain(0)', 's("sbd*4")', 's("~ pink ~ pink").hpf(900).decay(.12).sustain(0).gain(.6)', 'note("~ g2 ~ g2").s("triangle").decay(.07).sustain(0)', 's("~ white ~ white").bpf(1500).decay(.08).sustain(0).gain(.5)', 's("white*8").hpf(7000).decay(.03).sustain(0).gain(.4)', 's("~ white").fast(4).hpf(6000).decay(.2).sustain(0).gain(.25)']
  for (const code of DRUMS) {
    const r = await act('setCode', { code })
    check(`setCode takes the drum recipe ${code.slice(0, 40)}`, !r.isError, text(r))
  }
  const guided = (await act('guide')).body?.result?.guide ?? ''
  check('guide names kick, snare, clap, and hats', ['kick:', 'snare:', 'clap:', 'hats:'].every((x) => guided.includes(x)), guided)

  // The page path without a browser: the page packages of the kit and page/live.ts schedule the tune with the
  // scheduler of @strudel/core (the Cyclist that @strudel/webaudio drives), with a counting output in place of superdough.
  const fromKit = (name, file) => import(pathToFileURL(join(kitFolders[name], file)).href)
  const [coreKit, miniKit, tonalKit, acornKit, liveKit] = await Promise.all([
    fromKit('@strudel/core', 'dist/index.mjs'), fromKit('@strudel/mini', 'dist/index.mjs'), fromKit('@strudel/tonal', 'dist/index.mjs'), fromKit('acorn', 'dist/acorn.mjs'),
    import(pathToFileURL(join(BUNDLE, 'page', 'live.ts')).href),
  ])
  miniKit.miniAllStrings()
  const pageLive = liveKit.createLive({ parse: (c) => acornKit.parse(c, { ecmaVersion: 'latest', sourceType: 'script', locations: true }), scope: { ...coreKit, ...miniKit, ...tonalKit }, isPattern: coreKit.isPattern, stack: coreKit.stack })
  const result = pageLive(TUNE)
  const played = []
  const t0 = performance.now()
  const repl = coreKit.repl({ onSchedule: (hap) => { played.push(hap.value) }, getTime: () => (performance.now() - t0) / 1000 })
  repl.setCps(result.cps)
  await repl.setPattern(result.pattern, true)
  await new Promise((resolve) => setTimeout(resolve, 2500))
  repl.stop()
  const kinds = new Set(played.map((v) => v.s))
  check('the page code schedules the tune with the kit packages (2.5 s)', played.length >= 20 && ['sine', 'white', 'sawtooth', 'triangle'].every((x) => kinds.has(x)), `${String(played.length)} events, sounds ${JSON.stringify([...kinds])}`)
  console.log(`  scheduled ${String(played.length)} events in 2.5 s at cps ${String(result.cps)}`)
} catch (error) {
  check('the check ran to the end', false, error instanceof Error ? error.stack : String(error))
} finally {
  await stopHost()
}

const failed = results.filter((r) => !r.ok)
console.log(failed.length === 0 ? `music-check: pass (${String(results.length)} checks; host log ${join(work, 'host.log')})` : `music-check: FAIL ${String(failed.length)} of ${String(results.length)} (host log ${join(work, 'host.log')})`)
process.exit(failed.length === 0 ? 0 : 1)
