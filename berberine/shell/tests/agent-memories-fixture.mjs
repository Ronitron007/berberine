import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, expect, vi } from 'vitest'
import { createNotes, NOTE_KINDS } from '../../widgets/src/notes.ts'

const stub = vi.hoisted(() => ({ count: 0 }))

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => stub.count, usePageVisible: () => true }))

let WidgetBoard
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  HTMLElement.prototype.scrollIntoView = () => {}
  Element.prototype.getAnimations = () => []
  ;({ WidgetBoard } = await import('../src/main-widget/widget-board.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
  await import('../src/main-widget/agent-memories.tsx')
})

let mounted
beforeEach(() => { stub.count = 0 })
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

export const WISH = 'Use this when I ask how a bridge works.'
export const tick = () => act(() => new Promise((done) => { setTimeout(done, 0) }))

function stubHost(memories, damaged) {
  const table = new Map(memories.length === 0 ? [] : [['canvas', { notes: memories.map((text, at) => ({ id: `m${String(at)}`, text, by: 'Claude Code', at: Date.now() - 180_000 })) }]])
  const store = createNotes(NOTE_KINDS.when, async () => ({ get: (slug) => table.get(slug), put: async (slug, record) => { table.set(slug, record) }, delete: async (slug) => table.delete(slug) }), () => true)
  const { max, textMax } = NOTE_KINDS.when
  const broken = { now: damaged }
  const listed = async () => broken.now ? { unreadable: true, max, textMax } : { items: await store.notes('canvas'), max, textMax }
  const calls = []
  const refuse = { next: undefined }
  const slow = { read: undefined, write: undefined }
  const lost = { answer: false, reads: false }
  const OPS = { addMemory: 'add', editMemory: 'edit', removeMemory: 'remove' }
  async function answer(name, { slug, ...args }) {
    if (name === 'widget') await slow.read
    if (name === 'widget' && lost.reads) throw new Error('fetch failed')
    if (name === 'widget') return { ok: true, slug, state: { rev: 1, data: null }, rows: [], memories: await listed() }
    calls.push({ name, ...args })
    await slow.write
    const refusal = refuse.next
    refuse.next = undefined
    if (refusal !== undefined) return { ok: false, ...refusal }
    try {
      await store.changeNotes(slug, { op: OPS[name], ...args }, 'you')
      broken.now = false
      if (lost.answer) return Promise.reject(new Error('fetch failed'))
      return { ok: true, slug, memories: await listed() }
    } catch (error) {
      if (error.code === undefined) throw error
      return { ok: false, code: error.code, message: error.message }
    }
  }
  const tools = { callTool: async ({ name, arguments: args }) => ({ content: [], structuredContent: await answer(name, args) }) }
  return { store, tools, calls, refuse, slow, lost, broken }
}

export async function openDetail({ memories = [], status = { kind: 'live' }, damaged = false } = {}) {
  const { store, tools, ...host } = stubHost(memories, damaged)
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  const widget = { slug: 'canvas', title: '2D canvas', status, agent: true }
  const draw = (next = widget) => act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets: [next], onChanged: () => {} }))) })
  mounted = { root, node }
  draw()
  if (node.querySelector('[data-brne=row-toggle]') === null) act(() => { node.querySelector('[data-brne=group-head]').click() })
  act(() => { node.querySelector('[data-brne=row-toggle]').click() })
  await vi.waitFor(async () => { await tick(); expect(node.querySelector('[data-brne=agent-memories]')).not.toBeNull() })
  const section = () => node.querySelector('[data-brne=agent-memories]')
  const find = (name, within = section()) => within.querySelector(`[data-brne=${name}]`)
  return {
    ...host, draw, widget, section, find,
    texts: () => [...section().querySelectorAll('[data-brne=memory-text]')].map((one) => one.textContent),
    row: (id) => section().querySelector(`[data-brne=memory][data-id="${id}"]`),
    stored: async () => (await store.notes('canvas')).map(({ text }) => text),
    async press(button) {
      act(() => { button.click() })
      await tick()
      await tick()
    },
    type(text, within) {
      const field = (within ?? section()).querySelector('textarea')
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, text)
        field.dispatchEvent(new Event('input', { bubbles: true }))
      })
    },
    unseen: (change) => store.changeNotes('canvas', change, 'Codex'),
    async refresh() {
      stub.count += 1
      draw()
      await tick()
      await tick()
    },
    async remove(id) {
      const bin = () => find('confirm-button', section().querySelector(`[data-id="${id}"]`))
      bin().focus()
      act(() => { bin().click() })
      await act(() => new Promise((done) => { setTimeout(done, 520) }))
      act(() => { bin().click() })
      await tick()
      await tick()
    },
    async byAgent(change) {
      await store.changeNotes('canvas', change, 'Codex')
      stub.count += 1
      draw()
      await tick()
      await tick()
    },
  }
}

export const five = ['one', 'two', 'three', 'four', 'five']
export const typed = (scope) => scope.querySelector('textarea')?.value
