/**
 * The eye and the row click of the Widgets tab of main (spec main_widget, part main_widget.widgets.list, unit main.rows).
 * The eye of a row on screen calls minimise, and the eye of a minimised row calls open. A row of the group Off has Turn on in
 * place of the eye. Each other row has Turn off before the eye. While its call waits, the eye keeps the focus and calls
 * nothing more (dock.eye.rules). A click on a row opens its detail in each group, and calls no action of a window. Open in
 * the menu of a row and in the detail opens the window, or brings a window on screen to the front. Open all opens each minimised widget, and Minimise all minimises each widget on
 * screen. The check renders the board with a tool provider that records each call.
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

const windowData = { layer: 'top', locked: false, minimised: false }
const widgets = [
  { slug: 'shown', title: 'Shown', status: { kind: 'live' }, agent: false, windowData },
  { slug: 'docked', title: 'Docked', status: { kind: 'live' }, agent: false, windowData: { ...windowData, minimised: true } },
  { slug: 'off', status: { kind: 'turned-off' }, agent: false, turnedOff: true },
]

function render(answer = () => Promise.resolve({ content: [], structuredContent: { ok: true } }), shown = widgets) {
  const calls = []
  const tools = { callTool: ({ name, arguments: args }) => { calls.push({ name, args }); return answer() } }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets: shown, onChanged: () => {} }))) })
  mounted = { root, node }
  return { node, calls }
}

async function clickEye(node, slug) {
  await act(async () => {
    node.querySelector(`[data-brne=widget-row][data-slug="${slug}"] [data-brne=eye]`).click()
    await new Promise((done) => { setTimeout(done, 0) })
  })
}

describe('main_widget.widgets.list: the eye of a row', () => {
  it('minimises a window on screen, and opens a minimised window', async () => {
    const { node, calls } = render()
    await clickEye(node, 'shown')
    await clickEye(node, 'docked')
    expect(calls).toEqual([{ name: 'minimise', args: { slug: 'shown' } }, { name: 'open', args: { slug: 'docked' } }])
  })

  it('keeps the focus while its call waits, and calls nothing more until the call ends', async () => {
    let release
    const { node, calls } = render(() => new Promise((done) => { release = () => { done({ content: [], structuredContent: { ok: true } }) } }))
    const eye = () => node.querySelector('[data-brne=widget-row][data-slug="shown"] [data-brne=eye]')
    eye().focus()
    // Space and Enter on a focused button give a click.
    await clickEye(node, 'shown')
    expect(eye().disabled).toBe(false)
    expect(eye().getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(eye())
    await clickEye(node, 'shown')
    expect(calls).toHaveLength(1)
    await act(async () => {
      release()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    expect(document.activeElement).toBe(eye())
    expect(eye().getAttribute('aria-disabled')).toBe('false')
    await clickEye(node, 'shown')
    expect(calls).toEqual([{ name: 'minimise', args: { slug: 'shown' } }, { name: 'minimise', args: { slug: 'shown' } }])
  })

  it('gives a row of the group Off Turn on in place of the eye', async () => {
    const { node, calls } = render()
    const row = node.querySelector('[data-brne=widget-row][data-slug="off"]')
    expect(row.dataset.group).toBe('off')
    expect(row.querySelector('[data-brne=eye]')).toBe(null)
    await act(async () => {
      row.querySelector('[data-brne=turn-on]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    expect(calls).toEqual([{ name: 'turnOn', args: { slug: 'off' } }])
  })
})

describe('main_widget.widgets.list: Turn off of a row', () => {
  const turnOff = (node, slug) => node.querySelector(`[data-brne=widget-row][data-slug="${slug}"] [data-brne=row-turn-off]`)

  it('turns the widget off from its row, and a row of the group Off has no Turn off', async () => {
    const { node, calls } = render()
    expect(turnOff(node, 'off')).toBe(null)
    for (const slug of ['shown', 'docked']) {
      await act(async () => {
        turnOff(node, slug).click()
        await new Promise((done) => { setTimeout(done, 0) })
      })
    }
    expect(calls).toEqual(['shown', 'docked'].map((slug) => ({ name: 'turnOff', args: { slug } })))
  })

  it('calls nothing for the second click of a double click, which lands on the next row', async () => {
    const { node, calls } = render()
    const click = (slug, detail) => act(async () => {
      turnOff(node, slug).dispatchEvent(new MouseEvent('click', { bubbles: true, detail }))
      await new Promise((done) => { setTimeout(done, 0) })
    })
    await click('shown', 1)
    await click('docked', 2)
    expect(calls).toEqual([{ name: 'turnOff', args: { slug: 'shown' } }])
  })

  it('calls nothing more while its call waits', async () => {
    let release
    const { node, calls } = render(() => new Promise((done) => { release = () => { done({ content: [], structuredContent: { ok: true } }) } }))
    act(() => { turnOff(node, 'shown').click() })
    expect(turnOff(node, 'shown').getAttribute('aria-disabled')).toBe('true')
    act(() => { turnOff(node, 'shown').click() })
    await clickEye(node, 'shown')
    expect(calls).toEqual([{ name: 'turnOff', args: { slug: 'shown' } }])
    await act(async () => {
      release()
      await new Promise((done) => { setTimeout(done, 0) })
    })
  })
})

const failed = { slug: 'failed', title: 'Failed', status: { kind: 'failed', reason: 'it threw' }, agent: true, windowData }
const face = (node, slug) => node.querySelector(`[data-brne=widget-row][data-slug="${slug}"]`)
/** The calls that change a widget: the detail also reads the query `widget`. */
const actions = (calls) => calls.filter(({ name }) => name !== 'widget')

async function click(element, detail = 1) {
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }))
    await new Promise((done) => { setTimeout(done, 0) })
  })
}

describe('main_widget.widgets.list: a click on a row', () => {
  it.each([['shown', 'on-screen'], ['docked', 'minimised'], ['off', 'off'], ['failed', 'attention']])('opens the detail of %s in the group %s, and calls no action', async (slug, group) => {
    const { node, calls } = render(undefined, [...widgets, failed])
    if (group === 'off') await click(node.querySelector('[data-brne=group-head][data-group=off]'))
    expect(face(node, slug).dataset.group).toBe(group)
    const body = face(node, slug).querySelector('[data-brne=row-toggle]')
    expect(body.tagName).toBe('BUTTON')
    expect(body.getAttribute('aria-label')).toMatch(/^Details of /)
    await click(body)
    expect(face(node, slug).dataset.open).toBe('true')
    expect(face(node, slug).querySelector('[data-brne=widget-details]')).not.toBe(null)
    expect(actions(calls)).toEqual([])
    await click(face(node, slug).querySelector('[data-brne=detail-back]'))
    expect(document.activeElement).toBe(face(node, slug).querySelector('[data-brne=row-toggle]'))
  })

  it('does not press a control of the detail with the second click of a double click', async () => {
    const { node, calls } = render()
    await click(face(node, 'shown').querySelector('[data-brne=row-toggle]'))
    const turnOff = () => face(node, 'shown').querySelector('[data-brne=controls] [data-brne=turn-off]')
    await click(turnOff(), 2)
    expect(actions(calls)).toEqual([])
    await click(turnOff())
    expect(actions(calls)).toEqual([{ name: 'turnOff', args: { slug: 'shown' } }])
  })
})

describe('main_widget.widgets.list: Open in the menu of a row and in the detail', () => {
  const opens = [['docked', { slug: 'docked' }], ['shown', { slug: 'shown', front: true }]]

  it.each(opens)('opens %s from the menu', async (slug, args) => {
    const { node, calls } = render()
    act(() => { face(node, slug).querySelector('[data-brne=row]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })) })
    const first = document.querySelector('[data-brne=row-menu-item]')
    expect(first.textContent).toBe('Open')
    await click(first)
    expect(actions(calls)).toEqual([{ name: 'open', args }])
  })

  it.each(opens)('opens %s from the detail', async (slug, args) => {
    const { node, calls } = render()
    await click(face(node, slug).querySelector('[data-brne=row-toggle]'))
    const open = [...face(node, slug).querySelectorAll('[data-brne=controls] button')].find((button) => button.textContent === 'Open')
    await click(open)
    expect(actions(calls)).toEqual([{ name: 'open', args }])
  })
})

describe('main_widget.widgets.list: Open all and Minimise all of a group', () => {
  it('opens each minimised window, and minimises each window on screen', async () => {
    const other = { ...widgets[1], slug: 'docked-too', title: 'Docked too' }
    const { node, calls } = render(undefined, [...widgets, other])
    await act(async () => {
      node.querySelector('[data-brne=group-head][data-group=minimised] [data-brne=open-all]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    await act(async () => {
      node.querySelector('[data-brne=group-head][data-group=on-screen] [data-brne=minimise-all]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    expect(calls).toEqual([{ name: 'open', args: { slug: 'docked' } }, { name: 'open', args: { slug: 'docked-too' } }, { name: 'minimise', args: { slug: 'shown' } }])
  })

  it('gives each line the name and the count of its group, and no line to an empty group', () => {
    const failed = { slug: 'failed', status: { kind: 'failed', reason: 'it threw' }, agent: true, windowData }
    const { node } = render(undefined, [...widgets, failed])
    const lines = [...node.querySelectorAll('[data-brne=group-head]')].map((line) => line.textContent)
    expect(lines).toEqual(['Needs attention · 1', 'On screen · 1Minimise all', 'Minimised · 1Open all', 'Off · 1off'])
  })
})
