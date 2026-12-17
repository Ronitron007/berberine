/**
 * The detail read of a row of the Widgets tab of main (spec main_widget, part main_widget.refresh.prefetch). A row
 * reads the query `widget` when the pointer enters it, and Details opens the detail view (main_widget.widgets.list, unit
 * main.rows). Below, a row is the row and its detail. A row that the pointer entered, and that then got a change frame
 * while it was closed, shows the loading state at the open until the new read answers (finding stale_detail_on_open of
 * the review of #257). An open row that shows an answer keeps it on screen while it reads again after a frame, and each
 * answer of a newer read replaces it, also under a burst of frames that come faster than a read answers. Only an answer
 * older than the one on screen is dropped (finding open_row_flicker of the verify of 47632b06). A failed read again keeps
 * the details on screen and shows its error beside them (finding failed_reread_wipes of the review of b3e095c7). An error
 * of an older read than the error on screen is dropped (finding older_error_wins of the review of c71d2c6c). After an error, a new
 * pointer enter or open reads again (finding error_blocks_retry). The check renders the board of the tab with one widget,
 * and replaces useChangeCount of the widget kit with a stub, and gives
 * the row a tool provider whose answers the check settles. Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ count: 0 }))

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => stub.count, usePageVisible: () => true }))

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
  stub.count = 0
})

/** A tool provider that keeps each call until the check settles it. */
function provider() {
  const calls = []
  const tools = {
    callTool: ({ name, arguments: args }) => new Promise((settle) => { calls.push({ name, args, settle }) }),
  }
  return { tools, calls }
}

const widget = { slug: 'sample', title: 'Sample', status: { kind: 'live' }, agent: false }
const detail = (rev) => ({ content: [], structuredContent: { ok: true, slug: 'sample', state: { rev, data: { count: rev } }, rows: [] } })

function render(tools) {
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  const draw = () => { act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets: [widget], onChanged: () => {} }))) }) }
  draw()
  mounted = { root, node }
  return { node, draw }
}

const head = (node) => node.querySelector('[data-brne=row-toggle]')
const details = (node) => node.querySelector('[data-brne=details]')
const rev = (node) => node.querySelector('[data-brne=state-rev]')?.dataset.rev ?? null
const enter = (node) => { act(() => { head(node).dispatchEvent(new PointerEvent('pointerover', { bubbles: true, relatedTarget: document.body, pointerType: 'mouse' })) }) }
const leave = (node) => { act(() => { head(node).dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: document.body, pointerType: 'mouse' })) }) }
async function settle(call, answer) {
  await act(async () => {
    call.settle(answer)
    await new Promise((done) => { setTimeout(done, 0) })
  })
}

describe('main_widget.refresh.prefetch: the detail read of a row', () => {
  it('reads widget on pointer enter, and shows no answer of an older change count at the open', async () => {
    const { tools, calls } = provider()
    const { node, draw } = render(tools)
    enter(node)
    expect(calls.map((call) => call.name)).toEqual(['widget'])
    await settle(calls[0], detail(1))
    // A change frame while the row is closed: the closed row does not read again.
    stub.count = 1
    draw()
    expect(calls).toHaveLength(1)
    act(() => { details(node).click() })
    expect(calls).toHaveLength(2)
    // The read of the new count runs: the open row shows the loading state, not rev 1.
    expect(rev(node)).toBeNull()
    expect(node.querySelector('[data-brne=detail-loading]')).not.toBeNull()
    await settle(calls[1], detail(2))
    expect(rev(node)).toBe('2')
  })

  it('keeps the answer of an open row on screen under a burst of frames, and takes each newer answer', async () => {
    const { tools, calls } = provider()
    const { node, draw } = render(tools)
    act(() => { details(node).click() })
    await settle(calls[0], detail(1))
    expect(rev(node)).toBe('1')
    // Three frames before any read answers: each frame starts a read, and the row keeps rev 1, with no loading state.
    for (const count of [1, 2, 3]) {
      stub.count = count
      draw()
      expect(rev(node)).toBe('1')
      expect(node.querySelector('[data-brne=detail-loading]')).toBeNull()
    }
    expect(calls).toHaveLength(4)
    // The read of frame 1 answers after the read of frame 3 started: its answer is newer than rev 1, so it shows.
    await settle(calls[1], detail(2))
    expect(rev(node)).toBe('2')
    await settle(calls[3], detail(4))
    expect(rev(node)).toBe('4')
    // The read of frame 2 answers last: it is older than the answer on screen, so it is dropped.
    await settle(calls[2], detail(3))
    expect(rev(node)).toBe('4')
  })

  it('takes an answer that is newer than the one on screen, also when a later read has started', async () => {
    const { tools, calls } = provider()
    const { node, draw } = render(tools)
    act(() => { details(node).click() })
    await settle(calls[0], detail(1))
    for (const count of [1, 2]) {
      stub.count = count
      draw()
    }
    expect(calls).toHaveLength(3)
    // The read of frame 1 answers while the read of frame 2 still runs.
    await settle(calls[1], detail(2))
    expect(rev(node)).toBe('2')
    await settle(calls[2], detail(3))
    expect(rev(node)).toBe('3')
  })

  it('keeps the details of an open row on screen when a read again fails, and shows the error beside them', async () => {
    const { tools, calls } = provider()
    const { node, draw } = render(tools)
    const failure = { isError: true, content: [{ type: 'text', text: 'the host did not answer' }] }
    const error = () => node.querySelector('[data-brne=detail-error]')?.textContent ?? null
    const loading = () => node.querySelector('[data-brne=detail-loading]') !== null
    act(() => { details(node).click() })
    // An error with no answer before it: the row shows the error and the loading state.
    await settle(calls[0], failure)
    expect(error()).toBe('the host did not answer')
    expect(loading()).toBe(true)
    stub.count = 1
    draw()
    await settle(calls[1], detail(5))
    expect(rev(node)).toBe('5')
    expect(error()).toBeNull()
    // The read of the next frame fails: the row keeps rev 5 on screen, with the error beside it and no loading state.
    stub.count = 2
    draw()
    await settle(calls[2], failure)
    expect(rev(node)).toBe('5')
    expect(loading()).toBe(false)
    expect(error()).toBe('the host did not answer')
    // The read of the next frame answers: its details replace rev 5, and the error goes.
    stub.count = 3
    draw()
    await settle(calls[3], detail(6))
    expect(rev(node)).toBe('6')
    expect(error()).toBeNull()
  })

  it('drops an error of an older read than the error on screen', async () => {
    const { tools, calls } = provider()
    const { node, draw } = render(tools)
    const failure = (text) => ({ isError: true, content: [{ type: 'text', text }] })
    stub.count = 2
    draw()
    enter(node)
    stub.count = 3
    draw()
    act(() => { details(node).click() })
    expect(calls).toHaveLength(2)
    // The read of the open fails first, and then the read of the pointer enter, which started at an older count.
    await settle(calls[1], failure('read of count 3 failed'))
    await settle(calls[0], failure('read of count 2 failed'))
    expect(node.querySelector('[data-brne=detail-error]')?.textContent).toBe('read of count 3 failed')
  })

  it('reads again after an error, at a new pointer enter and at a new open', async () => {
    const { tools, calls } = provider()
    const { node } = render(tools)
    enter(node)
    await settle(calls[0], { isError: true, content: [{ type: 'text', text: 'the host did not answer' }] })
    leave(node)
    enter(node)
    expect(calls).toHaveLength(2)
    await settle(calls[1], { isError: true, content: [{ type: 'text', text: 'the host did not answer' }] })
    act(() => { details(node).click() })
    expect(calls).toHaveLength(3)
    await settle(calls[2], detail(4))
    expect(rev(node)).toBe('4')
    // With the details of this count, a new pointer enter on the row reads nothing.
    act(() => { node.querySelector('[data-brne=detail-back]').click() })
    leave(node)
    enter(node)
    expect(calls).toHaveLength(3)
  })
})
