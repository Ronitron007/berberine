/**
 * The eye of a tile of the Widgets tab of main (spec main_widget, part main_widget.widgets, unit main.tiles). The eye of
 * a tile on screen calls hide, and the eye of a hidden tile calls show. The eye of a tile that is off does nothing: it
 * calls no action. The check renders the board with a tool provider that records each call.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', () => ({ useChangeCount: () => 0, usePageVisible: () => true }))

let WidgetBoard
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ WidgetBoard } = await import('../src/main-widget/widget-board.tsx'))
  ;({ CallProvider } = await import('../src/main-widget/call.tsx'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const windowData = { layer: 'top', locked: false }
const widgets = [
  { slug: 'shown', title: 'Shown', status: { kind: 'live' }, agent: false, window: 'shown', windowData },
  { slug: 'hidden', title: 'Hidden', status: { kind: 'live' }, agent: false, window: 'hidden', windowData },
  { slug: 'off', status: { kind: 'turned-off' }, agent: false, turnedOff: true },
]

function render() {
  const calls = []
  const tools = { callTool: ({ name, arguments: args }) => { calls.push({ name, args }); return Promise.resolve({ content: [], structuredContent: { ok: true } }) } }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets, onChanged: () => {} }))) })
  mounted = { root, node }
  return { node, calls }
}

async function clickEye(node, slug) {
  await act(async () => {
    node.querySelector(`[data-brne=widget-row][data-slug="${slug}"] [data-brne=eye]`).click()
    await new Promise((done) => { setTimeout(done, 0) })
  })
}

describe('main_widget.widgets: the eye of a tile', () => {
  it('hides a window that shows, and shows a hidden window', async () => {
    const { node, calls } = render()
    await clickEye(node, 'shown')
    await clickEye(node, 'hidden')
    expect(calls).toEqual([{ name: 'hide', args: { slug: 'shown' } }, { name: 'show', args: { slug: 'hidden' } }])
  })

  it('calls nothing on a tile that is off', async () => {
    const { node, calls } = render()
    const tile = node.querySelector('[data-brne=widget-row][data-slug="off"]')
    expect(tile.dataset.face).toBe('off')
    await clickEye(node, 'off')
    expect(calls).toEqual([])
  })
})

describe('main_widget.widgets: the count of the board head', () => {
  it('counts each window that Hide all hides, a failed card included, out of each widget', () => {
    const failed = { slug: 'failed', status: { kind: 'failed', reason: 'it threw' }, agent: true, window: 'shown', windowData }
    const calls = []
    const tools = { callTool: ({ name, arguments: args }) => { calls.push({ name, args }); return Promise.resolve({ content: [], structuredContent: { ok: true } }) } }
    const node = document.createElement('div')
    document.body.append(node)
    const root = createRoot(node)
    act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets: [...widgets, failed], onChanged: () => {} }))) })
    mounted = { root, node }
    expect(node.querySelector('[data-brne=on-screen]').textContent).toBe('On screen · 2 of 4')
  })
})
