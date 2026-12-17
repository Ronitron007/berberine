/**
 * The row of a widget with a stale page (spec skins, part skins.old_pages, unit skins.stale_pages). The row keeps its
 * group. Its tools show Reload before Turn off, the eye, and Details, and Reload calls the action reload of main. A row with no
 * stale page has no such Reload. The detail view shows one line that says that the page comes from an older build of
 * the app, and Reload. The check renders the board with a tool provider that records each call.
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

const windowData = { layer: 'top', locked: false }
const widgets = [
  { slug: 'stale', title: 'Stale', status: { kind: 'live' }, agent: true, window: 'shown', windowData, stalePage: true },
  { slug: 'fresh', title: 'Fresh', status: { kind: 'live' }, agent: true, window: 'shown', windowData },
]

function render() {
  const calls = []
  const tools = {
    callTool: ({ name, arguments: args }) => {
      calls.push({ name, args })
      if (name === 'widget') return Promise.resolve({ content: [], structuredContent: { ok: true, slug: args.slug, rows: [] } })
      return Promise.resolve({ content: [], structuredContent: { ok: true } })
    },
  }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets, onChanged: () => {} }))) })
  mounted = { root, node }
  return { node, calls }
}

const row = (node, slug) => node.querySelector(`[data-brne=widget-row][data-slug="${slug}"]`)

describe('skins.old_pages: the row of a widget with a stale page', () => {
  it('keeps its group and shows Reload before Turn off, the eye, and Details', () => {
    const { node } = render()
    const stale = row(node, 'stale')
    expect(stale.dataset.group).toBe('on-screen')
    const tools = [...stale.querySelectorAll('.brnem-row-tools > *')].map((tool) => tool.dataset.brne)
    expect(tools).toEqual(['stale-reload', 'row-turn-off', 'eye', 'details'])
    expect(row(node, 'fresh').querySelector('[data-brne=stale-reload]')).toBe(null)
  })

  it('calls reload of main for the slug', async () => {
    const { node, calls } = render()
    await act(async () => {
      row(node, 'stale').querySelector('[data-brne=stale-reload]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    expect(calls.filter((call) => call.name !== 'widget')).toEqual([{ name: 'reload', args: { slug: 'stale' } }])
  })

  it('gives the detail view the line of a stale page and Reload', async () => {
    const { node, calls } = render()
    await act(async () => {
      row(node, 'stale').querySelector('[data-brne=details]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    const view = node.querySelector('[data-brne=widget-details]')
    expect(view.querySelector('[data-brne=stale-page]')?.textContent).toMatch(/older build of the app/)
    await act(async () => {
      view.querySelector('[data-brne=controls] [data-brne=reload]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    expect(calls.filter((call) => call.name === 'reload')).toEqual([{ name: 'reload', args: { slug: 'stale' } }])
  })

  it('gives the detail view of a widget with no stale page no such line and no Reload', async () => {
    const { node } = render()
    await act(async () => {
      row(node, 'fresh').querySelector('[data-brne=details]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    const view = node.querySelector('[data-brne=widget-details]')
    expect(view.querySelector('[data-brne=stale-page]')).toBe(null)
    expect(view.querySelector('[data-brne=controls] [data-brne=reload]')).toBe(null)
  })
})
