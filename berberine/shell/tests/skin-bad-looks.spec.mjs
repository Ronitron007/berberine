// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compileBase, compileSkin, compileSurface } from '../src/skin/compile.ts'
import { fontFaces } from '../src/skin/fonts.ts'
import { readSkin } from '../src/skin/load.ts'
import { base, loadSkin, refusals } from './skin-files.mjs'

const starts = (found) => [...new Set(found.map((line) => line.split(':')[0]))]

describe('a sheen is measured between its stops too', () => {
  const tip = (stops) => refusals('plain', ({ colours, surface }) => {
    Object.assign(colours.light, { page: '#FFFFFF', card: '#FFFFFF', text: '#000000', line: '#757575' })
    surface.tip = { rest: { fill: 'text', ink: 'line', sheen: { angle: 90, stops } } }
  }).filter((line) => line.startsWith('surface.tip.rest: the contrast of the text in the light mode'))

  it('so text that is clear on both ends and gone in the middle is refused', () => {
    expect(tip([{ at: 0, colour: 'text' }, { at: 100, colour: 'page' }])).toHaveLength(1)
  })

  it('and a hard edge has no middle', () => {
    expect(tip([{ at: 0, colour: 'text' }, { at: 50, colour: 'text' }, { at: 50, colour: 'page' }, { at: 100, colour: 'page' }])).toEqual([])
  })

  it('and a pattern needs a length, because a browser paints one flat colour without it', () => {
    const pattern = (every, last) => starts(refusals('ink', ({ surface }) => { surface.meter.rest.sheen = { angle: 90, every, stops: [{ at: 50, colour: 'none' }, { at: last, colour: 'text/20' }] } }))
    expect([pattern(10, 50), pattern(10, 60), pattern(10, 70)]).toEqual([['surface.meter.rest.sheen'], ['surface.meter.rest.sheen'], []])
  })

  it('and the browser mixes the colours in the way that the loader does', () => {
    expect(compileSurface({ plate: { rest: { fill: 'card', sheen: { angle: 90, stops: [{ at: 0, colour: 'text' }, { at: 100, colour: 'page' }] } } } })).toContain('linear-gradient(90deg in srgb, ')
  })
})

describe('a state must look different, not only have other data', () => {
  const REST = { angle: 180, stops: [{ at: 0, colour: 'text/10' }, { at: 100, colour: 'text/0' }] }
  const hover = (sheen) => refusals('bevel', ({ surface: { note } }) => { note.rest.sheen = REST; note.hover = { sheen } })

  it.each([
    ['one degree', { ...REST, angle: 181 }],
    ['one percent', { ...REST, stops: [{ at: 1, colour: 'text/10' }, { at: 100, colour: 'text/0' }] }],
  ])('so a sheen that moves by %s is refused', (_, sheen) => {
    const found = hover(sheen)
    expect(starts(found)).toEqual(['surface.note.hover'])
    expect(found[0]).toContain('the change from the look at rest')
  })

  it('and a sheen that turns over is seen', () => {
    expect(hover({ ...REST, angle: 0 })).toEqual([])
  })

  it('and a line that goes from one side to each side is seen', () => {
    const line = { line: 'tone.mark', lineWidth: 2 }
    expect(refusals('bevel', ({ surface: { note } }) => { Object.assign(note.rest, line, { lineSides: 'bottom' }); note.hover = { lineSides: 'all' } })).toEqual([])
  })
})

describe('an empty track', () => {
  it('does not hide behind a sheen in the colour of the card', () => {
    const found = refusals('plain', ({ surface }) => { surface.track.rest.sheen = { angle: 180, stops: [{ at: 0, colour: 'card' }, { at: 100, colour: 'card' }] } })
    expect(found.some((line) => line.startsWith('surface.track.rest: the distance of an empty one from the card'))).toBe(true)
  })
})

describe('a bar with a sheen and no fill', () => {
  it('keeps its sheen when a person asks for less transparency, because no content lies under it then', () => {
    const sheen = { angle: 180, stops: [{ at: 0, colour: 'card' }, { at: 100, colour: 'card' }] }
    const css = compileBase(readSkin({ ...base, surface: { ...base.surface, bar: { rest: { fill: 'none', ink: 'inherit', sheen, blur: 20, line: 'divider', lineWidth: 1, lineSides: 'facing' }, scrolled: {} } } }))
    const less = css.split('\n').filter((line) => line.startsWith('@media (prefers-reduced-transparency: reduce)') && line.includes('.brne-bar')).join('\n')
    expect(less).toContain('backdrop-filter: none')
    expect(less).not.toContain('background-image')
    expect(css).not.toContain('--brne-bar-under: 1')
  })
})

describe('the title font of a skin', () => {
  it('comes with the skin, from the files of the app, so that a page of an agent has it too', () => {
    expect(compileSkin(readSkin(loadSkin('plain.json')))).toContain('@font-face { font-family: "Bricolage Grotesque"; src: url("/widget/assets/BricolageGrotesque.ttf")')
  })

  it('is not loaded for a font of the computer', () => {
    expect(fontFaces(['SF Pro Text', 'Menlo'])).toEqual([])
    expect(fontFaces(['Bricolage Grotesque', 'Bricolage Grotesque'])).toHaveLength(1)
    expect(fontFaces(['bricolage grotesque'])).toHaveLength(1)
  })
})

describe('a skin with a colour that does the wrong job is refused', () => {
  const light = (name, colours) => refusals(name, (skin) => { Object.assign(skin.colours.light, colours) })

  it('when a message almost has the colour of the window in the dark mode', () => {
    const found = refusals('plain', ({ colours }) => { colours.dark.successFill = '#1C200F' })
    expect(found).toHaveLength(1)
    expect(found[0]).toMatch(/^surface\.note\.rest: the distance of a message of the tone success from the window.* in the dark mode/)
  })

  it('when a message has the colour of the window, and only a Card or a popup shows it', () => {
    const found = refusals('ink', ({ colours, surface }) => {
      surface.note = { ...surface.note, rest: { fill: 'tone.fill', ink: 'text' } }
      colours.dark.successFill = colours.dark.page
    })
    expect(found.filter((line) => line.includes('a message of the tone success'))).toHaveLength(1)
  })

  it('when the muted text is as strong as the text', () => {
    expect(starts(light('plain', { muted: loadSkin('plain.json').colours.light.text }))).toEqual(['colours.light.muted'])
  })

  it('when a dark popup is darker than the card below it', () => {
    const found = refusals('ink', ({ colours, surface }) => {
      surface.plate = { rest: { fill: 'page', ink: 'text', line: 'line', lineWidth: 1 } }
      colours.dark.card = '#262626'
    })
    expect(starts(found)).toEqual(['surface.overlay.rest'])
    expect(found[0]).toContain('the light of a popup against the light of the page and the card below it')
  })

  it('when the veil of a Dialog dims almost nothing', () => {
    expect(starts(light('plain', { veil: '#11111108' }))).toEqual(['colours.light.veil'])
  })

  it.each([
    ['the error text', { error: '#1B3FB3' }, 'colours.light.error'],
    ['the danger Button', { errorFill: '#DAE4FF' }, 'colours.light.errorFill'],
    ['the error message', { errorNote: '#DAE4FF' }, 'colours.light.errorNote'],
  ])('when %s is blue', (_, colours, path) => {
    const found = light('plain', colours)
    expect(starts(found)).toContain(path)
    expect(found.every((line) => line.includes('the strength of the red'))).toBe(true)
  })

  it('when a plain Button has the fill of the main Button and only another line', () => {
    expect(light('plain', { control: loadSkin('plain.json').colours.light.accent }).join()).toContain('the distance of the fill of the tone neutral from the fill of the tone accent')
  })

  it.each([
    ['a sheen', 'none', 'tone.fill'],
    ['half a fill and half a sheen', 'tone.fill/49', 'tone.fill/49'],
  ])('when %s gives a plain Button the colour of the main Button', (_, fill, colour) => {
    const sheen = { angle: 180, stops: [{ at: 0, colour }, { at: 100, colour }] }
    const found = refusals('plain', ({ colours, surface }) => { colours.light.control = colours.light.accent; Object.assign(surface.raised.rest, { fill, ink: 'tone.mark', line: 'tone.line', lineWidth: 1, sheen }) })
    expect(found.join()).toContain('the distance of the fill of the tone neutral from the fill of the tone accent')
  })

  it.each([
    ['no sheen', []],
    ['a sheen that starts in the tone', [{ at: 0, colour: 'tone.fill/50' }, { at: 100, colour: 'none' }]],
    ['a bar of the tone at the top', [{ at: 0, colour: 'tone.fill' }, { at: 10, colour: 'none' }, { at: 100, colour: 'none' }]],
  ])('but not when each Button has the fill of the Card, with %s, and its line and its text tell the tone', (_, stops) => {
    const sheen = stops.length === 0 ? null : { angle: 180, stops }
    const found = refusals('ink', ({ surface }) => { Object.assign(surface.raised.rest, { fill: 'card', ink: 'tone.mark', line: 'tone.mark', lineWidth: 2, sheen }) })
    expect(found.join()).not.toContain('the distance of the fill of the tone')
  })

  it('but not when a pale Button of the tone has a gloss', () => {
    const sheen = { angle: 180, stops: [{ at: 0, colour: 'tone.shine/40' }, { at: 100, colour: 'tone.shine/0' }] }
    const found = refusals('plain', ({ surface }) => { Object.assign(surface.raised.rest, { fill: 'tone.fill/40', ink: 'tone.mark', sheen }) })
    expect(found.join()).not.toContain('the distance of the fill of the tone')
  })

  it('when a divider is stronger than the text', () => {
    expect(starts(light('plain', { text: '#3A3A3D', divider: '#000000' }))).toEqual(['colours.light.divider'])
  })
})

describe('a thing that moves', () => {
  const STRAIGHT = [0.3, 0.3, 0.6, 0.6]
  const moving = (motion) => starts(refusals('frost', (skin) => { skin.motion = { ...skin.motion, ...motion } }))

  it('does not move at one speed', () => {
    expect(moving({ control: { time: 120, curve: STRAIGHT } })).toEqual(['motion.control.curve'])
    expect(moving({ panel: { time: 120, curve: STRAIGHT, entry: { kind: 'slide', by: 4 } } })).toEqual(['motion.panel.curve'])
  })

  it('and a soft curve on both ends is no straight one', () => {
    expect(moving({ control: { time: 180, curve: [0.25, 0, 0.75, 1] } })).toEqual([])
  })

  it('has any curve when it takes no time', () => {
    expect(moving({ control: { time: 0, curve: [0, 0, 1, 1] } })).toEqual([])
    expect(moving({ panel: { time: 0, curve: STRAIGHT, entry: { kind: 'fade' } } })).toEqual([])
  })

  it('and a popup that only fades has the pace of a panel that opens too, so it needs a soft curve', () => {
    expect(moving({ panel: { time: 300, curve: STRAIGHT, entry: { kind: 'fade' } } })).toEqual(['motion.panel.curve'])
    expect(moving({ leave: { time: 300, curve: STRAIGHT } })).toEqual(['motion.leave.curve'])
  })
})

describe('the click box of a control', () => {
  it('makes a layer in a group only while it has the focus', () => {
    expect(compileBase(readSkin(base))).toContain('.brne-group:where(:focus-within) { isolation: isolate }')
    expect(compileBase(readSkin(base))).not.toContain('.brne-group {')
  })

  it('is 24 points or more, and it makes no layer, so a header with no z-index covers it', () => {
    const [rule] = /\.brne-reach::before \{[^}]*\}/.exec(compileBase(readSkin(base))) ?? []
    expect(rule).toContain('width: 24px; min-width: 100%; height: 24px')
    expect(rule).not.toMatch(/position|z-index|isolation/)
  })
})

describe('a control stays apart from the things around it', () => {
  it.each([
    ['a shift in the look at rest, which moves a focus mark into a clipped edge', (skin) => { skin.surface.raised.rest.shift = [0, 3] }, 'surface.raised.rest.shift: a control at rest stays in its place'],
    ['two groups that are as far apart as two cards', (skin) => { skin.shape.sizes = { group: { gap: 40 } } }, 'shape.sizes.group.gap: write a number from 0 to 32'],
  ])('so %s is refused', (_, edit, fault) => {
    expect(refusals('ink', edit)).toEqual([expect.stringContaining(fault)])
  })
})
