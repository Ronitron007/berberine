// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { compileBase, compileSkin, skinTokens } from '../src/skin/compile.ts'
import { LAYERS, MATERIAL_NAMES, MATERIALS, ROLES, STATE_SELECTORS, STATES } from '../src/skin/contract.ts'
import { readSkin } from '../src/skin/load.ts'

const SRC = fileURLToPath(new URL('../src/', import.meta.url))
const FOLDER = `${SRC}skin/skins/`
const FILES = readdirSync(FOLDER)
const load = (file) => JSON.parse(readFileSync(`${FOLDER}${file}`, 'utf8'))
const base = load('berberine.json')
const change = (edit, from = base) => { const copy = structuredClone(from); edit(copy); return () => readSkin(copy) }

describe.each(FILES)('the skin %s', (file) => {
  const skin = readSkin(load(file))

  it('has the name of its file', () => {
    expect(`${skin.name}.json`).toBe(file)
  })

  it('draws each material that it names, with a rule for each state that it changes', () => {
    const css = file === 'berberine.json' ? compileBase(skin) : compileSkin(skin)
    for (const [material, states] of Object.entries(skin.surface ?? {})) {
      for (const state of Object.keys(states)) for (const selector of STATE_SELECTORS[state]) expect(css, `${material}, ${state}`).toContain(`.brne-${material}${selector} { `)
    }
  })
})

describe('the base look', () => {
  it('has each material, so a skin can leave any of them out', () => {
    expect(Object.keys(base.surface).sort()).toEqual([...MATERIAL_NAMES].sort())
    const short = structuredClone(base)
    delete short.surface.well
    expect(() => compileBase(readSkin(short))).toThrow('the base look has no well')
  })

  it('sets a value for each property at rest, so no state keeps a value of another skin', () => {
    const css = compileBase(readSkin(base))
    for (const material of MATERIAL_NAMES) {
      const rest = css.split('\n').find((line) => line.startsWith(`.brne-${material} {`))
      for (const property of ['background-color', 'background-image', 'color', 'box-shadow', 'backdrop-filter']) expect(rest, material).toContain(`${property}: `)
    }
  })
})

describe('the class of a material', () => {
  const sheets = readdirSync(SRC, { recursive: true }).filter((file) => file.endsWith('.css') && file !== 'skin/base.css')

  it.each([...sheets.map((file) => [`src/${file}`, `${SRC}${file}`]), ['page.css', `${SRC}../page.css`]])('is not in %s, so no other rule can hide a part', (_name, file) => {
    const css = readFileSync(file, 'utf8')
    expect(MATERIAL_NAMES.filter((name) => new RegExp(`\\.brne-${name}(?![\\w-])`).test(css))).toEqual([])
  })
})

describe('the colour roles', () => {
  const tokens = readFileSync(`${SRC}berberine-tokens.css`, 'utf8')
  const dark = tokens.slice(tokens.indexOf('@media (prefers-color-scheme: dark)'))
  const ofModes = [...dark.matchAll(/--([\w-]+):/g)].map((match) => match[1])

  it('set each token that has a light and a dark value, each one time', () => {
    const palette = Object.fromEntries(Object.keys(ROLES).map((role) => [role, '#000000']))
    const set = skinTokens(palette).map(([name]) => name)
    expect(new Set(set).size).toBe(set.length)
    expect(set.sort()).toEqual([...new Set(ofModes)].sort())
  })
})

describe('the fonts of a skin', () => {
  const type = { text: ['Menlo'], code: ['Courier New'], strong: 600, controlCase: 'none', controlSpacing: 0 }
  const titleFont = (own) => /--bb-font-brand: ([^;]+)/.exec(compileSkin(readSkin({ version: 1, name: 'fonts', title: 'Fonts', type: { ...type, ...own } })))[1]

  it('give a title the font of the text, or a font of its own', () => {
    expect(titleFont({})).toBe('"Menlo", system-ui, sans-serif')
    expect(titleFont({ title: ['Didot'] })).toBe('"Didot", system-ui, sans-serif')
  })
})

describe('a skin file that a person shares', () => {
  it.each([
    ['a shadow that covers the page', (skin) => { skin.surface.raised.rest.shadow[0].spread = 9999 }, 'surface.raised.rest.shadow.0.spread'],
    ['a line that hides the text', (skin) => { skin.surface.well.rest.lineWidth = 60 }, 'surface.well.rest.lineWidth'],
    ['CSS in a colour', (skin) => { skin.surface.well.rest.fill = 'url(https://example.com/x)' }, 'surface.well.rest.fill'],
    ['a colour role that does not exist', (skin) => { skin.surface.well.rest.fill = 'mauve' }, 'surface.well.rest.fill'],
    ['a tone on a material with no tone', (skin) => { skin.surface.well.rest.fill = 'tone.fill' }, 'surface.well.rest.fill'],
    ['a state that the material does not have', (skin) => { skin.surface.well.hover = { fill: 'hover' } }, 'surface.well'],
    ['no look for a state, so the control feels dead', (skin) => { delete skin.surface.raised.hover }, 'surface.raised.hover'],
    ['a chosen state that looks like the rest', (skin) => { skin.surface.raised.chosen = {} }, 'surface.raised.chosen'],
    ['a field with no line, so an error does not show', (skin) => { skin.surface.well.rest.lineWidth = 0 }, 'surface.well.rest.lineWidth'],
    ['a field that leaves its line out', (skin) => { delete skin.surface.well.rest.lineWidth }, 'surface.well.rest.lineWidth'],
    ['a line too thin to see on a field', (skin) => { skin.surface.track.rest.lineWidth = 0.01 }, 'surface.track.rest.lineWidth'],
    ['a line that gets wider, so the control moves', (skin) => { skin.surface.choice.chosen.lineWidth = 3 }, 'surface.choice.chosen.lineWidth'],
    ['text that a person cannot see', (skin) => { skin.surface.raised.rest.ink = 'none' }, 'surface.raised.rest.ink'],
    ['see-through text', (skin) => { skin.surface.flat.rest.ink = 'text/10' }, 'surface.flat.rest.ink'],
    ['text in a see-through colour', (skin) => { skin.surface.raised.rest.ink = 'tone.shine' }, 'surface.raised.rest.ink'],
    ['text in the fill of its tone', (skin) => { Object.assign(skin.surface.note.rest, { fill: 'tone.hover', ink: 'tone.fill' }) }, 'surface.note.rest.ink'],
    ['a popup that the text below shows through', (skin) => { Object.assign(skin.surface.overlay.rest, { fill: 'veil', blur: 20 }) }, 'surface.overlay.rest.fill'],
    ['a sheen of the shade over the tone', (skin) => { skin.surface.raised.rest.sheen = { angle: 0, stops: [{ at: 0, colour: 'tone.shade' }, { at: 100, colour: 'tone.shade' }] } }, 'surface.raised.rest'],
    ['a pointer look that only a part of a choice gets', (skin) => { skin.surface.choice.hover = { fill: 'text', ink: 'page' } }, 'surface.choice.hover.fill'],
    ['a danger Button that looks like each other Button', (skin) => { Object.assign(skin.surface.raised.rest, { fill: 'card', ink: 'text' }) }, 'surface.raised.rest'],
    ['a tone that is too faint to see', (skin) => { skin.surface.note.rest.fill = 'tone.fill/5' }, 'surface.note.rest'],
    ['a sheen that hides the tone under it', (skin) => { skin.surface.raised.hover = { sheen: { angle: 0, stops: [{ at: 0, colour: 'card' }, { at: 100, colour: 'card' }] } } }, 'surface.raised.hover'],
    ['a part name', (skin) => { skin.surface.button = skin.surface.raised }, 'surface'],
    ['a font with a quote', (skin) => { skin.type = { text: ['a"; } * { display: none'], code: ['Menlo'], strong: 600 } }, 'type.text.0'],
    ['a name that leaves the selector', (skin) => { skin.name = 'x"] *' }, 'name'],
    ['a version that this app does not know', (skin) => { skin.version = 2 }, 'version'],
  ])('is refused with %s', (_name, edit, path) => {
    expect(change(edit)).toThrow(path)
  })

  const ink = load('ink.json')

  it.each([
    ['text in the colour of the card', (skin) => { skin.colours.light.text = skin.colours.light.card }, 'colours.light.text: the contrast on card is 1. It must be 4.5 or more'],
    ['muted text that is too faint', (skin) => { skin.colours.dark.muted = '#5A5A5A' }, 'colours.dark.muted: the contrast on card'],
    ['a focus mark in the colour of the page', (skin) => { skin.colours.light.focus = skin.colours.light.page }, 'colours.light.focus: the contrast on page is 1. It must be 3 or more'],
    ['a focus mark that is lost in a popup', (skin) => { skin.colours.dark.popover = '#6E6E6E' }, 'colours.dark.focus: the contrast on popover'],
    ['a warning in the colour of the accent', (skin) => { skin.colours.dark.warning = skin.colours.dark.accent }, 'colours.dark.warning: the distance from accent'],
    ['an error in the colour of a success', (skin) => { skin.colours.dark.error = skin.colours.dark.success }, 'colours.dark.error: the distance from success'],
    ['a dark popup that is darker than the card', (skin) => { skin.colours.dark.popover = '#080808' }, 'surface.overlay.rest: the light of a popup'],
    ['a pointer fill that is the fill at rest', (skin) => { skin.colours.light.hover = skin.colours.light.card; delete skin.surface.raised }, 'surface.raised.hover: the change from the look at rest'],
    ['an empty look under the pointer', (skin) => { skin.surface.flat.hover = {} }, 'surface.flat.hover: the change from the look at rest'],
    ['a chosen look that says the look at rest again', (skin) => { skin.surface.track.chosen = { fill: 'well' } }, 'surface.track.chosen: the change from the look at rest'],
    ['a chosen look that adds a shadow in no colour', (skin) => { skin.surface.note.chosen = { shadow: [{ x: 1, y: 1, colour: 'none' }] } }, 'surface.note.chosen: the change from the look at rest'],
    ['a sheen that hides the text of a control', (skin) => { skin.surface.raised.rest.sheen = { angle: 0, stops: [{ at: 0, colour: 'tone.fill' }, { at: 100, colour: 'tone.mark' }] } }, 'surface.raised.rest: the contrast of the text'],
    ['a field that nobody can find', (skin) => { skin.surface.well.rest.line = 'hairline'; skin.colours.light.hairline = skin.colours.light.card }, 'surface.well.rest: the contrast of its line or fill on a card'],
    ['a thumb that is lost in its track', (skin) => { Object.assign(skin.surface.thumb.rest, { fill: 'well', line: 'well' }) }, 'surface.thumb.rest: the contrast of its line or fill on the track'],
    ['a meter in the colour of its track', (skin) => { skin.surface.meter.rest = { fill: 'well', ink: 'text' } }, 'surface.meter.rest: the distance from the fill of the track'],
  ])('is refused with %s', (_name, edit, message) => {
    expect(change(edit, ink)).toThrow(message)
  })

  it('is told about its colours first, and not about each part that wears them', () => {
    const faint = change((skin) => { skin.colours.light.text = skin.colours.light.card }, ink)
    expect(faint).not.toThrow('surface.')
    expect(faint).not.toThrow('dark')
  })

  it('can keep the colours of today, also where they are faint, but it can not make them fainter', () => {
    expect(change((skin) => { delete skin.colours; delete skin.surface }, ink)).not.toThrow()
    expect(change((skin) => { delete skin.colours; skin.surface = { note: { ...base.surface.note, rest: { ...base.surface.note.rest, ink: 'hairline' } } } }, ink)).toThrow('surface.note.rest: the contrast of the text')
  })

  it('can give a switch one thumb for on and off, because its track shows the state', () => {
    expect(change((skin) => { skin.surface.thumb = { rest: { fill: 'card', ink: 'text', line: 'line', lineWidth: 2 }, chosen: { fill: 'card' } } }, ink)).not.toThrow()
  })

  it('can leave out each layer', () => {
    const empty = readSkin({ version: 1, name: 'empty', title: 'Empty' })
    for (const layer of LAYERS) expect(empty[layer]).toBeUndefined()
    expect(compileSkin(empty)).not.toContain('.brne-')
  })
})

describe('the states', () => {
  it('each material has a look at rest', () => {
    for (const { states } of Object.values(MATERIALS)) {
      expect(states[0]).toBe('rest')
      expect([...states].sort((a, b) => STATES.indexOf(a) - STATES.indexOf(b))).toEqual([...states])
    }
  })
})
