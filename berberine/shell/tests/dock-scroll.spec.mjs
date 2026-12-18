/**
 * The scroll of the dock (spec window-manager, part window_manager.one_state.rules). A long column scrolls, so it goes
 * to a new item, at the place that the item has. The first items of a start, and an item that goes, do not move it.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act } from 'react'
import { beforeAll, beforeEach, expect, it } from 'vitest'

let send
let scrolled = []
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  window.matchMedia = () => ({ matches: false })
  window.berberineDock = { onState: (listener) => { send = listener; return () => {} }, open: () => {}, menu: () => {} }
  document.body.innerHTML = '<div id="root"></div>'
  HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this.dataset.slug) }
  await act(async () => { await import('../src/dock/dock.tsx') })
})
beforeEach(() => { scrolled = [] })

const all = Array.from({ length: 31 }, (_, index) => `w${String(index)}`)
const show = (slugs) => {
  scrolled = []
  act(() => { send({ items: slugs.map((slug) => ({ slug, title: slug, value: '' })), hover: false }) })
  return scrolled
}

it('goes to a new item at the bottom, and stays in place at the start, at a repeat, and when an item goes', () => {
  expect(show(all.slice(0, 30))).toEqual([])
  expect(show(all)).toEqual(['w30'])
  expect(show(all)).toEqual([])
  expect(show(all.filter((slug) => slug !== 'w3'))).toEqual([])
})

it('goes to an item that comes back at its old place', () => {
  show(all.filter((slug) => slug !== 'w3'))
  expect(show(all)).toEqual(['w3'])
})
