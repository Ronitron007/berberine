import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let WidgetBoard
let CallProvider
let WidgetSchema
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ WidgetBoard } = await import('../src/main-widget/widget-board.tsx'))
  ;({ WidgetSchema } = await import('../src/main-widget/schema.ts'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const windowData = { layer: 'top', locked: false, minimised: false }
const sent = [
  { slug: 'held', title: 'Held', status: { kind: 'failed', reason: 'its saved data cannot be read', dataHeld: true }, agent: true, windowData },
  { slug: 'broken', title: 'Broken', status: { kind: 'failed', reason: 'it threw' }, agent: true, windowData },
  { slug: 'fine', title: 'Fine', status: { kind: 'live' }, agent: true, windowData },
]

function mount() {
  const calls = []
  const tools = { callTool: ({ name, arguments: args }) => { calls.push({ name, args }); return Promise.resolve({ content: [], structuredContent: { ok: true } }) } }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  mounted = { root, node }
  act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets: sent.map((widget) => WidgetSchema.parse(widget)), onChanged: () => {} }))) })
  const row = (slug) => node.querySelector(`[data-brne=widget-row][data-slug="${slug}"]`)
  const click = (slug, name) => act(async () => {
    row(slug).querySelector(`[data-brne=${name}]`).click()
    await new Promise((done) => { setTimeout(done, 0) })
  })
  return { row, click, started: () => calls.filter(({ name }) => name === 'startFresh') }
}

describe('one_bad_record.start_fresh: the button', () => {
  it('shows only for a held widget, in place of Reload', async () => {
    const { row, click } = mount()
    const buttons = (slug) => ['start-fresh', 'reload'].filter((name) => row(slug).querySelector(`[data-brne=${name}]`) !== null)
    expect([buttons('held'), buttons('broken'), buttons('fine')]).toEqual([['start-fresh'], ['reload'], []])
    for (const slug of ['held', 'broken', 'fine']) {
      const before = buttons(slug)
      await click(slug, 'row-toggle')
      expect(buttons(slug)).toEqual(before)
      await click(slug, 'detail-back')
    }
  })

  it('asks first, says that the old data stays, and starts only after the confirm', async () => {
    const { row, click, started } = mount()
    await click('held', 'start-fresh')
    const box = row('held').querySelector('[role=alertdialog]')
    expect(box.textContent).toContain('The old data stays')
    expect(started()).toEqual([])
    await click('held', 'start-fresh-confirm-button')
    expect(started()).toEqual([{ name: 'startFresh', args: { slug: 'held' } }])
  })

  it('Cancel starts nothing', async () => {
    const { row, started } = mount()
    act(() => { row('held').querySelector('[data-brne=start-fresh]').click() })
    act(() => { [...row('held').querySelectorAll('[role=alertdialog] button')].find((button) => button.textContent === 'Cancel').click() })
    expect(row('held').querySelector('[role=alertdialog]')).toBeNull()
    expect(started()).toEqual([])
  })
})
