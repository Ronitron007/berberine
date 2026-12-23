import { ipcRenderer } from 'electron'
import { exposeDock, isDockPage } from './berberine-dock-preload.ts'
import { exposeSwitcher, isSwitcherPage } from './berberine-switcher-preload.ts'
import { parseBarMessage, WIDGET_BAR_IPC, type WidgetBarCommand, type WidgetBarMessage } from './berberine-window-bar-protocol.ts'

let state: WidgetBarMessage | undefined

const send = (command: WidgetBarCommand): void => { ipcRenderer.send(WIDGET_BAR_IPC.command, command) }
const control = (name: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-bar="${name}"]`)
const onControl = (target: EventTarget | null): boolean => target instanceof Element && target.closest('button') !== null

const MARKS = [
  { name: 'lock-mark', command: 'unlock', on: (message: WidgetBarMessage): boolean => message.locked },
  { name: 'layer-mark', command: 'layer', on: (message: WidgetBarMessage): boolean => message.layer === 'top' },
] as const

const markTips = new Map<string, string | null>()

function clearGhost(): void {
  for (const { name } of MARKS) delete control(name)?.dataset.ghost
  apply()
}

function applyMark(name: string, on: boolean): void {
  const mark = control(name)
  if (mark === null) return
  if (mark.dataset.ghost !== undefined) {
    if (!on) mark.dataset.ghost = 'off'
    else if (mark.dataset.ghost === 'off') delete mark.dataset.ghost
  }
  const tip = markTips.get(name) ?? null
  if (mark.dataset.ghost !== undefined && !on) mark.removeAttribute('title')
  else if (tip !== null) mark.setAttribute('title', tip)
}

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
  const left = state?.hover === true && !next.hover
  state = next
  if (left) clearGhost()
  else apply()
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
  document.addEventListener('pointerdown', (event) => {
    if (state?.menu === true && !(event.target instanceof Element && event.target.closest('[data-bar=header], [data-bar=menu]') !== null)) send('dismiss')
  })
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state?.menu === true) send('dismiss')
  })
  apply()
})
