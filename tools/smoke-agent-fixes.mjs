/**
 * The check of the unit `fixes.app` (spec `agent_fixes.app`) in the real app. tools/smoke-desktop.mjs runs it with
 * DSH_SMOKE_AGENT_FIXES=1 and gives it its helpers in `h`. DSH_SMOKE_AGENT_FIXES=display also runs the last step.
 * - Covered window: sample and a second widget take the layer normal, and the window of a second app
 *   (tools/fixtures/shortcut-holder.mjs) covers all of sample. The macOS window list must have the cover over both
 *   widgets. Then window_set over MCP sends minimised false for sample. sample must be over the cover, the front app must
 *   be the same app, sample must get no focus event, and the cover and the second widget must keep their order. When the
 *   Space or the front app changes during the step, the step runs one more time.
 * - App update: one stdio adapter, started with the fixed path of the run, lists the tools. The app quits and starts again
 *   on the same home. The next tools/list must give exactly one tools/list_changed before its answer, and the tools again.
 * - Display asleep: the check puts the display to sleep and calls widget_screenshot. The answer must be a PNG with more
 *   than one colour. The note names the way that gave the image. The check wakes the display also after a failure.
 * tools/smoke-agent-fixes.test.mjs checks the pure rules with no app.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { decodePng, oneColor } from './smoke-capture.mjs'
import { focusWatch } from './smoke-desktop-keys.mjs'
import { berberinePids, frontRule, macWindows, startHolder, stopHolder } from './smoke-desktop-keys-front.mjs'
import { installWidget } from './smoke-dock-window.mjs'

const SECOND = 'fixes-second'
const NOTICE = 'notifications/tools/list_changed'

/** The process id of Electron main, and each widget window with its CGWindowID. */
const WINDOWS_READ = `function () {
  const widgets = {}
  for (const [slug, entry] of this.windows) {
    if (entry.window.isDestroyed()) continue
    widgets[slug] = { windowId: Number(entry.window.getMediaSourceId().split(':')[1]), bounds: entry.window.getBounds(),
      visible: entry.window.isVisible(), loaded: entry.loaded === true, onTop: entry.window.isAlwaysOnTop() }
  }
  return { pid: process.pid, widgets }
}`

/** Watch the two ways of `captureWidget` for sample in Electron main: `capturePage()` and the DevTools command. */
export const WATCH_CAPTURE = `function () {
  const page = this.captureTarget('sample')?.page
  if (page === undefined) return false
  const seen = { first: 'not used', second: 'not used' }
  const undo = []
  const watch = (object, name, way) => {
    const real = object[name]
    object[name] = async (...args) => {
      seen[way] = 'started'
      try {
        const value = await real.apply(object, args)
        seen[way] = 'gave an image'
        return value
      } catch (error) {
        seen[way] = 'failed: ' + String(error?.message ?? error)
        throw error
      }
    }
    undo.push(() => { object[name] = real })
  }
  watch(page, 'capturePage', 'first')
  watch(page.debugger, 'sendCommand', 'second')
  this.__smokeCapture = { seen, undo }
  return true
}`

/** Give what {@link WATCH_CAPTURE} saw, and put the real functions back. */
export const READ_CAPTURE = `function () {
  const watch = this.__smokeCapture
  delete this.__smokeCapture
  for (const undo of watch?.undo ?? []) undo()
  return watch?.seen ?? null
}`

/** The way that gave the image, from the result of {@link READ_CAPTURE}. */
export function captureWay(seen) {
  if (seen?.second === 'gave an image') return 'second way (DevTools)'
  if (seen?.first === 'gave an image') return 'first way (capturePage)'
  return 'unknown'
}

/** True when the rectangle `outer` holds all of `inner`. */
export function holds(outer, inner) {
  return outer.x <= inner.x && outer.y <= inner.y
    && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height
}

/**
 * The rule of the covered window for one read before the call and one read after it. Each read has the fields of
 * `frontRule`, and `second`, the place of the second widget in the window list, front first.
 * @returns undefined for a pass, else `{ again, reason }`. `again` is true when the user changed the Space or the front
 * app during the step, so the step can run again.
 */
export function raiseRule(before, after, berberine) {
  const covered = frontRule(before, before.space, berberine, 'cover')
  if (covered !== undefined) return { again: false, reason: `before the call, ${covered.reason}` }
  if (before.second < before.cover) return { again: false, reason: 'before the call, the second widget is not under the cover' }
  const raised = frontRule(after, before.space, berberine, 'sample')
  if (raised !== undefined) return { again: raised.space, reason: `after the call, ${raised.reason}` }
  if (after.second < after.cover) return { again: false, reason: 'after the call, the second widget moved in the order: it is not under the cover' }
  if (after.front !== before.front) return { again: true, reason: `the front app changed from ${String(before.front)} to ${String(after.front)}` }
  return undefined
}

/**
 * The rule of the app update, for each message that the adapter wrote, in order. `id` is the first request after the
 * restart. Exactly one notice is in the messages. It comes after the answer of the request `id - 1` and before the
 * answer of `id`. Gives the failure text, or undefined.
 */
export function noticeRule(messages, id) {
  const notices = messages.flatMap((message, at) => (message.method === NOTICE ? [at] : []))
  const answerAt = (want) => messages.findIndex((message) => message.id === want)
  if (notices.length === 1 && answerAt(id - 1) !== -1 && answerAt(id - 1) < notices[0] && notices[0] < answerAt(id)) return undefined
  return `want one ${NOTICE} between the answers ${String(id - 1)} and ${String(id)}, got ${JSON.stringify(messages.map((message) => message.method ?? message.id))}`
}

/** Start `script` as a chat app does, and read its JSON lines. `stop` ends the process, with SIGKILL after 5 s. */
export function startAdapter(script) {
  const child = spawn(script, ['--app', 'smoke-agent-fixes'], { stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: '/usr/bin:/bin' } })
  const messages = []
  let rest = ''
  let err = ''
  const exited = new Promise((resolve) => {
    child.once('exit', resolve)
    child.once('error', (error) => { err += error.message; resolve(error) })
  })
  child.stdin.on('error', (error) => { err += error.message })
  child.stderr.on('data', (chunk) => { err += String(chunk) })
  child.stdout.on('data', (chunk) => {
    const lines = (rest + String(chunk)).split('\n')
    rest = lines.pop()
    for (const line of lines) {
      try { messages.push(JSON.parse(line)) } catch { messages.push({ method: `no JSON: ${line.slice(0, 200)}` }) }
    }
  })
  return {
    messages,
    async ask(id, method, params, until) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
      while (Date.now() < until && !messages.some((message) => message.id === id)) await delay(50)
      const answer = messages.find((message) => message.id === id)
      if (answer?.result === undefined) throw new Error(`the adapter gave no result for ${method}: ${JSON.stringify(answer ?? null)} ${err.slice(-300)}`)
      return answer.result
    },
    async stop() {
      child.stdin.end()
      const timer = setTimeout(() => { child.kill('SIGKILL') }, 5000)
      await exited
      clearTimeout(timer)
    },
  }
}

const soon = (h, ms) => Math.min(h.deadline, Date.now() + ms)

/** Wait until each widget of `slugs` shows on the layer normal, or on any layer with `any`. */
function waitWidgets(h, slugs, any = false) {
  return h.pollUntil(() => h.withWidgetWindows(h.deadline, WINDOWS_READ),
    ({ widgets }) => slugs.every((slug) => widgets[slug]?.visible === true && widgets[slug].loaded && (any || !widgets[slug].onTop)), soon(h, 60_000), 200)
}

/** One try of the covered window, with a new cover in `state`. Gives undefined, or `{ again, reason }`. */
async function raiseTry(h, tool, state) {
  await stopHolder(state.cover)
  const ready = await waitWidgets(h, ['sample', SECOND])
  if (!ready.ok) return { again: false, reason: `the two widgets do not show on the layer normal: ${JSON.stringify(ready.value)}` }
  const { pid, widgets } = ready.value
  const { spaceType } = await macWindows([])
  if (spaceType !== 0) return { again: false, reason: `the current Space has the type ${String(spaceType)}. Go to a desktop Space, not a full-screen app, and run the check again` }
  state.cover = await startHolder(h.root, h.deadline, widgets.sample.bounds)
  const cover = state.cover.ready
  if (cover.ready !== true || !holds(cover.bounds, widgets.sample.bounds)) return { again: false, reason: `the cover does not hold the window of sample: ${JSON.stringify({ cover, sample: widgets.sample.bounds })}` }
  await delay(1000)
  const read = async () => {
    const { front, space, places } = await macWindows([cover.windowId, widgets.sample.windowId, widgets[SECOND].windowId])
    return { front, space, cover: places[0], sample: places[1], second: places[2] }
  }
  const before = await read()
  await h.withWidgetWindows(h.deadline, focusWatch(true))
  const answer = await tool('window_set', { slug: 'sample', minimised: false })
  await delay(1000)
  const after = { ...await read(), focus: await h.withWidgetWindows(h.deadline, focusWatch(false)) }
  h.note(`agent fixes covered: ${JSON.stringify({ main: pid, coverPid: cover.pid, before, after, isError: answer.isError })}`)
  if (answer.isError) return { again: false, reason: `window_set failed: ${JSON.stringify(answer.body)}` }
  return raiseRule(before, after, await berberinePids(pid))
}

/** Covered window: window_set with minimised false puts only sample over the window of another app. */
async function checkCovered(h) {
  const second = await installWidget(h, SECOND, 'Fixes Second')
  if (second.failed !== undefined) return second.failed
  const state = { cover: undefined }
  try {
    const tool = await h.mcpTool(h.deadline)
    for (const slug of [SECOND, 'sample']) {
      const set = await tool('window_set', { slug, layer: 'normal' })
      if (set.isError) return `window_set of the layer of ${slug} failed: ${JSON.stringify(set.body)}`
    }
    let tried = await raiseTry(h, tool, state)
    if (tried?.again === true) {
      h.note(`agent fixes covered again: ${tried.reason}`)
      tried = await raiseTry(h, tool, state)
    }
    return tried?.reason
  } finally {
    await stopHolder(state.cover)
    await second.remove().catch((error) => { h.note(`agent fixes: the second widget stays: ${error.message}`) })
  }
}

function alive(pid) {
  try { return process.kill(pid, 0) } catch { return false }
}

/** App update: the adapter of before the restart tells its chat app one time that the tools can be new. */
async function checkUpdate(h) {
  const nonce = () => JSON.parse(readFileSync(join(h.home, 'berberine', 'mcp.json'), 'utf8')).nonce
  const adapter = startAdapter(join(h.home, 'bin', 'berberine-mcp'))
  try {
    await adapter.ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke-agent-fixes', version: '0' } }, soon(h, 20_000))
    const first = await adapter.ask(2, 'tools/list', {}, soon(h, 20_000))
    const oldNonce = nonce()
    const { pid } = await h.withWidgetWindows(h.deadline, WINDOWS_READ)
    await h.quitApp(soon(h, 10_000))
    const quit = await h.pollUntil(async () => alive(pid), (value) => value === false, soon(h, 30_000), 250)
    if (!quit.ok) return 'the app did not quit in 30 s'
    const failed = await h.restartApp(h.deadline)
    if (failed !== undefined) return failed
    // A token for a new client: the MCP server of the new host answers now.
    await h.mcpClient(h.deadline)
    if (nonce() === oldNonce) return 'the nonce of mcp.json is the same after the restart'
    const next = await adapter.ask(3, 'tools/list', {}, soon(h, 20_000))
    await adapter.ask(4, 'tools/list', {}, soon(h, 20_000))
    h.note(`agent fixes update: ${JSON.stringify({ messages: adapter.messages.map((message) => message.method ?? message.id), tools: [first.tools?.length, next.tools?.length] })}`)
    if (!next.tools?.some((entry) => entry.name === 'widget_list')) return `the tools do not list again: ${JSON.stringify(next).slice(0, 300)}`
    return noticeRule(adapter.messages, 3)
  } finally {
    await adapter.stop()
  }
}

/** True while macOS has the main display asleep. */
export async function displayAsleep(h) {
  const { status, stdout, stderr } = await h.capture('osascript', ['-l', 'JavaScript', '-e', "ObjC.import('CoreGraphics'); Number($.CGDisplayIsAsleep($.CGMainDisplayID()))"])
  if (status !== 0) throw new Error(`the check could not read the state of the display: ${stderr}`)
  return stdout.trim() !== '0'
}

/** Wake the display. It uses no deadline of the run: the display must come back also after a failure. */
async function wakeDisplay(h) {
  let awake = false
  for (let attempt = 0; attempt < 5 && !awake; attempt += 1) {
    await h.capture('caffeinate', ['-u', '-t', '2'])
    awake = !await displayAsleep(h)
  }
  h.note(`agent fixes display awake again: ${String(awake)}`)
}

/** Display asleep: widget_screenshot of sample gives its page. */
async function checkDisplay(h) {
  const ready = await waitWidgets(h, ['sample'], true)
  if (!ready.ok) return `the window of sample does not show after the restart: ${JSON.stringify(ready.value)}`
  const call = await h.mcpClient(h.deadline)
  // The watch only names the way in the note, so the step goes on without it.
  await h.withWidgetWindows(h.deadline, WATCH_CAPTURE).catch((error) => { h.note(`agent fixes display: no capture watch: ${error.message}`) })
  let answer
  let state
  try {
    const slept = await h.capture('pmset', ['displaysleepnow'])
    const asleep = await h.pollUntil(() => displayAsleep(h), (value) => value === true, soon(h, 20_000), 500)
    if (!asleep.ok) return `the display did not go to sleep: ${JSON.stringify({ slept, asleep: asleep.value })}`
    await delay(3000)
    state = { before: await displayAsleep(h) }
    answer = await call('tools/call', { name: 'widget_screenshot', arguments: { slug: 'sample' } })
    state.after = await displayAsleep(h)
  } finally {
    await wakeDisplay(h)
  }
  const seen = await h.withWidgetWindows(h.deadline, READ_CAPTURE)
  const data = answer.content?.find((item) => item?.type === 'image')?.data
  h.note(`agent fixes display: ${JSON.stringify({ asleep: state, way: captureWay(seen), seen, image: data !== undefined })}`)
  if (!state.before || !state.after) return `the display woke up during the call, so the step proves nothing. Do not touch the Mac, and run the check again: ${JSON.stringify(state)}`
  if (answer.isError === true || data === undefined) return `widget_screenshot gave no image with the display asleep: ${JSON.stringify({ error: answer.structuredContent ?? answer.content, seen })}`
  const image = await decodePng(data)
  if (image.format !== 'png' || oneColor(image)) return `the image with the display asleep is not a PNG with more than one colour: ${JSON.stringify({ format: image.format, width: image.width, height: image.height, seen })}`
  return undefined
}

/**
 * The check of DSH_SMOKE_AGENT_FIXES. Gives a failure text, or undefined when each step passes.
 * @param h - the helpers of tools/smoke-desktop.mjs, and `display`: true runs the step with the display asleep.
 */
export async function checkAgentFixes(h) {
  if (process.platform !== 'darwin') return 'agent fixes: the check needs macOS'
  const steps = [['covered window', checkCovered], ['app update', checkUpdate], ...(h.display ? [['display asleep', checkDisplay]] : [])]
  for (const [name, step] of steps) {
    const failed = await step(h)
    if (failed !== undefined) return `agent fixes: ${name}: ${failed}`
    h.note(`agent fixes: ${name}: pass`)
  }
  return undefined
}
