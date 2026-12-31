import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compileBase, compileSkin } from '../src/skin/compile.ts'
import { readSkin } from '../src/skin/load.ts'
import { Button } from '../src/ui/button.tsx'
import { Card } from '../src/ui/card.tsx'
import { Toggle } from '../src/ui/toggle.tsx'
import { base, loadSkin, refusals } from './skin-files.mjs'

const calls = vi.fn()
let root
let box
const show = (element) => act(async () => { root.render(element) })
const click = (selector) => act(async () => { box.querySelector(selector).click() })
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  calls.mockClear()
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(async () => { await act(async () => { root.unmount() }); box.remove() })

describe('a Card that a person can press', () => {
  const inside = [h('p', { key: 'words', id: 'words' }, 'Words'), h('button', { key: 'own', id: 'own' }, h('i', { id: 'mark' })), h('label', { key: 'label', id: 'label' }, h('input', { type: 'checkbox' }), 'Tick')]

  it('runs its press one time, from its words and from its own button', async () => {
    await show(h(Card, { onPress: calls, label: 'Open' }, inside))
    await click('#words')
    await click('[data-covers=card]')
    expect(calls).toHaveBeenCalledTimes(2)
    expect(box.querySelector('[data-covers=card]').getAttribute('aria-label')).toBe('Open')
  })

  it('leaves a press on another control to that control', async () => {
    await show(h(Card, { onPress: calls, label: 'Open' }, inside))
    for (const selector of ['#own', '#mark', '#label', 'input']) await click(selector)
    expect(calls).not.toHaveBeenCalled()
  })

  it('is also right in a box that takes the focus, and a Card with no press has no button', async () => {
    await show(h('div', { tabIndex: 0 }, h(Card, { onPress: calls, label: 'Open' }, inside)))
    await click('#words')
    expect(calls).toHaveBeenCalledTimes(1)
    await show(h(Card, { onClick: calls }, inside))
    await click('#words')
    expect(calls).toHaveBeenCalledTimes(2)
    expect(box.querySelector('[data-covers]')).toBeNull()
  })

  it('shows the pointer, the focus, and the press on the whole Card, but not while they are on another control', () => {
    const css = compileBase(readSkin(base))
    for (const doing of [':hover', ':active']) expect(css).toContain(`.brne-plate:where(:has(> [data-covers=card])${doing}:not(:has(:is(a[href], button, input, select, textarea, label, summary, [tabindex], [contenteditable]):not([data-covers=card])${doing})))`)
    const skin = loadSkin('ink.json')
    skin.surface.plate.focus = { line: 'accent' }
    expect(compileSkin(readSkin(skin))).toContain('.brne-plate:where(:has(> [data-covers=card]:focus-visible)) {')
    expect(refusals('ink', ({ surface }) => { surface.plate.focus = {} }).join('\n')).toContain('surface.plate.focus: the change from the look at rest')
  })
})

describe('a control that is busy', () => {
  it.each([
    ['a Button', (busy) => h(Button, { busy, onClick: calls }, 'Save')],
    ['a link that looks like a Button', (busy) => h(Button, { busy, asChild: true }, h('a', { href: '#gone', onClick: calls }, 'Save'))],
    ['a Toggle', (busy) => h(Toggle, { busy, label: 'Save', pressed: false, onPressedChange: calls })],
  ])('%s takes no press, and it keeps its name and the focus', async (_, make) => {
    const control = () => box.querySelector('button, a')
    await show(make(false))
    await click('button, a')
    expect(calls).toHaveBeenCalledTimes(1)
    expect(control().className).not.toContain('brne-busy')
    control().focus()
    await show(make(true))
    await click('button, a')
    expect(calls).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(control())
    expect([control().textContent, control().getAttribute('aria-busy'), control().getAttribute('aria-disabled'), control().disabled ?? false]).toEqual(['Save', 'true', 'true', false])
    expect(control().className).toContain('brne-busy')
  })

  it('does not look like one that is off, and its mark is still with Reduce Motion', () => {
    const css = compileBase(readSkin(base))
    expect(compileSkin(readSkin(loadSkin('terminal.json')))).toContain('.brne-raised:where(:disabled, [aria-disabled=true]:not([data-busy]), [data-disabled])')
    expect(css.split('\n').filter((line) => line.includes('brne-turn')).map((line) => line.trim())).toEqual(['@keyframes brne-turn { to { rotate: 1turn } }', expect.stringMatching(/^@media \(prefers-reduced-motion: no-preference\) \{ \.brne-busy::before/)])
  })
})
