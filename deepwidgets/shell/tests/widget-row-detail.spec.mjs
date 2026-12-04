/**
 * The detail read of a row of the Widgets tab of main (spec main_widget, part main_widget.refresh.prefetch). A row reads
 * the query `widget` when the pointer enters its head. An answer of an older change count must never show: a row that
 * the pointer entered, and that then got a change frame while it was closed, shows the loading state at the open until
 * the new read answers (finding stale_detail_on_open of the review of #257). After an error, a new pointer enter or open
 * reads again (finding error_blocks_retry). The check replaces useChangeCount of the widget kit with a stub, and gives
 * the row a tool provider whose answers the check settles. Run: corepack pnpm exec vitest run --root deepwidgets/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ count: 0 }))

vi.mock('@deepwidgets/widget-kit', () => ({ useChangeCount: () => stub.count, usePageVisible: () => true }))

let WidgetRow
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ WidgetRow } = await import('../src/main-widget/widget-row.tsx'))
  ;({ CallProvider } = await import('../src/main-widget/call.tsx'))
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
  const draw = () => { act(() => { root.render(h(CallProvider, { tools }, h(WidgetRow, { widget, onChanged: () => {} }))) }) }
  draw()
  mounted = { root, node }
  return { node, draw }
}

const head = (node) => node.querySelector('[data-dw=row-toggle]')
const rev = (node) => node.querySelector('[data-dw=state-rev]')?.dataset.rev ?? null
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
    act(() => { head(node).click() })
    expect(calls).toHaveLength(2)
    // The read of the new count runs: the open row shows the loading state, not rev 1.
    expect(rev(node)).toBeNull()
    expect(node.querySelector('[data-dw=detail-loading]')).not.toBeNull()
    await settle(calls[1], detail(2))
    expect(rev(node)).toBe('2')
    // A change frame while the row is open: the row reads again, and shows rev 2 only until the new answer.
    stub.count = 2
    draw()
    expect(calls).toHaveLength(3)
    expect(rev(node)).toBeNull()
    await settle(calls[2], detail(3))
    expect(rev(node)).toBe('3')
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
    act(() => { head(node).click() })
    expect(calls).toHaveLength(3)
    await settle(calls[2], detail(4))
    expect(rev(node)).toBe('4')
    // With the details of this count, a new pointer enter reads nothing.
    leave(node)
    enter(node)
    expect(calls).toHaveLength(3)
  })
})
