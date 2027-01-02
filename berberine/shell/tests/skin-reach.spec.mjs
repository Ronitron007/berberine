// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compileBase, compileSkin } from '../src/skin/compile.ts'
import { readSkin } from '../src/skin/load.ts'
import { wear } from '../src/skin/measure.ts'
import { base, loadSkin, NAMED_PARTS, only, refusals } from './skin-files.mjs'

const source = Object.fromEntries(NAMED_PARTS)
const made = (name, edit) => { const skin = loadSkin(`${name}.json`); edit(skin); return compileSkin(readSkin(skin)) }
const rulesOf = (css, name) => css.split('\n').filter((line) => line.includes(`.brne-${name}`) && !line.includes('prefers-') && !line.includes('forced-colors'))

describe('a row of a Table', () => {
  it('wears the look of a row, and it shows the pointer although nobody can press it', () => {
    expect(source.table).toContain('brne-flat brne-row')
    for (const name of ['flat', 'row']) expect(rulesOf(compileBase(readSkin(base)), name).join('\n')).toContain(`.brne-${name}:where(tr:hover)`)
  })

  it('is chosen when a table library says that it is selected', () => {
    expect(rulesOf(compileBase(readSkin(base)), 'row').join('\n')).toMatch(/\[data-state=selected\][^{]*\{ background-color: var\(--secondary\)/)
  })

  it('takes the look of the other rows from a skin that names only them', () => {
    expect(rulesOf(made('ink', () => undefined), 'row')).toEqual([])
    const strong = refusals('ink', ({ surface }) => { surface.row = { rest: { fill: 'none', ink: 'inherit' }, hover: { fill: 'none' }, chosen: { fill: 'fill' } } })
    expect(strong.join('\n')).toContain('surface.row.hover: the change from the look at rest')
  })

  it('gives the controls in it a focus mark that a person sees on its own fill, not on the fill of the other rows', () => {
    const focusOf = (rows, row) => rulesOf(made('ink', ({ surface }) => { surface.flat.chosen = rows; surface.row = { rest: { fill: 'none', ink: 'inherit' }, hover: { fill: 'successFill', ink: 'text' }, chosen: row } }), 'row').filter((line) => line.includes('--bb-focus')).map((line) => /--bb-focus: ([^;}]+?) ?[;}]/.exec(line)[1])
    const [loud, quiet] = [{ fill: 'accent', ink: 'onAccent' }, { fill: 'infoFill', ink: 'text' }]
    expect(new Set(focusOf(loud, quiet))).toEqual(new Set(['var(--ring)']))
    expect(new Set(focusOf(quiet, loud))).toEqual(new Set(['var(--primary-foreground)']))
    const lost = refusals('ink', ({ surface }) => { surface.row = { rest: { fill: 'none', ink: 'inherit' }, hover: { fill: 'successFill', ink: 'text' }, chosen: { fill: 'focus', ink: 'text' } } })
    expect(lost.join('\n')).toContain('colours.light.focus: the contrast on a box, a bar, a chosen tab, or a chosen row')
  })

  it('is not measured with the look of the app today below another skin', () => {
    const quiet = { rest: { fill: 'none', ink: 'inherit' }, hover: { fill: 'fill' }, chosen: { fill: 'fill', shadow: [{ x: 0, y: 0, spread: 1, colour: 'text', inset: true }] } }
    expect(refusals('ink', ({ surface, colours }) => { surface.flat = quiet; colours.light.fill = '#E4E4E0' }).filter((fault) => fault.startsWith('surface.row'))).toEqual([])
  })
})

describe('the words of a link', () => {
  it('have a look of their own, with a line below them or without one', () => {
    expect(source.button).toMatch(/link: "brne-link /)
    const css = made('ink', ({ surface }) => { surface.link = { rest: { fill: 'none', ink: 'link', underline: true }, hover: { ink: 'text' }, pressed: { ink: 'muted' } } })
    expect(rulesOf(css, 'link')[0]).toContain('text-decoration-line: underline')
  })

  it('lose their depth for a person who asks for less', () => {
    for (const asks of ['forced-colors: active', 'prefers-reduced-transparency: reduce']) expect(compileBase(readSkin(base)).split('\n').filter((line) => line.includes(asks) && line.includes('backdrop-filter: none !important')).join('\n'), asks).toContain('.brne-link')
  })

  it.each([
    ['a line below a Card', ({ surface }) => { surface.plate.rest.underline = true }, 'surface.plate.rest.underline: only words that a person presses'],
    ['a link that does not show the pointer', ({ surface }) => { surface.link = { rest: { fill: 'none', ink: 'link' }, hover: {} } }, 'surface.link.hover: the change from the look at rest'],
    ['a link that nobody can read under the pointer', ({ surface }) => { surface.link = { rest: { fill: 'none', ink: 'link' }, hover: { ink: 'divider' } } }, 'surface.link.hover'],
  ])('and %s is refused', (_, edit, fault) => {
    expect(refusals('ink', edit).join('\n')).toContain(fault)
  })
})

describe('a size reaches the parts that had a fixed one', () => {
  it('the line of a SplitView is as thick as each other line, and a person can always find it', () => {
    expect(source['split-view']).toContain('w-(--brne-divider-thick,1px) min-w-px')
  })

  it('the colour marks of a Chart have a corner', () => {
    expect(source.chart.match(/rounded-\(--brne-chart-mark,2px\)/g)).toHaveLength(2)
    expect(source.chart).not.toContain('rounded-[')
  })

  it('an open Button of Plain keeps its body and its place, so it does not go into the page', () => {
    const { rest, open } = wear('raised', readSkin(loadSkin('plain.json')).surface.raised)
    const body = ({ fill, shadow, shift }) => ({ fill, shadow, shift })
    expect(body(open)).toEqual(body(rest))
    expect(open.sheen).not.toEqual(rest.sheen)
  })

  it('a skin leaves the space around a widget alone, because a page can undo it with a fixed margin', () => {
    expect(compileSkin(only({ shape: { ...loadSkin('ink.json').shape, sizes: { page: { side: 20 } } } }))).not.toContain('.brne-surface')
  })
})
