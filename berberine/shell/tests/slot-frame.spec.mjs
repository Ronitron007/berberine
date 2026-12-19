/**
 * The frame of a slot (composable slot, unit slot.page, S1, S3, S7a, and the repair mode). The page component of each
 * check sits under `CallProvider` and `ChangeProvider` of the widget kit only, with no outer `Renderer.Root`: the slot
 * mounts its own root with `useToolProvider()`. The stub tools have the MCP shape of the page channel and record each
 * call.
 * - S1: `useSlotPorts` gives one `Ports` to the slot and to a probe beside it. A drag of the real Knob of the drawing
 *   reaches the probe at each move, and sends one `set` at the release. `open`, `drop`, and `seen` carry `slot: 'main'`.
 * - S3: an engine that the page makes in `useMemo([ports])`, as Studio does, lives through 10 draws and 10 data
 *   refreshes: one construction, no disposal, and its frames go on.
 * - S7a: a control that throws shows its failure in its place, and `seen` carries the error. The next rev clears both.
 * - Repair mode: an open drawing with `validated: false` mounts no renderer and makes no call.
 * jsdom has no PointerEvent and no pointer capture: a MouseEvent carries the pointer fields, and the capture is a stub.
 * Run: corepack pnpm exec vitest run --root berberine/shell tests/slot-frame.spec.mjs
 */
import { CallProvider, ChangeProvider, changeCounter } from '@berberine/widget-kit'
import { act, createElement as h, useEffect, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { PortsContext, SlotFrame, usePort, useSlotPorts } from '../src/slot/index.tsx'

const PORTS = [
  { id: 'cutoff', label: 'Cutoff', kind: 'number', min: 0, max: 100, step: 1, start: 20 },
  { id: 'drive', label: 'Drive', kind: 'number', min: 0, max: 100, step: 1, start: 0 },
]

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.setPointerCapture ??= function setPointerCapture() {}
  Element.prototype.releasePointerCapture ??= function releasePointerCapture() {}
})

let root
let calls
afterEach(() => {
  act(() => { root?.unmount() })
  root = undefined
  document.body.replaceChildren()
})

/** Stub tools in the MCP shape of the page channel. `set` answers the whole values with a new valuesRev. */
function stubTools() {
  calls = []
  let valuesRev = 1
  return {
    async callTool({ name, arguments: args }) {
      calls.push({ name, args })
      if (name === 'set') valuesRev++
      return { content: [], structuredContent: name === 'set' ? { values: { cutoff: 20, drive: 0, ...args.values }, valuesRev } : null }
    },
  }
}
const named = (name) => calls.filter((one) => one.name === name)

const drawing = (name, text, validated = true, validationErrors = []) => ({ name, text, before: { cutoff: 20, drive: 0 }, validated, validationErrors })
/** The answer of `get` with the drawings, the open one, and the slot rev. `seenRev` is the rev that the host saw. */
function slotData({ drawings, open = drawings.at(-1)?.name ?? '', rev = 1, seenRev = 0, values = { cutoff: 20, drive: 0 }, valuesRev = 1, ports = PORTS }) {
  return { values, valuesRev, ports, slots: { main: { drawings, open, rev, seen: { rev: seenRev, errors: [] } } } }
}

/** What the probe beside the slot saw, one value at each render. */
let probed
function Probe() {
  const value = usePort('cutoff')
  probed.push(value)
  return h('output', { 'data-probe': '' }, String(value))
}
function Page({ data, extra = null }) {
  const ports = useSlotPorts(data)
  return h(PortsContext.Provider, { value: ports }, h(SlotFrame, { data, id: 'main', hint: 'Ask for controls.' }), h(Probe), extra?.(ports))
}
/** Render the page with the providers of the kit only. Each call renders it again with new data. */
function mount(tools, counter = changeCounter()) {
  root ??= createRoot(document.body.appendChild(document.createElement('div')))
  return (data, extra) => { act(() => { root.render(h(CallProvider, { tools }, h(ChangeProvider, { value: counter }, h(Page, { data, extra })))) }) }
}

/** A pointer event at (0, y). */
function pointer(type, y) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 0, clientY: y, button: 0, buttons: 1 })
  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' }, isPrimary: { value: true } })
  return event
}
const fire = (element, type, y = 0) => { act(() => { element.dispatchEvent(pointer(type, y)) }) }
const click = (element) => { act(() => { element.click() }) }
const wait = (ms) => act(async () => { await new Promise((done) => { setTimeout(done, ms) }) })
const knobIn = (selector) => document.querySelector(`${selector} .sl-knob`)

describe('S1: one Ports for the slot and the page, with no outer root', () => {
  it('gives the probe each live value of a drag, and sends one set at the release', async () => {
    probed = []
    const render = mount(stubTools())
    render(slotData({ drawings: [drawing('Tone', 'root = Card([Knob("cutoff")])')] }))
    await vi.waitFor(() => { expect(knobIn('.sl-frame')).not.toBeNull() })
    const knob = knobIn('.sl-frame')
    const probe = document.querySelector('[data-probe]')
    fire(knob, 'pointerdown', 500)
    for (const [y, value] of [[485, 30], [470, 40], [455, 50]]) {
      fire(knob, 'pointermove', y)
      expect(knob.getAttribute('aria-valuenow')).toBe(String(value))
      expect(probe.textContent).toBe(String(value))
    }
    expect(probed).toEqual(expect.arrayContaining([30, 40, 50]))
    expect(named('set')).toEqual([])
    fire(knob, 'pointerup')
    fire(knob, 'lostpointercapture')
    await wait(20)
    expect(named('set')).toEqual([{ name: 'set', args: { values: { cutoff: 50 } } }])
  })

  it('sends open, drop, and seen with slot main', async () => {
    probed = []
    const render = mount(stubTools())
    render(slotData({ drawings: [drawing('Tone', 'root = Card([Knob("cutoff")])'), drawing('Dirt', 'root = Card([Knob("drive")])')], rev: 4, seenRev: 3 }))
    await vi.waitFor(() => { expect(named('seen')).toEqual([{ name: 'seen', args: { rev: 4, errors: [], slot: 'main' } }]) })
    click(document.querySelector('[role=tab]'))
    click(document.querySelector('[aria-label="Take Dirt away"]'))
    await wait(0)
    expect(named('open')).toEqual([{ name: 'open', args: { name: 'Tone', slot: 'main' } }])
    expect(named('drop')).toEqual([{ name: 'drop', args: { name: 'Dirt', slot: 'main' } }])
  })
})

describe('S3: the engine of the page lives through draws and refreshes', () => {
  it('builds the engine one time for 10 draws and 10 data refreshes, and its frames go on', async () => {
    probed = []
    const engine = { made: 0, disposed: 0, ticks: 0 }
    class Engine {
      constructor(ports) { engine.made++; this.ports = ports }
      dispose() { engine.disposed++ }
    }
    function Sound({ ports }) {
      const made = useMemo(() => new Engine(ports), [ports])
      useEffect(() => {
        let frame = requestAnimationFrame(function tick() { engine.ticks++; frame = requestAnimationFrame(tick) })
        return () => { cancelAnimationFrame(frame); made.dispose() }
      }, [made, ports])
      return null
    }
    const extra = (ports) => h(Sound, { ports })
    const counter = changeCounter()
    const render = mount(stubTools(), counter)
    const drawings = [drawing('Idea 0', 'root = Card([Knob("cutoff")])')]
    render(slotData({ drawings }), extra)
    await vi.waitFor(() => { expect(knobIn('.sl-frame')).not.toBeNull() })
    for (let n = 1; n <= 10; n++) {
      drawings.push(drawing(`Idea ${String(n)}`, `root = Card([Knob("${n % 2 === 0 ? 'cutoff' : 'drive'}")])`))
      if (drawings.length > 6) drawings.shift()
      render(slotData({ drawings: [...drawings], rev: 1 + n }), extra)
      await wait(0)
    }
    for (let n = 1; n <= 10; n++) {
      act(() => { counter.bump() })
      render(slotData({ drawings: [...drawings], rev: 11, values: { cutoff: 20 + n, drive: n }, valuesRev: 1 + n }), extra)
      await wait(0)
    }
    expect(document.querySelector('[role=tab][aria-selected=true]').textContent).toBe('Idea 10')
    expect(document.querySelector('[data-probe]').textContent).toBe('30')
    const ticks = engine.ticks
    await wait(80)
    expect(engine).toMatchObject({ made: 1, disposed: 0 })
    expect(engine.ticks).toBeGreaterThan(ticks)
  })
})

describe('S7a: a control that throws', () => {
  // A choice port with no options: the Choice control of the drawing throws when it renders.
  const broken = [...PORTS, { id: 'mode', label: 'Mode', kind: 'choice', start: 'soft' }]
  const fixed = [...PORTS, { id: 'mode', label: 'Mode', kind: 'choice', options: ['soft', 'hard'], start: 'soft' }]
  const text = 'root = Card([Choice("mode"), Knob("cutoff")])'

  it('shows the failure in its place and in seen, and the next rev clears both', async () => {
    probed = []
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const render = mount(stubTools())
    render(slotData({ drawings: [drawing('Modes', text)], rev: 1, seenRev: 0, ports: broken }))
    await vi.waitFor(() => { expect(named('seen')).toHaveLength(1) })
    const failure = document.querySelector('.sl-frame .sl-missing')
    expect(failure?.textContent).toMatch(/This control failed: .*map/u)
    expect(knobIn('.sl-frame')).not.toBeNull()
    const [first] = named('seen')
    expect(first.args.rev).toBe(1)
    expect(first.args.slot).toBe('main')
    expect(first.args.errors).toEqual([expect.stringMatching(/a part failed: .*map/u)])

    render(slotData({ drawings: [drawing('Modes', text)], rev: 1, seenRev: 1, ports: fixed }))
    await wait(100)
    expect(document.querySelector('.sl-frame .sl-missing')).not.toBeNull()
    render(slotData({ drawings: [drawing('Modes', `${text}\n`)], rev: 2, seenRev: 1, ports: fixed }))
    await vi.waitFor(() => { expect(named('seen')).toHaveLength(2) })
    expect(named('seen')[1].args).toEqual({ rev: 2, errors: [], slot: 'main' })
    expect(document.querySelector('.sl-frame .sl-missing')).toBeNull()
    expect(document.querySelector('.sl-frame [role=radiogroup]')).not.toBeNull()
    vi.restoreAllMocks()
  })
})

describe('Repair mode: a drawing that failed the rules of the host', () => {
  it('mounts no renderer and makes no call, and a valid redraw mounts the controls', async () => {
    probed = []
    const render = mount(stubTools())
    const bad = drawing('Old idea', 'root = Card([TextContent("x")])\nq = Query("reset", {})', false, ['Query "reset" names a mutation. A Query must name a query action.'])
    render(slotData({ drawings: [bad], rev: 3, seenRev: 2 }))
    await wait(200)
    expect(calls).toEqual([])
    const repair = document.querySelector('.sl-frame .sl-repair')
    expect(repair?.textContent).toContain('Old idea')
    expect(repair?.textContent).toContain('Query "reset" names a mutation. A Query must name a query action.')
    expect(repair?.textContent).toContain('Ask the agent to draw it again')
    expect(document.querySelector('.sl-frame .sl-body')).toBeNull()

    render(slotData({ drawings: [bad, drawing('New idea', 'root = Card([Knob("cutoff")])')], rev: 4, seenRev: 2 }))
    await vi.waitFor(() => { expect(knobIn('.sl-frame')).not.toBeNull() })
    expect(document.querySelector('.sl-frame .sl-repair')).toBeNull()
    await vi.waitFor(() => { expect(named('seen')).toEqual([{ name: 'seen', args: { rev: 4, errors: [], slot: 'main' } }]) })
    expect(calls.map((one) => one.name)).toEqual(['seen'])
  })
})
