// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { __unstable__loadDesignSystem } from 'tailwindcss'
import { describe, expect, it } from 'vitest'
import { compileBase, compileSkin, compileSurface, skinTokens } from '../src/skin/compile.ts'
import { LAYERS, MATERIAL_NAMES, MATERIALS, ROLES, STATE_SELECTORS, STATES } from '../src/skin/contract.ts'
import { readSkin } from '../src/skin/load.ts'
import { sizes } from '../src/skin/sizes.ts'

const SRC = fileURLToPath(new URL('../src/', import.meta.url))
const FOLDER = `${SRC}skin/skins/`
const FILES = readdirSync(FOLDER)
const OLD = fileURLToPath(new URL('./fixtures/old-skins/', import.meta.url))
const load = (file) => JSON.parse(readFileSync(`${FOLDER}${file}`, 'utf8'))
const base = load('berberine.json')
const mvpOf = (name) => JSON.parse(readFileSync(`${OLD}round-one/${name}.json`, 'utf8'))
const PARTS = readdirSync(`${SRC}ui`, { recursive: true }).filter((file) => file.endsWith('.tsx')).map((file) => readFileSync(`${SRC}ui/${file}`, 'utf8'))
const change = (edit, from = base) => { const copy = structuredClone(from); edit(copy); return () => readSkin(copy) }

describe.each(FILES)('the skin %s', (file) => {
  const skin = readSkin(load(file))

  it('has the name of its file', () => {
    expect(`${skin.name}.json`).toBe(file)
  })

  it('draws each material that it names, with a rule for each state that it changes', () => {
    const css = file === 'berberine.json' ? compileBase(skin) : compileSkin(skin)
    for (const [material, states] of Object.entries(skin.surface ?? {})) {
      const outermost = MATERIALS[material].outermost ? `:where(:not(.brne-${material} *))` : ''
      for (const [state, look] of Object.entries(states)) {
        const drawn = Object.keys(look).length > 0
        for (const selector of STATE_SELECTORS[state]) expect(css.includes(`.brne-${material}${outermost}${selector} { `), `${material}, ${state}`).toBe(drawn)
      }
    }
  })
})

describe('the base look', () => {
  it('has each material, so a skin can leave any of them out', () => {
    expect(Object.keys(base.surface).sort()).toEqual(MATERIAL_NAMES.filter((name) => MATERIALS[name].of === undefined).sort())
    const short = structuredClone(base)
    delete short.surface.well
    expect(() => compileBase(readSkin(short))).toThrow('the base look has no well')
  })

  it('sets a value for each property at rest, so no state keeps a value of another skin', () => {
    const css = compileBase(readSkin(base))
    for (const material of Object.keys(base.surface)) {
      const rest = css.split('\n').find((line) => line.startsWith(`.brne-${material}`))
      for (const property of ['background-color', 'background-image', 'color', '--muted-foreground', 'box-shadow', 'backdrop-filter']) expect(rest, material).toContain(`${property}: `)
    }
  })
})

describe('a finer material', () => {
  const finer = MATERIAL_NAMES.filter((name) => MATERIALS[name].of !== undefined)

  it.each(finer)('%s is on each part that wears it together with the material that it falls back to', (name) => {
    const { of } = MATERIALS[name]
    const worn = PARTS.flatMap((source) => source.match(new RegExp(`[^"]*brne-${name}(?![\\w-])[^"]*`, 'g')) ?? [])
    expect(worn.length).toBeGreaterThan(0)
    for (const classes of worn) expect(classes.split(' ')).toContain(`brne-${of}`)
  })

  it.each(finer)('%s comes after each rule of the material that it falls back to, so no state of that one shows', (name) => {
    const { of } = MATERIALS[name]
    const look = { rest: { fill: 'popover', ink: 'text', line: 'line', lineWidth: 1 }, ...(MATERIALS[name].states.includes('chosen') ? { chosen: { fill: 'accent', ink: 'onAccent' } } : {}) }
    const css = compileSurface({ [name]: look, [of]: base.surface[of] })
    expect(css.lastIndexOf(`.brne-${of}`)).toBeLessThan(css.indexOf(`.brne-${name}`))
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
    ['a line on the side of the content, on a part with no such side', (skin) => { skin.surface.plate.rest.lineSides = 'facing' }, 'surface.plate.rest.lineSides: only a bar'],
    ['a bar that loses its fill while content scrolls below', (skin) => { skin.surface.bar.rest.fill = 'card'; skin.surface.bar.scrolled = { fill: 'none' } }, 'surface.bar.scrolled.fill'],
    ['a bar that shows sharp text through it', (skin) => { skin.surface.bar.scrolled = { fill: 'card/72' } }, 'surface.bar.scrolled: text over text'],
    ['a bar that is nearly clear', (skin) => { skin.surface.bar.scrolled = { fill: 'card/20', blur: 20 } }, 'surface.bar.scrolled: text over text'],
    ['a blur that nobody can see', (skin) => { skin.surface.bar.scrolled = { fill: 'card', blur: 20 } }, 'surface.bar.scrolled.blur: a full fill hides the blur'],
    ['a bar in a colour that has a strength of its own', (skin) => { skin.surface.bar.scrolled = { fill: 'veil', blur: 20 } }, 'surface.bar.scrolled.fill'],
    ['no word on what a bar does while content scrolls', (skin) => { delete skin.surface.bar.scrolled }, 'surface.bar.scrolled: bar needs a look for scrolled. Write {}'],
    ['a track with no line, while a Checkbox shows an error on it', (skin) => { skin.surface.track.rest.lineWidth = 0 }, 'surface.track.rest.lineWidth'],
    ['a Checkbox with no line', (skin) => { skin.surface.check = structuredClone(skin.surface.track); skin.surface.check.rest.lineWidth = 0 }, 'surface.check.rest.lineWidth'],
    ['a Tooltip that shows the page through it', (skin) => { skin.surface.tip = { rest: { fill: 'popover/60', ink: 'text' } } }, 'surface.tip.rest: text over text'],
    ['a part name', (skin) => { skin.surface.button = skin.surface.raised }, 'surface'],
    ['a font with a quote', (skin) => { skin.type = { text: ['a"; } * { display: none'], code: ['Menlo'], strong: 600 } }, 'type.text.0'],
    ['a name that leaves the selector', (skin) => { skin.name = 'x"] *' }, 'name'],
    ['a version that this app does not know', (skin) => { skin.version = 2 }, 'version'],
  ])('is refused with %s', (_name, edit, path) => {
    expect(change(edit)).toThrow(path)
  })

  const ink = load('ink.json')
  const mvp = mvpOf('ink')
  const sized = (sizes) => (skin) => { skin.shape.sizes = sizes }

  it.each([
    ['a Button that is too low to press', sized({ button: { ...ink.shape.sizes.button, xs: { height: 16, side: 8 } } }), 'shape.sizes.button.xs.height: write a number from 24 to 40'],
    ['a small Button that is higher than the next size', sized({ button: { ...ink.shape.sizes.button, xs: { height: 34, side: 8 } } }), 'shape.sizes.button.sm.height: sm can not be lower than xs (34)'],
    ['a kind of part with a field left out', sized({ field: { height: 32 } }), 'shape.sizes.field.side'],
    ['a kind of part that does not exist', sized({ banner: { height: 32 } }), 'shape.sizes'],
    ['a size with a unit', sized({ field: { height: '32px', side: 10 } }), 'shape.sizes.field.height: write a number from 28 to 56'],
    ['a switch with no room for its thumb', sized({ switch: { width: 40, height: 18, gap: 4 } }), 'shape.sizes.switch.gap: the gap leaves a thumb of 4'],
    ['a switch whose thumb does not move', sized({ switch: { width: 28, height: 24, gap: 1 } }), 'shape.sizes.switch.width: write 32 or more'],
    ['a slider thumb that is lower than its track', sized({ slider: { track: 16, thumb: { width: 16, height: 12 } } }), 'shape.sizes.slider.thumb.height'],
  ])('is refused with %s', (_name, edit, message) => {
    expect(change(edit, ink)).toThrow(message)
  })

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

  it.each([
    ['a plain Button that nobody can find on a card', (skin) => { skin.colours.light.control = skin.colours.light.card; Object.assign(skin.surface.raised.rest, { lineWidth: 0, shadow: [] }) }, 'surface.raised.rest: the distance of a plain one from the card'],
    ['a plain Button that hides its own text', (skin) => { skin.colours.light.control = skin.colours.light.text }, 'colours.light.text: the contrast on control'],
    ['a see-through fill of a plain Button', (skin) => { skin.colours.dark.control = '#FFFFFF20' }, 'colours.dark.control: this colour can not be see-through'],
    ['a Tooltip that is lost in the dark', (skin) => { skin.surface.tip.rest = { fill: 'onAccent', ink: 'text' }; skin.colours.dark.onAccent = '#080808' }, 'surface.tip.rest: the light of a popup'],
    ['a thumb that is lost on a switch that is on', (skin) => { skin.surface.thumb.chosen = { fill: 'accent', line: 'accent' } }, 'surface.thumb.chosen: the contrast of its line or fill on the track of a Switch'],
    ['a ghost Button that is lost on its bar', (skin) => { skin.surface.bar.scrolled = { fill: 'hover', ink: 'text' } }, 'surface.flat.hover: the change from the look at rest'],
    ['a glass bar that hides its own text over dark content', (skin) => { skin.surface.bar.scrolled = { fill: 'muted/60', ink: 'text', blur: 12 } }, 'surface.bar.scrolled: the contrast of the text'],
  ])('is refused with %s', (_name, edit, message) => {
    expect(change(edit, ink)).toThrow(message)
  })

  it('has the colour of the card in a plain Button when it names no colour for one', () => {
    expect(mvp.colours.light.control).toBeUndefined()
    expect(readSkin(mvp).colours.light.control).toBe(mvp.colours.light.card)
  })

  it('can have quiet dividers beside fields that a person finds', () => {
    const quiet = change((skin) => { skin.colours.light.divider = '#11111118' }, ink)()
    expect(quiet.colours.light.line).toBe(ink.colours.light.line)
    expect(compileSkin(quiet)).toContain('--bb-divider: #11111118')
    expect(readSkin(mvp).colours.light.divider).toBe(mvp.colours.light.line)
    for (const part of ['list', 'separator', 'split-view', 'toolbar']) expect(readFileSync(`${SRC}ui/${part}.tsx`, 'utf8'), part).not.toMatch(/(?:bg|divide|border-[tb])-input/)
  })

  it('can take the line of the track away when a Checkbox has a look of its own', () => {
    expect(change((skin) => { Object.assign(skin.surface.track.rest, { fill: 'well', lineWidth: 0 }) }, ink)).not.toThrow()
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

describe('a skin that a person made with an older app', () => {
  it.each(readdirSync(OLD, { recursive: true }).filter((file) => file.endsWith('.json')))('%s still loads', (file) => {
    expect(() => readSkin(JSON.parse(readFileSync(`${OLD}${file}`, 'utf8')))).not.toThrow()
  })
})

describe('the sizes of a skin', () => {
  const full = {
    button: { xs: { height: 24, side: 8 }, sm: { height: 28, side: 10 }, md: { height: 32, side: 12 }, lg: { height: 36, side: 16 } },
    field: { height: 32, side: 10 }, chip: { height: 24, side: 10 }, tabs: { height: 32, side: 8 }, checkbox: { size: 16 }, switch: { width: 32, height: 18, gap: 1 },
    slider: { track: 8, thumb: { width: 16, height: 16 } }, progress: { height: 8 }, row: { height: 40, side: 10 }, option: { height: 28, side: 8 },
    card: { side: 24, ends: 20, gap: 20 }, notice: { side: 12, ends: 8, gap: 10 }, dialog: { width: 384, side: 16, gap: 12 }, tip: { width: 224 },
    group: { gap: 6 }, bar: { side: 12, ends: 8 }, page: { side: 12, width: 720 },
  }
  const written = compileSkin(readSkin({ version: 1, name: 'full', title: 'Full', shape: { corners: base.shape?.corners ?? load('bevel.json').shape.corners, density: 1, sizes: full } }))
  const names = new Set([...written.matchAll(/--(brne-[\w-]+): \d+px/g)].map((match) => match[1]))
  const uses = PARTS.join('\n').matchAll(/--(brne-(?:button|field|chip|tabs|checkbox|switch|slider|progress|row|option|card|notice|dialog|tip|group|bar|page)-[\w-]+)/g)
  const own = new Set(['brne-page-top', 'brne-page-bottom', 'brne-bar-under'])
  const read = new Set([...uses].map((match) => match[1]).filter((name) => !own.has(name)))

  it('have a kind for each kind that the contract knows', () => {
    expect(Object.keys(full).sort()).toEqual(Object.keys(sizes.shape).sort())
  })

  it('each reach a part, and no part reads a size that a skin can not give', () => {
    expect([...read].sort()).toEqual([...names].sort())
  })

  it('lose to the class of an author, such as h-8 on a Toggle', async () => {
    const system = await __unstable__loadDesignSystem('@theme { --spacing: 0.25rem; --container-sm: 24rem; }')
    const classes = [...new Set([...PARTS.join('\n').matchAll(/(?<=[\s"'`])([a-z-]+)-\(--brne-[^\s"'`]+/g)])]
    expect(classes.length).toBeGreaterThan(40)
    for (const [sized, utility] of classes) {
      const [own, plain] = system.getClassOrder([sized, `${utility}-1`]).map(([, order]) => order)
      expect(own, sized).toBeTypeOf('bigint')
      expect(own < plain, sized).toBe(true)
    }
  })

  it('are left to the part when a skin names none', () => {
    expect(compileSkin(readSkin(mvpOf('ink')))).not.toMatch(/--brne-(?:field|button|bar)-/)
  })
})
