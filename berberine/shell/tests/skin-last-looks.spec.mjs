// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compileBase, compileSkin } from '../src/skin/compile.ts'
import { faultsOf, readSkin } from '../src/skin/load.ts'
import { about, base, loadSkin, placesOf, refusals } from './skin-files.mjs'

const ring = (colour, more = {}) => ({ x: 0, y: 0, blur: 0, spread: 4, colour, ...more })

describe('a focus mark', () => {
  const around = (shadow, focus = { width: 2, gap: 1 }) => about(refusals('ink', ({ surface, shape }) => { surface.raised.rest.shadow = [shadow]; shape.sizes.focus = focus }), 'the focus mark on the shadow around it')

  it('is not in the middle of a shadow at rest of its own colour', () => {
    expect(placesOf(around(ring('focus')))).toContain('surface.raised.rest')
    expect(around(ring('focus'), { width: 2, gap: 4 })).toEqual([])
  })

  it('can touch a shadow on two sides, because the other two show it', () => {
    expect(around(ring('focus', { x: 4, y: 4, spread: 0 }))).toEqual([])
  })

  it('is not in a shadow of its own colour that only one tone has', () => {
    const glow = (colour) => about(refusals('plain', ({ surface, shape }) => { surface.raised.rest.shadow = [ring(colour)]; shape.sizes.focus = { width: 2, gap: 1 } }), 'the focus mark on the shadow around it in the dark mode')
    expect(placesOf(glow('tone.fill'))).toContain('surface.raised.rest')
    expect(glow('control')).toEqual([])
  })

  it('shows around a Checkbox with no look of its own', () => {
    const groove = (colour) => about(refusals('frost', ({ surface }) => { surface.track.rest.shadow = [ring(colour, { spread: 4 })] }), 'the focus mark on the shadow around it')
    expect(loadSkin('frost.json').surface.check).toBeUndefined()
    expect(placesOf(groove('focus'))).toContain('surface.track.rest')
    expect(groove('card')).toEqual([])
  })

  it('is not below an inner shadow of its own colour, in a row or a tab', () => {
    const inside = (spread) => about(refusals('ink', ({ surface }) => { surface.flat.hover.shadow = [ring('focus', { spread, inset: true })] }), 'the focus mark on the shadow inside it')
    expect(placesOf(inside(2))).toContain('surface.flat.hover')
    expect(inside(1)).toEqual([])
  })

  it('has room in each box that scrolls, because the box cuts it', () => {
    const cut = (sizes) => about(refusals('ink', ({ shape }) => { Object.assign(shape.sizes, sizes) }), 'which cuts what lies outside')
    const popup = { width: 256, side: 12, ends: 12, gap: 4 }
    expect(cut({ popup })).toEqual([])
    expect(placesOf(cut({ popup: { ...popup, side: 4 } }))).toEqual(['shape.sizes.popup.side'])
    expect(placesOf(cut({ popup: { ...popup, bottom: 4 } }))).toEqual(['shape.sizes.popup.bottom'])
    expect(placesOf(cut({ popup, page: { side: 6 }, bar: { side: 16, ends: 16 }, focus: { width: 3, gap: 4 } }))).toEqual(['shape.sizes.page.side'])
    expect(placesOf(cut({ focus: { width: 4, gap: 6 } }))).toEqual(['shape.sizes.focus.gap'])
  })

  it('has that room in a skin with no colours too', () => {
    const cut = (sizes) => about(refusals('ink', (skin) => { delete skin.colours; delete skin.surface; Object.assign(skin.shape.sizes, sizes) }), 'which cuts what lies outside')
    expect(cut({})).toEqual([])
    expect(placesOf(cut({ page: { side: 6 }, focus: { width: 4, gap: 6 } }))).toContain('shape.sizes.page.side')
  })
})

describe('a control that is off', () => {
  const off = (edit) => refusals('ink', ({ surface }) => { surface.fade = 100; edit(surface) })

  it('does not show more of a body than one that is on', () => {
    const loud = (fill) => about(off(({ flat }) => { flat.rest.ink = 'muted'; flat.disabled = { fill, ink: 'muted' } }), 'how much less it stands out')
    expect(placesOf(loud('text'))).toEqual(['surface.flat.disabled'])
    expect(loud('fill')).toEqual([])
  })

  it('does not take a full colour that one that is on does not have', () => {
    const full = off(({ flat }) => { flat.rest.ink = 'text'; flat.disabled = { fill: 'errorFill', ink: 'onError' } })
    expect(placesOf(about(full, 'how much less it stands out'))).toEqual(['surface.flat.disabled'])
  })

  it('does not have stronger words than one that is on', () => {
    const words = (ink) => about(off(({ flat }) => { flat.rest.ink = 'muted'; flat.disabled = { ink } }), 'how much less it stands out')
    expect(placesOf(words('text'))).toEqual(['surface.flat.disabled'])
    expect(words('muted')).toEqual([])
  })

  it('can have quiet words that are lighter than the body of a chosen one', () => {
    const quiet = refusals('frost', ({ surface }) => { surface.fade = 100; surface.raised['chosen.disabled'] = { fill: 'well', ink: 'muted', line: 'hairline', shadow: [] } })
    expect(about(quiet, 'surface.raised.chosen.disabled: how much less it stands out')).toEqual([])
  })
})

describe('a narrow control', () => {
  const FAR = { angle: 90, every: 40, stops: [{ at: 0, colour: 'none' }, { at: 70, colour: 'none' }, { at: 70, colour: 'text/20' }, { at: 100, colour: 'text/20' }] }

  it('shows each look, so a strip that starts past its end is no look', () => {
    const hover = (sheen) => about(refusals('ink', ({ surface }) => { surface.note.hover = { sheen } }), 'surface.note.hover: the change from the look at rest')
    expect(hover(FAR)).toHaveLength(2)
    expect(hover({ ...FAR, every: 20 })).toEqual([])
  })

  it('is not a Card, which is wide enough for each strip', () => {
    const plain = ({ surface }) => { Object.assign(surface.plate.rest, { fill: 'page', lineWidth: 0, shadow: [], sheen: FAR }) }
    expect(about(refusals('ink', plain), 'the distance of a Card from the window')).toEqual([])
  })
})

describe('an inner shadow', () => {
  const deep = { x: 0, y: 4, blur: 0, spread: 1, colour: 'text', inset: true }

  it('does not lie over the words of a low Badge', () => {
    const badge = (height) => placesOf(about(refusals('ink', ({ surface, shape }) => { surface.note.rest.shadow = [deep]; shape.sizes.badge = { height, side: 8 }; shape.sizes.chip = { height: 32, side: 12 } }), 'the contrast of the text'))
    expect(badge(18)).toContain('surface.note.rest')
    expect(badge(28)).toEqual([])
  })

  it('starts inside the line, so a thick line takes room from the words', () => {
    const rim = { ...deep, y: 3, spread: 0 }
    const badge = (lineWidth, more = {}) => about(refusals('ink', ({ surface, shape }) => { Object.assign(surface.note.rest, { lineWidth, shadow: [rim], ...more }); shape.sizes.badge = { height: 20, side: 8 }; shape.sizes.chip = { height: 32, side: 12 } }), 'surface.note.rest: the contrast of the text')
    expect(badge(1)).toEqual([])
    expect(badge(3)).not.toEqual([])
    expect(badge(1, { lineSides: 'bottom' })).toEqual([])
    expect(badge(3, { lineSides: 'bottom' })).toEqual(badge(3))
  })

  it('does not lie over the icon of a small Button', () => {
    const icon = (size) => {
      const button = (height) => ({ height, side: 16, icon: size })
      return placesOf(about(refusals('ink', ({ surface, shape }) => { surface.raised.pressed.shadow = [deep]; shape.sizes.button = { xs: button(28), sm: button(28), md: button(32), lg: button(36) } }), 'the contrast of an icon'))
    }
    expect(icon(20)).toEqual(['surface.raised.pressed'])
    expect(icon(14)).toEqual([])
  })

  it('at the side of an icon starts inside the line too', () => {
    const icon = (lineWidth) => placesOf(about(refusals('ink', ({ surface, shape }) => { Object.assign(surface.raised.rest, { lineWidth, shadow: [{ x: 3, y: 0, colour: 'tone.ink', inset: true }] }); shape.sizes.button = { ...shape.sizes.button, xs: { height: 24, side: 16, icon: 16 } } }), 'the contrast of an icon'))
    expect(icon(1)).toEqual([])
    expect(icon(3)).toContain('surface.raised.rest')
  })
})

describe('an icon', () => {
  it('has no edge between two pixels', () => {
    const icons = (small) => refusals('ink', ({ shape }) => { shape.icons = { line: 2, sizes: { tiny: 12, small, normal: 16, large: 20, huge: 24 } } })
    expect(icons(14)).toEqual([])
    expect(icons(14.5)).toEqual(['shape.icons.sizes.small: write a whole number, so that no edge of an icon is between two pixels'])
    expect(refusals('ink', ({ shape }) => { shape.sizes.button.md.icon = 15.5 })).toEqual(['shape.sizes.button.md.icon: write a whole number, so that no edge of an icon is between two pixels'])
  })
})

describe('a look that a skin leaves out', () => {
  const ink = readSkin(loadSkin('ink.json'))
  const css = compileSkin(ink)
  const rules = (part, state, sheet = css) => sheet.split('\n').filter((line) => line.includes(`.brne-${part}`) && line.includes(state))

  it.each([
    ['flat', ':where(:active)'], ['note', ':where(:active)'], ['raised', ':where([aria-expanded=true])'], ['flat', ':where([aria-expanded=true])'], ['plate', ':where(:has(> [data-covers=card]):hover'],
  ])('is made for %s in the state %s', (part, state) => {
    expect(rules(part, state).join('\n')).toMatch(/background-color|box-shadow/)
  })

  it('is a tint of the words over the look before it, or a line inside it when the words need the room', () => {
    expect(ink.made.raised['chosen.hover']).toEqual({ fill: 'accent+onAccent/7' })
    expect(ink.made.raised['chosen.pressed']).toEqual({ fill: 'accent+onAccent/7+onAccent/7' })
    expect(ink.made.flat.pressed.shadow[0]).toEqual({ x: 0, y: 0, blur: 0, spread: 1, colour: 'text/50', inset: true })
    expect(css).toContain('color-mix(in srgb, var(--primary-foreground) 7%, color-mix(in srgb, var(--primary-foreground) 7%, var(--primary)))')
  })

  it('stands apart from a look that the skin writes, also when the skin leaves out another one', () => {
    const own = loadSkin('ink.json')
    own.surface.raised['chosen.pressed'] = { fill: 'accentPressed', ink: 'onAccent' }
    const { made, ...read } = readSkin(own)
    expect(made.raised['chosen.hover'].fill).toBeUndefined()
    expect(faultsOf({ ...read, surface: made })).toEqual([])
  })

  it('goes on with a look that can still change, when another one of the same material has no way left', () => {
    const own = loadSkin('ink.json')
    own.surface.flat.hover.shadow = [ring('text/94', { spread: 1, inset: true })]
    own.surface.flat['chosen.pressed'] = { fill: 'accentPressed', ink: 'onAccent' }
    const { made, ...read } = readSkin(own)
    expect(faultsOf({ ...read, surface: made })).toEqual([])
  })

  it('does not hide a fault of one material behind a change of another one', () => {
    const inner = (colour) => [ring(colour, { spread: 1, inset: true })]
    const found = refusals('ink', ({ colours, surface }) => {
      Object.assign(colours.light, { chosen: '#E2E2E2', hover: '#F0F0F0', text: '#111111', muted: '#5E5E5E' })
      Object.assign(surface.flat, { pressed: { fill: 'fill', ink: 'text' }, open: { fill: 'hover', ink: 'text' }, chosen: { fill: 'chosen', ink: 'text', shadow: inner('text/94') }, 'chosen.pressed': { fill: 'chosen', ink: 'text', shadow: inner('text') } })
    })
    expect(placesOf(found)).toEqual(['surface.flat.chosen.pressed'])
  })

  it('stays out of the data, and a look of the skin stays as it is', () => {
    expect(ink.surface).toEqual(readSkin(loadSkin('ink.json')).surface)
    expect(ink.surface.flat.pressed).toBeUndefined()
    const own = loadSkin('ink.json')
    own.surface.flat.pressed = { fill: 'text', ink: 'page' }
    expect(readSkin(own).made.flat.pressed).toEqual(own.surface.flat.pressed)
  })

  it('does not change the default look', () => {
    expect(rules('flat', ':active', compileBase(readSkin(base)))).toEqual([])
  })

  it('is a fault when berberine can not make one that a person sees', () => {
    const found = refusals('ink', ({ surface }) => { surface.flat.hover = { fill: 'hover', ink: 'text', shadow: [ring('text', { spread: 1, inset: true })] } })
    expect(found).toEqual(['surface.flat.pressed: the skin gives no look for this state, and berberine can not make one that a person sees. Write one'])
  })

  it('names the fault of the skin first', () => {
    expect(placesOf(refusals('ink', ({ surface }) => { surface.flat.chosen = { fill: 'none', ink: 'text' } }))).toEqual(['surface.flat.chosen'])
  })

  it('is no way for a skin to write a colour over a colour', () => {
    expect(refusals('ink', ({ surface }) => { surface.flat.hover.fill = 'card+text/7' })[0]).toContain('surface.flat.hover.fill: name a colour role')
  })
})
