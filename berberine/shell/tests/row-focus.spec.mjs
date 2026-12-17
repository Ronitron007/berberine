/**
 * The focus of the Widgets tab of main (spec main_widget, part main_widget.widgets.list, unit main.rows). When Details of
 * a row opens the detail, the focus goes to Back of the detail. When Back closes the detail, the focus goes to the body
 * of the row.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let WidgetBoard
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ WidgetBoard } = await import('../src/main-widget/widget-board.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const widgets = [
  { slug: 'first', title: 'First', status: { kind: 'live' }, agent: false, window: 'shown', windowData: { layer: 'top', locked: false } },
  { slug: 'second', title: 'Second', status: { kind: 'live' }, agent: false, window: 'hidden', windowData: { layer: 'top', locked: false } },
]

async function click(element) {
  await act(async () => {
    element.click()
    await new Promise((done) => { setTimeout(done, 0) })
  })
}

describe('main_widget.widgets: the focus of the detail', () => {
  it('goes to Back when the detail opens, and back to the row when it closes', async () => {
    const tools = { callTool: () => Promise.resolve({ content: [], structuredContent: { ok: false, code: 'unavailable', message: 'no host' } }) }
    const node = document.createElement('div')
    document.body.append(node)
    const root = createRoot(node)
    act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets, onChanged: () => {} }))) })
    mounted = { root, node }
    const row = () => node.querySelector('[data-brne=widget-row][data-slug="second"]')
    const details = row().querySelector('[data-brne=details]')
    details.focus()
    await click(details)
    expect(row().dataset.open).toBe('true')
    expect(document.activeElement).toBe(row().querySelector('[data-brne=detail-back]'))
    await click(row().querySelector('[data-brne=detail-back]'))
    expect(row().dataset.open).toBe('false')
    expect(document.activeElement).toBe(row().querySelector('[data-brne=row-toggle]'))
  })
})
