/**
 * Settings… of a dock item (spec dock, part dock.window.menu). Electron main dispatches the DOM event
 * `berberine-panel-detail` with the slug in the page of main. The Panel then shows its first tab, the Widgets tab, and
 * the Widgets tab opens the detail of the slug. The filter clears, so it can not hide the detail. A slug that is not in
 * the list yet opens when it comes, and a Back of the operator ends that wait. Electron main sends the event again until
 * its script finds the detail, because the board mounts after the first show of the panel (`berberine-panel-detail.ts`).
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let WidgetBoard
let DETAIL_EVENT
let PanelTabs
let CallProvider
let detailScript
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ WidgetBoard, DETAIL_EVENT } = await import('../src/main-widget/widget-board.tsx'))
  ;({ PanelTabs } = await import('../src/main-widget/library.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
  ;({ detailScript } = await import('../../../apps/desktop/src/berberine-panel-detail.ts'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

/** A tool provider that never answers: the detail shows its loading state, which is enough here. */
const tools = { callTool: () => new Promise(() => {}) }
const widget = (slug) => ({ slug, title: `Widget ${slug}`, status: { kind: 'live' }, agent: false })

function mount(element) {
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  const draw = (next) => { act(() => { root.render(h(CallProvider, { tools }, next)) }) }
  draw(element)
  mounted = { root, node }
  return { node, draw }
}

const board = (widgets) => h(WidgetBoard, { widgets, onChanged: () => {} })
const openSlugs = (node) => [...node.querySelectorAll('[data-brne=widget-row][data-open=true]')].map((row) => row.dataset.slug)
const ask = (slug) => { act(() => { window.dispatchEvent(new CustomEvent(DETAIL_EVENT, { detail: slug })) }) }

describe('dock.window.menu: Settings… opens the detail of the widget', () => {
  it('opens the detail of the slug, also when the filter hides its row', () => {
    const widgets = Array.from({ length: 12 }, (_, index) => widget(`w${String(index)}`))
    const { node } = mount(board(widgets))
    const filter = node.querySelector('[data-brne=widget-filter]')
    expect(filter).not.toBeNull()
    act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      set.call(filter, 'zzz')
      filter.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(node.querySelector('[data-slug=w5]').hidden).toBe(true)
    ask('w5')
    expect(node.querySelector('[data-brne=widget-filter]').value).toBe('')
    expect(openSlugs(node)).toEqual(['w5'])
    expect(node.querySelector('[data-slug=w5]').hidden).toBe(false)
    expect(node.querySelector('[data-brne=detail-back]')).not.toBeNull()
    // After Back, the row of the widget shows in the list: the filter is empty.
    act(() => { node.querySelector('[data-brne=detail-back]').click() })
    expect(node.querySelector('[data-slug=w5]').hidden).toBe(false)
    ask('w5')
    // A second ask moves the detail to the other widget.
    ask('w7')
    expect(openSlugs(node)).toEqual(['w7'])
  })

  it('opens the detail when the slug comes after the event, and not after a Back of the operator', () => {
    const { node, draw } = mount(board([widget('sample')]))
    ask('late')
    expect(openSlugs(node)).toEqual([])
    draw(board([widget('sample'), widget('late')]))
    expect(openSlugs(node)).toEqual(['late'])
    act(() => { node.querySelector('[data-brne=detail-back]').click() })
    expect(openSlugs(node)).toEqual([])
    ask('later')
    act(() => { node.querySelector('[data-slug=sample] [data-brne=row-toggle]').click() })
    expect(openSlugs(node)).toEqual(['sample'])
    act(() => { node.querySelector('[data-brne=detail-back]').click() })
    draw(board([widget('sample'), widget('late'), widget('later')]))
    expect(openSlugs(node)).toEqual([])
  })

  it('the script of Electron main finds no detail before the board mounts, and opens it after (event_before_mount)', () => {
    const run = () => new Function(`return ${detailScript('sample')}`)()
    expect(run()).toBe(false)
    const { node } = mount(board([widget('sample'), widget('other')]))
    expect(openSlugs(node)).toEqual([])
    let shown
    act(() => { shown = run() })
    expect(shown).toBe(false)
    expect(openSlugs(node)).toEqual(['sample'])
    expect(run()).toBe(true)
  })

  it('ignores an event with no slug', () => {
    const { node } = mount(board([widget('sample')]))
    act(() => { window.dispatchEvent(new CustomEvent(DETAIL_EVENT, { detail: 3 })) })
    act(() => { window.dispatchEvent(new Event(DETAIL_EVENT)) })
    expect(openSlugs(node)).toEqual([])
  })

  it('makes the Panel show its first tab, the Widgets tab', () => {
    const tabs = [{ value: '0', title: 'Widgets', children: 'W' }, { value: '1', title: 'Activity', children: 'A' }, { value: '2', title: 'Connect', children: 'C' }, { value: '3', title: 'Settings', children: 'S' }]
    const { node } = mount(h(PanelTabs, { title: 'berberine', tabs, render: (children) => h('span', { 'data-body': children }) }))
    const active = () => node.querySelector('[data-brne=tab][data-state=active]')?.textContent
    act(() => { window.dispatchEvent(new Event('berberine-panel-connect-tab')) })
    expect(active()).toBe('Connect')
    ask('sample')
    expect(active()).toBe('Widgets')
  })
})
