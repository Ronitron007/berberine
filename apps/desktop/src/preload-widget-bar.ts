import { ipcRenderer } from 'electron'
import { exposeBack, exposeFlip } from './berberine-back-preload.ts'
import { exposeDock, isDockPage } from './berberine-dock-preload.ts'
import { exposeSwitcher, isSwitcherPage } from './berberine-switcher-preload.ts'
import { FLIP_URL, isBackPage } from './berberine-window-back-protocol.ts'
import { LAYER_MARK, parseBarMessage, WIDGET_BAR_IPC, type WidgetBarCommand, type WidgetBarMessage, type WidgetLayer } from './berberine-window-bar-protocol.ts'

let state: WidgetBarMessage | undefined

const send = (command: WidgetBarCommand): void => { ipcRenderer.send(WIDGET_BAR_IPC.command, command) }
const control = (name: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-bar="${name}"]`)
const onControl = (target: EventTarget | null): boolean => target instanceof Element && target.closest('button') !== null

function clearGhost(): void {
  delete control('lock-mark')?.dataset.ghost
}

function applyLockMark(locked: boolean): void {
  const mark = control('lock-mark')
  if (mark?.dataset.ghost === undefined) return
  if (!locked) mark.dataset.ghost = 'off'
  else if (mark.dataset.ghost === 'off') delete mark.dataset.ghost
}

function applyLayerMark(layer: WidgetLayer): void {
  const mark = control('layer-mark')
  if (mark === null) return
  const { label, tip } = LAYER_MARK[layer]
  mark.dataset.tip = tip
  mark.setAttribute('aria-label', label)
  mark.setAttribute('aria-description', tip)
}

function apply(): void {
  const bar = document.querySelector<HTMLElement>('[data-berberine-bar]')
  if (bar === null || state === undefined) return
  bar.hidden = false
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
  bar.dataset.back = String(state.back)
  const title = control('title')
  if (title !== null && title.textContent !== state.title) title.textContent = state.title
  control('more')?.setAttribute('aria-expanded', String(state.menu))
  control('layer')?.setAttribute('aria-checked', String(state.layer === 'top'))
  applyLockMark(state.locked)
  applyLayerMark(state.layer)
}

ipcRenderer.on(WIDGET_BAR_IPC.state, (_event, value: unknown) => {
  const next = parseBarMessage(value)
  if (next === undefined) return
  const left = state?.hover === true && !next.hover
  state = next
  if (left) clearGhost()
  apply()
})

function wireHeader(header: HTMLElement): void {
  header.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.ctrlKey || onControl(event.target)) return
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

function wireLockMark(): void {
  const mark = control('lock-mark')
  mark?.addEventListener('click', () => {
    if (mark.dataset.ghost !== undefined) return
    mark.dataset.ghost = 'clicked'
    send('unlock')
  })
}

if (isDockPage(location.href)) exposeDock()
if (isSwitcherPage(location.href)) exposeSwitcher()
if (isBackPage(location.href)) exposeBack()
if (location.href === FLIP_URL) exposeFlip()

window.addEventListener('DOMContentLoaded', () => {
  const header = control('header')
  if (header !== null) wireHeader(header)
  control('close')?.addEventListener('click', () => { send('close') })
  control('window-button')?.addEventListener('click', () => { send('minimise') })
  wireLockMark()
  control('layer-mark')?.addEventListener('click', () => { send('layer') })
  control('more')?.addEventListener('click', () => { send('more') })
  for (const name of ['settings', 'done', 'layer', 'reset', 'minimise'] as const) control(name)?.addEventListener('click', () => { send(name) })
  document.addEventListener('pointerdown', (event) => {
    if (state?.menu === true && !(event.target instanceof Element && event.target.closest('[data-bar=header], [data-bar=menu]') !== null)) send('dismiss')
  })
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    if (state?.menu === true) send('dismiss')
    else if (state?.back === true) send('done')
  })
  apply()
})
