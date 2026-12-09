/**
 * The preload of the header of a widget window and of the chip of a minimised window (`window_manager.bar`,
 * `window_manager.header`, `window_manager.pill`). The header page and the chip page have no script: this preload
 * wires the drag area, the window button, the marks, the more button, the items of the more menu, and the chip from the
 * isolated world, and sends each command on the bar channel. It exposes nothing to the main world.
 */
import { ipcRenderer } from 'electron'
import {
  parseBarMessage, parseChipMessage, WIDGET_BAR_IPC, type WidgetBarCommand, type WidgetBarMessage, type WidgetChipCommand,
} from './berberine-window-bar-protocol.ts'

let state: WidgetBarMessage | undefined

const send = (command: WidgetBarCommand | WidgetChipCommand): void => { ipcRenderer.send(WIDGET_BAR_IPC.command, command) }
const control = (name: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-bar="${name}"]`)
/** True for a press on a control of the header, not on its drag area. */
const onControl = (target: EventTarget | null): boolean => target instanceof Element && target.closest('button') !== null

/** The two marks, with the command that turns their setting off, and their tooltip from the header page. */
const MARKS = [
  { name: 'layer-mark', command: 'layer', on: (value: WidgetBarMessage) => value.layer === 'top' },
  { name: 'lock-mark', command: 'lock', on: (value: WidgetBarMessage) => value.locked },
] as const
const tips = new Map<string, string>()

/**
 * The marks keep their place after a click until the mouse leaves the header (`data-ghost`). Then the marks that are off
 * take no space again. `data-ghost` is `clicked` from the click until the state of Electron main has the setting off,
 * and `off` after that.
 */
function clearGhosts(): void {
  for (const { name } of MARKS) delete control(name)?.dataset.ghost
  apply()
}

/** Show the title, the layer, the lock, the open menu, the hover, and the focus of the window on the header. */
function apply(): void {
  const bar = document.querySelector<HTMLElement>('[data-berberine-bar]')
  if (bar === null || state === undefined) return
  bar.dataset.layer = state.layer
  bar.dataset.locked = String(state.locked)
  bar.dataset.menu = String(state.menu)
  bar.dataset.hover = String(state.hover)
  bar.dataset.focused = String(state.focused)
  const title = control('title')
  if (title !== null && title.textContent !== state.title) title.textContent = state.title
  control('more')?.setAttribute('aria-expanded', String(state.menu))
  control('layer')?.setAttribute('aria-checked', String(state.layer === 'top'))
  control('lock')?.setAttribute('aria-checked', String(state.locked))
  for (const { name, on } of MARKS) {
    const mark = control(name)
    if (mark === null) continue
    if (mark.dataset.ghost !== undefined) {
      if (!on(state)) mark.dataset.ghost = 'off'
      // The setting came on again after the click turned it off, as by an agent: the mark shows and takes clicks at once.
      else if (mark.dataset.ghost === 'off') delete mark.dataset.ghost
    }
    // A mark that keeps its place with no ink has no tooltip.
    const tip = tips.get(name)
    if (mark.dataset.ghost !== undefined && !on(state)) mark.removeAttribute('title')
    else if (tip !== undefined) mark.setAttribute('title', tip)
  }
}

ipcRenderer.on(WIDGET_BAR_IPC.state, (_event, value: unknown) => {
  const next = parseBarMessage(value)
  if (next === undefined) return
  // The mouse left the window: the marks that kept their place after a click take no space again.
  const left = state?.hover === true && !next.hover
  state = next
  if (left) clearGhosts()
  else apply()
})

/** Show the title and the value of the chip. An empty value hides its part (`:empty` in the sheet of the chip). */
ipcRenderer.on(WIDGET_BAR_IPC.chip, (_event, value: unknown) => {
  const text = parseChipMessage(value)
  if (text === undefined) return
  const title = control('chip-title')
  const shown = control('chip-value')
  if (title !== null) title.textContent = text.title
  if (shown !== null) shown.textContent = text.value
})

/**
 * Wire the chip page: a press on the chip and its release frame one press. Electron main moves the chip while the press
 * lasts, and a press with no move opens the window again.
 */
function wireChip(chip: HTMLElement): void {
  chip.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    try { chip.setPointerCapture(event.pointerId) } catch { /* a pointer that is not active has no capture */ }
    send('chip-press')
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) chip.addEventListener(type, () => { send('chip-release') })
}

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
  header.addEventListener('pointerleave', clearGhosts)
}

/**
 * Wire the marks. A mark shows only while its setting is on, so its click turns the setting off. After the click, the
 * mark keeps its place with no ink until the mouse leaves the header: no other mark moves under the mouse, and a second
 * click on it, as in a double click, does nothing. When the setting comes on again before the mouse leaves, the mark
 * takes clicks again at once.
 */
function wireMarks(): void {
  for (const { name, command } of MARKS) {
    const mark = control(name)
    if (mark === null) continue
    const tip = mark.getAttribute('title')
    if (tip !== null) tips.set(name, tip)
    mark.addEventListener('click', () => {
      if (mark.dataset.ghost !== undefined) return
      mark.dataset.ghost = 'clicked'
      send(command)
      apply()
    })
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const chip = control('chip')
  if (chip !== null) {
    wireChip(chip)
    return
  }
  const header = control('header')
  if (header !== null) wireHeader(header)
  // Each click of the window button goes to Electron main, which holds the click wait (`windowButtonStep`).
  control('window-button')?.addEventListener('click', () => { send('window-button') })
  wireMarks()
  control('more')?.addEventListener('click', () => { send('more') })
  for (const name of ['lock', 'layer', 'reset', 'minimise', 'close'] as const) control(name)?.addEventListener('click', () => { send(name) })
  // A press in the view outside the header and the menu closes the menu.
  document.addEventListener('pointerdown', (event) => {
    if (state?.menu === true && !(event.target instanceof Element && event.target.closest('[data-bar=header], [data-bar=menu]') !== null)) send('dismiss')
  })
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state?.menu === true) send('dismiss')
  })
  apply()
})
