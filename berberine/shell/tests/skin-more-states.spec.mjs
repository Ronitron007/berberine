// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compileSkin } from '../src/skin/compile.ts'
import { readSkin } from '../src/skin/load.ts'
import { loadSkin, NAMED_PARTS, refusals } from './skin-files.mjs'

const made = (edit) => { const skin = loadSkin('ink.json'); edit(skin); return compileSkin(readSkin(skin)) }
const lineOf = (css, start) => css.split('\n').findIndex((line) => line.includes(`${start} {`))
const DEEP = [{ x: 0, y: 6, blur: 12, colour: 'shade' }]

describe('a bar in a window without the keyboard', () => {
  it('has a look of its own, and the look with content behind it wins', () => {
    const css = made(({ surface }) => { surface.bar.inactive = { fill: 'fill' }; surface.bar.scrolled = { fill: 'card' } })
    const [quiet, scrolled] = [lineOf(css, '.brne-bar:where(:not(.brne-bar *)):where([data-inactive] *)'), lineOf(css, '.brne-bar:where(:not(.brne-bar *)):where([data-scrolled])')].map((at) => at + 1)
    expect(quiet).toBeGreaterThan(0)
    expect(scrolled).toBeGreaterThan(quiet)
  })

  it('lies over the content when only this look has a shadow', () => {
    const [flat, deep] = [[], DEEP].map((shadow) => made(({ surface }) => { surface.bar = { rest: { fill: 'card', ink: 'text' }, inactive: { fill: 'fill', shadow }, scrolled: {} } }))
    expect(flat).not.toContain('--brne-bar-over')
    expect(deep).toContain('--brne-bar-over: 1')
  })

  it.each([
    ['nobody can tell it from the look at rest', {}, 'surface.bar.inactive: the change from the look at rest'],
    ['it takes the text away', { fill: 'text' }, 'surface.bar.inactive: the contrast of the text'],
    ['it changes the height of the bar', { lineSides: 'all' }, 'surface.bar.inactive.lineSides: only the look at rest'],
  ])('is refused: %s', (_, look, fault) => {
    expect(refusals('ink', ({ surface }) => { surface.bar.inactive = look }).join('\n')).toContain(fault)
  })
})

describe('the knob of a Switch that a person presses', () => {
  const pressed = { fill: 'card', line: 'text', shadow: DEEP }

  it('reads the press on its Switch, because the pointer never reaches the knob', () => {
    const css = made(({ surface }) => { surface.knob = { ...surface.thumb, pressed, 'chosen.pressed': pressed } })
    expect(css).toMatch(/\.brne-knob:where\(:where\(button[^\n]*:where\(:active\) > \*\) \{/)
    expect(css).toMatch(/\.brne-knob:where\(\[aria-pressed=true\][^\n]*:where\(:where\(button[^\n]*:where\(:active\) > \*\) \{/)
    expect(css).not.toMatch(/\.brne-knob:where\(button/)
  })

  it.each([
    ['it looks as it does at rest', {}, 'surface.knob.pressed: the change from the look at rest'],
    ['nobody can find it on its track', { fill: 'well', line: 'well', shadow: DEEP }, 'surface.knob.pressed: the contrast of its line or fill on the track of a Switch'],
  ])('is refused: %s', (_, look, fault) => {
    expect(refusals('ink', ({ surface }) => { surface.knob = { ...surface.thumb, pressed: look } }).join('\n')).toContain(fault)
  })
})

describe('the corner of a chosen row', () => {
  it('comes from the skin, and the button in the row takes it over', () => {
    const css = made(({ surface }) => { surface.flat.chosen.corner = 12 })
    expect(css.split('\n').find((line) => line.startsWith(':root[data-skin-surface="ink"] .brne-flat:where([aria-pressed=true]'))).toContain('--brne-corner: 12px')
    const list = Object.fromEntries(NAMED_PARTS).list
    expect(list).toContain('[--brne-held-corner:var(--brne-corner)]')
    expect(list).toContain('[--brne-round:var(--brne-corner,var(--brne-held-corner,')
  })
})
