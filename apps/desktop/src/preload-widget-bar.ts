/**
 * The preload of the bar of a widget window (`window_manager.bar`, `window_manager.pill`). The bar page has no script:
 * this preload wires the grip, the more button, and the items of the more menu from the isolated world, and sends each
 * command on the bar channel. It exposes nothing to the main world.
 */
import { ipcRenderer } from 'electron'
import { parseBarMessage, WIDGET_BAR_IPC, type WidgetBarCommand, type WidgetBarMessage } from './deepwidgets-window-bar-protocol.ts'

let state: WidgetBarMessage | undefined

const send = (command: WidgetBarCommand): void => { ipcRenderer.send(WIDGET_BAR_IPC.command, command) }
const control = (name: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-bar="${name}"]`)

/** Show the layer, the lock, and the open menu of the window on the bar. */
function apply(): void {
  const bar = document.querySelector<HTMLElement>('[data-deepwidgets-bar]')
  if (bar === null || state === undefined) return
  bar.dataset.layer = state.layer
  bar.dataset.locked = String(state.locked)
  bar.dataset.menu = String(state.menu)
  control('more')?.setAttribute('aria-expanded', String(state.menu))
  control('layer')?.setAttribute('aria-checked', String(state.layer === 'top'))
  control('lock')?.setAttribute('aria-checked', String(state.locked))
  control('grip')?.setAttribute('title', state.locked ? 'Locked' : 'Drag to move')
}

ipcRenderer.on(WIDGET_BAR_IPC.state, (_event, value: unknown) => {
  state = parseBarMessage(value) ?? state
  apply()
})

window.addEventListener('DOMContentLoaded', () => {
  control('more')?.addEventListener('click', () => { send('more') })
  for (const name of ['layer', 'lock', 'close'] as const) control(name)?.addEventListener('click', () => { send(name) })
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
