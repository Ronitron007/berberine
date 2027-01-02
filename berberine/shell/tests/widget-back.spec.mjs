import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

const WIDGET = { slug: 'groceries', title: 'Groceries', status: { kind: 'live' }, agent: true, windowData: { layer: 'top', locked: false } }
const DETAIL = { ok: true, slug: 'groceries', state: { rev: 1, data: {} }, rows: [] }

let Back
let CallProvider
let finish
let running
let turn
let mounted
const bridge = { ready: vi.fn(), turning: vi.fn(), done: vi.fn() }

beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  HTMLImageElement.prototype.decode = async () => {}
  ;({ Back } = await import('../src/back/back.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

beforeEach(() => {
  for (const call of Object.values(bridge)) call.mockClear()
  window.berberineBack = { ...bridge, onTurn: (listener) => { turn = listener; return () => {} } }
  running = []
  Element.prototype.getAnimations = () => running
  Element.prototype.animate = vi.fn(() => {
    const turned = {}
    turned.finished = new Promise((done, stop) => { finish = done; turned.cancel = vi.fn(() => { running = running.filter((item) => item !== turned); stop(new Error('cancelled')) }) })
    running.push(turned)
    return turned
  })
})

afterEach(() => {
  act(() => { mounted.root.unmount() })
  mounted.node.remove()
  for (const mark of ['side', 'turning']) delete document.documentElement.dataset[mark]
})

const page = () => ({ ...document.documentElement.dataset })
const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 0) }) })

async function open(answers) {
  const node = document.createElement('div')
  document.body.append(node)
  mounted = { node, root: createRoot(node) }
  const tools = { callTool: async ({ name }) => ({ content: [], structuredContent: answers[name] }) }
  act(() => { mounted.root.render(h(CallProvider, { tools }, h(Back, { slug: 'groceries' }))) })
  await settle()
  return node
}

const escape = (target) => { act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) }) }

describe('window_manager.back: the settings on the back of a widget', () => {
  it('shows the settings of its own widget, with no way to the list and no Minimise of its own window', async () => {
    const node = await open({ widgets: [WIDGET, { ...WIDGET, slug: 'other', title: 'Other' }], widget: DETAIL })
    expect(node.textContent).toContain('Groceries')
    expect(node.textContent).not.toContain('Other')
    expect(node.querySelector('[data-brne=detail-back]')).toBeNull()
    expect(node.textContent).not.toMatch(/Minimise/u)
    expect(bridge.ready).toHaveBeenCalled()
  })

  it('is ready with a reason when the widget is not in the list', async () => {
    const node = await open({ widgets: [], widget: DETAIL })
    expect(node.querySelector('[role=alert]').textContent).toContain('does not list this widget')
    expect(bridge.ready).toHaveBeenCalledTimes(1)
  })

  it('tells Electron main that the turn starts, and rests on the back after it', async () => {
    await open({ widgets: [WIDGET], widget: DETAIL })
    turn({ to: 'back', ms: 420, image: 'data:image/png;base64,AA' })
    await settle()
    expect(bridge.turning).toHaveBeenCalledTimes(1)
    expect(page()).toMatchObject({ side: 'back', turning: 'back' })
    finish()
    await settle()
    expect(page()).toEqual({ side: 'back' })
  })

  it('swaps with no animation in 0 ms, and drops a turn that it cannot read', async () => {
    await open({ widgets: [WIDGET], widget: DETAIL })
    turn({ to: 'sideways', ms: 420 })
    turn({ to: 'back', ms: 0 })
    await settle()
    expect(Element.prototype.animate).not.toHaveBeenCalled()
    expect(page()).toEqual({ side: 'back' })
    expect(bridge.turning).toHaveBeenCalledTimes(1)
  })

  it('keeps the turn back whole when it starts before the turn over ended', async () => {
    await open({ widgets: [WIDGET], widget: DETAIL })
    turn({ to: 'back', ms: 420, image: 'data:image/png;base64,AA' })
    await settle()
    turn({ to: 'front', ms: 420, image: 'data:image/png;base64,AA' })
    await settle()
    expect(page()).toEqual({ side: 'front', turning: 'front' })
  })

  it('stays on the back at Escape while it asks before a Remove', async () => {
    const node = await open({ widgets: [WIDGET], widget: DETAIL })
    act(() => { [...node.querySelectorAll('button')].find((button) => button.textContent === 'Remove').click() })
    expect(node.querySelector('[role=alertdialog]')).not.toBeNull()
    escape(document.body)
    expect(bridge.done).not.toHaveBeenCalled()
  })

  it('goes back at Escape, but not while a name is edited', async () => {
    const node = await open({ widgets: [WIDGET], widget: DETAIL })
    act(() => { node.querySelector('[data-brne=name]').click() })
    escape(node.querySelector('[data-brne=name-field]'))
    expect(bridge.done).not.toHaveBeenCalled()
    escape(document.body)
    expect(bridge.done).toHaveBeenCalledTimes(1)
  })
})
