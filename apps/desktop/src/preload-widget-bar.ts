/**
 * The preload of the bar of a widget window and of the chip of a minimised window (`window_manager.bar`,
 * `window_manager.pill`, `window_manager.pill.buttons`). The bar page and the chip page have no script: this preload
 * wires the grip, the more button, the items of the more menu, the window buttons of the wide pill, and the chip from
 * the isolated world, and sends each command on the bar channel. It exposes nothing to the main world.
 */
import { ipcRenderer } from 'electron'
import {
  parseBarMessage, parseChipMessage, WIDGET_BAR_IPC, type WidgetBarCommand, type WidgetBarMessage, type WidgetChipCommand,
} from './berberine-window-bar-protocol.ts'

let state: WidgetBarMessage | undefined

const send = (command: WidgetBarCommand | WidgetChipCommand): void => { ipcRenderer.send(WIDGET_BAR_IPC.command, command) }
const control = (name: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-bar="${name}"]`)

/** Show the layer, the lock, and the open menu of the window on the bar. */
function apply(): void {
  const bar = document.querySelector<HTMLElement>('[data-berberine-bar]')
  if (bar === null || state === undefined) return
  bar.dataset.layer = state.layer
  bar.dataset.locked = String(state.locked)
  bar.dataset.menu = String(state.menu)
  bar.dataset.wide = String(state.wide)
  control('more')?.setAttribute('aria-expanded', String(state.menu))
  control('layer')?.setAttribute('aria-checked', String(state.layer === 'top'))
  control('lock')?.setAttribute('aria-checked', String(state.locked))
  control('grip')?.setAttribute('title', state.locked ? 'Locked' : 'Drag to move')
}

ipcRenderer.on(WIDGET_BAR_IPC.state, (_event, value: unknown) => {
  state = parseBarMessage(value) ?? state
  apply()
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

window.addEventListener('DOMContentLoaded', () => {
  const chip = control('chip')
  if (chip !== null) {
    wireChip(chip)
    return
  }
  control('more')?.addEventListener('click', () => { send('more') })
  for (const name of ['layer', 'lock', 'minimise', 'close'] as const) control(name)?.addEventListener('click', () => { send(name) })
  // The window buttons of the wide pill send the commands of the menu items Minimise and Close.
  control('minimise-button')?.addEventListener('click', () => { send('minimise') })
  control('close-button')?.addEventListener('click', () => { send('close') })
  // A hint only: Electron main reads the mouse point at once and decides the width of the pill from it.
  control('pill')?.addEventListener('pointerenter', () => { send('hover') })
  const grip = control('grip')
  grip?.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    // The capture keeps the release in the bar when the mouse leaves it during the drag.
    try { grip.setPointerCapture(event.pointerId) } catch { /* a pointer that is not active has no capture */ }
    send('drag-start')
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) grip?.addEventListener(type, () => { send('drag-end') })
  // A press in the view outside the pill and the menu closes the menu.
  document.addEventListener('pointerdown', (event) => {
    if (state?.menu === true && !(event.target instanceof Element && event.target.closest('[data-bar=pill], [data-bar=menu]') !== null)) send('dismiss')
  })
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state?.menu === true) send('dismiss')
  })
  apply()
})
