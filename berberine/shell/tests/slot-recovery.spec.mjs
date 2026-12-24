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

let host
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
async function fail() {
  host.healthy = false
  await frame({ type: 'hello', rev: 3, programRev: -1 })
  await vi.waitFor(() => { expect(document.querySelector('[data-brne=state-error]')).not.toBeNull() }, { timeout: 8000, interval: 100 })
  expect(knob()).toBeNull()
}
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
