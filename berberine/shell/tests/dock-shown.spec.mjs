import { act } from 'react'
import { beforeAll, expect, it } from 'vitest'

let send
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  window.matchMedia = () => ({ matches: false })
  window.berberineDock = { onState: (listener) => { send = listener; return () => {} }, open: () => {}, menu: () => {} }
  document.body.innerHTML = '<div id="root"></div>'
  HTMLElement.prototype.scrollIntoView = () => {}
  await act(async () => { await import('../src/dock/dock.tsx') })
})

const show = (message) => { act(() => { send({ hover: false, ...message }) }) }
const item = (attentionAt) => ({ slug: 'sample', title: 'Sample', value: '', attentionAt })
const dock = () => document.querySelector('[data-brnd=dock]')
const jiggles = () => document.querySelector('[data-brnd=icon]')?.dataset.jiggle === 'true'

it('marks the dock as shown or not shown, and draws no dock with no item', () => {
  expect(dock()).toBeNull()
  show({ items: [item()], shown: false })
  expect(dock().dataset.shown).toBe('false')
  show({ items: [item()], shown: true })
  expect(dock().dataset.shown).toBe('true')
  show({ items: [item()], hover: true, shown: false })
  expect([dock().dataset.shown, dock().dataset.hover]).toEqual(['false', 'true'])
  show({ items: [], shown: false })
  expect(dock()).toBeNull()
})

it('jiggles for an attention that comes with the shown dock, and not while the dock is out of view', () => {
  const at = Date.now()
  show({ items: [item(at - 10)], shown: false })
  expect(jiggles()).toBe(false)
  show({ items: [item(at - 10)], shown: true })
  expect(jiggles()).toBe(false)
  show({ items: [item(at)], shown: true })
  expect(jiggles()).toBe(true)
  show({ items: [item(at)], shown: false })
  expect(jiggles()).toBe(false)
  expect(document.querySelector('[data-brnd=dot]')).not.toBeNull()
})
