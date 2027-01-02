import { setTimeout as delay } from 'node:timers/promises'
import { macWindows, startHolder, stopHolder } from './smoke-desktop-keys-front.mjs'
import { installWidget } from './smoke-dock-window.mjs'

const SECOND = 'on-top-second'

const WINDOWS_READ = `function () {
  const numberOf = (window) => window === undefined || window.isDestroyed() ? null : Number(window.getMediaSourceId().split(':')[1])
  const dock = this.dock.window
  const pinned = this.windows.get('sample')?.window
  return { dock: numberOf(dock), dockBounds: dock?.getBounds() ?? null, dockShown: dock?.isVisible() === true, reveal: this.dock.reveal.kind,
    pinned: numberOf(pinned), pinnedTop: pinned?.isAlwaysOnTop() === true }
}`

const PANEL_READ = `function () {
  const panel = this.panel
  return { id: Number(panel.getMediaSourceId().split(':')[1]), bounds: panel.getBounds(), shown: panel.isVisible() }
}`

export function orderRule(places, names) {
  for (const [at, place] of places.entries()) if (!(place >= 0)) return `${names[at]} is not on the screen`
  for (let at = 1; at < places.length; at += 1) if (places[at - 1] > places[at]) return `${names[at]} covers ${names[at - 1]}`
  return undefined
}

const soon = (h, ms) => Math.min(h.deadline, Date.now() + ms)

const raisePinned = (bounds) => `function () {
  const { window } = this.windows.get('sample')
  window.setPosition(${String(Math.round(bounds.x + 10))}, ${String(Math.round(bounds.y + 10))})
  window.showInactive()
  window.moveTop()
  return true
}`

async function checkOrder(h, step, windows) {
  await delay(700)
  const { places, known } = await macWindows(windows.map(({ id }) => id))
  const failed = orderRule(places, windows.map(({ name }) => name))
  h.note(`on top ${step}: ${JSON.stringify(windows.map(({ name, id }, at) => ({ name, place: places[at], layer: known.find(({ number }) => number === id)?.layer })))}`)
  return failed === undefined ? undefined : `on top: ${step}: ${failed}`
}

async function dockSteps(h, state) {
  const shown = await h.pollUntil(() => h.withWidgetWindows(h.deadline, WINDOWS_READ), (value) => value.dockShown && value.pinned !== null && value.pinnedTop, soon(h, 15_000), 200)
  if (!shown.ok) return { failed: `on top: no dock and pinned widget: ${JSON.stringify(shown.value)}` }
  const { dock, dockBounds, pinned } = shown.value
  const big = { x: dockBounds.x - 1000, y: dockBounds.y - 200, width: 1040, height: dockBounds.height + 400 }
  state.other = await startHolder(h.root, h.deadline, big)
  if (state.other.ready.ready !== true) return { failed: `on top: the other app did not start: ${JSON.stringify(state.other.ready)}` }
  const other = { name: 'the window of the other app', id: state.other.ready.windowId }
  const dockWindow = { name: 'the dock', id: dock }
  const pinnedWindow = { name: 'the pinned widget', id: pinned }
  let failed = await checkOrder(h, 'the dock in view, over the other app', [dockWindow, other])
  if (failed !== undefined) return { failed }
  await h.withWidgetWindows(h.deadline, raisePinned(dockBounds))
  failed = await checkOrder(h, 'the dock in view, after a pinned widget was raised', [dockWindow, pinnedWindow, other])
  if (failed !== undefined) return { failed }
  await h.withWidgetWindows(h.deadline, 'function () { this.dock.cursor = () => ({ x: -100000, y: -100000 }); this.dock.setHides(true); return true }')
  const away = await h.pollUntil(() => h.withWidgetWindows(h.deadline, WINDOWS_READ), (value) => !value.dockShown, soon(h, 5000), 100)
  if (!away.ok) return { failed: `on top: the dock does not hide: ${JSON.stringify(away.value)}` }
  await h.withWidgetWindows(h.deadline, 'function () { const { x, y, width, height } = this.dock.window.getBounds(); this.dock.cursor = () => ({ x: x + width + 7, y: y + Math.round(height / 2) }); return true }')
  const back = await h.pollUntil(() => h.withWidgetWindows(h.deadline, WINDOWS_READ), (value) => value.dockShown && value.reveal === 'open', soon(h, 5000), 100)
  if (!back.ok) return { failed: `on top: the pointer at the edge does not open the dock: ${JSON.stringify(back.value)}` }
  failed = await checkOrder(h, 'the hidden dock, opened from the edge', [dockWindow, pinnedWindow, other])
  return { failed, under: [dockWindow, pinnedWindow, other] }
}

async function panelSteps(h, under) {
  for (const time of ['first', 'second']) {
    await h.withMenuBar(h.deadline, 'function () { this.open(); return true }')
    const panel = await h.pollUntil(() => h.withMenuBar(h.deadline, PANEL_READ), ({ shown }) => shown, soon(h, 5000), 100)
    if (!panel.ok) return `on top: the panel does not open: ${JSON.stringify(panel.value)}`
    await h.withWidgetWindows(h.deadline, raisePinned(panel.value.bounds))
    const failed = await checkOrder(h, `the panel, ${time} open, after a pinned widget was raised`, [{ name: 'the panel', id: panel.value.id }, ...under])
    if (failed !== undefined) return failed
    await h.withMenuBar(h.deadline, 'function () { this.menubar.hideWindow(); return true }')
  }
  return undefined
}

export async function checkOnTop(h) {
  if (process.platform !== 'darwin') return 'on top: the check needs macOS'
  const state = { other: undefined }
  const second = await installWidget(h, SECOND, 'On Top Second')
  if (second.failed !== undefined) return `on top: ${second.failed}`
  try {
    const tool = await h.mcpTool(h.deadline)
    for (const args of [{ slug: SECOND, minimised: true }, { slug: 'sample', minimised: false, layer: 'top' }]) {
      const set = await tool('window_set', args)
      if (set.isError) return `on top: window_set of ${args.slug} failed: ${JSON.stringify(set.body)}`
    }
    const dock = await dockSteps(h, state)
    return dock.failed ?? await panelSteps(h, dock.under)
  } finally {
    await stopHolder(state.other)
    await h.withWidgetWindows(h.deadline, 'function () { this.dock.cursor = () => this.bars.cursorPoint(); this.dock.setHides(false); return true }')
      .catch((error) => { h.note(`on top: the dock was not put back: ${error.message}`) })
    await second.remove().catch((error) => { h.note(`on top: the second widget stays: ${error.message}`) })
  }
}
