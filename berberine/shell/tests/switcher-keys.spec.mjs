/**
 * The keys of the switcher page (spec switcher, part switcher.flow, unit sw.panel). → moves the selection forward and ←
 * moves it back, with ⌃⌥ held or not. Tab does nothing. The key-up of the last held modifier picks the selection, also
 * for a next key that the operator changed (switcher.settings).
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act } from 'react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const bridge = { step: vi.fn(), pick: vi.fn(), close: vi.fn() }
let show
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  document.body.innerHTML = '<div id="root"></div>'
  window.berberineSwitcher = { ...bridge, onState: (listener) => { show = listener; return () => {} } }
  await act(async () => { await import('../src/switcher/switcher.tsx') })
})

const item = (slug) => ({ slug, title: slug, value: '', docked: false })
const key = (type, name, held = {}) => { window.dispatchEvent(new KeyboardEvent(type, { key: name, cancelable: true, ...held })) }
const HELD = { ctrlKey: true, altKey: true }

beforeEach(() => {
  act(() => { show({ session: 4, items: [item('a'), item('b'), item('c')], selected: 1 }) })
  for (const call of Object.values(bridge)) call.mockClear()
})

describe('switcher.flow: the keys of the page', () => {
  it('→ goes to the next item and ← to the item before, one step for each press', () => {
    key('keydown', 'ArrowRight', HELD)
    key('keydown', 'ArrowLeft', HELD)
    key('keydown', 'ArrowRight')
    expect(bridge.step.mock.calls).toEqual([[4, 1], [4, -1], [4, 1]])
  })

  it('Tab does nothing', () => {
    key('keydown', 'Tab', HELD)
    key('keydown', 'Tab', { ...HELD, shiftKey: true })
    key('keyup', 'Tab', HELD)
    for (const call of Object.values(bridge)) expect(call).not.toHaveBeenCalled()
  })

  it.each([
    ['Control', { altKey: true }, 'Alt'],
    ['Alt', { ctrlKey: true }, 'Control'],
    ['Control', { metaKey: true }, 'Meta'],
    ['Meta', { shiftKey: true }, 'Shift'],
  ])('the release of %s waits for the other modifier', (first, held, last) => {
    key('keyup', first, held)
    expect(bridge.pick).not.toHaveBeenCalled()
    key('keyup', last)
    expect(bridge.pick.mock.calls).toEqual([[4]])
  })

  it('a key-up with no open switcher picks nothing', () => {
    act(() => { show({ session: 4, items: [], selected: 0 }) })
    key('keyup', 'Alt')
    key('keydown', 'ArrowRight', HELD)
    for (const call of Object.values(bridge)) expect(call).not.toHaveBeenCalled()
  })
})
