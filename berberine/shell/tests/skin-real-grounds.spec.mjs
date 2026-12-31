// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compileBase, compileSkin } from '../src/skin/compile.ts'
import { readSkin } from '../src/skin/load.ts'
import { base, loadSkin, refusals } from './skin-files.mjs'

const both = (skin, edit) => { edit(skin.colours.light, 'light'); edit(skin.colours.dark, 'dark') }
const bare = (fill) => ({ rest: { fill, ink: 'text' } })
const HARD_EDGE = [{ at: 0, colour: 'none' }, { at: 50, colour: 'none' }, { at: 50, colour: 'text/20' }, { at: 100, colour: 'text/20' }]
const ACCENT = { fill: 'accent', ink: 'onAccent' }

describe('a layer lies above or below another one', () => {
  it.each([
    ['a Card with no line, no shadow, and the colour of the window', ({ surface }) => { surface.plate = bare('card') }, 'surface.plate.rest: the distance of a Card from the window below it in the light mode'],
    ['a popup with no line, no shadow, and the colour of the Card', ({ surface }) => { surface.overlay = bare('card') }, 'surface.overlay.rest: the distance of a popup from the window or the Card below it in the light mode'],
    ['a popup whose shadow is smaller than the shadow of a Card', ({ surface }) => { surface.plate.rest.shadow = [{ x: 0, y: 12, blur: 30, colour: 'shade' }]; surface.overlay.rest.shadow = [{ x: 0, y: 1, colour: 'shade' }] }, 'surface.overlay.rest: the reach of its shadow past the reach of the shadow of a Card in the light mode'],
    ['a dark Card that is darker than the window', ({ colours }) => { colours.dark.page = '#202020'; colours.dark.card = '#0C0C0C' }, 'surface.plate.rest: the light of a Card against the light of the page in the dark mode'],
    ['a dark Card that a sheen makes darker than the window', ({ colours, surface }) => { colours.dark.page = '#28282C'; Object.assign(surface.plate.rest, { fill: 'page', sheen: { angle: 180, stops: [{ at: 0, colour: 'shade/80' }, { at: 100, colour: 'shade/80' }] } }); colours.dark.shade = '#000000' }, 'surface.plate.rest: the light of a Card against the light of the page in the dark mode'],
    ['a veil that makes a dark window lighter', ({ colours }) => { colours.dark.veil = '#FFFFFF99' }, 'colours.dark.veil: the light of the page against the light of the page below the veil'],
    ['a divider that is stronger than the line of a field', (skin) => { both(skin, (palette) => { palette.divider = palette.text }); skin.surface.well.rest.line = 'muted' }, 'surface.well.rest: the strength of its line or fill compared with a divider in the light mode'],
  ])('so %s is refused', (_, edit, fault) => {
    expect(refusals('ink', edit).join('\n')).toContain(fault)
  })

  it('and the window of a Card has the colour of a Card, also when the page has another colour', () => {
    expect(refusals('plain', ({ surface }) => { surface.plate = bare('card') })).toEqual(expect.arrayContaining([expect.stringContaining('surface.plate.rest: the distance of a Card from the window below it in the light mode')]))
  })

  it('and a panel that lies over text has its full colour there, also when it is frosted glass', () => {
    const over = (fill, blur) => { const skin = loadSkin('ink.json'); Object.assign(skin.surface.plate.rest, { fill, blur }); return /\.brne-plate[^{]*\.brne-over \{ background-color/.test(compileSkin(readSkin(skin))) }
    expect(over('card/20', 0)).toBe(true)
    expect(over('card/80', 20)).toBe(true)
    expect(over('card', 0)).toBe(false)
  })

  it.each([
    ['text/0', 'color-mix(in srgb, var(--foreground) 0%, var(--card))'],
    ['card/20', 'color-mix(in srgb, var(--card) 20%, var(--card))'],
  ])('and a panel with the fill %s has the colour there that its words are measured on', (fill, colour) => {
    const skin = loadSkin('ink.json')
    Object.assign(skin.surface.plate.rest, { fill, ink: 'text' })
    expect(compileSkin(readSkin(skin)).split('\n').filter((line) => line.includes('.brne-over ')).map((line) => line.trim())).toEqual([`:root[data-skin-surface="ink"] .brne-plate.brne-over { background-color: ${colour} }`])
  })

  it('and a groove keeps its shade for a person who asks for less transparency', () => {
    const less = compileSkin(readSkin(loadSkin('plain.json'))).split('\n').filter((line) => line.includes('prefers-reduced-transparency') && line.includes('.brne-track'))
    expect(less).toEqual([expect.stringContaining('{ background-color: color-mix(in srgb, var(--foreground) 9%, var(--card)) }')])
  })
})

describe('text and marks are measured where they lie', () => {
  it.each([
    ['a Card whose title is as quiet as its description', ({ surface }) => { surface.plate.rest.ink = 'muted' }, 'surface.plate.rest.ink: plate holds a title and a quiet text'],
    ['a row that has the fill of the main Button at rest', ({ surface }) => { surface.flat.rest = ACCENT }, 'surface.flat.rest.fill: flat has no body at rest'],
    ['a chosen row that looks like a row under the pointer', ({ surface }) => { surface.flat.hover = ACCENT; surface.flat.chosen = ACCENT }, 'surface.flat.chosen: the change from the look at hover in the light mode'],
    ['a track with a hard edge across it, which looks like a chosen segment', ({ surface }) => { surface.track.rest.sheen = { angle: 90, stops: HARD_EDGE } }, 'surface.track.rest.sheen: a hard edge across a track'],
    ['a green text that a coloured Card hides', ({ colours, surface }) => { surface.plate.rest.sheen = { angle: 180, stops: [{ at: 0, colour: 'success/40' }, { at: 100, colour: 'success/40' }] }; colours.light.divider = '#777777' }, 'colours.light.success: the contrast on a Card or a popup, with its sheen'],
    ['a small Button whose thick line and inner shadows cover its label', ({ surface, shape }) => { Object.assign(surface.raised.rest, { lineWidth: 3, shadow: [4, -4].map((y) => ({ x: 0, y, spread: 4, colour: 'tone.ink', inset: true })) }); for (const size of ['xs', 'sm']) shape.sizes.button[size].height = 24 }, 'surface.raised.rest: the contrast of the text of the tone neutral in the light mode'],
    ['a bar with no edge, so that the content below it stops at nothing', ({ surface }) => { surface.bar = { rest: { fill: 'none', ink: 'inherit' }, scrolled: {} } }, 'surface.bar.scrolled: the distance of a bar from the page and the Cards that scroll below it in the light mode'],
    ['a bar with a blur and no fill', ({ surface }) => { surface.bar = { rest: { fill: 'none', ink: 'text' }, scrolled: { blur: 12 } } }, 'surface.bar.scrolled: the distance of a bar from the page and the Cards that scroll below it in the light mode'],
    ['a bar in the colour of the page with no edge', ({ colours, surface }) => { colours.light.page = '#ECE9DB'; surface.bar = { rest: { fill: 'page', ink: 'text' }, scrolled: {} } }, 'surface.bar.scrolled: the distance of a bar from the page and the Cards that scroll below it in the light mode'],
    ['a series of a Chart that has the colour of the Card', ({ colours }) => { colours.light.series4 = colours.light.card }, 'colours.light.series4: the distance from a Card, on which a Chart lies,'],
    ['an inner shadow in the colour of the label that reaches the label', ({ surface }) => { surface.raised.rest.shadow = [{ x: 0, y: 12, colour: 'tone.ink', inset: true }] }, 'surface.raised.rest: the contrast of the text of the tone neutral in the light mode'],
  ])('so %s is refused', (_, edit, fault) => {
    expect(refusals('ink', edit).join('\n')).toContain(fault)
  })

  it.each([
    ['a success that is blue', (skin) => both(skin, (palette, mode) => { palette.success = mode === 'light' ? '#1D4ED8' : '#93C5FD' }), 'colours.light.success: the strength of the green'],
    ['a warning that is violet', (skin) => both(skin, (palette, mode) => { palette.warning = mode === 'light' ? '#6D28D9' : '#D8B4FE' }), 'colours.light.warning: the strength of the orange'],
  ])('and %s is refused, because it says another thing', (_, edit, fault) => {
    expect(refusals('ink', edit).join('\n')).toContain(fault)
  })

  it('and a bar of frosted glass needs no edge, because the content shines through it', () => {
    const frosted = (blur) => refusals('ink', ({ surface }) => { surface.bar = { rest: { fill: 'none', ink: 'text' }, scrolled: { fill: 'card/84', blur } } })
    expect(frosted(12)).toEqual([])
  })

  it('and a success in the colour of the main Button is refused', () => {
    expect(refusals('ink', (skin) => both(skin, (palette) => { palette.accent = palette.success })).join('\n')).toContain('colours.light.success: the distance from accent, which shows in a success beside the main Button')
  })

  it('but a success in teal is green enough', () => {
    expect(refusals('ink', (skin) => { both(skin, (palette, mode) => { palette.success = mode === 'light' ? '#0D6962' : '#2DD4BF' }) })).toEqual([])
  })
})

describe('the focus mark on a chosen tab', () => {
  const marks = (name, edit = () => {}) => { const skin = loadSkin(`${name}.json`); edit(skin); return compileSkin(readSkin(skin)).split('\n').filter((line) => line.includes('--bb-focus: ') && line.includes('.brne-')) }

  it('has the colour of the label when the tab has a strong fill, on the tab and on the label', () => {
    const found = marks('ink')
    for (const place of ['.brne-choice', '.brne-choice-label', '.brne-flat']) expect(found.some((line) => line.includes(`${place}:`) || line.includes(`${place}[`))).toBe(true)
    expect(found.every((line) => line.includes('--bb-focus: var(--') || line.includes('> [data-covers]'))).toBe(true)
  })

  it('keeps its own colour when the label has the colour of the text', () => {
    expect(marks('plain')).toEqual([])
  })

  it('follows the words in a state of the chosen tab that has no strong fill, and on the button of a chosen row', () => {
    const found = marks('ink', ({ surface }) => { surface.choice['chosen.disabled'] = { fill: 'card', ink: 'text' } }).filter((line) => line.includes('--bb-focus: currentColor'))
    expect(found.some((line) => line.includes('.brne-choice:'))).toBe(true)
    expect(found.some((line) => line.includes('.brne-flat') && line.includes('> [data-covers]'))).toBe(true)
  })

  it('is measured on a chosen row whose label has the colour of the text', () => {
    expect(refusals('plain', ({ colours }) => { colours.light.focus = '#8C8C8C' })).toEqual([expect.stringContaining('colours.light.focus: the contrast on a box, a bar, a chosen tab, or a chosen row')])
  })

  it.each([
    ['the sheen of a chosen tab', ({ surface }) => { surface.choice.chosen.sheen = { angle: 180, stops: [{ at: 0, colour: 'focus/70' }, { at: 100, colour: 'focus/70' }] } }],
    ...['chosen.focus', 'chosen.hover'].map((state) => [`the look of the row in the state ${state}`, ({ surface }) => { surface.flat[state] = { fill: 'focus/45', ink: 'text' } }]),
  ])('is measured with %s', (_, edit) => {
    expect(refusals('plain', edit).join('\n')).toContain('colours.light.focus: the contrast on a box, a bar, a chosen tab, or a chosen row')
  })
})

describe('small text', () => {
  it.each([
    ['heavy letters of 11', { label: { size: 11, line: 14, weight: 800 } }, 'type.styles.label.weight: the holes of small letters fill up. Write 700 or less'],
    ['a thin title of 14', { title: { size: 14, line: 20, weight: 300 } }, 'type.styles.title.weight: thin small letters fade away. Write 400 or more'],
    ['lines of a Textarea that touch', { field: { size: 16, line: 17 } }, 'type.styles.field.line: the lines are too near to each other. Write 20 or more'],
  ])('is refused with %s', (_, styles, fault) => {
    expect(refusals('ink', ({ type }) => { Object.assign(type.styles, styles) })).toEqual([expect.stringContaining(fault)])
  })

  it('is refused with a heavy weight for all strong text that a Badge takes too', () => {
    const heavy = (tag) => refusals('ink', ({ type }) => { type.strong = 800; type.styles.tag = tag })
    expect(heavy({ size: 11, line: 14 })).toEqual([expect.stringContaining('type.strong: the holes of small letters fill up in the text style tag')])
    expect(heavy(undefined)).toEqual([expect.stringContaining('type.strong: the holes of small letters fill up in the text style tag')])
    expect(heavy({ size: 11, line: 14, weight: 700 })).toEqual([])
  })

  it('but a thin number is fine when it is big', () => {
    expect(refusals('ink', ({ type }) => { type.styles.numberHero = { size: 72, line: 78, weight: 200 } })).toEqual([])
  })

  it('grows with the text size of the browser, as the text of the default look does', () => {
    expect(compileSkin(readSkin(loadSkin('plain.json')))).toContain('font-size: 0.9375rem')
  })
})

describe('the palest cell of a Heatmap', () => {
  const least = (name) => [...compileSkin(readSkin(loadSkin(name))).matchAll(/--brne-heat-least: (\d+)%/g)].map(([, share]) => Number(share))

  it('has more of a pale colour, so that a person sees it on a Card', () => {
    const [light, dark] = least('ink.json')
    expect(light).toBeGreaterThan(12)
    expect(dark).toBe(12)
    expect(least('terminal.json')).toEqual([12, 12])
  })

  it('stays as it is in the default look', () => {
    expect(compileBase(readSkin(base))).not.toContain('--brne-heat-least')
  })
})
