// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compileBase, compileSurface } from '../src/skin/compile.ts'
import { lookOf, MATERIAL_NAMES, ROLE_NAMES, ROLES } from '../src/skin/contract.ts'
import { readSkin } from '../src/skin/load.ts'
import { MODES, surfaceMeasures } from '../src/skin/measure.ts'
import { tokens } from '../src/skin/today.js'
import { base, loadSkin } from './skin-files.mjs'

const skinWith = (name, edit) => { const copy = structuredClone(loadSkin(`${name}.json`)); edit(copy); return () => readSkin(copy) }
const raised = (states) => skinWith('ink', ({ surface }) => { surface.raised = { ...surface.raised, ...states } })
const ruleOf = (css, start) => css.split('\n').find((line) => line.startsWith(start)) ?? ''

describe('the colour that the loader measures is the colour that a person sees', () => {
  const GREY_BOX = { rest: { fill: 'muted', ink: 'card', line: 'line', lineWidth: 2 } }

  it.each(['dialog', 'overlay'])('for a grey %s with light text', (material) => {
    const rule = ruleOf(compileSurface({ [material]: GREY_BOX }), `.brne-${material}`)
    expect(rule).toContain(`background-color: var(${ROLES.muted.reads})`)
    expect(rule).toContain(`; color: var(${ROLES.card.reads})`)
  })

  it.each(['dialog', 'overlay'])('for a control in a grey %s, which must be as clear as on a card', (material) => {
    expect(skinWith('ink', ({ surface }) => { surface[material] = GREY_BOX })).toThrow('surface.raised.pressed: the contrast of the muted text of the tone quiet')
  })

  it('because no colour role reads a property that a material sets', () => {
    const everyRole = Object.fromEntries(ROLE_NAMES.map((role) => [role, { rest: { fill: 'card', ink: role, line: role, lineWidth: 1 } }]))
    const set = new Set(Object.values(everyRole).flatMap((plate) => [...compileSurface({ plate }).matchAll(/[{;] (--[\w-]+):/g)].map(([, name]) => name)))
    expect(set).toContain('--muted-foreground')
    for (const role of ROLE_NAMES) expect(set, role).not.toContain(ROLES[role].reads)
  })
})

describe('a control that moves', () => {
  it('stays under the pointer: its looks are at most 4 points apart', () => {
    expect(raised({ hover: { fill: 'tone.hover', shift: [0, -4] }, pressed: { fill: 'tone.pressed', shift: [0, 4] } })).toThrow('surface.raised.pressed.shift: raised moves more than 4 points between two looks, and the pointer can miss it')
    expect(raised({ hover: { fill: 'tone.hover', shift: [0, -2] }, pressed: { fill: 'tone.pressed', shift: [0, 2] } })).not.toThrow()
  })

  it('moves by whole points, so that no edge is between two pixels', () => {
    expect(raised({ pressed: { fill: 'tone.pressed', shift: [0, 0.25] } })).toThrow('write a whole number')
  })

  it('keeps the place that it left, so that a click on its edge arrives', () => {
    const css = compileSurface({ raised: { rest: { fill: 'control', ink: 'text' }, hover: { fill: 'hover', shift: [0, -1] }, pressed: { fill: 'well', shift: [0, 2] } } })
    const held = css.split('\n').filter((line) => line.includes('::after'))
    expect(held.some((line) => line.includes(':hover') && line.includes('position: absolute'))).toBe(true)
    expect(held.some((line) => line.includes(':active') && line.includes('position: absolute'))).toBe(true)
  })
})

describe('a state that a person can not see is refused', () => {
  it('when a press has the look of the hover', () => {
    expect(raised({ pressed: {} })).toThrow('surface.raised.pressed: the change from the look at hover')
  })

  it.each(['hover', 'chosen'])('when a shadow is the only change of %s and the control covers it', (state) => {
    const { shadow: _shadow, ...rest } = loadSkin('ink.json').surface.raised.rest
    expect(raised({ rest, [state]: { shadow: [{ x: 0, y: 0, blur: 1, spread: -8, colour: 'text' }] } })).toThrow(`surface.raised.${state}: the change from the look at rest`)
  })

  it('when only the plain button has a hover, and the main button has none', () => {
    const accentLineOnHover = (line) => raised({ rest: { fill: 'tone.fill', ink: 'tone.ink', line, lineWidth: 1 }, hover: { fill: 'tone.fill', line: 'accent' } })
    expect(accentLineOnHover('tone.line')).not.toThrow()
    expect(accentLineOnHover('tone.fill')).toThrow('surface.raised.hover: the change from the look at rest')
  })
})

describe('a button and a message that say something', () => {
  it('are refused when the main button looks like a plain one', () => {
    expect(skinWith('ink', ({ colours }) => { for (const mode of MODES) Object.assign(colours[mode], { accent: colours[mode].control, onAccent: colours[mode].text, accentLine: colours[mode].line, accentPressed: colours[mode].well }) })).toThrow('the distance of the tone accent from the tone neutral')
  })

  const redNote = (own) => skinWith('ink', ({ colours, surface }) => {
    surface.note.rest = { fill: 'tone.fill', ink: 'tone.ink', line: 'tone.line', lineWidth: 1 }
    for (const mode of MODES) Object.assign(colours[mode], { errorNote: colours[mode].card, errorNoteLine: colours[mode].card }, own(colours[mode]))
  })

  it('are refused when a red message has no frame on a card, and load with a line or a fill of its own', () => {
    expect(redNote(() => ({}))).toThrow('surface.note.rest: the distance of a message of the tone error from the card')
    expect(redNote(({ error }) => ({ errorNoteLine: error }))).not.toThrow()
    const { light, dark } = loadSkin('ink.json').colours
    expect(redNote((mine) => ({ errorNote: (mine.card === light.card ? light : dark).errorNote }))).not.toThrow()
  })
})

describe('the default look', () => {
  const paletteOf = (mode) => Object.fromEntries(ROLE_NAMES.map((role) => [role, tokens[mode][ROLES[role].sets[0]]]))
  const surface = Object.fromEntries(MATERIAL_NAMES.map((name) => [name, lookOf(readSkin(base).surface, name)]))

  it.each(MODES)('has text that a person can read on each material in the %s mode, also on a hovered row', (mode) => {
    const faint = [...surfaceMeasures(surface, paletteOf(mode), mode)].filter(({ what, score, least }) => what.includes('text') && score < least)
    expect(faint.map(({ path, what }) => `${path.join('.')} ${what}`)).toEqual([])
  })

  it.each(MODES)('shows the hover and the press of each Button in the %s mode', (mode) => {
    const still = [...surfaceMeasures(surface, paletteOf(mode), mode)].filter(({ path, what }) => path[1] === 'raised' && what.startsWith('the change from the look'))
    expect(still.length).toBeGreaterThan(2)
    for (const { path, score, least } of still) expect(score, path.join('.')).toBeGreaterThanOrEqual(least)
  })
})

describe('a bar with a sheen and no fill', () => {
  it('is solid when a person asks for less transparency', () => {
    const sheen = { angle: 180, stops: [{ at: 0, colour: 'card/60' }, { at: 100, colour: 'card/0' }] }
    const css = compileBase(readSkin({ ...base, surface: { ...base.surface, bar: { rest: { fill: 'none', ink: 'inherit', sheen }, scrolled: {} } } }))
    const solid = css.split('\n').filter((line) => line.startsWith('@media (prefers-reduced-transparency: reduce)') && line.includes('.brne-bar'))
    expect(solid.join('\n')).toContain('background-image: none')
  })
})
