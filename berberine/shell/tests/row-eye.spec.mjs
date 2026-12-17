/**
 * The eye and the row jobs of the Widgets tab of main (spec main_widget, part main_widget.widgets.list, unit main.rows).
 * The eye of a row on screen calls hide, and the eye of a hidden row calls show. A row of the group Off has Turn on in
 * place of the eye. Each other row has Turn off before the eye. While its call waits, the eye keeps the focus and calls
 * nothing more (dock.eye.rules). A click on the body of a row does the job of its group: show for Hidden and In dock,
 * show with front for On screen, and nothing for Off. Show all of Hidden calls show with keepMinimised; Show all of In dock puts each window on screen. The check
 * renders the board with a tool provider that records each call.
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
  { slug: 'shown', title: 'Shown', status: { kind: 'live' }, agent: false, window: 'shown', windowData },
  { slug: 'hidden', title: 'Hidden', status: { kind: 'live' }, agent: false, window: 'hidden', windowData },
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
  it('hides a window that shows, and shows a hidden window', async () => {
    const { node, calls } = render()
    await clickEye(node, 'shown')
    await clickEye(node, 'hidden')
    expect(calls).toEqual([{ name: 'hide', args: { slug: 'shown' } }, { name: 'show', args: { slug: 'hidden' } }])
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
    expect(calls).toEqual([{ name: 'hide', args: { slug: 'shown' } }, { name: 'hide', args: { slug: 'shown' } }])
  })

  it('gives a row of the group Off Turn on in place of the eye, and no body job', async () => {
    const { node, calls } = render()
    const row = node.querySelector('[data-brne=widget-row][data-slug="off"]')
    expect(row.dataset.group).toBe('off')
    expect(row.querySelector('[data-brne=eye]')).toBe(null)
    expect(row.querySelector('[data-brne=row-toggle]')).toBe(null)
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
    const { node, calls } = render(undefined, [...widgets, docked])
    expect(turnOff(node, 'off')).toBe(null)
    for (const slug of ['shown', 'hidden', 'docked']) {
      await act(async () => {
        turnOff(node, slug).click()
        await new Promise((done) => { setTimeout(done, 0) })
      })
    }
    expect(calls).toEqual(['shown', 'hidden', 'docked'].map((slug) => ({ name: 'turnOff', args: { slug } })))
  })

  it('calls nothing for the second click of a double click, which lands on the next row', async () => {
    const { node, calls } = render(undefined, [...widgets, docked])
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

/** Click the body of the row of `slug`, and let its call run. */
async function clickBody(node, slug) {
  await act(async () => {
    node.querySelector(`[data-brne=widget-row][data-slug="${slug}"] [data-brne=row-toggle]`).click()
    await new Promise((done) => { setTimeout(done, 0) })
  })
}

const docked = { slug: 'docked', title: 'Docked', status: { kind: 'live' }, agent: false, window: 'shown', windowData: { ...windowData, minimised: true } }

describe('main_widget.widgets.list: the job of a row click', () => {
  it('shows a hidden and a docked window, and brings a window on screen to the front', async () => {
    const { node, calls } = render(undefined, [...widgets, docked])
    await clickBody(node, 'hidden')
    await clickBody(node, 'docked')
    await clickBody(node, 'shown')
    expect(calls).toEqual([{ name: 'show', args: { slug: 'hidden' } }, { name: 'show', args: { slug: 'docked' } }, { name: 'show', args: { slug: 'shown', front: true } }])
  })
})

describe('main_widget.widgets.list: Show all and Hide all of a group', () => {
  it('calls show with keepMinimised for each hidden window, a minimised one included', async () => {
    const chip = { slug: 'chip', title: 'Chip', status: { kind: 'live' }, agent: false, window: 'hidden', windowData: { ...windowData, minimised: true } }
    const { node, calls } = render(undefined, [...widgets, chip])
    await act(async () => {
      node.querySelector('[data-brne=group-head][data-group=hidden] [data-brne=show-all]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    expect(calls).toEqual([{ name: 'show', args: { slug: 'hidden', keepMinimised: true } }, { name: 'show', args: { slug: 'chip', keepMinimised: true } }])
  })

  it('puts each docked window on screen, and hides each window on screen', async () => {
    const { node, calls } = render(undefined, [...widgets, docked])
    await act(async () => {
      node.querySelector('[data-brne=group-head][data-group=in-dock] [data-brne=show-all]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    await act(async () => {
      node.querySelector('[data-brne=group-head][data-group=on-screen] [data-brne=hide-all]').click()
      await new Promise((done) => { setTimeout(done, 0) })
    })
    expect(calls).toEqual([{ name: 'show', args: { slug: 'docked' } }, { name: 'hide', args: { slug: 'shown' } }])
  })

  it('gives each line the name and the count of its group, and no line to an empty group', () => {
    const failed = { slug: 'failed', status: { kind: 'failed', reason: 'it threw' }, agent: true, window: 'shown', windowData }
    const { node } = render(undefined, [...widgets, failed])
    const lines = [...node.querySelectorAll('[data-brne=group-head]')].map((line) => line.textContent)
    expect(lines).toEqual(['Needs attention · 1', 'On screen · 1Hide all', 'Hidden · 1Show all', 'Off · 1off'])
  })
})
