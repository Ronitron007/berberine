import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNotes, NOTE_KINDS } from '../../widgets/src/notes.ts'

const stub = vi.hoisted(() => ({ count: 0 }))

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => stub.count, usePageVisible: () => true }))

let WidgetBoard
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  HTMLElement.prototype.scrollIntoView = () => {}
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

const WISH = 'Use this when I ask how a bridge works.'
const tick = () => act(() => new Promise((done) => { setTimeout(done, 0) }))

async function openDetail({ memories = [], status = { kind: 'live' } } = {}) {
  const table = new Map(memories.length === 0 ? [] : [['canvas', { notes: memories.map((text, at) => ({ id: `m${String(at)}`, text, by: 'Claude Code', at: Date.now() - 180_000 })) }]])
  const store = createNotes(NOTE_KINDS.when, async () => ({ get: (slug) => table.get(slug), put: async (slug, record) => { table.set(slug, record) }, delete: async (slug) => table.delete(slug) }), () => true)
  const { max, textMax } = NOTE_KINDS.when
  const listed = async () => ({ items: await store.notes('canvas'), max, textMax })
  const calls = []
  const refuse = { next: undefined }
  const slow = { read: undefined }
  const OPS = { addMemory: 'add', editMemory: 'edit', removeMemory: 'remove' }
  async function answer(name, { slug, ...args }) {
    if (name === 'widget') await slow.read
    if (name === 'widget') return { ok: true, slug, state: { rev: 1, data: null }, rows: [], memories: await listed() }
    calls.push({ name, ...args })
    const refusal = refuse.next
    refuse.next = undefined
    if (refusal !== undefined) return { ok: false, ...refusal }
    try {
      await store.changeNotes(slug, { op: OPS[name], ...args }, 'you')
      return { ok: true, slug, memories: await listed() }
    } catch (error) {
      return { ok: false, code: error.code, message: error.message }
    }
  }
  const tools = { callTool: async ({ name, arguments: args }) => ({ content: [], structuredContent: await answer(name, args) }) }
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
    calls, refuse, slow, draw, widget, section, find,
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
    async byAgent(change) {
      await store.changeNotes('canvas', change, 'Codex')
      stub.count += 1
      draw()
      await tick()
      await tick()
    },
  }
}

const five = ['one', 'two', 'three', 'four', 'five']
const typed = (scope) => scope.querySelector('textarea')?.value

describe('agent_memory.panel: the section "When agents use this"', () => {
  it('helps when there is none: an example in the voice of the user, and when an agent picks up a change', async () => {
    const page = await openDetail()
    expect(page.section().querySelector('h3').textContent).toBe('When agents use this')
    expect(page.section().textContent).toContain('An agent picks up a change the next time it uses berberine.')
    expect(page.find('memory-example').textContent).toContain('Use this when I ask how a machine works.')
  })

  it('shows each one with its author in plain words, and its time', async () => {
    const page = await openDetail({ memories: [WISH] })
    expect(page.texts()).toEqual([WISH])
    expect(page.find('memory-author').textContent).toMatch(/^Claude Code · 3 min/u)
    expect(page.section().textContent).not.toMatch(/\bmark\b|\bslug\b|\bkind\b|\bcanvas\b/iu)
  })

  it('adds one, and shows it at once with the author You', async () => {
    const page = await openDetail()
    await page.press(page.find('memory-add'))
    page.type(`  ${WISH} `)
    await page.press(page.find('memory-save'))
    expect(page.calls).toEqual([{ name: 'addMemory', text: WISH }])
    expect(page.texts()).toEqual([WISH])
    expect(page.find('memory-author').textContent).toMatch(/^You · /u)
    expect(page.find('memory-editor')).toBeNull()
  })

  it('changes one in its place', async () => {
    const page = await openDetail({ memories: ['one', 'two', 'three'] })
    await page.press(page.find('memory-edit', page.row('m1')))
    expect(typed(page.row('m1'))).toBe('two')
    page.type('zwei')
    await page.press(page.find('memory-save'))
    expect(page.texts()).toEqual(['one', 'zwei', 'three'])
    expect(page.find('memory-author', page.row('m1')).textContent).toMatch(/^You · /u)
  })

  it('shows the new text at once after Save, also while the panel still reads the widget again', async () => {
    const page = await openDetail({ memories: ['one'] })
    await page.press(page.find('memory-edit', page.row('m0')))
    page.type('eins')
    page.slow.read = new Promise(() => {})
    await page.press(page.find('memory-save'))
    expect(page.texts()).toEqual(['eins'])
  })

  it('deletes only on the second press, and not on a double click', async () => {
    const page = await openDetail({ memories: ['one', 'two'] })
    const bin = () => page.find('confirm-button', page.row('m0'))
    await page.press(bin())
    expect(bin().textContent).toContain('Delete?')
    await page.press(bin())
    expect(page.calls).toEqual([])
    expect(page.texts()).toEqual(['one', 'two'])
    await act(() => new Promise((done) => { setTimeout(done, 520) }))
    await page.press(bin())
    expect(page.calls).toEqual([{ name: 'removeMemory', id: 'm0' }])
    expect(page.texts()).toEqual(['two'])
  })
})

describe('agent_memory.panel: the limits', () => {
  it('tells how many are used, and at 5 says what to do in place of the button Add', async () => {
    const page = await openDetail({ memories: five.slice(0, 4) })
    expect(page.find('memory-total').textContent).toBe('4 of 5')
    await page.press(page.find('memory-add'))
    page.type('five')
    await page.press(page.find('memory-save'))
    expect(page.find('memory-total').textContent).toBe('5 of 5')
    expect(page.find('memory-add')).toBeNull()
    expect(page.find('memory-blocked').textContent).toBe('All 5 are in use. Change or delete one to add another.')
  })

  it('counts the characters while the user types, and does not save a text of 201', async () => {
    const page = await openDetail()
    await page.press(page.find('memory-add'))
    page.type('x'.repeat(200))
    expect(page.find('memory-count').textContent).toBe('200 of 200 characters')
    expect(page.find('memory-save').disabled).toBe(false)
    page.type('x'.repeat(201))
    expect(page.find('memory-save').disabled).toBe(true)
    expect(page.section().textContent).toContain('Too long by 1. The most is 200 characters.')
  })
})

describe('agent_memory.panel: an error keeps the text', () => {
  it.each([
    [{ code: 'widget-off', message: 'canvas is turned off' }, 'This widget is off. Turn it on, then try again.'],
    [{ message: 'fetch failed' }, 'It was not saved. Try again.'],
  ])('shows %j beside the control in plain words', async (refusal, words) => {
    const page = await openDetail()
    await page.press(page.find('memory-add'))
    page.type(WISH)
    page.refuse.next = refusal
    await page.press(page.find('memory-save'))
    expect(page.find('memory-error', page.find('memory-editor')).textContent).toBe(words)
    expect(typed(page.section())).toBe(WISH)
    await page.press(page.find('memory-save'))
    expect(page.texts()).toEqual([WISH])
  })

  it('shows a failed delete in the row of that memory, and keeps the memory', async () => {
    const page = await openDetail({ memories: ['one', 'two'] })
    await page.press(page.find('confirm-button', page.row('m1')))
    await act(() => new Promise((done) => { setTimeout(done, 520) }))
    page.refuse.next = { message: 'fetch failed' }
    await page.press(page.find('confirm-button', page.row('m1')))
    expect(page.find('memory-error', page.row('m1')).textContent).toBe('It was not deleted. Try again.')
    expect(page.texts()).toEqual(['one', 'two'])
  })
})

describe('agent_memory.panel: an agent writes while the user types', () => {
  it('keeps the new text of the user, and shows the memory of the agent', async () => {
    const page = await openDetail({ memories: ['one'] })
    await page.press(page.find('memory-add'))
    page.type(WISH)
    await page.byAgent({ op: 'add', text: 'two' })
    expect(page.texts()).toEqual(['one', 'two'])
    expect(typed(page.section())).toBe(WISH)
  })

  it('says so when the agent takes the last place, and saves after the user deletes one', async () => {
    const page = await openDetail({ memories: five.slice(0, 4) })
    await page.press(page.find('memory-add'))
    page.type(WISH)
    await page.byAgent({ op: 'add', text: 'five' })
    expect(page.find('memory-save').disabled).toBe(true)
    expect(page.find('memory-blocked').textContent).toBe('All 5 are in use. Change or delete one to add another.')
    await page.byAgent({ op: 'remove', id: 'm0' })
    await page.press(page.find('memory-save'))
    expect(await page.stored()).toEqual(['two', 'three', 'four', 'five', WISH])
  })

  it('keeps an edit when the agent changes the same memory, and shows what the agent wrote', async () => {
    const page = await openDetail({ memories: ['one', 'two'] })
    await page.press(page.find('memory-edit', page.row('m0')))
    page.type('mine')
    await page.byAgent({ op: 'edit', id: 'm0', text: 'theirs' })
    expect(typed(page.row('m0'))).toBe('mine')
    expect(page.find('memory-notice').textContent).toBe('Codex changed this one while you typed: “theirs” Save puts your text in its place.')
    await page.press(page.find('memory-save'))
    expect(await page.stored()).toEqual(['mine', 'two'])
  })

  it('keeps an edit when the agent deletes the same memory, and Save adds it again', async () => {
    const page = await openDetail({ memories: ['one', 'two', 'three'] })
    await page.press(page.find('memory-edit', page.row('m1')))
    page.type('mine')
    const field = page.section().querySelector('textarea')
    await page.byAgent({ op: 'remove', id: 'm1' })
    expect(page.section().querySelector('textarea')).toBe(field)
    expect(field.value).toBe('mine')
    expect(page.find('memory-notice').textContent).toBe('This one was deleted while you typed. Save adds it again.')
    await page.press(page.find('memory-save'))
    expect(page.texts()).toEqual(['one', 'three', 'mine'])
    expect(page.find('memory-editor')).toBeNull()
  })

  it('keeps an edit of a memory that is gone before the panel knows it', async () => {
    const page = await openDetail({ memories: ['one'] })
    await page.press(page.find('memory-edit', page.row('m0')))
    page.type('mine')
    page.refuse.next = { code: 'unknown-memory', message: 'gone' }
    await page.press(page.find('memory-save'))
    expect(typed(page.section())).toBe('mine')
    expect(page.find('memory-error').textContent).toBe('This one was deleted a moment ago. Save again to add it.')
  })
})

describe('agent_memory.panel: a widget that is not on', () => {
  it.each([
    [{ kind: 'turned-off' }, 'This widget is off. Turn it on to change this.'],
    [{ kind: 'failed', reason: 'it threw' }, 'This widget does not work now, so you cannot change this.'],
    [{ kind: 'safe-mode', message: 'safe mode' }, 'Safe mode keeps this widget off, so you cannot change this now.'],
  ])('shows each memory of a widget with the status %j, with no control and the reason', async (status, reason) => {
    const page = await openDetail({ memories: ['one'], status })
    expect(page.texts()).toEqual(['one'])
    expect(page.find('memory-blocked').textContent).toBe(reason)
    expect(page.section().querySelectorAll('button')).toHaveLength(0)
  })

  it('keeps the typed text when the widget goes off', async () => {
    const page = await openDetail()
    await page.press(page.find('memory-add'))
    page.type(WISH)
    page.draw({ ...page.widget, status: { kind: 'failed', reason: 'it threw' } })
    expect(typed(page.section())).toBe(WISH)
    expect(page.find('memory-save').disabled).toBe(true)
  })
})
