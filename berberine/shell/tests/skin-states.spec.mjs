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
    const [selector] = selectorsOf(name, state)
    expect(css).toContain(`.brne-${name}${selector} { `)
    if (states.includes('chosen')) expect(css.indexOf(`.brne-${name}${selector} {`) > css.indexOf(`.brne-${name}${selectorsOf(name, 'chosen')[0]} {`)).toBe(STATES.indexOf(state) > STATES.indexOf('chosen'))
    expect(of === undefined || css.includes(`.brne-${of} `)).toBe(of === undefined)
  })

  it('is optional, so a skin that gives none has no rule for it', () => {
    expect(compileSkin(readSkin(loadSkin('ink.json')))).not.toMatch(/aria-expanded|aria-busy|data-inactive|data-dragging|--brne-fade|--brne-corner: \d/)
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
    for (const [name, look] of Object.entries({ raised: { fill: 'well', ink: 'muted', line: 'muted', shadow: [] }, flat: off, well: { ...off, lineStyle: 'dotted' }, choice: { ink: 'accentLine' }, note: { ...off, fill: 'fill', line: 'muted' }, meter: { fill: 'muted' }, check: { line: 'muted', fill: 'fill' } })) {
      surface[name].disabled = look
      if (surface[name].chosen !== undefined) surface[name]['chosen.disabled'] = { fill: 'muted', ink: 'card' }
    }
  }

  it('can go away only when each control has another look for it', () => {
    expect(places(refusals('ink', (surface) => { surface.fade = 100 }))).toEqual(['check', 'choice', 'flat', 'meter', 'note', 'raised', 'well'].flatMap((name) => [...(name === 'meter' || name === 'well' ? [] : [`surface.${name}.chosen.disabled`]), `surface.${name}.disabled`]))
    expect(refusals('ink', each)).toEqual([])
  })

  it('reaches each part of the page', () => {
    expect(compileSkin(readSkin(edited('ink', each)))).toContain('body { --brne-fade: 100% }')
  })

  it('leaves the text to be found', () => {
    expect(places(refusals('ink', (surface) => { surface.fade = 30; surface.flat.disabled = { fill: 'fill', ink: 'muted' }; surface.raised.disabled = { fill: 'muted', ink: 'text', shadow: [] } }))).toEqual(['surface.raised.disabled'])
  })
})
