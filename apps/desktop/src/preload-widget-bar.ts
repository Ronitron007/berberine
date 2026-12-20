/**
 * The preload of the header of a widget window (`window_manager.bar`, `window_manager.header`) and of the dock
 * (`dock.window`). The header page has no script: this preload wires the drag area, the window button, the lock mark,
 * the all-desktops mark, the more button, and the items of the more menu from the isolated world, and sends each command
 * on the bar channel. It exposes nothing to the main world of the header. In the dock page only, it gives the bridge of
 * the dock channel (`berberine-dock-preload.ts`). In the switcher page only, it gives the bridge of the switcher channel
 * (`berberine-switcher-preload.ts`).
 */
import { ipcRenderer } from 'electron'
import { exposeDock, isDockPage } from './berberine-dock-preload.ts'
import { exposeSwitcher, isSwitcherPage } from './berberine-switcher-preload.ts'
import { parseBarMessage, WIDGET_BAR_IPC, type WidgetBarCommand, type WidgetBarMessage } from './berberine-window-bar-protocol.ts'

let state: WidgetBarMessage | undefined

const send = (command: WidgetBarCommand): void => { ipcRenderer.send(WIDGET_BAR_IPC.command, command) }
const control = (name: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-bar="${name}"]`)
/** True for a press on a control of the header, not on its drag area. */
const onControl = (target: EventTarget | null): boolean => target instanceof Element && target.closest('button') !== null

/**
 * The marks of the header (`window_manager.header`). Each shows one state, also at rest, and its click turns that state
 * off: the lock mark shows while the window is locked and sends `unlock`, and the all-desktops mark shows while the
 * layer is `top` and sends `layer`. The header never turns a state on.
 */
const MARKS = [
  { name: 'lock-mark', command: 'unlock', on: (message: WidgetBarMessage): boolean => message.locked },
  { name: 'layer-mark', command: 'layer', on: (message: WidgetBarMessage): boolean => message.layer === 'top' },
] as const

/** The tooltip of each mark, from the header page. */
const markTips = new Map<string, string | null>()

/**
 * A mark keeps its place after a click until the mouse leaves the header (`data-ghost`). Then it takes no space again
 * while its state is off. `data-ghost` is `clicked` from the click until the state of Electron main has the state off,
 * and `off` after that.
 */
function clearGhost(): void {
  for (const { name } of MARKS) delete control(name)?.dataset.ghost
  apply()
}

/** Show one mark for its state: `on` is true while its state is on. */
function applyMark(name: string, on: boolean): void {
  const mark = control(name)
  if (mark === null) return
  if (mark.dataset.ghost !== undefined) {
    if (!on) mark.dataset.ghost = 'off'
    // The state came back on after the click turned it off, as by an agent: the mark shows and takes clicks at once.
    else if (mark.dataset.ghost === 'off') delete mark.dataset.ghost
  }
  // The mark that keeps its place with no ink has no tooltip.
  const tip = markTips.get(name) ?? null
  if (mark.dataset.ghost !== undefined && !on) mark.removeAttribute('title')
  else if (tip !== null) mark.setAttribute('title', tip)
}

/** Show the title, the layer, the lock, the open menu, the hover, and the focus of the window on the header. */
function apply(): void {
  const bar = document.querySelector<HTMLElement>('[data-berberine-bar]')
  if (bar === null || state === undefined) return
  bar.dataset.watching = String(state.watching)
  const presence = control('presence')
  if (presence !== null) {
    presence.dataset.tip = state.watcherTip
    presence.setAttribute('aria-label', state.watcherTip)
  }
  const harness = control('harness')
  if (harness !== null && harness.textContent !== state.watcherLabel) harness.textContent = state.watcherLabel
  bar.dataset.layer = state.layer
  bar.dataset.locked = String(state.locked)
  bar.dataset.menu = String(state.menu)
  bar.dataset.hover = String(state.hover)
  bar.dataset.focused = String(state.focused)
  const title = control('title')
  if (title !== null && title.textContent !== state.title) title.textContent = state.title
  control('more')?.setAttribute('aria-expanded', String(state.menu))
  control('layer')?.setAttribute('aria-checked', String(state.layer === 'top'))
  for (const mark of MARKS) applyMark(mark.name, mark.on(state))
}

ipcRenderer.on(WIDGET_BAR_IPC.state, (_event, value: unknown) => {
  const next = parseBarMessage(value)
  if (next === undefined) return
  // The mouse left the window: a mark that kept its place after a click takes no space again.
  const left = state?.hover === true && !next.hover
  state = next
  if (left) clearGhost()
  else apply()
})

/**
 * Wire the header: a press on the drag area and its release frame one drag, which Electron main follows past a small
 * slop. A double click on the drag area asks Electron main to minimise the window, which it does only when the two
 * presses did not move the window. A right click or a Control-click anywhere on the header opens the menu.
 */
function wireHeader(header: HTMLElement): void {
  header.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.ctrlKey || onControl(event.target)) return
    // The capture keeps the release in the header when the mouse leaves it during the drag.
    try { header.setPointerCapture(event.pointerId) } catch { /* a pointer that is not active has no capture */ }
    send('drag-start')
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) header.addEventListener(type, () => { send('drag-end') })
  header.addEventListener('dblclick', (event) => {
    if (!onControl(event.target)) send('header-double-click')
  })
  header.addEventListener('contextmenu', (event) => {
    event.preventDefault()
    send('more')
  })
  header.addEventListener('pointerleave', clearGhost)
}

/**
 * Wire the marks. A mark shows only while its state is on, so its click turns the state off: the lock mark unlocks the
 * window, and the all-desktops mark turns Show on All Desktops off. After the click, the mark keeps its place with no
 * ink until the mouse leaves the header: a second click on it, as in a double click, does nothing and does not reach the
 * drag area. When the state comes back on before the mouse leaves, the mark takes clicks again at once.
 */
function wireMarks(): void {
  for (const { name, command } of MARKS) {
    const mark = control(name)
    if (mark === null) continue
    markTips.set(name, mark.getAttribute('title'))
    mark.addEventListener('click', () => {
      if (mark.dataset.ghost !== undefined) return
      mark.dataset.ghost = 'clicked'
      send(command)
      apply()
    })
  }
}

if (isDockPage(location.href)) exposeDock()
if (isSwitcherPage(location.href)) exposeSwitcher()

window.addEventListener('DOMContentLoaded', () => {
  const header = control('header')
  if (header !== null) wireHeader(header)
  control('window-button')?.addEventListener('click', () => { send('minimise') })
  wireMarks()
  control('more')?.addEventListener('click', () => { send('more') })
  for (const name of ['layer', 'reset', 'minimise'] as const) control(name)?.addEventListener('click', () => { send(name) })
  // A press in the view outside the header and the menu closes the menu.
  document.addEventListener('pointerdown', (event) => {
    if (state?.menu === true && !(event.target instanceof Element && event.target.closest('[data-bar=header], [data-bar=menu]') !== null)) send('dismiss')
  })
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state?.menu === true) send('dismiss')
  })
  apply()
})
