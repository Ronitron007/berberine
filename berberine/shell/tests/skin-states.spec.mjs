// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compileSkin, compileSurface } from '../src/skin/compile.ts'
import { MATERIAL_NAMES, MATERIALS, selectorsOf, STATES } from '../src/skin/contract.ts'
import { readSkin } from '../src/skin/load.ts'
import { loadSkin } from './skin-files.mjs'

const edited = (name, edit) => { const skin = structuredClone(loadSkin(`${name}.json`)); edit(skin.surface); return skin }
const refusals = (name, edit) => {
  try { readSkin(edited(name, edit)); return [] } catch (error) { return error.message.replace(/^skin: /, '').split('; ') }
}
const places = (found) => [...new Set(found.map((line) => line.split(':')[0]))].sort()
const LIT = { shadow: [{ x: 0, y: 0, spread: 3, colour: 'accentLine' }] }

describe('a look for a state', () => {
  const taken = MATERIAL_NAMES.flatMap((name) => MATERIALS[name].may.map((state) => [name, state]))

  it.each(taken)('of %s for %s has a rule after the look at rest, in the order of the states', (name, state) => {
    const { of, states } = MATERIALS[name]
    const look = { rest: { fill: 'card', ink: 'text' }, ...(states.includes('chosen') ? { chosen: { fill: 'accent', ink: 'onAccent' } } : {}), [state]: { ink: 'muted' } }
    const css = compileSurface({ [name]: look })
    const [selector] = selectorsOf(name, state).map((when) => `${MATERIALS[name].outermost ? `:where(:not(.brne-${name} *))` : ''}${when}`)
    expect(css).toContain(`.brne-${name}${selector} { `)
    if (states.includes('chosen')) expect(css.indexOf(`.brne-${name}${selector} {`) > css.indexOf(`.brne-${name}${selectorsOf(name, 'chosen')[0]} {`)).toBe(STATES.indexOf(state) > STATES.indexOf('chosen'))
    expect(of === undefined || css.includes(`.brne-${of} `)).toBe(of === undefined)
  })

  it('is optional, so a skin that gives none has no rule for it, except one that a person must see', () => {
    expect(compileSkin(readSkin(loadSkin('ink.json')))).not.toMatch(/aria-busy|data-inactive|data-dragging|--brne-fade|--brne-corner: \d/)
  })

  it('that a material does not have is refused', () => {
    const found = refusals('ink', (surface) => { surface.overlay.hover = LIT; surface.meter['chosen.hover'] = LIT; surface.well.busy = LIT })
    expect(places(found)).toEqual(['surface.meter.chosen.hover', 'surface.overlay.hover', 'surface.well.busy'])
  })

  it('that nobody can see is refused', () => {
    expect(places(refusals('ink', (surface) => { surface.well.focus = {}; surface.raised.open = { fill: 'tone.fill' } }))).toEqual(['surface.raised.open', 'surface.well.focus'])
    expect(refusals('ink', (surface) => { surface.well.focus = LIT; surface.raised.open = LIT })).toEqual([])
  })

  it('of a chosen thing that looks as if it is not chosen is refused', () => {
    const grey = { fill: 'fill', ink: 'text', shadow: [], shift: [0, 0] }
    expect(places(refusals('ink', (surface) => { surface.raised.disabled = grey; surface.raised['chosen.disabled'] = grey }))).toEqual(['surface.raised.chosen.disabled'])
    expect(refusals('ink', (surface) => { surface.raised.disabled = grey })).toEqual([])
  })

  it('that lasts and looks as if the thing is chosen is refused, when the chosen one has no look for it', () => {
    const chosen = { fill: 'accent', ink: 'onAccent' }
    expect(places(refusals('ink', (surface) => { surface.flat.inactive = chosen }))).toEqual(['surface.flat.inactive'])
    expect(refusals('ink', (surface) => { surface.flat.inactive = chosen; surface.flat['chosen.inactive'] = { fill: 'fill', ink: 'text' } })).toEqual([])
    expect(refusals('ink', (surface) => { surface.flat.pressed = chosen })).toEqual([])
  })

  it('is compared on the track when the thing lies in a track', () => {
    const lit = (fill) => (surface) => { surface.track.rest.fill = 'fill'; surface.choice.chosen = { fill, ink: 'error', line: 'none' }; surface.choice.focus = { ink: 'error' } }
    expect(refusals('ink', lit('card'))).toEqual([])
    expect(places(refusals('ink', lit('none')))).toEqual(['surface.choice.focus'])
  })

  it('of a press shows on a screen with no hover', () => {
    const { fill, shadow } = loadSkin('ink.json').surface.raised.rest
    expect(places(refusals('ink', (surface) => { surface.raised.pressed = { fill, shadow, shift: [0, 0] } }))).toEqual(['surface.raised.pressed'])
  })

  it('leaves the tick, the knob, and the filled part to be seen', () => {
    expect(places(refusals('ink', (surface) => { surface.check['chosen.inactive'] = { fill: 'card' } }))).toEqual(['surface.check.chosen.inactive'])
    expect(places(refusals('ink', (surface) => { surface.check.inactive = { fill: 'accent', line: 'accentLine' } }))).toContain('surface.check.inactive')
    expect(places(refusals('ink', (surface) => { surface.meter.inactive = { fill: surface.track.rest.fill, sheen: null } }))).toEqual(['surface.meter.inactive'])
  })

  it('of a row that is chosen never gives way to a look of one that is not, but a hover shows', () => {
    const [inRow, notInRow] = [', [data-chosen] > [data-covers])', ':where(:not([data-chosen] > [data-covers]))']
    for (const moment of MATERIALS.flat.may.filter((state) => !state.startsWith('chosen'))) expect(selectorsOf('flat', moment)[0]).toContain(notInRow)
    for (const state of ['chosen.hover', 'chosen.focus', 'chosen.pressed']) expect(selectorsOf('flat', state)[0]).toContain(inRow)
    for (const state of ['hover', 'chosen', 'chosen.inactive']) expect(selectorsOf('flat', state)[0]).not.toMatch(/\[data-chosen\] > /)
  })

  it('of a control can not hide its tone, and one that is off may', () => {
    const plain = { ...LIT, fill: 'fill', ink: 'text' }
    expect(refusals('ink', (surface) => { surface.raised.open = plain })).toEqual([expect.stringMatching(/^surface\.raised\.open: raised must show its tone/)])
    expect(refusals('ink', (surface) => { surface.raised.disabled = plain })).toEqual([])
  })

  it('of a choice changes only the ink, but a chosen one has a body for a drag, a quiet window, and off', () => {
    expect(places(refusals('ink', (surface) => { surface.choice.focus = { fill: 'fill' }; surface.choice['chosen.hover'] = LIT }))).toEqual(['surface.choice.chosen.hover.shadow', 'surface.choice.focus.fill'])
    expect(refusals('ink', (surface) => { surface.choice['chosen.dragged'] = LIT; surface.choice.disabled = { ink: 'accentLine' } })).toEqual([])
  })
})

describe('a corner of a state', () => {
  it('is refused at rest, on a material with no corner of its own, and as the only sign of a state', () => {
    expect(places(refusals('ink', (surface) => { surface.raised.rest.corner = 4 }))).toEqual(['surface.raised.rest.corner'])
    expect(places(refusals('ink', (surface) => { surface.plate.hover = { ...LIT, corner: 4 } }))).toEqual(['surface.plate.hover.corner'])
    expect(places(refusals('ink', (surface) => { surface.row = { ...surface.flat, chosen: { ...surface.flat.chosen, corner: 4 } } }))).toContain('surface.row.chosen.corner')
    expect(places(refusals('ink', (surface) => { surface.raised['chosen.hover'] = { corner: 4 } }))).toContain('surface.raised.chosen.hover')
  })

  it('ends with its state, so a chosen control does not keep the corner of a press', () => {
    const css = compileSurface(readSkin(edited('ink', (surface) => { surface.raised.pressed.corner = 4 })).surface)
    const ruleOf = (state) => css.split('\n').find((line) => line.includes(`.brne-raised${selectorsOf('raised', state)[0]} {`))
    expect(ruleOf('pressed')).toContain('--brne-corner: 4px')
    for (const state of ['hover', 'chosen']) expect(ruleOf(state), state).toContain('--brne-corner: initial')
  })

  it('stays on the control, so a part inside it keeps its own', () => {
    expect(compileSkin(readSkin(loadSkin('ink.json')))).toContain('@property --brne-corner { syntax: "*"; inherits: false }')
  })
})

describe('the fade of a control that is off', () => {
  const off = { ink: 'muted' }
  const each = (surface) => {
    surface.fade = 100
    for (const [name, look] of Object.entries({ raised: { fill: 'well', ink: 'muted', line: 'muted', shadow: [] }, flat: off, well: { ...off, lineStyle: 'dotted' }, choice: { ink: 'errorFill' }, note: { ...off, fill: 'fill', line: 'muted' }, meter: { fill: 'muted' }, check: { line: 'muted', fill: 'fill' }, track: { fill: 'muted' } })) {
      surface[name].disabled = look
      if (surface[name].chosen !== undefined && name !== 'track') surface[name]['chosen.disabled'] = name === 'flat' ? { fill: 'fill', ink: 'muted' } : { fill: 'muted', ink: 'card' }
    }
  }

  it('can go away only when each control has another look for it', () => {
    expect(places(refusals('ink', (surface) => { surface.fade = 100 }))).toEqual(['check', 'choice', 'flat', 'meter', 'note', 'raised', 'track', 'well'].flatMap((name) => [...(['meter', 'track', 'well'].includes(name) ? [] : [`surface.${name}.chosen.disabled`]), `surface.${name}.disabled`]))
    expect(refusals('ink', each)).toEqual([])
  })

  it('reaches each part of the page', () => {
    expect(compileSkin(readSkin(edited('ink', each)))).toContain('body { --brne-fade: 100% }')
  })

  it('leaves the tick of a Checkbox to be found, also with no look of its own', () => {
    const dark = { fill: 'text', ink: 'card', shadow: [] }
    const pale = (fade) => (surface) => { surface.fade = fade; surface.thumb.chosen = { fill: 'card', line: 'card' }; surface.check.chosen = { fill: 'muted/70', ink: 'card' }; surface.note.disabled = dark; surface.raised.disabled = dark }
    expect(places(refusals('ink', pale(30)))).toEqual(['surface.check.chosen.disabled'])
    expect(refusals('ink', pale(45))).toEqual([])
  })

  it('leaves the text to be found, also with no look of its own', () => {
    expect(places(refusals('ink', (surface) => { surface.fade = 30 }))).toEqual(['surface.note.disabled', 'surface.raised.disabled'])
    expect(refusals('ink', (surface) => { surface.fade = 40 })).toEqual([])
    expect(places(refusals('ink', (surface) => { surface.fade = 30; surface.flat.disabled = { fill: 'fill', ink: 'muted' }; surface.raised.disabled = { fill: 'muted', ink: 'text', shadow: [] } }))).toEqual(['surface.note.disabled', 'surface.raised.disabled'])
  })
})
