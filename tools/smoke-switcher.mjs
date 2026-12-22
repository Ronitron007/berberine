/**
 * The window check of the unit `sw.panel` (spec `switcher`). tools/smoke-desktop.mjs runs it with DSH_SMOKE_SWITCHER=1
 * and gives it its helpers in `h`. A check can not press a global key, so it calls the handler of the next key in
 * Electron main (`DesktopShortcuts.trigger`), and it sends the keys of the switcher page with
 * `webContents.sendInputEvent`. The spikes of `dock_spaces.results` checked the real keys.
 * - At the start, the next key and the back key are registered, and the switcher window waits hidden with its page loaded.
 * - Two widgets: sample and smoke-tile-7. The check puts smoke-tile-7 and then sample in the order of the focus, because
 *   another app can take a real focus at any time. A press opens the switcher with sample first and the selection on
 *   smoke-tile-7, and the page shows that selection. The global keys stop while the switcher has the keys. A release (the
 *   key-up of Alt and then of Control) picks smoke-tile-7: the switcher hides, smoke-tile-7 has the focus, and the global
 *   keys work again.
 * - A second press and release go back to sample. Both windows had a real focus now, so the hide of the switcher gives the
 *   focus to smoke-tile-7 before sample takes it. After that, no widget window takes the focus again, and sample has it.
 * - sample goes into the dock. A press lists sample with the dock mark, and the selection is on it. → with ⌃⌥ moves the
 *   selection one time, and ← with ⌃⌥ moves it back. Tab moves nothing. A release picks sample: its record has minimised false, and its
 *   window shows.
 * - Escape changes nothing: no record changes, no choice waits, and the focus goes back to the widget that had it.
 * - With a second app in front (tools/fixtures/shortcut-holder.mjs), a press opens the switcher, and the front app does
 *   not change. Escape closes it, and the second app is still in front.
 * - With the second app in full screen, sample on all desktops, and smoke-tile-7 on its one desktop, a pick of
 *   smoke-tile-7 goes to that desktop. smoke-tile-7 has the focus, and sample does not take it (widget.restore_desktop).
 * - It saves switcher.png of the open switcher in $TMPDIR/berberine-switcher/.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { berberinePids, macWindows, startHolder, stopHolder } from './smoke-desktop-keys-front.mjs'

const TILE_N = 7
const TILE = `smoke-tile-${String(TILE_N)}`
const NEXT = 'Control+Alt+Right'
const BACK = 'Control+Alt+Left'

/** The state of the switcher and of the two test windows in Electron main, read in DesktopWidgetWindows. */
const READ = `function () {
  const switcher = this.switcher
  const panel = switcher.window
  const current = switcher.current
  const win = (slug) => {
    const entry = this.windows.get(slug)
    return entry === undefined || entry.window.isDestroyed() ? null : {
      visible: entry.window.isVisible(), focused: entry.window.isFocused(),
      minimised: this.data.get(slug)?.minimised === true, host: this.host.get(slug)?.minimised ?? null,
    }
  }
  return {
    open: current !== undefined, session: current?.session ?? null, selected: current?.selected ?? null,
    items: current?.items.map((item) => item.slug + (item.docked ? ':docked' : '')) ?? null, before: current?.before ?? null,
    panel: panel === undefined || panel.isDestroyed() ? null : {
      visible: panel.isVisible(), focused: panel.isFocused(), loaded: switcher.loaded, url: panel.webContents.getURL(),
    },
    focused: [...this.windows].find(([, entry]) => !entry.window.isDestroyed() && entry.window.isFocused())?.[0] ?? null,
    pending: [...this.pending.keys()],
    pid: process.pid,
    sample: win('sample'), tile: win(${JSON.stringify(TILE)}),
  }
}`

/** The selection that the switcher page shows, and the dock marks of its items. */
const PAGE_READ = `async function () {
  const panel = this.switcher.window
  if (panel === undefined || panel.isDestroyed()) return null
  return await panel.webContents.executeJavaScript(\`(() => ({
    selected: document.querySelector('[data-brns=item][data-selected=true]')?.dataset.slug ?? null,
    docked: [...document.querySelectorAll('[data-brns=item][data-docked=true]')].map((node) => node.dataset.slug),
    caption: document.querySelector('[data-brns=caption]')?.textContent ?? '',
  }))()\`)
}`

/** Send the key events `events` into the switcher page. */
const keys = (events) => `function () {
  const panel = this.switcher.window
  if (panel === undefined || panel.isDestroyed()) return false
  for (const event of ${JSON.stringify(events)}) panel.webContents.sendInputEvent(event)
  return true
}`

/** The release of the next key: the key-up of Alt while Control is held, then the key-up of Control. */
const RELEASE = [{ type: 'keyUp', keyCode: 'Alt', modifiers: ['control'] }, { type: 'keyUp', keyCode: 'Control', modifiers: [] }]
const PRESS = (keyCode) => ['keyDown', 'keyUp'].map((type) => ({ type, keyCode, modifiers: ['control', 'alt'] }))
const ESCAPE = [{ type: 'keyDown', keyCode: 'Escape', modifiers: [] }, { type: 'keyUp', keyCode: 'Escape', modifiers: [] }]

/** The helpers of one run, bound to its deadline. */
function switcherRun(h) {
  const { deadline } = h
  const soon = (ms = 15_000) => Math.min(deadline, Date.now() + ms)
  const shortcuts = (declaration) => h.withMainInstance('DesktopShortcuts', 'answer', deadline, declaration)
  const windows = (declaration) => h.withWidgetWindows(deadline, declaration)
  return {
    h, deadline, soon, shortcuts, windows,
    read: () => windows(READ),
    page: () => windows(PAGE_READ),
    until: (accept, ms) => h.pollUntil(() => windows(READ), accept, soon(ms), 100),
    pageUntil: (accept, ms) => h.pollUntil(() => windows(PAGE_READ), accept, soon(ms), 100),
    press: () => shortcuts("function () { this.trigger('next'); return true }"),
    keys: (events) => windows(keys(events)),
    suspended: () => shortcuts('function () { return this.shortcut.isSuspended() }'),
    // The order of the last focus (switcher.list): the last slug is the latest. An event of a window with no focus does
    // not count, so the check writes the order.
    focusOrder: (slugs) => windows(`function () {
      for (const slug of ${JSON.stringify(slugs)}) this.switcher.order.focused(slug)
      return true
    }`),
  }
}

/** The keys register at the start, and the switcher window waits hidden with its page loaded. */
async function checkStart(s) {
  const start = await s.shortcuts(`function () {
    return { next: this.shortcut.isRegistered(${JSON.stringify(NEXT)}), back: this.shortcut.isRegistered(${JSON.stringify(BACK)}), suspended: this.shortcut.isSuspended() }
  }`)
  s.h.note(`switcher keys=${JSON.stringify(start)}`)
  if (start?.next !== true || start.back !== true || start.suspended !== false) return `switcher: the next key and the back key are not registered at the start: ${JSON.stringify(start)}`
  const ready = await s.until((r) => r.panel?.loaded === true, 30_000)
  s.h.note(`switcher start=${JSON.stringify(ready.value)}`)
  if (!ready.ok || ready.value.panel.visible !== false || ready.value.open !== false || !ready.value.panel.url.endsWith('/widget/switcher.html')) {
    return `switcher: the switcher window does not wait hidden with its page loaded: ${JSON.stringify(ready.value)}`
  }
  return undefined
}

/** Open the switcher with one press. Gives the read of the open switcher, or a failure text. */
async function open(s, what, accept) {
  await s.press()
  const opened = await s.until((r) => r.open && r.panel?.visible === true && accept(r), 5000)
  s.h.note(`switcher ${what} open=${JSON.stringify(opened.value)}`)
  if (!opened.ok) return { failed: `switcher: ${what}: the press did not open the switcher with the expected list and selection: ${JSON.stringify(opened.value)}` }
  return { read: opened.value }
}

/** Save switcher.png of the open switcher. */
async function shoot(s) {
  const data = await s.windows('async function () { return (await this.switcher.window.webContents.capturePage()).toPNG().toString("base64") }')
  const folder = join(process.env.TMPDIR ?? tmpdir(), 'berberine-switcher')
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'switcher.png'), Buffer.from(String(data), 'base64'))
  s.h.note(`switcher screenshot=${join(folder, 'switcher.png')}`)
}

/** Two widgets: a press and a release pick the widget of the focus before. */
async function checkToggle(s, state) {
  const bundle = await s.h.writeTileBundle(TILE_N)
  const installed = await s.h.installBundle(bundle.folder, s.deadline)
  if (installed?.application !== 'applied') return `switcher: the bundle ${bundle.name} did not apply: ${JSON.stringify(installed)}`
  state.installed.push(bundle.name)
  const shown = await s.until((r) => r.sample?.visible === true && r.tile?.visible === true, 30_000)
  if (!shown.ok) return `switcher: the windows of sample and ${TILE} do not show: ${JSON.stringify(shown.value)}`
  await s.focusOrder([TILE, 'sample'])
  const opened = await open(s, 'toggle', (r) => r.selected === 1)
  if (opened.failed !== undefined) return opened.failed
  if (JSON.stringify(opened.read.items) !== JSON.stringify(['sample', TILE])) return `switcher: the list does not follow the last focus: ${JSON.stringify(opened.read.items)}`
  if (opened.read.panel.focused !== true) return `switcher: the switcher did not get the keys: ${JSON.stringify(opened.read.panel)}`
  const page = await s.pageUntil((p) => p?.selected === TILE, 5000)
  s.h.note(`switcher toggle page=${JSON.stringify(page.value)}`)
  if (!page.ok) return `switcher: the page does not show the selection on ${TILE}: ${JSON.stringify(page.value)}`
  if (await s.suspended() !== true) return 'switcher: the global keys did not stop while the switcher has the keys'
  await shoot(s)
  await s.keys(RELEASE)
  const picked = await s.until((r) => !r.open && r.panel?.visible === false && r.focused === TILE, 5000)
  s.h.note(`switcher toggle pick=${JSON.stringify(picked.value)}`)
  if (!picked.ok) return `switcher: the release did not pick ${TILE}: ${JSON.stringify(picked.value)}`
  if (await s.suspended() !== false) return 'switcher: the global keys did not start again after the pick'
  return undefined
}

/** A pick between two windows that each had the focus: each window takes the focus one time, not again and again. */
async function checkSteady(s) {
  const opened = await open(s, 'steady', (r) => r.selected === 1 && r.before === TILE)
  if (opened.failed !== undefined) return opened.failed
  await s.windows(`function () {
    const taken = {}
    globalThis.__switcherFocus = taken
    for (const [slug, { window }] of this.windows) window.on('focus', () => { taken[slug] = (taken[slug] ?? 0) + 1 })
    return true
  }`)
  await s.keys(RELEASE)
  await delay(1500)
  const taken = await s.windows('function () { return globalThis.__switcherFocus }')
  s.h.note(`switcher steady focus events=${JSON.stringify(taken)}`)
  if (!(taken?.sample >= 1)) return `switcher: the second release did not give the focus to sample: ${JSON.stringify(taken)}`
  if (Object.values(taken).some((count) => count > 2)) return `switcher: after a pick, the widget windows take the focus from each other: ${JSON.stringify(taken)}`
  const end = await s.read()
  if (end.focused !== 'sample') return `switcher: after the second pick, sample does not have the focus: ${JSON.stringify(end)}`
  return undefined
}

/** A pick of a minimised sample takes it out of the dock: its record has minimised false. */
async function checkDock(s) {
  await s.windows("function () { this.minimiseChosen('sample', true); return true }")
  const docked = await s.until((r) => r.sample?.host === true && r.sample.visible === false, 10_000)
  if (!docked.ok) return `switcher: sample did not go into the dock: ${JSON.stringify(docked.value)}`
  await s.focusOrder([TILE])
  const opened = await open(s, 'dock', (r) => r.selected === 1)
  if (opened.failed !== undefined) return opened.failed
  if (JSON.stringify(opened.read.items) !== JSON.stringify([TILE, 'sample:docked'])) return `switcher: the list does not mark sample in the dock: ${JSON.stringify(opened.read.items)}`
  const page = await s.pageUntil((p) => p?.selected === 'sample' && p.docked.includes('sample'), 5000)
  if (!page.ok) return `switcher: the page does not show sample selected with the dock mark: ${JSON.stringify(page.value)}`
  // While the switcher has the keys, each press of an arrow key reaches the page one time (switcher.open).
  await s.keys(PRESS('Right'))
  const moved = await s.until((r) => r.selected === 0, 3000)
  await s.keys(PRESS('Left'))
  const back = await s.until((r) => r.selected === 1, 3000)
  s.h.note(`switcher right=${JSON.stringify(moved.value?.selected)} back=${JSON.stringify(back.value?.selected)}`)
  if (!moved.ok || !back.ok) return `switcher: → and ← in the page did not move the selection one time each: ${JSON.stringify({ moved: moved.value, back: back.value })}`
  await s.keys(PRESS('Tab'))
  await delay(300)
  const tab = await s.read()
  if (!tab.open || tab.selected !== 1) return `switcher: Tab moved the selection or closed the switcher: ${JSON.stringify(tab)}`
  await s.keys(RELEASE)
  const picked = await s.until((r) => !r.open && r.sample?.host === false && r.sample.minimised === false && r.sample.visible === true, 10_000)
  s.h.note(`switcher dock pick=${JSON.stringify(picked.value)}`)
  if (!picked.ok) return `switcher: the pick of the minimised sample did not clear minimised in its record: ${JSON.stringify(picked.value)}`
  return undefined
}

/** Escape changes nothing, and the focus goes back to the widget that had it. */
async function checkEscape(s) {
  const before = await s.read()
  const opened = await open(s, 'escape', () => true)
  if (opened.failed !== undefined) return opened.failed
  await s.keys(ESCAPE)
  const closed = await s.until((r) => !r.open && r.panel?.visible === false, 5000)
  if (!closed.ok) return `switcher: Escape did not close the switcher: ${JSON.stringify(closed.value)}`
  await delay(500)
  const after = await s.read()
  s.h.note(`switcher escape before=${JSON.stringify(before)} after=${JSON.stringify(after)}`)
  const same = (r) => JSON.stringify([r.sample, r.tile].map((w) => w === null ? null : { visible: w.visible, minimised: w.minimised, host: w.host }))
  if (same(before) !== same(after) || after.pending.length > 0) return `switcher: Escape changed a window or wrote a choice: ${JSON.stringify({ before, after })}`
  if (opened.read.before !== null && after.focused !== opened.read.before) return `switcher: after Escape the focus did not go back to ${opened.read.before}: ${JSON.stringify(after)}`
  return undefined
}

/** With another app in front, the front app does not change when the switcher opens. */
async function checkFront(s, state) {
  const read = await s.read()
  state.holder = await startHolder(s.h.root, s.deadline, { x: 40, y: 80, width: 240, height: 160 })
  const holder = state.holder.ready
  if (holder.ready !== true) return `switcher: the second app did not start: ${JSON.stringify(holder)}`
  await delay(1000)
  const pids = await berberinePids(read.pid)
  const before = await macWindows([])
  if (pids.includes(before.front)) return `switcher: berberine is still the front app before the press: ${JSON.stringify({ front: before.front, main: read.pid })}`
  const opened = await open(s, 'front', () => true)
  if (opened.failed !== undefined) return opened.failed
  await delay(300)
  const during = await macWindows([])
  const still = await s.read()
  s.h.note(`switcher front before=${String(before.front)} during=${String(during.front)} holder=${String(holder.pid)} panel=${JSON.stringify(still.panel)}`)
  if (during.front !== before.front) return `switcher: the front app changed from ${String(before.front)} to ${String(during.front)} when the switcher opened`
  if (still.panel?.focused !== true) return `switcher: with another app in front, the switcher did not get the keys: ${JSON.stringify(still.panel)}`
  await s.keys(ESCAPE)
  const closed = await s.until((r) => !r.open && r.panel?.visible === false, 5000)
  if (!closed.ok) return `switcher: Escape did not close the switcher over the second app: ${JSON.stringify(closed.value)}`
  const after = await macWindows([])
  if (pids.includes(after.front)) return `switcher: after Escape berberine is the front app: ${String(after.front)}`
  return undefined
}

/** From the full-screen Space of another app, a pick goes to the desktop of the picked widget, which has the focus. */
async function checkDesktop(s, state) {
  await stopHolder(state.holder)
  const layers = await s.windows(`function () {
    if (this.data.get(${JSON.stringify(TILE)})?.layer === 'top') this.toggleLayer(${JSON.stringify(TILE)})
    return { sample: this.data.get('sample')?.layer, tile: this.data.get(${JSON.stringify(TILE)})?.layer }
  }`)
  if (layers?.sample !== 'top' || layers.tile !== 'normal') return `switcher: desktop: sample is not on all desktops, or ${TILE} is not on one: ${JSON.stringify(layers)}`
  await delay(1000)
  const home = await macWindows([])
  if (home.spaceType !== 0) return `switcher: desktop: the check does not start on a desktop: ${JSON.stringify(home)}`
  await s.focusOrder([TILE, 'sample'])
  state.holder = await startHolder(s.h.root, s.deadline, { x: 40, y: 80, width: 240, height: 160, fullScreen: true })
  const holder = state.holder.ready
  if (holder.ready !== true) return `switcher: the second app did not start in full screen: ${JSON.stringify(holder)}`
  const away = await s.h.pollUntil(() => macWindows([]), (m) => m.spaceType === 4 && m.front === holder.pid, s.soon(), 200)
  if (!away.ok) return `switcher: desktop: the second app is not in front in its full-screen Space: ${JSON.stringify(away.value)}`
  const opened = await open(s, 'desktop', (r) => r.selected === 1 && r.items[1] === TILE)
  if (opened.failed !== undefined) return opened.failed
  await s.keys(RELEASE)
  const back = await s.h.pollUntil(() => macWindows([]), (m) => m.space === home.space, s.soon(5000), 200)
  // The animation of macOS can move the focus one more time.
  await delay(1000)
  const end = await s.read()
  s.h.note(`switcher desktop home=${String(home.space)} from=${String(away.value.space)} to=${String(back.value?.space)} focused=${String(end.focused)}`)
  if (!back.ok) return `switcher: the pick did not go to the desktop of ${TILE}: ${JSON.stringify({ home, back: back.value })}`
  if (end.focused !== TILE) return `switcher: after the pick on another desktop, ${TILE} does not have the focus: ${JSON.stringify(end)}`
  return undefined
}

/** Put back what the check changed: the switcher, the second app, sample out of the dock, and the test widget. */
async function cleanUp(s, state) {
  const log = (step) => (error) => { s.h.note(`switcher clean-up ${step} failed: ${error instanceof Error ? error.message : String(error)}`) }
  await s.windows('function () { this.switcher.close(); return true }').catch(log('switcher'))
  await stopHolder(state.holder)
  await s.windows("function () { if (this.data.get('sample')?.minimised === true) this.minimiseChosen('sample', false); return true }").catch(log('sample'))
  for (const name of state.installed) await s.h.removeBundle(name, s.deadline).catch(log(name))
}

/** The check of DSH_SMOKE_SWITCHER=1. Gives a failure text, or undefined when each step passes. */
export async function checkSwitcher(h) {
  const s = switcherRun(h)
  const state = { installed: [], holder: undefined }
  try {
    return await checkStart(s) ?? await checkToggle(s, state) ?? await checkSteady(s) ?? await checkDock(s) ?? await checkEscape(s) ?? await checkFront(s, state) ?? await checkDesktop(s, state)
  } finally {
    await cleanUp(s, state)
  }
}
