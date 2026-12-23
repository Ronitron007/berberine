import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let LookButton
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ LookButton } = await import('../src/main-widget/look-popover.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const look = { icon: { glyph: 'S' }, color: '#595ac0', foreground: '#f3f0e6' }
const widget = { slug: 'sample', title: 'Sample', status: { kind: 'live' }, agent: false, look }

function mount(answer = (name, args) => ({ ok: true, slug: args.slug, look })) {
  const calls = []
  const tools = { callTool: ({ name, arguments: args }) => { calls.push({ name, args }); return Promise.resolve({ content: [], structuredContent: answer(name, args) }) } }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(LookButton, { widget, open: true, onChanged: () => {} }))) })
  mounted = { root, node }
  return { node, calls }
}

async function openPicker(kind) {
  await vi.waitFor(() => { if (document.querySelector('[data-brne="look-panel"]') === null) throw new Error('no popover yet') })
  act(() => { document.querySelector(`[data-picker="${kind}"]`).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })) })
  const marker = kind === 'icon' ? 'glyph-field' : 'hex-field'
  await vi.waitFor(() => { if (document.querySelector(`[data-brne="${marker}"]`) === null) throw new Error(`no ${kind} picker yet`) })
  return document.querySelector(`[data-brne="${marker}"]`)
}

function type(field, text) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  act(() => {
    setValue.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 0) }) })

it('the glyph field takes two graphemes, and the popover shows the bad-look refusal of the runtime', async () => {
  const refusal = 'icon is { lucide: "<name>" } with the name of a Lucide icon, such as "bell", or { glyph: "<text>" } with one or two characters of letters, digits, or marks, at most 8 code points in all, not an emoji'
  const { calls } = mount((name, args) => (args.icon?.glyph === 'ABC' ? { ok: false, code: 'bad-look', message: refusal } : { ok: true, slug: args.slug, look }))
  const field = await openPicker('icon')
  expect(field.hasAttribute('maxlength')).toBe(false)
  type(field, 'किA')
  act(() => { document.querySelector('[data-brne="glyph-use"]').click() })
  await settle()
  type(field, 'ABC')
  act(() => { document.querySelector('[data-brne="glyph-use"]').click() })
  await settle()
  expect(calls.map((call) => call.args.icon)).toEqual([{ glyph: 'किA' }, { glyph: 'ABC' }])
  expect(document.querySelector('[data-brne="look-panel"] [role="alert"]')?.textContent).toBe(refusal)
})

it('Reset within the wait of the colour picker sends the waiting colour first, so the reset colour stays', async () => {
  const { calls } = mount()
  const field = await openPicker('color')
  type(field, '#F5E663')
  act(() => { document.querySelector('[data-brne="look-reset"]').click() })
  await vi.waitFor(() => { if (calls.length < 2) throw new Error(`${String(calls.length)} calls yet`) })
  await settle()
  expect(calls.map((call) => [call.name, call.args.color?.toLowerCase()])).toEqual([['setLook', '#f5e663'], ['resetLook', undefined]])
  expect(document.querySelector('[data-brne="hex-field"]')).toBe(null)
})
