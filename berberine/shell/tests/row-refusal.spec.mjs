/**
 * The refusal of a row control of the Widgets tab of main (spec main_widget, part main_widget.widgets.list, unit
 * main.rows). A refused control of a row shows the text of the refusal and its next step as an alert. The alert is
 * outside the body of the row, so the aria-label of the body does not hide it. Show all calls each widget of its group
 * after a refusal, and shows each refusal. A row that moves to the group Needs attention keeps its node and its refusal.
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

const widgets = [{ slug: 'shown', title: 'Shown', status: { kind: 'live' }, agent: false, window: 'shown', windowData: { layer: 'top', locked: false } }]
const refusal = { ok: false, code: 'no-window', message: 'The widget has no window now.', nextStep: 'Turn the widget on, then try again.' }

describe('main_widget.widgets.list: the refusal of a row control', () => {
  it('shows the text and the next step as an alert outside the body of the row', async () => {
    const tools = { callTool: () => Promise.resolve({ content: [], structuredContent: refusal }) }
    const node = document.createElement('div')
    document.body.append(node)
    const root = createRoot(node)
    act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets, onChanged: () => {} }))) })
    mounted = { root, node }
    const row = node.querySelector('[data-brne=widget-row][data-slug="shown"]')
    await act(async () => {
      row.querySelector('[data-brne=eye]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    const alert = row.querySelector('[role=alert]')
    expect(alert?.textContent).toContain(refusal.message)
    expect(alert?.textContent).toContain(refusal.nextStep)
    expect(row.querySelector('[data-brne=row-toggle]').contains(alert)).toBe(false)
  })

  it('keeps the refusal when the row moves to the group Needs attention', async () => {
    const tools = { callTool: () => Promise.resolve({ content: [], structuredContent: refusal }) }
    const node = document.createElement('div')
    document.body.append(node)
    const root = createRoot(node)
    const board = (list) => h(CallProvider, { tools }, h(WidgetBoard, { widgets: list, onChanged: () => {} }))
    act(() => { root.render(board(widgets)) })
    mounted = { root, node }
    const row = node.querySelector('[data-brne=widget-row][data-slug="shown"]')
    await act(async () => {
      row.querySelector('[data-brne=eye]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    act(() => { root.render(board([{ ...widgets[0], status: { kind: 'failed', reason: 'it threw' } }])) })
    const moved = node.querySelector('[data-brne=widget-row][data-slug="shown"]')
    expect(moved.dataset.group).toBe('attention')
    expect(moved).toBe(row)
    expect(moved.querySelector('[role=alert]')?.textContent).toContain(refusal.message)
  })

  it('Show all calls each widget after a refusal, and shows each refusal', async () => {
    const hidden = (slug) => ({ slug, status: { kind: 'live' }, agent: false, window: 'hidden', windowData: { layer: 'top', locked: false } })
    const calls = []
    const tools = { callTool: ({ name, arguments: args }) => { calls.push({ name, args }); return Promise.resolve({ content: [], structuredContent: { ...refusal, message: `refused ${args.slug}` } }) } }
    const node = document.createElement('div')
    document.body.append(node)
    const root = createRoot(node)
    act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets: [hidden('one'), hidden('two')], onChanged: () => {} }))) })
    mounted = { root, node }
    await act(async () => {
      node.querySelector('[data-brne=show-all]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    expect(calls).toEqual([{ name: 'show', args: { slug: 'one', keepMinimised: true } }, { name: 'show', args: { slug: 'two', keepMinimised: true } }])
    const text = node.querySelector('[data-brne=control-error][role=alert]')?.textContent ?? ''
    expect(text).toContain('refused one')
    expect(text).toContain('refused two')
  })
})
