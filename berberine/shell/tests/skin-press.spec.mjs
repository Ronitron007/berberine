import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compileBase, compileSkin } from '../src/skin/compile.ts'
import { CONTROL } from '../src/skin/controls.ts'
import { readSkin } from '../src/skin/load.ts'
import { Button } from '../src/ui/button.tsx'
import { Card } from '../src/ui/card.tsx'
import { Slider } from '../src/ui/slider.tsx'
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

  it('leaves a press on a Slider, on a control that the arrow keys reach, and on a control that is off to them', async () => {
    const others = [h(Slider, { key: 'slider', label: 'Size', min: 0, max: 9, value: 3, onValueCommit: () => undefined }), h('span', { key: 'radio', id: 'radio', role: 'radio', 'aria-checked': false, tabIndex: -1 }, 'Large'), h('div', { key: 'leaf', id: 'leaf', role: 'treeitem', 'aria-selected': false, tabIndex: -1 }, 'Notes'), h('div', { key: 'day', id: 'day', role: 'gridcell', tabIndex: -1 }, '12'), h('span', { key: 'switch', id: 'switch', role: 'switch', 'aria-checked': false, 'aria-disabled': true, 'data-disabled': '' }, 'Sound'), h(Button, { key: 'off', id: 'off', disabled: true }, h('i', { id: 'off-mark' }))]
    await show(h(Card, { onPress: calls, label: 'Open' }, others))
    for (const selector of ['[data-brne=slider] .brne-track', '[data-brne=slider] span', '#radio', '#leaf', '#day', '#switch', '#off', '#off-mark']) await click(selector)
    expect(calls).not.toHaveBeenCalled()
    expect(box.querySelector('[data-slot=card]').className).toContain('[&_:is(:disabled,[data-disabled])]:pointer-events-auto!')
  })

  it('runs from a box that only a script can focus', async () => {
    await show(h(Card, { onPress: calls, label: 'Open' }, h('div', { id: 'box', tabIndex: -1 }, 'Details'), h('div', { id: 'part', role: 'region', tabIndex: -1 }, 'More'), h('div', { id: 'cell', role: 'gridcell' }, 'Status')))
    for (const selector of ['#box', '#part', '#cell']) await click(selector)
    expect(calls).toHaveBeenCalledTimes(3)
  })

  it('does not run when the pointer selects its text, but a key and a press on the selected text run it', async () => {
    const send = (type, selector, detail) => act(async () => { box.querySelector(selector).dispatchEvent(new MouseEvent(type, { bubbles: true, detail })) })
    await show(h(Card, { onPress: calls, label: 'Open' }, inside))
    await send('mousedown', '#words', 1)
    getSelection().selectAllChildren(box.querySelector('#words'))
    await send('click', '#words', 1)
    expect(calls).not.toHaveBeenCalled()
    await send('click', '[data-covers=card]', 0)
    expect(calls).toHaveBeenCalledTimes(1)
    await send('mousedown', '#words', 1)
    await send('click', '#words', 1)
    expect(calls).toHaveBeenCalledTimes(2)
    getSelection().removeAllRanges()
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
    for (const doing of [':hover', ':active']) expect(css).toContain(`.brne-plate:where(:has(> [data-covers=card])${doing}:not(:has(:is(${CONTROL}):not([data-covers=card])${doing})))`)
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
    const both = loadSkin('ink.json')
    Object.assign(both.surface.raised, { disabled: { fill: 'fill', ink: 'muted' }, busy: { lineStyle: 'dashed' } })
    const looks = compileSkin(readSkin(both))
    expect(looks.lastIndexOf('.brne-raised:where([aria-busy=true])')).toBeGreaterThan(looks.lastIndexOf('.brne-raised:where(:disabled'))
    expect(css.split('\n').filter((line) => line.includes('brne-turn')).map((line) => line.trim())).toEqual(['@keyframes brne-turn { to { rotate: 1turn } }', expect.stringMatching(/^@media \(prefers-reduced-motion: no-preference\) \{ \.brne-busy::before/)])
  })
})
