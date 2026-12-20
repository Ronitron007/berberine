/**
 * The check of the entry Stage in a slot. A program gives the shapes as data, and the
 * Stage draws them as svg. The shapes can also come from a Query. The host checks a slot drawing with the schema of the
 * slot library, so a drawing with a Stage passes there. In the live slot, the Stage draws next to a Knob, and the error of a
 * shape with a missing field goes back to the host in `seen`, so the agent gets it from `draw`.
 * Run: corepack pnpm exec vitest run --root berberine/shell tests/stage-program.spec.mjs
 */
import { CallProvider, ChangeProvider, changeCounter } from '@berberine/widget-kit'
import { createParser } from '@openuidev/lang-core'
import { Renderer } from '@openuidev/react-lang'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { widgetLibrary } from '../src/library.tsx'
import { PortsContext, SlotFrame, useSlotPorts } from '../src/slot/index.tsx'
import { slotLibrary } from '../src/slot/library.ts'

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // The Stage draws once it has a size. This observer gives one size at once.
  vi.stubGlobal('ResizeObserver', class {
    constructor(changed) { this.changed = changed }
    observe() { this.changed([{ contentRect: { width: 320, height: 180 }, devicePixelContentBoxSize: [{ inlineSize: 640, blockSize: 360 }] }]) }
    disconnect() {}
  })
})
afterAll(() => { vi.unstubAllGlobals() })

let root
afterEach(async () => {
  await act(async () => { root?.unmount() })
  vi.restoreAllMocks()
  root = undefined
  document.body.replaceChildren()
})

async function draw(text, toolProvider) {
  const page = document.body.appendChild(document.createElement('div'))
  const errors = []
  root = createRoot(page)
  await act(async () => {
    root.render(h(Renderer.Root, { response: text, library: widgetLibrary, toolProvider, onError: (found) => { errors.splice(0, Infinity, ...found) } }, h(Renderer.Content)))
  })
  return { page, errors }
}

const ALL = `root = Card([Stage("A small scene", [
  {kind: "rect", x: 10, y: 10, width: 40, height: 30, fill: "var(--primary)"},
  {kind: "ellipse", x: 60, y: 10, width: 30, height: 30, color: "#e03131", size: 2},
  {kind: "line", points: [[10, 80], [50, 60], [90, 80]]},
  {kind: "path", d: "M100 10 L150 10 L125 40 Z", fill: "orange"},
  {kind: "text", x: 100, y: 70, text: "Hello", size: 10},
  {kind: "image", x: 120, y: 50, width: 20, height: 20, src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="}
], 160, 90)])`

describe('Stage', () => {
  it('draws each kind of shape from the program, with no program error', async () => {
    const { page, errors } = await draw(ALL)
    expect(errors).toEqual([])
    const svg = page.querySelector('[data-brne=stage-drawing] > svg')
    expect(svg?.getAttribute('viewBox')).toBe('0 0 160 90')
    expect([...svg.children].map((one) => one.tagName)).toEqual(['rect', 'ellipse', 'polyline', 'path', 'text', 'image'])
    expect(svg.querySelector('rect').style.fill).toBe('var(--primary)')
    expect(svg.querySelector('ellipse').getAttribute('cx')).toBe('75')
    expect(svg.querySelector('polyline').getAttribute('points')).toBe('10,80 50,60 90,80')
    expect(svg.querySelector('image').getAttribute('href')).toMatch(/^data:image\/gif;base64,/)
    expect(svg.querySelector('text').textContent).toBe('Hello')
    expect(page.querySelector('[data-brne=stage-drawing]').getAttribute('aria-label')).toBe('A small scene')
  })

  it('draws the shapes of a Query, so the drawing follows the data of the widget', async () => {
    const shapes = [{ kind: 'rect', x: 0, y: 0, width: 5, height: 5 }, { kind: 'text', x: 0, y: 20, text: 'From the host' }]
    const host = { callTool: () => Promise.resolve({ content: [], structuredContent: { shapes } }) }
    const { page, errors } = await draw('s = Query("get", {}, {shapes: []})\nroot = Card([Stage("Live", s.shapes)])', host)
    await vi.waitFor(() => { expect(page.querySelector('svg text')?.textContent).toBe('From the host') })
    expect(errors).toEqual([])
    expect(page.querySelector('svg').getAttribute('viewBox')).toBe('0 0 160 90')
  })

  it.each([
    ['remote image', '{kind: "image", x: 0, y: 0, width: 1, height: 1, src: "https://example.org/pixel"}'],
    ['external paint', '{kind: "rect", x: 0, y: 0, width: 1, height: 1, fill: "url(https://example.org/p)"}'],
    ['short line', '{kind: "line", points: [[1, 2]]}'],
    ['negative radius', '{kind: "ellipse", x: 0, y: 0, width: -1, height: 1}'],
  ])('reports %s before rendering the drawing', async (_, item) => {
    const { errors, page } = await draw(`root = Card([Stage("Invalid", [${item}])])`)
    expect(errors.length).toBeGreaterThan(0)
    expect(page.querySelector('[data-brne=stage-drawing] svg')).toBeNull()
  })

  it('rejects an empty viewBox', async () => {
    const { errors } = await draw('root = Card([Stage("Invalid", [], 0, 10)])')
    expect(errors.length).toBeGreaterThan(0)
  })

  it('gives a program error for a shape with a missing field, which the slot sends back to the agent', async () => {
    const { errors } = await draw('root = Card([Stage("Broken", [{kind: "rect", x: 1, y: 1}])])')
    expect(errors.length).toBeGreaterThan(0)
  })
})

describe('a slot drawing with a Stage, as the host checks it', () => {
  const host = createParser(slotLibrary.toJSONSchema(), 'Card')

  it('passes, next to the slot parts', () => {
    const { meta, root: card } = host.parse('root = Card([Stage("Orbit", [{kind: "ellipse", x: 70, y: 35, width: 20, height: 20}]), Knob("speed")])')
    expect(meta.errors).toEqual([])
    expect(card.props.children.map((child) => child.typeName)).toEqual(['Stage', 'Knob'])
  })

})

describe('the live slot', () => {
  const PORTS = [{ id: 'speed', label: 'Speed', kind: 'number', min: 0, max: 10, start: 2 }]
  function Page({ data }) {
    const ports = useSlotPorts(data)
    return h(PortsContext.Provider, { value: ports }, h(SlotFrame, { data, id: 'main', hint: 'Ask for controls.' }))
  }
  async function open(text) {
    const seen = []
    const tools = { async callTool({ name, arguments: args }) { if (name === 'seen') seen.push(args); return { content: [], structuredContent: null } } }
    const data = { values: { speed: 2 }, valuesRev: 1, ports: PORTS, slots: { main: { drawings: [{ name: 'Scene', text, before: { speed: 2 }, validated: true, validationErrors: [] }], open: 'Scene', rev: 1, seen: { rev: 0, errors: [] } } } }
    root = createRoot(document.body.appendChild(document.createElement('div')))
    await act(async () => { root.render(h(CallProvider, { tools }, h(ChangeProvider, { value: changeCounter() }, h(Page, { data })))) })
    await vi.waitFor(() => { expect(seen).toHaveLength(1) })
    return seen[0]
  }

  it('draws the Stage of a drawing next to a Knob, with no error for the agent', async () => {
    const seen = await open('root = Card([Stage("Orbit", [{kind: "ellipse", x: 70, y: 35, width: 20, height: 20, fill: "var(--primary)"}]), Knob("speed")])')
    expect(seen).toEqual({ rev: 1, errors: [], slot: 'main' })
    expect(document.querySelector('.sl-frame svg ellipse')).not.toBeNull()
    expect(document.querySelector('.sl-frame .sl-knob')).not.toBeNull()
  })

  it('sends the error of a wrong shape to the host', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const seen = await open('root = Card([Stage("Broken", [{kind: "rect", x: 1, y: 1}])])')
    expect(seen.errors.length).toBeGreaterThan(0)
  })
})
