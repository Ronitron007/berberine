/**
 * The recovery of a slot page (composable slot, unit slot.page, S8). The check mounts the real core of the widget kit
 * with a stub host, on the harness of `reread-fade.spec.mjs`: the real stream and the real program fetch, with no new
 * mount API. The program of the page reads `get`, and its component gives the answer to `useSlotPorts` and `SlotFrame`.
 * The page starts on a saved drawing with a Knob. Then the host fails as a quarantined widget does: the stream sends
 * `hello` with `programRev: -1`, and `/program` and `/call` answer 503. Then a healthy `hello` comes with the same
 * drawing `rev` and no `draw` of an agent. The stored controls must show again and work: a drag of the Knob sends one
 * `set` to the host. The second case runs the same while the page of an `openGate` widget is hidden, and then shows it.
 * Run: corepack pnpm exec vitest run --root berberine/shell tests/slot-recovery.spec.mjs
 */
import { act, createElement as h } from 'react'
import { defineComponent, Renderer } from '@openuidev/react-lang'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { mountWidget } from '@berberine/widget-kit'
import { widgetLibrary } from '../src/library.tsx'
import { isSlotData, PortsContext, SlotFrame, useSlotPorts } from '../src/slot/index.tsx'

const CATALOG = 'slot-recovery@1'
const PROGRAM = 'root = Card([Rack(s)])\ns = Query("get", {}, null)'
const PORTS = [{ id: 'cutoff', label: 'Cutoff', kind: 'number', min: 0, max: 100, step: 1, start: 20 }]

function RackView({ data }) {
  const ports = useSlotPorts(data)
  return h(PortsContext.Provider, { value: ports }, h(SlotFrame, { data, hint: 'Ask for controls.' }))
}
const Rack = defineComponent({
  name: 'Rack', description: 'The slot. data: the query get.', props: z.object({ data: z.any() }),
  component: ({ props }) => (isSlotData(props.data) ? h(RackView, { data: props.data }) : h('p', { 'data-brne': 'no-data' })),
})
const library = widgetLibrary.extend({ components: { add: [{ component: Rack, slots: ['Card.children'] }] } })
const child = ({ root, children }) => h(Renderer.Root, { ...root, library }, children)

/** The stored state of the host: one saved drawing at slot rev 7. */
let host
/** The stream of the page. */
let stream

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.setPointerCapture ??= function setPointerCapture() {}
  Element.prototype.releasePointerCapture ??= function releasePointerCapture() {}
  host = {
    healthy: true,
    calls: [],
    state: {
      values: { cutoff: 20 }, valuesRev: 4, ports: PORTS,
      slots: { main: { drawings: [{ name: 'Tone', text: 'root = Card([Knob("cutoff")])', before: { cutoff: 20 }, validated: true, validationErrors: [] }], open: 'Tone', rev: 7, seen: { rev: 7, errors: [] } } },
    },
  }
  vi.stubGlobal('EventSource', class {
    constructor() { stream = this }
    close() {}
  })
  vi.stubGlobal('fetch', async (url, init) => {
    if (!host.healthy) return Response.json({ error: { code: 'widget-failed', message: 'quarantined after a crash' } }, { status: 503 })
    if (String(url).endsWith('/program')) return Response.json({ rev: 1, text: PROGRAM, catalog: CATALOG })
    const { action, args } = JSON.parse(init.body)
    host.calls.push({ action, args })
    if (action === 'set') host.state = { ...host.state, values: { ...host.state.values, ...args.values }, valuesRev: host.state.valuesRev + 1 }
    const result = action === 'get' ? host.state : action === 'set' ? { values: host.state.values, valuesRev: host.state.valuesRev } : null
    return Response.json({ ok: true, result })
  })
  history.replaceState(null, '', '?slug=slot-recovery')
  document.body.innerHTML = '<div id="root"></div>'
})
afterEach(async () => {
  await frame({ type: 'removed' })
  setVisible(true)
  vi.unstubAllGlobals()
})

const settle = (ms = 0) => act(async () => { await new Promise((done) => { setTimeout(done, ms) }) })
async function frame(message) {
  await act(async () => { stream.onmessage({ data: JSON.stringify(message) }) })
  await settle()
}
function setVisible(visible) {
  Object.defineProperty(document, 'visibilityState', { value: visible ? 'visible' : 'hidden', configurable: true })
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
}
const knob = () => document.querySelector('.sl-frame .sl-knob')
function pointer(type, y) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 0, clientY: y, button: 0, buttons: 1 })
  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' }, isPrimary: { value: true } })
  return event
}
/** Drag the knob from 20 to 50, and let go. */
async function drag() {
  const target = knob()
  for (const [type, y] of [['pointerdown', 500], ['pointermove', 455], ['pointerup', 455], ['lostpointercapture', 455]]) {
    await act(async () => { target.dispatchEvent(pointer(type, y)) })
  }
  await settle(20)
}
const sets = () => host.calls.filter((one) => one.action === 'set')

async function start(openGate) {
  await act(async () => { mountWidget({ catalog: CATALOG, child, openGate }) })
  await settle()
  await frame({ type: 'hello', rev: 3, programRev: 1 })
  await vi.waitFor(() => { expect(knob()).not.toBeNull() })
}
/** The host fails as a quarantined widget does. The core tries the program 4 times over about 4 s, and shows the error. */
async function fail() {
  host.healthy = false
  await frame({ type: 'hello', rev: 3, programRev: -1 })
  await vi.waitFor(() => { expect(document.querySelector('[data-brne=state-error]')).not.toBeNull() }, { timeout: 8000, interval: 100 })
  expect(knob()).toBeNull()
}
/** The stored controls show again with the same drawing rev, and a drag sends one set. */
async function works() {
  await vi.waitFor(() => { expect(knob()).not.toBeNull() })
  expect(host.state.slots.main.rev).toBe(7)
  expect(knob().getAttribute('aria-valuenow')).toBe('20')
  await drag()
  expect(sets()).toEqual([{ action: 'set', args: { values: { cutoff: 50 } } }])
  await vi.waitFor(() => { expect(knob().getAttribute('aria-valuenow')).toBe('50') })
}

it('works again after the host fails and comes back with the same drawing', async () => {
  await start(false)
  await fail()
  host.healthy = true
  await frame({ type: 'hello', rev: 3, programRev: 1 })
  await works()
}, 20_000)

it('works again at the show of a hidden page, after the host came back while it was hidden', async () => {
  await start(true)
  await fail()
  setVisible(false)
  host.healthy = true
  await frame({ type: 'hello', rev: 3, programRev: 1 })
  await settle(50)
  expect(knob()).toBeNull()
  setVisible(true)
  await works()
}, 20_000)
