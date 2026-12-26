import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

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

const plain = { slug: 'sample', title: 'Sample', status: { kind: 'live' }, agent: false }
const named = { ...plain, title: 'Groceries', codeTitle: 'Sample' }
const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 0) }) })

async function openDetail(widget, answer = (args) => ({ ok: true, slug: args.slug, title: args.name?.trim() ?? 'Sample', ...(args.name === undefined ? {} : { codeTitle: 'Sample' }) })) {
  const calls = []
  const tools = { callTool: ({ name, arguments: args }) => {
    if (name === 'widget') return new Promise(() => {})
    calls.push([name, args])
    return Promise.resolve(answer(args)).then((structuredContent) => ({ content: [], structuredContent }))
  } }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  const draw = (next) => { act(() => { root.render(h(CallProvider, { tools }, h(WidgetBoard, { widgets: [next], onChanged: () => {} }))) }) }
  draw(widget)
  mounted = { root, node }
  act(() => { node.querySelector('[data-brne=row-toggle]').click() })
  const at = (name) => node.querySelector(`[data-brne=${name}]`)
  const edit = () => { act(() => { at('name').click() }); return at('name-field') }
  return { calls, at, draw, edit, row: () => node.querySelector('.brnem-row-title')?.textContent }
}

function type(field, text) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function press(field, key, more = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more })
  act(() => { field.dispatchEvent(event) })
  await settle()
}

it('a click on the name opens a field with the name selected, and Enter saves and shows the new name before the next refresh', async () => {
  const { calls, at, edit } = await openDetail(plain)
  const field = edit()
  expect(document.activeElement).toBe(field)
  expect([field.value, field.selectionStart, field.selectionEnd]).toEqual(['Sample', 0, 6])
  type(field, 'Groceries')
  await press(field, 'Enter')
  expect(calls).toEqual([['setName', { slug: 'sample', name: 'Groceries' }]])
  expect(at('name-field')).toBeNull()
  expect(at('name').textContent).toBe('Groceries')
  expect(document.activeElement).toBe(at('name'))
})

it('Escape, an Enter with the same name, and an Enter of an input method save nothing', async () => {
  const { calls, at, edit } = await openDetail(plain)
  type(edit(), 'Other')
  await press(at('name-field'), 'Escape')
  expect(at('name').textContent).toBe('Sample')
  await press(edit(), 'Enter')
  expect(at('name-field')).toBeNull()
  type(edit(), 'Other')
  await press(at('name-field'), 'Enter', { isComposing: true })
  expect(at('name-field').value).toBe('Other')
  expect(calls).toEqual([])
})

it('leaving the field saves a new name, and an empty field keeps the old one', async () => {
  const { calls, at, edit } = await openDetail(plain)
  type(edit(), '  ')
  act(() => { at('name-field').blur() })
  await settle()
  expect(at('name').textContent).toBe('Sample')
  type(edit(), 'Groceries')
  act(() => { at('name-field').blur() })
  await settle()
  expect(at('name').textContent).toBe('Groceries')
  expect(calls).toEqual([['setName', { slug: 'sample', name: 'Groceries' }]])
})

it('a refused name stays in the field with the reason beside it, and other failures say that nothing was saved', async () => {
  let refusal = { ok: false, code: 'bad-name', message: 'A name needs at least one character.' }
  const { at, edit } = await openDetail(plain, () => refusal)
  type(edit(), ' ')
  await press(at('name-field'), 'Enter')
  expect(at('name-error').textContent).toBe('A name needs at least one character.')
  type(at('name-field'), 'Groceries')
  expect(at('name-error')).toBeNull()
  refusal = { ok: false, code: 'unknown-widget', message: 'this Host start knows no widget window "sample"' }
  await press(at('name-field'), 'Enter')
  expect(at('name-error').textContent).toBe('The name was not saved. Try again.')
  expect(at('name-field').value).toBe('Groceries')
})

it('leaving the field after a refused name closes it, and does not save the same name again', async () => {
  const { calls, at, edit } = await openDetail(plain, () => ({ ok: false, code: 'bad-name', message: 'Too long.' }))
  type(edit(), 'Groceries')
  await press(at('name-field'), 'Enter')
  expect(at('name-error').textContent).toBe('Too long.')
  act(() => { at('name-field').blur() })
  await settle()
  expect(calls).toHaveLength(1)
  expect(at('name-field')).toBeNull()
  expect(at('name').textContent).toBe('Sample')
})

it('Escape while a save runs keeps the field open, so a refusal still shows', async () => {
  let refuse
  const { at, edit } = await openDetail(plain, () => new Promise((done) => { refuse = () => { done({ ok: false, code: 'bad-name', message: 'Too long.' }) } }))
  type(edit(), 'Groceries')
  await press(at('name-field'), 'Enter')
  await press(at('name-field'), 'Escape')
  expect(at('name-field')?.value).toBe('Groceries')
  await act(async () => { refuse() })
  await settle()
  expect(at('name-error').textContent).toBe('Too long.')
  await press(at('name-field'), 'Escape')
  expect(at('name-field')).toBeNull()
})

it('offers the name of the code only for a renamed widget, and goes back to it', async () => {
  const { calls, at, draw, edit } = await openDetail(named)
  edit()
  expect(at('name-reset').textContent).toBe('Back to “Sample”')
  act(() => { at('name-reset').focus() })
  await settle()
  expect(at('name-field'), 'the focus moves inside the edit').not.toBeNull()
  act(() => { at('name-reset').click() })
  await settle()
  expect(calls).toEqual([['resetName', { slug: 'sample' }]])
  expect(at('name').textContent).toBe('Sample')
  draw({ ...plain })
  edit()
  expect(at('name-reset')).toBeNull()
})

it('the list shows the name', async () => {
  const { at, row } = await openDetail(named)
  act(() => { at('detail-back').click() })
  expect(row()).toBe('Groceries')
})

it('a name that is refused after a click outside gives the focus back to the field, so Escape closes it', async () => {
  const { at, edit } = await openDetail(plain, () => ({ ok: false, code: 'bad-name', message: 'This name is too long.' }))
  type(edit(), 'Too long')
  const outside = document.body.appendChild(document.createElement('button'))
  act(() => { outside.focus() })
  await settle()
  outside.remove()
  expect(at('name-error').textContent).toBe('This name is too long.')
  expect(document.activeElement).toBe(at('name-field'))
  await press(at('name-field'), 'Escape')
  expect(at('name-field')).toBeNull()
})
