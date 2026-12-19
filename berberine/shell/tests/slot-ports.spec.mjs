/**
 * The ports of a slot page (composable slot, unit slot.page, S5 and S6). The checks mount the real controls of
 * `@berberine/shell/slot` in jsdom with a stub host, and read three things after each step: the engine (a listener of
 * the ports, as Studio's), the UI (the value of the knob), and `Ports.values`.
 * - S5: a held port keeps the value of the user over a stale sync. The release of a drag, a lost capture, and an unmount
 *   in the middle of a drag each send exactly one `set` and release the hold.
 * - S5 ordering (a)-(g): the snapshot of the host is replaced whole by a pair with a higher `valuesRev`, and the overlay
 *   of a held port goes at the last release. A refusal and a rejected call release the hold and read `get` once.
 * - S6: Compare shows the values of before with no `set`, and stops at pointerup, cancel, lost capture, and unmount.
 * jsdom has no PointerEvent and no pointer capture: a MouseEvent carries the pointer fields, and the capture is a stub.
 * Run: corepack pnpm exec vitest run --root berberine/shell tests/slot-ports.spec.mjs
 */
import { CallProvider } from '@berberine/widget-kit'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { KnobView, Ports, PortsContext, SlotFrame, useSlotPorts } from '../src/slot/index.tsx'

const PORTS = [
  { id: 'a', label: 'A', kind: 'number', min: 0, max: 100, step: 1, start: 0 },
  { id: 'b', label: 'B', kind: 'number', min: 0, max: 100, step: 1, start: 0 },
]

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.setPointerCapture ??= function setPointerCapture() {}
  Element.prototype.releasePointerCapture ??= function releasePointerCapture() {}
})

let root
afterEach(() => {
  act(() => { root?.unmount() })
  root = undefined
  document.body.replaceChildren()
})
const render = (tree) => {
  root ??= createRoot(document.body.appendChild(document.createElement('div')))
  act(() => { root.render(tree) })
}
const flush = () => act(async () => { await new Promise((done) => { setTimeout(done, 0) }) })

/** A pointer event at (0, y). `id` tells two pointers apart. */
function pointer(type, y, id = 1) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 0, clientY: y, button: 0, buttons: 1 })
  Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: 'mouse' }, isPrimary: { value: id === 1 } })
  return event
}
const fire = (element, type, y = 0, id = 1) => { act(() => { element.dispatchEvent(pointer(type, y, id)) }) }
/** A drag of a knob (0 to 100, 150 px for the whole range) from its value now to `to`, still held at the end. */
function dragTo(knob, from, to, id = 1) {
  fire(knob, 'pointerdown', 500, id)
  fire(knob, 'pointermove', 500 - ((to - from) / 100) * 150, id)
}

/** A host whose calls wait until the check answers them. */
function waitingHost() {
  const calls = []
  const call = (name, args) => new Promise((resolve, reject) => { calls.push({ name, args, resolve, reject }) })
  const answer = async (index, result) => { await act(async () => { calls[index].resolve(result) }) }
  const fail = async (index) => { await act(async () => { calls[index].reject(new Error('the host is gone')) }) }
  return { calls, call, answer, fail, names: () => calls.map((one) => one.name) }
}

/** Ports with the snapshot `start`, the two knobs on screen, and an engine that hears each change. */
function mountPorts(call, start) {
  const ports = new Ports(call)
  ports.sync(start, PORTS)
  const heard = []
  ports.subscribe(() => { heard.push({ ...ports.values }) })
  render(h(PortsContext.Provider, { value: ports }, h(KnobView, { port: 'a' }), h(KnobView, { port: 'b' }), h(KnobView, { port: 'a', label: 'A again' })))
  const knobs = [...document.querySelectorAll('[role=slider]')]
  const ui = (id) => Number((id === 'a' ? knobs[0] : knobs[1]).getAttribute('aria-valuenow'))
  const engine = () => heard.at(-1)
  const all = (id) => [engine()?.[id], ui(id), ports.values[id]]
  return { ports, knobs, ui, engine, heard, all }
}
const ok = (values, valuesRev) => ({ ok: true, result: { values, valuesRev } })

describe('S5: a gesture on the page', () => {
  /** Stub tools in the MCP shape of the channel. `set` commits the whole values with a new valuesRev. */
  function pageHost(values) {
    const state = { values: { ...values }, valuesRev: 1 }
    const calls = []
    const tools = {
      async callTool({ name, arguments: args }) {
        calls.push({ name, args })
        if (name === 'set') state.values = { ...state.values, ...args.values }
        if (name === 'set') state.valuesRev++
        return { content: [], structuredContent: name === 'set' || name === 'get' ? { ...state, values: { ...state.values } } : null }
      },
    }
    /** Another writer, such as an agent: it changes the values on the host, and the page gets them as a refresh. */
    const write = (changed) => {
      state.values = { ...state.values, ...changed }
      state.valuesRev++
      return { values: { ...state.values }, valuesRev: state.valuesRev, ports: PORTS, slots: {} }
    }
    return { state, calls, tools, write, sets: () => calls.filter((one) => one.name === 'set') }
  }
  function Page({ data, knob }) {
    const ports = useSlotPorts(data)
    return h(PortsContext.Provider, { value: ports }, knob ? h(KnobView, { port: 'a' }) : null)
  }
  const data = (a, valuesRev) => ({ values: { a, b: 0 }, valuesRev, ports: PORTS, slots: {} })
  const page = (host, at, knob = true) => { render(h(CallProvider, { tools: host.tools }, h(Page, { data: at, knob }))) }
  const knob = () => document.querySelector('[role=slider]')
  const shown = () => Number(knob().getAttribute('aria-valuenow'))

  it('ignores moves and releases from a different pointer on the same knob', async () => {
    const host = pageHost({ a: 20, b: 0 })
    page(host, data(20, 1))
    dragTo(knob(), 20, 60)
    fire(knob(), 'pointerdown', 500, 2)
    fire(knob(), 'pointermove', 470, 2)
    fire(knob(), 'pointerup', 470, 2)
    expect(shown()).toBe(60)
    expect(host.sets()).toHaveLength(0)
    fire(knob(), 'pointermove', 410, 1)
    fire(knob(), 'pointerup', 410, 1)
    await flush()
    expect(host.sets()).toEqual([{ name: 'set', args: { values: { a: 80 } } }])
  })

  it('keeps the live value over a stale sync, and sends exactly one set at the release', async () => {
    const host = pageHost({ a: 20, b: 0 })
    page(host, data(20, 1))
    dragTo(knob(), 20, 60)
    expect(shown()).toBe(60)
    // A get that left before the drag, and a newer write of another port that still has the old value of a.
    page(host, data(20, 1))
    page(host, host.write({ b: 5 }))
    expect(shown()).toBe(60)
    expect(host.sets()).toHaveLength(0)
    fire(knob(), 'pointerup', 0)
    fire(knob(), 'lostpointercapture', 0)
    await flush()
    expect(host.sets()).toEqual([{ name: 'set', args: { values: { a: 60 } } }])
    expect(shown()).toBe(60)
    expect(host.state).toEqual({ values: { a: 60, b: 5 }, valuesRev: 3 })
  })

  it('sends one set at a lost pointer capture in the middle of a drag, and releases the hold', async () => {
    const host = pageHost({ a: 20, b: 0 })
    page(host, data(20, 1))
    dragTo(knob(), 20, 70)
    // A lost capture brings no pointerup to the knob.
    fire(knob(), 'lostpointercapture', 0)
    await flush()
    expect(host.sets()).toEqual([{ name: 'set', args: { values: { a: 70 } } }])
    page(host, host.write({ a: 35 }))
    expect(shown()).toBe(35)
  })

  it('sends one set at a pointercancel, and releases the hold', async () => {
    const host = pageHost({ a: 20, b: 0 })
    page(host, data(20, 1))
    dragTo(knob(), 20, 40)
    fire(knob(), 'pointercancel', 0)
    fire(knob(), 'lostpointercapture', 0)
    await flush()
    expect(host.sets()).toEqual([{ name: 'set', args: { values: { a: 40 } } }])
    page(host, host.write({ a: 15 }))
    expect(shown()).toBe(15)
  })

  it('sends one set when a redraw removes the knob in the middle of a drag', async () => {
    const host = pageHost({ a: 20, b: 0 })
    page(host, data(20, 1))
    dragTo(knob(), 20, 90)
    page(host, data(20, 1), false)
    await flush()
    expect(host.sets()).toEqual([{ name: 'set', args: { values: { a: 90 } } }])
  })
})

describe('S5 ordering: the snapshot and the overlay', () => {
  it('(a) a get with a lower valuesRev after our set does not win', async () => {
    const host = waitingHost()
    const { ports, all } = mountPorts(host.call, { values: { a: 20, b: 0 }, valuesRev: 6 })
    act(() => { ports.set({ a: 80 }) })
    await host.answer(0, ok({ a: 80, b: 0 }, 7))
    act(() => { ports.sync({ values: { a: 20, b: 0 }, valuesRev: 6 }) })
    expect(all('a')).toEqual([80, 80, 80])
  })

  it('(b) an external set with a higher valuesRev wins', async () => {
    const host = waitingHost()
    const { ports, all } = mountPorts(host.call, { values: { a: 20, b: 0 }, valuesRev: 6 })
    act(() => { ports.set({ a: 80 }) })
    await host.answer(0, ok({ a: 80, b: 0 }, 7))
    act(() => { ports.sync({ values: { a: 20, b: 0 }, valuesRev: 6 }) })
    act(() => { ports.sync({ values: { a: 30, b: 0 }, valuesRev: 8 }) })
    expect(all('a')).toEqual([30, 30, 30])
  })

  it('(c) a refusal releases the hold and reads get once', async () => {
    const host = waitingHost()
    const { ports, all } = mountPorts(host.call, { values: { a: 20, b: 0 }, valuesRev: 6 })
    act(() => { ports.set({ a: 80 }) })
    expect(all('a')).toEqual([80, 80, 80])
    await host.answer(0, { ok: false, message: 'refused' })
    expect(host.names()).toEqual(['set', 'get'])
    await host.answer(1, { ok: true, result: { values: { a: 44, b: 0 }, valuesRev: 7, ports: PORTS, slots: {} } })
    expect(all('a')).toEqual([44, 44, 44])
    expect(host.names()).toEqual(['set', 'get'])
  })

  it('(d) a rejected call releases the hold and reads get once', async () => {
    const host = waitingHost()
    const { ports, all } = mountPorts(host.call, { values: { a: 20, b: 0 }, valuesRev: 6 })
    act(() => { ports.set({ a: 80 }) })
    await host.fail(0)
    expect(host.names()).toEqual(['set', 'get'])
    await host.answer(1, ok({ a: 20, b: 0 }, 6))
    expect(all('a')).toEqual([20, 20, 20])
    act(() => { ports.sync({ values: { a: 25, b: 0 }, valuesRev: 7 }) })
    expect(all('a')).toEqual([25, 25, 25])
  })

  it('(e) two gestures on one port share the hold until the second release', async () => {
    const host = waitingHost()
    const { knobs, all } = mountPorts(host.call, { values: { a: 20, b: 0 }, valuesRev: 6 })
    const [slotKnob, , fixedKnob] = knobs
    dragTo(slotKnob, 20, 50, 1)
    fire(fixedKnob, 'pointerdown', 500, 2)
    fire(slotKnob, 'pointerup', 0, 1)
    expect(host.names()).toEqual(['set'])
    fire(fixedKnob, 'pointermove', 500 - (20 / 100) * 150, 2)
    expect(all('a')).toEqual([70, 70, 70])
    await host.answer(0, ok({ a: 50, b: 0 }, 7))
    expect(all('a')).toEqual([70, 70, 70])
    fire(fixedKnob, 'pointerup', 0, 2)
    expect(host.calls.map((one) => one.args)).toEqual([{ values: { a: 50 } }, { values: { a: 70 } }])
    await host.answer(1, ok({ a: 70, b: 0 }, 8))
    expect(all('a')).toEqual([70, 70, 70])
    expect(host.names()).toEqual(['set', 'set'])
  })

  it('(f) a newer get while held wins at the release, with no other event', async () => {
    const host = waitingHost()
    const { ports, knobs, all } = mountPorts(host.call, { values: { a: 20, b: 0 }, valuesRev: 6 })
    dragTo(knobs[0], 20, 80)
    fire(knobs[0], 'pointerup', 0)
    expect(host.calls[0].args).toEqual({ values: { a: 80 } })
    act(() => { ports.sync({ values: { a: 30, b: 0 }, valuesRev: 8 }) })
    expect(all('a')).toEqual([80, 80, 80])
    await host.answer(0, ok({ a: 80, b: 0 }, 7))
    expect(all('a')).toEqual([30, 30, 30])
    expect(host.names()).toEqual(['set'])
  })

  it('(g) the answer of set is the whole snapshot, and a late get is ignored', async () => {
    const host = waitingHost()
    const { ports, all } = mountPorts(host.call, { values: { a: 0, b: 0 }, valuesRev: 5 })
    act(() => { ports.set({ a: 80 }) })
    await host.answer(0, ok({ a: 50, b: 9 }, 7))
    act(() => { ports.sync({ values: { a: 0, b: 9 }, valuesRev: 6 }) })
    expect(all('a')).toEqual([50, 50, 50])
    expect(all('b')).toEqual([9, 9, 9])
  })
})

describe('S6: Compare in a drawing', () => {
  const WITH = 'root = Card([Compare("Hold for before"), Knob("a")])'
  const WITHOUT = 'root = Card([Knob("a")])'
  const data = (text, rev) => ({
    values: { a: 50, b: 0 }, valuesRev: 3, ports: PORTS,
    slots: { main: { drawings: [{ name: 'Idea', text, before: { a: 10, b: 0 }, validated: true, validationErrors: [] }], open: 'Idea', rev, seen: { rev, errors: [] } } },
  })
  const calls = []
  const heard = []
  const tools = { async callTool({ name, arguments: args }) { calls.push({ name, args }); return { content: [], structuredContent: null } } }
  let ports
  function Page({ at }) {
    ports = useSlotPorts(at)
    if (heard.length === 0) heard.push(ports.values.a)
    return h(PortsContext.Provider, { value: ports }, h(SlotFrame, { data: at, id: 'main', hint: 'nothing yet' }))
  }
  const page = (at) => { render(h(CallProvider, { tools }, h(Page, { at }))) }
  async function compare() {
    page(data(WITH, 1))
    await vi.waitFor(() => { expect(document.querySelector('.sl-compare')).not.toBeNull() })
    ports.subscribe(() => { heard.push(ports.values.a) })
    return document.querySelector('.sl-compare')
  }
  const knobValue = () => Number(document.querySelector('.sl-knob').getAttribute('aria-valuenow'))
  const now = () => [heard.at(-1), knobValue(), ports.values.a]
  afterEach(() => { calls.length = 0; heard.length = 0 })

  it.each([['pointerup'], ['pointercancel'], ['lostpointercapture']])('shows the values of before until %s, with no set', async (end) => {
    const button = await compare()
    fire(button, 'pointerdown', 0)
    expect(now()).toEqual([10, 10, 10])
    fire(button, end, 0)
    expect(now()).toEqual([50, 50, 50])
    await flush()
    expect(calls.filter((one) => one.name === 'set')).toEqual([])
  })

  it('finishes the old drag when an edit changes the knob port under the same name', async () => {
    page(data(WITHOUT, 1))
    await vi.waitFor(() => { expect(document.querySelector('.sl-knob')).not.toBeNull() })
    dragTo(document.querySelector('.sl-knob'), 50, 80)
    page(data('root = Card([Knob("b")])', 2))
    await flush()
    expect(calls.filter(one => one.name === 'set')).toEqual([{ name: 'set', args: { values: { a: 80 } } }])
    fire(document.querySelector('.sl-knob'), 'pointermove', 400)
    expect(ports.values.b).toBe(0)
  })

  it('restores saved readings when the page mounts', () => {
    page({ ...data(WITHOUT, 1), readings: { level: 'saved' } })
    expect(ports.readings).toEqual({ level: 'saved' })
  })

  it('cancels a pending measurement when the page unmounts', async () => {
    await compare()
    vi.useFakeTimers()
    try {
      act(() => { ports.measure({ level: 'old' }) })
      render(null)
      await vi.advanceTimersByTimeAsync(450)
      expect(calls.filter(one => one.name === 'measured')).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops when a redraw takes Compare away', async () => {
    const button = await compare()
    fire(button, 'pointerdown', 0)
    expect(now()).toEqual([10, 10, 10])
    page(data(WITHOUT, 2))
    await vi.waitFor(() => { expect(document.querySelector('.sl-compare')).toBeNull() })
    expect(now()).toEqual([50, 50, 50])
    await flush()
    expect(calls.filter((one) => one.name === 'set')).toEqual([])
  })
})
