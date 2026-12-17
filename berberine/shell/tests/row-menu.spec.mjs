/**
 * The right-click menu of a row of the Widgets tab (spec main_widget, part main_widget.widgets.list). Each row has its
 * own layer, so a menu inside a row would be under the rows below it.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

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

const widgets = ['first', 'second'].map((slug) => ({
  slug, title: slug, status: { kind: 'live' }, agent: false, window: 'hidden', windowData: { layer: 'top', locked: false },
}))

it('opens outside the rows, and Escape closes it and gives the focus back to its row', async () => {
  const tools = { callTool: () => Promise.resolve({ content: [], structuredContent: { ok: false, code: 'unavailable', message: 'no host' } }) }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  mounted = { root, node }
  act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets, onChanged: () => {} }))) })
  const row = node.querySelector('[data-brne=widget-row][data-slug="first"] [data-brne=row]')
  await act(async () => { row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })) })
  const menu = document.querySelector('[data-brne=row-menu]')
  expect(menu).not.toBeNull()
  expect(node.contains(menu)).toBe(false)
  expect(document.activeElement).toBe(menu.querySelector('[role=menuitem]'))
  await act(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
  expect(document.querySelector('[data-brne=row-menu]')).toBeNull()
  expect(document.activeElement).toBe(row.querySelector('[data-brne=row-toggle]'))
})
