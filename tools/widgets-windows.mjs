#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pinnedFunction } from './in-host.mjs'
import { attentionPart } from './widgets-dock-attention.mjs'
import { dockPart } from './widgets-dock-window.mjs'
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)
const { widgetRoute } = await import(pathToFileURL(join(ROOT, 'apps/desktop/src/berberine-origin.ts')).href)

const SLUG = 'windows-check'
const work = await mkdtemp(join(process.env.WIDGETS_WINDOWS_TMP ?? tmpdir(), 'widgets-windows-'))
const home = join(work, 'home')
const logPath = join(work, 'host.log')
const results = []
let child
let cookie = ''
let base = ''
let inspectPort = 0

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 900)}`}`)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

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

async function stopHost() {
  if (child === undefined || child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGTERM')
  const timer = setTimeout(() => child.kill('SIGKILL'), 10_000)
  await exited
  clearTimeout(timer)
}

async function startHost(port) {
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(logPath, { flags: 'a' })
  child = spawn(process.execPath, [`--inspect=127.0.0.1:${String(inspectPort)}`, BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_SAMPLE: '1', BERBERINE_HOME: home, DSH_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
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
  cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
}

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

async function connect() {
  const portFile = join(home, 'berberine', 'mcp.json')
  let answer
  for (let i = 0; i < 120; i += 1) {
    const challenge = randomBytes(16).toString('base64url')
    answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Windows Check', challenge }) }).catch(() => undefined)
    if (answer?.status === 200) {
      const issued = await answer.json()
      const { nonce } = JSON.parse(readFileSync(portFile, 'utf8'))
      if (createHmac('sha256', nonce).update(challenge).digest('hex') !== issued.proof) throw new Error('the server did not prove the nonce of mcp.json')
      const client = new Client({ name: 'widgets-windows-check', version: '0.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
      return client
    }
    await sleep(500)
  }
  throw new Error(`no token: ${String(answer?.status)}`)
}

function body(result) {
  if (result.structuredContent !== undefined) return result.structuredContent
  try { return JSON.parse(result.content?.[0]?.text ?? 'null') } catch { return null }
}

async function route(slug, action, args = {}) {
  const answer = await fetch(`${base}/api/widgets/${slug}/call`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ action, args }),
  })
  return { status: answer.status, body: await answer.json().catch(() => null) }
}

async function windowRoute(slug, change) {
  const answer = await fetch(`${base}/api/widget-windows/${slug}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(change),
  })
  const text = await answer.text()
  let parsed = null
  try { parsed = JSON.parse(text) } catch { /* not JSON */ }
  return { status: answer.status, body: parsed, text: text.slice(0, 200) }
}

async function openEvents() {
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
    frames,
    async next(test, ms = 10_000) {
      for (const until = Date.now() + ms; Date.now() < until; await sleep(50)) {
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

async function eventsHello() {
  const stream = await openEvents()
  try {
    return await stream.next((frame) => frame.type === 'hello')
  } finally {
    await stream.close()
  }
}

async function helloWindow(slug) {
  return (await eventsHello())?.windows?.[slug]
}

async function mainRows() {
  const answer = await route('main', 'widgets')
  if (answer.body?.ok !== true) throw new Error(`the query widgets of main failed: ${JSON.stringify(answer)}`)
  return new Map(answer.body.result.widgets.map((row) => [row.slug, row]))
}

async function waitRows(test) {
  let rows = await mainRows()
  for (let i = 0; i < 200 && !test(rows); i += 1) {
    await sleep(100)
    rows = await mainRows()
  }
  return rows
}

function hasWindow(window, want) {
  if (typeof window !== 'object' || window === null) return false
  return Object.entries(want).every(([key, value]) => (value === undefined ? !(key in window) : JSON.stringify(window[key]) === JSON.stringify(value)))
}

function testSource(templateText, width, { layer = 'normal', resizable = true } = {}) {
  const window = `window: { layer: '${layer}', width: ${String(width)}, height: 200, resizable: ${String(resizable)} },`
  const marked = templateText.replace("    program: PROGRAM,\n", `    program: PROGRAM,\n    ${window}\n`)
  if (marked === templateText) throw new Error('the template has no line "program: PROGRAM,"')
  return marked
}

async function samplePart() {
  const layer = await windowRoute('sample', { layer: 'normal' })
  const locked = await windowRoute('sample', { locked: true })
  const placed = await windowRoute('sample', { x: 300, y: 200 })
  const minimised = await windowRoute('sample', { minimised: true })
  const want = {
    shown: undefined, layer: 'normal', locked: true, x: 300, y: 200, width: 320, height: 300,
    resizable: false, minimised: true, chosen: ['layer', 'locked', 'x', 'y', 'minimised'],
  }
  check('the route sets the layer, the lock, a position, and minimised of sample, and each answer gives the whole window data',
    [layer, locked, placed, minimised].every((answer) => answer.status === 200 && answer.body?.ok === true) && hasWindow(minimised.body?.window, want),
    JSON.stringify({ layer: layer.body, locked: locked.body, placed: placed.body, minimised: minimised.body }))
  const hello = await eventsHello()
  check('the hello frame gives the values of sample with chosen, and does not name main',
    hasWindow(hello?.windows?.sample, want) && hello?.shown === undefined && hello.windows.main === undefined && !hello.slugs.includes('main'),
    JSON.stringify(hello?.windows))

  const count = (await route('sample', 'get')).body?.result?.count
  check('the hello frame gives the chip of sample: the title Sample and the count',
    typeof count === 'number' && JSON.stringify(hello?.chips?.sample) === JSON.stringify({ title: 'Sample', value: String(count) }),
    JSON.stringify({ count, chip: hello?.chips?.sample }))
  const live = await openEvents()
  await live.next((frame) => frame.type === 'hello')
  const added = await route('sample', 'add', { by: 1 })
  const liveFrame = await live.next((frame) => frame.type === 'window' && frame.slug === 'sample' && frame.chip?.value === String(count + 1))
  await live.close()
  check('a state write of minimised sample gives a window frame with the new count in its chip, and the other window data',
    added.body?.ok === true && hasWindow(liveFrame?.window, want) && liveFrame?.chip?.title === 'Sample',
    JSON.stringify({ added: added.body, frames: live.frames.filter((frame) => frame.slug === 'sample') }))
  const badMinimised = await windowRoute('sample', { minimised: 'yes' })
  const afterMinimised = await helloWindow('sample')
  check('a minimised value that is not true or false gives bad-request',
    badMinimised.status === 400 && badMinimised.body?.error?.code === 'bad-request' && hasWindow(afterMinimised, want), JSON.stringify({ badMinimised: badMinimised.body, afterMinimised }))
  const loneChip = await windowRoute('sample', { chipX: 10 })
  const afterBadChip = await helloWindow('sample')
  check('the chip place of the chip before the dock is an unknown field: a lone chipX gives bad-request (dock.window.chip)',
    loneChip.status === 400 && loneChip.body?.error?.code === 'bad-request' && hasWindow(afterBadChip, want), JSON.stringify({ loneChip: loneChip.body, afterBadChip }))

  const opened = await route('main', 'open', { slug: 'sample' })
  const afterOpen = await helloWindow('sample')
  const down = await route('main', 'minimise', { slug: 'sample' })
  const afterMinimise = await helloWindow('sample')
  check('an Open and a Minimise of main change only minimised of sample, with its choice (dock.eye.rules)',
    opened.body?.result?.ok === true && down.body?.result?.ok === true && hasWindow(afterOpen, { ...want, minimised: false }) && hasWindow(afterMinimise, want),
    JSON.stringify({ afterOpen, afterMinimise }))

  const oldShown = [await windowRoute('sample', { shown: false }), await windowRoute('sample', { shown: true, minimised: false })]
  const afterRefused = await helloWindow('sample')
  check('the route refuses the old field shown with bad-request and changes nothing (window_manager.one_state.shown)',
    oldShown.every((answer) => answer.status === 400 && answer.body?.error?.code === 'bad-request') && hasWindow(afterRefused, want),
    JSON.stringify({ oldShown: oldShown.map((answer) => answer.body), afterRefused }))

  const size = await windowRoute('sample', { width: 400, height: 250 })
  const afterSize = await helloWindow('sample')
  check('a size for sample gives not-resizable and changes nothing',
    size.status === 409 && size.body?.ok === false && size.body.error?.code === 'not-resizable' && hasWindow(afterSize, want),
    JSON.stringify({ size, afterSize }))
  const lone = await windowRoute('sample', { x: 5 })
  const unknown = await windowRoute('sample', { opacity: 0.5 })
  const small = await windowRoute('sample', { width: 10, height: 10 })
  const empty = await windowRoute('sample', {})
  const large = await windowRoute('sample', { width: 400, height: 5000 })
  check('a lone x, an unknown field, a size out of the limits, and an empty body give bad-request',
    [lone, unknown, small, large, empty].every((answer) => answer.status === 400 && answer.body?.error?.code === 'bad-request'),
    JSON.stringify({ lone: lone.body, unknown: unknown.body, small: small.body, large: large.body, empty: empty.body }))
  check('the refusal of a size out of the limits names 80 to 4096 points',
    [small, large].every((answer) => String(answer.body?.error?.message).includes('whole numbers of points from 80 to 4096')),
    JSON.stringify({ small: small.body, large: large.body }))
  const main = await windowRoute('main', { layer: 'normal' })
  const mainMinimised = await windowRoute('main', { minimised: true })
  const none = await windowRoute('no-such-widget', { layer: 'normal' })
  check('the route refuses main with unknown-widget, also for minimised, and a slug that this host never knew gets 404',
    main.status === 404 && main.body?.error?.code === 'unknown-widget' && mainMinimised.status === 404 && mainMinimised.body?.error?.code === 'unknown-widget' && none.status === 404,
    JSON.stringify({ main, mainMinimised, none }))
  return want
}

async function hostPart() {
  const port = await freePort()
  inspectPort = await freePort()
  base = `http://127.0.0.1:${String(port)}`
  console.log(`widgets-windows: work folder ${work}, port ${String(port)}`)
  await startHost(port)
  let client = await connect()
  const restart = async (between) => { await client.close().catch(() => undefined); await stopHost(); await between?.(); await startHost(port); client = await connect() } // ignore-error: the host stops next, so a failed close of its client changes nothing
  const call = async (name, args = {}) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }

  const sampleWant = await samplePart()

  await restart()
  await waitRows((rows) => rows.get('sample')?.status?.kind === 'live')
  const restarted = await helloWindow('sample')
  check('after a host restart, the hello frame gives the same values of sample', hasWindow(restarted, sampleWant), JSON.stringify(restarted))
  await dockPart({ windowRoute, helloWindow, openEvents, restart, home, check })
  await attentionPart({ call, route, windowRoute, openEvents, helloWindow, restart, waitRows, check, work })

  const template = legacyTemplate(SLUG, 'Windows Check')
  const files = template.body?.files ?? []
  const dir = join(work, 'agent', SLUG)
  for (const file of files) {
    mkdirSync(dirname(join(dir, file.path)), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  const source = join(dir, 'src', 'index.ts')
  const templateText = readFileSync(source, 'utf8')
  writeFileSync(source, testSource(templateText, 400))
  const defaults = { minimised: false, layer: 'normal', locked: false, x: undefined, y: undefined, width: 400, height: 200, resizable: true, chosen: [] }
  const stream = await openEvents()
  await stream.next((frame) => frame.type === 'hello')
  const installed = await call('widget_install', { dir })
  const added = await stream.next((frame) => frame.type === 'added' && frame.slug === SLUG)
  await stream.close()
  check('the test widget gets its agent defaults in its first added frame, and its dock item has only its title',
    !installed.isError && installed.body?.application === 'applied' && hasWindow(added?.window, defaults)
      && JSON.stringify(added?.chip) === JSON.stringify({ title: 'Windows Check' }),
    JSON.stringify({ installed: installed.body?.error ?? installed.body?.application, added }))
  await sleep(500)
  const stored = await helloWindow(SLUG)
  check('the hello frame of the test widget gives the same agent defaults', hasWindow(stored, defaults), JSON.stringify(stored))

  const minimisedTest = await windowRoute(SLUG, { minimised: true })
  const chosenDefaults = { ...defaults, minimised: true, chosen: ['minimised'] }
  check('the route sets minimised of the test widget as an operator choice',
    minimisedTest.status === 200 && hasWindow(minimisedTest.body?.window, chosenDefaults), JSON.stringify(minimisedTest.body))

  writeFileSync(source, testSource(templateText, 500))
  const watch = await openEvents()
  await watch.next((frame) => frame.type === 'hello')
  const reinstalled = await call('widget_install', { dir })
  await waitRows((rows) => rows.get(SLUG)?.status?.kind === 'live')
  await sleep(1000)
  const reinstalledHello = await helloWindow(SLUG)
  await watch.close()
  const leaked = watch.frames.filter((frame) => frame.slug === SLUG && frame.window !== undefined && frame.window.width !== 400)
  check('a reinstall with width 500 keeps 400 and minimised: no frame and no hello gives 500',
    !reinstalled.isError && reinstalled.body?.application === 'applied' && leaked.length === 0 && hasWindow(reinstalledHello, chosenDefaults),
    JSON.stringify({ reinstalled: reinstalled.body?.error ?? reinstalled.body?.application, leaked, hello: reinstalledHello }))

  const off = await route('main', 'turnOff', { slug: SLUG })
  await waitRows((rows) => rows.get(SLUG)?.status?.kind === 'turned-off')
  const offRoute = await windowRoute(SLUG, { layer: 'top' })
  check('the route gives no-window for a turned-off slug, and writes nothing',
    offRoute.status === 404 && offRoute.body?.ok === false && offRoute.body.error?.code === 'no-window',
    JSON.stringify(offRoute))
  const on = await route('main', 'turnOn', { slug: SLUG })
  await waitRows((rows) => rows.get(SLUG)?.status?.kind === 'live')
  await sleep(500)
  const turned = await helloWindow(SLUG)
  check('Turn off and Turn on keep 400 and minimised',
    off.body?.result?.ok === true && on.body?.result?.ok === true && hasWindow(turned, chosenDefaults), JSON.stringify({ off: off.body, on: on.body, turned }))

  const removed = await call('widget_remove', { slug: SLUG })
  const removedRoute = await windowRoute(SLUG, { layer: 'top' })
  check('the route gives no-window for a removed slug', removedRoute.status === 404 && removedRoute.body?.error?.code === 'no-window', JSON.stringify(removedRoute))
  const back = await call('widget_install', { dir })
  await waitRows((rows) => rows.get(SLUG)?.status?.kind === 'live')
  await sleep(500)
  const kept = await helloWindow(SLUG)
  check('an agent widget_remove and a widget_install keep 400 and minimised',
    !removed.isError && !back.isError && back.body?.application === 'applied' && hasWindow(kept, chosenDefaults),
    JSON.stringify({ removed: removed.body?.error ?? removed.body?.application, back: back.body?.error ?? back.body?.application, kept }))

  const sized = await windowRoute(SLUG, { width: 450, height: 250 })
  const sizedHello = await helloWindow(SLUG)
  check('a size for the resizable test widget is stored as an operator choice',
    sized.status === 200 && hasWindow(sizedHello, { ...chosenDefaults, width: 450, height: 250, chosen: ['width', 'height', 'minimised'] }),
    JSON.stringify({ sized: sized.body, hello: sizedHello }))

  const operatorRemoved = await route('main', 'remove', { slug: SLUG })
  const freshStream = await openEvents()
  await freshStream.next((frame) => frame.type === 'hello')
  const fresh = await call('widget_install', { dir })
  const freshAdded = await freshStream.next((frame) => frame.type === 'added' && frame.slug === SLUG)
  await freshStream.close()
  await sleep(500)
  const freshHello = await helloWindow(SLUG)
  const newDefaults = { ...defaults, width: 500, minimised: false }
  check('the Remove of main deletes the record, and the next widget_install with width 500 gives 500 and no minimised',
    operatorRemoved.body?.result?.ok === true && !fresh.isError && fresh.body?.application === 'applied' && hasWindow(freshAdded?.window, newDefaults) && hasWindow(freshHello, newDefaults),
    JSON.stringify({ removed: operatorRemoved.body?.result, fresh: fresh.body?.error ?? fresh.body?.application, added: freshAdded?.window, hello: freshHello }))

  const partial = await inHost(`
    const records = loader.ctx.get('widgetRecords')
    await records.forgetWindow(arg)
    await records.setWindow(arg, { minimised: true })
    return records.windowData(arg).minimised`, SLUG)
  writeFileSync(source, testSource(templateText, 600, { layer: 'top', resizable: false }))
  const partialInstall = await call('widget_install', { dir })
  await waitRows((rows) => rows.get(SLUG)?.status?.kind === 'live')
  await sleep(500)
  const partialHello = await helloWindow(SLUG)
  const taken = { minimised: true, layer: 'top', locked: false, x: undefined, y: undefined, width: 600, height: 200, resizable: false, chosen: ['minimised'] }
  check('a record with only the minimised state takes the agent defaults at the next reinstall, and keeps its minimised state',
    partial === true && !partialInstall.isError && partialInstall.body?.application === 'applied' && hasWindow(partialHello, taken),
    JSON.stringify({ partial, installed: partialInstall.body?.error ?? partialInstall.body?.application, hello: partialHello }))
  writeFileSync(source, testSource(templateText, 700, { layer: 'normal', resizable: true }))
  const secondInstall = await call('widget_install', { dir })
  await waitRows((rows) => rows.get(SLUG)?.status?.kind === 'live')
  await sleep(500)
  const secondHello = await helloWindow(SLUG)
  check('a second reinstall with other agent defaults keeps the defaults that the record took one time',
    !secondInstall.isError && secondInstall.body?.application === 'applied' && hasWindow(secondHello, taken),
    JSON.stringify({ installed: secondInstall.body?.error ?? secondInstall.body?.application, hello: secondHello }))

  const reset = await windowRoute('sample', { reset: true })
  const resetHello = await helloWindow('sample')
  const resetWant = { ...sampleWant, x: undefined, y: undefined, chosen: ['layer', 'locked', 'minimised'] }
  check('reset deletes the position of sample and its choices',
    reset.status === 200 && hasWindow(reset.body?.window, resetWant) && hasWindow(resetHello, resetWant),
    JSON.stringify({ reset: reset.body, hello: resetHello }))
  const resetWithPlace = await windowRoute('sample', { reset: true, x: 1, y: 2 })
  check('reset with a position gives bad-request',
    resetWithPlace.status === 400 && resetWithPlace.body?.error?.code === 'bad-request',
    JSON.stringify({ resetWithPlace: resetWithPlace.body }))

  const bad = await inHost(`
    const widgets = loader.ctx.get('widgets')
    const tries = [{ layer: 'desktop' }, { width: 50 }, { height: 300.5 }, { resizable: 'yes' }, { opacity: 1 }, 'top', { chip: '' }, { chip: 5 }]
    return tries.map((window) => {
      try {
        widgets.register({ slug: 'bad-window', title: 'Bad', program: '', initialState: null, actions: [], window })
        return 'registered'
      } catch (error) {
        return error.name + ': ' + error.message
      }
    })`)
  check('a definition with a bad window value fails its registration with a TypeError',
    Array.isArray(bad) && bad.length === 8 && bad.every((line) => line.startsWith('TypeError: widgets: bad-window: window'))
      && bad[1].includes('whole number of points from 80 to 4096')
      && bad.slice(6).every((line) => line.includes('window.chip must be the name of one key of the state, a non-empty string')),
    JSON.stringify(bad))
  const badListed = (await eventsHello())?.slugs?.includes('bad-window')
  check('the refused definition has no window', badListed === false, String(badListed))

  const badDir = join(work, 'agent', 'windows-bad')
  const gateCases = [
    { window: 'window: { width: 50 },', diagnostic: 'window.width must be a whole number of points from 80 to 4096' },
    { window: 'window: JSON.parse(\'{"opacity": 1}\') as { layer?: "top" },', diagnostic: 'window has the unknown field "opacity"' },
    { window: "window: { chip: '' },", diagnostic: 'window.chip must be the name of one key of the state, a non-empty string', next: 'chip is the name of one key of the state' },
  ]
  for (const item of gateCases) {
    mkdirSync(join(badDir, 'src'), { recursive: true })
    const text = templateText.replaceAll(`'${SLUG}'`, "'windows-bad'").replace('    program: PROGRAM,\n', `    program: PROGRAM,\n    ${item.window}\n`)
    writeFileSync(join(badDir, 'src', 'index.ts'), text)
    const refused = await call('widget_install', { dir: badDir })
    const error = refused.body?.error
    check(`widget_install of a bad window value gives gate-failed at the test gate, with a next step that names the field: ${item.diagnostic}`,
      refused.isError && error?.code === 'gate-failed' && error.gate === 'test' && error.diagnostics?.some((line) => line.includes(item.diagnostic))
        && typeof error.nextStep === 'string' && error.nextStep.includes('field window') && error.nextStep.includes('whole numbers of points from 80 to 4096')
        && (item.next === undefined || error.nextStep.includes(item.next)),
      JSON.stringify(error))
  }

  const pageRoutes = [true, false].map((hasPage) => widgetRoute('sample', '/api/widget-windows/sample', hasPage))
  check('the widget origin of sample gives 404 for /api/widget-windows/sample', pageRoutes.every((answer) => answer.kind === 'status' && answer.status === 404), JSON.stringify(pageRoutes))

  await import('./widgets-windows-look.mjs').then(({ lookPart }) => lookPart({ call, route, openEvents, helloWindow, waitRows, check, templateText, testSlug: SLUG, work, restart }))
  await import('./widgets-windows-name.mjs').then(({ namePart }) => namePart({ call, route, inHost, openEvents, waitRows, check, templateText, testSlug: SLUG, work, restart }))
  await client.close().catch(() => undefined) // ignore-error: the check ends here, and the run kills the host next
}

let exitCode = 1
try {
  await hostPart()
  const failed = results.filter((r) => !r.ok).length
  if (failed === 0 && results.length > 0) {
    console.log('widgets-windows: pass')
    exitCode = 0
  } else {
    console.log(`widgets-windows: fail: ${String(failed)} of ${String(results.length)} checks failed (host log ${logPath})`)
  }
} catch (error) {
  console.log(`widgets-windows: fail: ${error instanceof Error ? error.stack : String(error)} (host log ${logPath})`)
} finally {
  child?.kill('SIGKILL')
}
process.exit(exitCode)
