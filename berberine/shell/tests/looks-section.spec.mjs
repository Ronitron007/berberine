/**
 * The section "Icons and colours" of the Settings tab of main (spec `dock`, part `dock.look.panel`), with a host stub
 * that records each call. The glyph field takes a glyph of two graphemes, such as `किA`, because the runtime decides,
 * and a refusal of the runtime (`bad-look`) shows in the section (`glyph_field.max_length` of the review of #344).
 * Reset within the 250 ms wait of the colour picker sends the waiting colour first and `resetLook` after it, so the
 * reset colour stays (`reset.flush_pick`).
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', () => ({ useChangeCount: () => 0, usePageVisible: () => true }))

let LooksView
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ LooksView } = await import('../src/main-widget/looks-section.tsx'))
  ;({ CallProvider } = await import('../src/main-widget/call.tsx'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const look = { icon: { glyph: 'S' }, color: '#595ac0', foreground: '#f3f0e6' }
const widgets = [{ slug: 'sample', title: 'Sample', status: { kind: 'live' }, agent: false, window: 'shown', look }]

/** Mount the section with a host stub that records each call and answers with `answer(name, args)`. */
function mount(answer = (name, args) => ({ ok: true, slug: args.slug, look })) {
  const calls = []
  const tools = { callTool: ({ name, arguments: args }) => { calls.push({ name, args }); return Promise.resolve({ content: [], structuredContent: answer(name, args) }) } }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(LooksView, { widgets, refresh: () => {} }))) })
  mounted = { root, node }
  return { node, calls }
}

/** Open the picker `kind` of the row of sample, and wait for its lazy chunk. */
async function openPicker(node, kind) {
  act(() => { node.querySelector(`[data-brne="look-row"][data-slug="sample"] [data-picker="${kind}"]`).click() })
  const marker = kind === 'icon' ? 'glyph-field' : 'hex-field'
  await vi.waitFor(() => { if (node.querySelector(`[data-brne="${marker}"]`) === null) throw new Error(`no ${kind} picker yet`) })
  return node.querySelector(`[data-brne="${marker}"]`)
}

/** Type `text` into a field as one input event, as React sees a change of a controlled field. */
function type(field, text) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  act(() => {
    setValue.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 0) }) })

it('the glyph field takes two graphemes, and the section shows the bad-look refusal of the runtime', async () => {
  const refusal = 'icon is { lucide: "<name>" } with the name of a Lucide icon, such as "bell", or { glyph: "<text>" } with one or two characters of letters, digits, or marks, at most 8 code points in all, not an emoji'
  const { node, calls } = mount((name, args) => (args.icon?.glyph === 'ABC' ? { ok: false, code: 'bad-look', message: refusal } : { ok: true, slug: args.slug, look }))
  const field = await openPicker(node, 'icon')
  expect(field.hasAttribute('maxlength')).toBe(false)
  type(field, 'किA')
  act(() => { node.querySelector('[data-brne="glyph-use"]').click() })
  await settle()
  type(field, 'ABC')
  act(() => { node.querySelector('[data-brne="glyph-use"]').click() })
  await settle()
  expect(calls.map((call) => call.args.icon)).toEqual([{ glyph: 'किA' }, { glyph: 'ABC' }])
  expect(node.querySelector('[data-brne="settings-looks"] [role="alert"]')?.textContent).toBe(refusal)
})

it('Reset within the wait of the colour picker sends the waiting colour first, so the reset colour stays', async () => {
  const { node, calls } = mount()
  const field = await openPicker(node, 'color')
  type(field, '#F5E663')
  act(() => { node.querySelector('[data-brne="look-row"][data-slug="sample"] [data-brne="look-reset"]').click() })
  await vi.waitFor(() => { if (calls.length < 2) throw new Error(`${String(calls.length)} calls yet`) })
  await settle()
  expect(calls.map((call) => [call.name, call.args.color?.toLowerCase()])).toEqual([['setLook', '#f5e663'], ['resetLook', undefined]])
  expect(node.querySelector('[data-brne="hex-field"]')).toBe(null)
})
