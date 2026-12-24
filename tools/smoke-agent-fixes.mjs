import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { focusWatch } from './smoke-desktop-keys.mjs'
import { berberinePids, frontRule, macWindows, startHolder, stopHolder } from './smoke-desktop-keys-front.mjs'
import { installWidget } from './smoke-dock-window.mjs'

const SECOND = 'fixes-second'
const NOTICE = 'notifications/tools/list_changed'

const WINDOWS_READ = `function () {
  const widgets = {}
  for (const [slug, entry] of this.windows) {
    if (entry.window.isDestroyed()) continue
    widgets[slug] = { windowId: Number(entry.window.getMediaSourceId().split(':')[1]), bounds: entry.window.getBounds(),
      visible: entry.window.isVisible(), loaded: entry.loaded === true, onTop: entry.window.isAlwaysOnTop() }
  }
  return { pid: process.pid, widgets }
}`

export function holds(outer, inner) {
  return outer.x <= inner.x && outer.y <= inner.y
    && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height
}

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

export function noticeRule(messages, id) {
  const notices = messages.flatMap((message, at) => (message.method === NOTICE ? [at] : []))
  const answerAt = (want) => messages.findIndex((message) => message.id === want)
  if (notices.length === 1 && answerAt(id - 1) !== -1 && answerAt(id - 1) < notices[0] && notices[0] < answerAt(id)) return undefined
  return `want one ${NOTICE} between the answers ${String(id - 1)} and ${String(id)}, got ${JSON.stringify(messages.map((message) => message.method ?? message.id))}`
}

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

function waitWidgets(h, slugs) {
  return h.pollUntil(() => h.withWidgetWindows(h.deadline, WINDOWS_READ),
    ({ widgets }) => slugs.every((slug) => widgets[slug]?.visible === true && widgets[slug].loaded && !widgets[slug].onTop), soon(h, 60_000), 200)
}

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

export async function checkAgentFixes(h) {
  if (process.platform !== 'darwin') return 'agent fixes: the check needs macOS'
  for (const [name, step] of [['covered window', checkCovered], ['app update', checkUpdate]]) {
    const failed = await step(h)
    if (failed !== undefined) return `agent fixes: ${name}: ${failed}`
    h.note(`agent fixes: ${name}: pass`)
  }
  return undefined
}
