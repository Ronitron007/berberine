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
    stub.count = 1
    draw()
    expect(calls).toHaveLength(1)
    act(() => { head(node).click() })
    expect(calls).toHaveLength(2)
    expect(rev(node)).toBeNull()
    expect(node.querySelector('[data-brne=detail-loading]')).not.toBeNull()
    await settle(calls[1], detail(2))
    expect(rev(node)).toBe('2')
  })

  it('keeps the answer of an open row on screen under a burst of frames, and takes each newer answer', async () => {
    const { tools, calls } = provider()
    const { node, draw } = render(tools)
    act(() => { head(node).click() })
    await settle(calls[0], detail(1))
    expect(rev(node)).toBe('1')
    for (const count of [1, 2, 3]) {
      stub.count = count
      draw()
      expect(rev(node)).toBe('1')
      expect(node.querySelector('[data-brne=detail-loading]')).toBeNull()
    }
    expect(calls).toHaveLength(4)
    await settle(calls[1], detail(2))
    expect(rev(node)).toBe('2')
    await settle(calls[3], detail(4))
    expect(rev(node)).toBe('4')
    await settle(calls[2], detail(3))
    expect(rev(node)).toBe('4')
  })

  it('takes an answer that is newer than the one on screen, also when a later read has started', async () => {
    const { tools, calls } = provider()
    const { node, draw } = render(tools)
    act(() => { head(node).click() })
    await settle(calls[0], detail(1))
    for (const count of [1, 2]) {
      stub.count = count
      draw()
    }
    expect(calls).toHaveLength(3)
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
    act(() => { head(node).click() })
    await settle(calls[0], failure)
    expect(error()).toBe('the host did not answer')
    expect(loading()).toBe(true)
    stub.count = 1
    draw()
    await settle(calls[1], detail(5))
    expect(rev(node)).toBe('5')
    expect(error()).toBeNull()
    stub.count = 2
    draw()
    await settle(calls[2], failure)
    expect(rev(node)).toBe('5')
    expect(loading()).toBe(false)
    expect(error()).toBe('the host did not answer')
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
    act(() => { head(node).click() })
    expect(calls).toHaveLength(2)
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
    act(() => { head(node).click() })
    expect(calls).toHaveLength(3)
    await settle(calls[2], detail(4))
    expect(rev(node)).toBe('4')
    act(() => { node.querySelector('[data-brne=detail-back]').click() })
    leave(node)
    enter(node)
    expect(calls).toHaveLength(3)
  })
})
