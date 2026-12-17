/**
 * The scroll of the dock (spec window-manager, part window_manager.one_state.rules). A long column scrolls, and a new
 * item comes at its bottom, so the column goes to it. The first items of a start, and an item that goes, do not move it.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act } from 'react'
import { beforeAll, expect, it } from 'vitest'

let send
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  window.matchMedia = () => ({ matches: false })
  window.berberineDock = { onState: (listener) => { send = listener; return () => {} }, open: () => {}, menu: () => {} }
  document.body.innerHTML = '<div id="root"></div>'
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return 900 } })
  await act(async () => { await import('../src/dock/dock.tsx') })
})

const items = (count) => Array.from({ length: count }, (_, index) => ({ slug: `w${String(index)}`, title: `Widget ${String(index)}`, value: '' }))
const show = (count) => { act(() => { send({ items: items(count), hover: false }) }) }

it('goes to a new item, and stays in place at the start and when an item goes', () => {
  show(30)
  const column = document.querySelector('[data-brnd=dock]')
  expect(column.scrollTop).toBe(0)
  show(31)
  expect(column.scrollTop).toBe(900)
  column.scrollTop = 40
  show(30)
  expect(column.scrollTop).toBe(40)
})
