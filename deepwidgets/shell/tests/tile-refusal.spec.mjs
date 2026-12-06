/**
 * The refusal of a tile control of the Widgets tab of main (spec main_widget, part main_widget.widgets, unit main.tiles).
 * A refused control of a tile shows the text of the refusal and its next step as an alert. The alert is outside the body
 * of the tile, so the aria-label of the body does not hide it.
 * Run: corepack pnpm exec vitest run --root deepwidgets/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@deepwidgets/widget-kit', () => ({ useChangeCount: () => 0, usePageVisible: () => true }))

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

const widgets = [{ slug: 'shown', title: 'Shown', status: { kind: 'live' }, agent: false, window: 'shown', windowData: { layer: 'top', locked: false } }]
const refusal = { ok: false, code: 'no-window', message: 'The widget has no window now.', nextStep: 'Turn the widget on, then try again.' }

describe('main_widget.widgets: the refusal of a tile control', () => {
  it('shows the text and the next step as an alert outside the body of the tile', async () => {
    const tools = { callTool: () => Promise.resolve({ content: [], structuredContent: refusal }) }
    const node = document.createElement('div')
    document.body.append(node)
    const root = createRoot(node)
    act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets, onChanged: () => {} }))) })
    mounted = { root, node }
    const tile = node.querySelector('[data-dw=widget-row][data-slug="shown"]')
    await act(async () => {
      tile.querySelector('[data-dw=eye]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    const alert = tile.querySelector('[role=alert]')
    expect(alert?.textContent).toContain(refusal.message)
    expect(alert?.textContent).toContain(refusal.nextStep)
    expect(tile.querySelector('[data-dw=row-toggle]').contains(alert)).toBe(false)
  })
})
