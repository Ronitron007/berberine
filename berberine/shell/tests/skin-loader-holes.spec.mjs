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
    const room = (state) => /inset: (.*) }/.exec(held.find((line) => line.includes(state) && line.includes('position: absolute')) ?? '')?.[1].match(/calc\((-?\d+)px/g)?.map((side) => Number.parseInt(side.slice(5), 10))
    expect(room(':hover')).toEqual([0, 0, -1, 0])
    expect(room(':active')).toEqual([-3, 0, 0, 0])
  })

  it('takes the kept place of the base look away when it does not move, so that a press outside it does not count', () => {
    const css = compileSurface({ raised: { rest: { fill: 'control', ink: 'text' }, hover: { fill: 'hover' }, pressed: { fill: 'well' } } })
    for (const state of [':hover', ':active']) expect(css.split('\n').filter((line) => line.includes(`${state})::after`) || line.includes(`${state}, :hover > [data-covers])::after`)).join('\n')).toContain('content: none')
    expect(css).not.toContain('position: absolute')
  })

  it('does not jump when it becomes chosen', () => {
    expect(raised({ hover: { fill: 'tone.hover', shift: [0, -4] }, pressed: { fill: 'tone.pressed', shift: [0, -2] }, chosen: { fill: 'accent', ink: 'onAccent', shift: [0, 4] } })).toThrow('raised moves more than 4 points')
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

describe('a line that a person can not see', () => {
  it('does not count when it is double and too thin for two lines', () => {
    const { shadow: _shadow, ...rest } = loadSkin('ink.json').surface.raised.rest
    const double = (lineWidth) => raised({ rest: { ...rest, lineWidth }, hover: { fill: 'tone.fill', lineStyle: 'double' } })
    expect(double(2)).toThrow('surface.raised.hover: the change from the look at rest')
    expect(double(3)).not.toThrow()
  })

  it('is refused when it is thinner than a point', () => {
    expect(skinWith('ink', ({ surface }) => { surface.note.rest.lineWidth = 0.01 })).toThrow('write 0 for no line, or 1 or more')
  })
})

describe('a popup with a sheen', () => {
  const shaded = (colour) => skinWith('frost', ({ surface }) => { surface.overlay.rest.sheen = { angle: 180, stops: [{ at: 0, colour }, { at: 100, colour }] } })

  it('shows the hover of a row on each part of the sheen', () => {
    expect(shaded('hover')).toThrow('surface.flat.hover: the contrast of its fill on the sheen of a popup')
  })

  it('is not darker than the page in the dark mode', () => {
    expect(shaded('shade/70')).toThrow('surface.overlay.rest: the light of a popup')
    expect(skinWith('frost', ({ surface }) => { surface.overlay.rest.sheen = { angle: 180, stops: [{ at: 0, colour: 'shine/40' }, { at: 100, colour: 'well' }] } })).toThrow('surface.overlay.rest: the light of a popup')
  })
})

describe('a field', () => {
  it('is measured on a popup too, because a form can be in a Dialog', () => {
    expect(skinWith('ink', ({ surface }) => {
      surface.dialog = { rest: { fill: 'text', ink: 'card', line: 'line', lineWidth: 2 } }
      surface.well.rest.fill = 'text'
      surface.well.rest.ink = 'card'
    })).toThrow('surface.well.rest: the contrast of its line or fill on a card or a popup')
  })
})

describe('a groove', () => {
  const track = (rest) => skinWith('ink', ({ surface }) => { Object.assign(surface.track.rest, rest) })

  it('is measured with its sheen, because the words of the tabs lie on it', () => {
    expect(track({ sheen: { angle: 180, stops: [{ at: 0, colour: 'text' }, { at: 100, colour: 'text' }] } })).toThrow('surface.choice.rest: the contrast of the')
  })

  it('is measured without its sheen too when it has no fill, because less transparency takes the sheen away', () => {
    expect(skinWith('ink', ({ surface }) => {
      surface.track.rest = { fill: 'none', ink: 'card', line: 'line', lineWidth: 2, sheen: { angle: 180, stops: [{ at: 0, colour: 'text' }, { at: 100, colour: 'text' }] } }
      surface.choice.rest = { ...surface.choice.rest, fill: 'none', ink: 'inherit' }
    })).toThrow('surface.choice.rest: the contrast of the text')
  })

  it('shows how full it is on each part of its sheen', () => {
    expect(track({ sheen: { angle: 180, stops: [{ at: 0, colour: 'accent' }, { at: 100, colour: 'accent' }] } })).toThrow('surface.meter.rest: the distance from the fill of the track')
  })

  it('shows the state of a Switch, so its knob can stay the same', () => {
    expect(skinWith('ink', ({ surface }) => { surface.knob = { rest: { fill: 'card', ink: 'text', line: 'line', lineWidth: 2 }, chosen: {} } })).not.toThrow()
  })
})

describe('a control in a Card that has a colour of its own', () => {
  it('is measured on that colour', () => {
    expect(skinWith('ink', ({ surface }) => {
      for (const box of [surface.plate.rest, surface.well.rest]) Object.assign(box, { fill: 'text', ink: 'card' })
    })).toThrow('surface.well.rest: the contrast of its line or fill on a card or a popup')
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

describe('forced colours', () => {
  it('draw a frame around a chosen row, because they take its fill and its shadow', () => {
    const forced = compileBase(readSkin(base)).split('\n').find((line) => line.startsWith('@media (forced-colors: active) { .brne-plate'))
    expect(forced).toMatch(/\.brne-flat:where\([^{]*\[data-chosen\]\):not\(:focus-visible\) \{ outline: 1px solid CanvasText !important; outline-offset: -1px !important \}/)
  })
})

describe('a bar with a sheen and no fill', () => {
  it('is solid when a person asks for less transparency', () => {
    const sheen = { angle: 180, stops: [{ at: 0, colour: 'card/60' }, { at: 100, colour: 'card/0' }] }
    const css = compileBase(readSkin({ ...base, surface: { ...base.surface, bar: { rest: { fill: 'none', ink: 'inherit', sheen }, scrolled: {} } } }))
    const solid = css.split('\n').filter((line) => line.startsWith('@media (prefers-reduced-transparency: reduce)') && line.includes('.brne-bar'))
    expect(solid.join('\n')).toContain('background-image: none')
  })

  it('keeps the shadow of a skin then, because a chosen row can show itself with it', () => {
    const css = compileBase(readSkin(base))
    const less = css.split('\n').filter((line) => line.includes('prefers-reduced-transparency') && line.includes('box-shadow'))
    expect(less.length).toBe(1)
    expect(less[0]).not.toContain('!important')
    expect(less[0]).not.toContain('.brne-flat')
  })
})
