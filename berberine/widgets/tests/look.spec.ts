/**
 * The look of a widget (spec `dock`, part `dock.look`, `src/look.ts`): the default colour of a slug, the default glyph,
 * the colour of the icon on a light and on a dark colour, the check of `window.icon` and `window.color`, and the window
 * record of a change and of Reset. The expected colours come from Python `colorsys` (HLS) on FNV-1a 32 of the slug, not
 * from this code.
 * Run: corepack pnpm exec vitest run --root berberine/widgets
 */
import { describe, expect, it } from 'vitest'
import { contrastRatio, defaultColor, defaultGlyph, definitionLook, FLASHBANG, foregroundOn, INK, lookRecord, parseIcon, parseLookChange, resetLookRecord, resolveLook } from '../src/look.ts'

const CHOICES = ['layer', 'locked', 'x', 'y', 'width', 'height', 'minimised', 'chipX', 'chipY', 'icon', 'color'] as const
const refuse = (message: string): never => { throw new Error(message) }

describe('dock.look.default: the default look', () => {
  it('gives each slug the colour of its FNV-1a hue at 45% saturation and 55% lightness', () => {
    // FNV-1a 32 of "sample" is 0x96e382a7: hue 239. Of "pomodoro", 0x253888c2: hue 258. Of "a", 0xe40c292c: hue 340.
    expect(defaultColor('sample')).toBe('#595ac0')
    expect(defaultColor('pomodoro')).toBe('#7859c0')
    expect(defaultColor('a')).toBe('#c0597b')
    expect(defaultColor('samplf')).not.toBe(defaultColor('sample'))
  })

  it('gives the first letter or digit of each of the first two words of the title in capitals, else the first letter of the slug', () => {
    expect(defaultGlyph('pomodoro timer', 'timer')).toBe('PT')
    expect(defaultGlyph('  3D view', 'view')).toBe('3V')
    expect(defaultGlyph('Canvas 3D', 'canvas-3d')).toBe('C3')
    expect(defaultGlyph('Message Board', 'board')).toBe('MB')
    expect(defaultGlyph('Music', 'music')).toBe('M')
    expect(defaultGlyph('codex-chess_board two', 'chess')).toBe('CC')
    expect(defaultGlyph('strasse ß', 's')).toBe('SS')
    expect(defaultGlyph('émile', 'emile')).toBe('É')
    expect(defaultGlyph('— · —', 'notes')).toBe('N')
    expect(defaultGlyph('!!', '42')).toBe('4')
  })

  it('draws the icon in Ink on a light colour and in Flashbang on a dark colour, the one with the higher contrast', () => {
    expect(foregroundOn('#f5e663')).toBe(INK)
    expect(foregroundOn('#ffffff')).toBe(INK)
    expect(foregroundOn('#1d2b53')).toBe(FLASHBANG)
    expect(foregroundOn('#000000')).toBe(FLASHBANG)
    for (const color of ['#595ac0', '#7859c0', '#c0597b', '#808080', '#3a7bd5']) {
      const other = foregroundOn(color) === INK ? FLASHBANG : INK
      expect(contrastRatio(color, foregroundOn(color))).toBeGreaterThanOrEqual(contrastRatio(color, other))
    }
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
  })

  it('takes the operator choice, else the definition, else the default look', () => {
    const definition = { icon: { lucide: 'bell' }, color: '#3a7bd5' }
    expect(resolveLook({}, {}, 'Pomodoro', 'timer')).toEqual({ icon: { glyph: 'P' }, color: defaultColor('timer'), foreground: foregroundOn(defaultColor('timer')) })
    expect(resolveLook({}, definition, 'Pomodoro', 'timer')).toMatchObject(definition)
    expect(resolveLook({ color: '#ffffff' }, definition, 'Pomodoro', 'timer')).toEqual({ icon: { lucide: 'bell' }, color: '#ffffff', foreground: INK })
  })
})

describe('dock.look.definition: the check of window.icon and window.color', () => {
  it('takes a Lucide name in shape, a glyph of one or two characters, and a hex colour', () => {
    expect(definitionLook('w', { lucide: 'not-an-icon' }, undefined)).toEqual({ icon: { lucide: 'not-an-icon' } })
    expect(definitionLook('w', { lucide: 'bell' }, '#3A7BD5')).toEqual({ icon: { lucide: 'bell' }, color: '#3a7bd5' })
    expect(definitionLook('w', { glyph: '3D' }, undefined)).toEqual({ icon: { glyph: '3D' } })
    // One grapheme of two code points (a letter and its vowel sign), and two graphemes, each with its mark.
    expect(parseIcon({ glyph: 'कि' })).toEqual({ glyph: 'कि' })
    expect(parseIcon({ glyph: 'किA' })).toEqual({ glyph: 'किA' })
    expect(parseIcon({ glyph: 'e\u0301' })).toEqual({ glyph: '\u00e9' })
    // Two syllables with a conjunct and a vowel sign: two graphemes of 8 code points, the cap.
    expect(parseIcon({ glyph: 'क्षिक्षि' })).toEqual({ glyph: 'क्षिक्षि' })
    expect(parseIcon({ glyph: 'Q' })).toEqual({ glyph: 'Q' })
  })

  it('refuses a name of a bad shape, a glyph of three characters, an emoji, and a bad colour, with a text that names the field', () => {
    expect(() => definitionLook('w', { lucide: 'Bell' }, undefined)).toThrow(/widgets: w: window\.icon is \{ lucide/u)
    expect(() => definitionLook('w', { lucide: 'bell icon' }, undefined)).toThrow(/window\.icon/u)
    expect(() => definitionLook('w', { glyph: 'ABC' }, undefined)).toThrow(/window\.icon/u)
    expect(() => definitionLook('w', { glyph: '😀' }, undefined)).toThrow(/window\.icon/u)
    expect(() => definitionLook('w', { glyph: '🇫🇷' }, undefined)).toThrow(/window\.icon/u)
    // A skin-tone modifier alone and after a letter, a keycap, and a text symbol with the emoji selector.
    for (const glyph of ['\u{1F3FD}', 'A\u{1F3FD}', '1\uFE0F\u20E3', '\u263A\uFE0F', 'कि कि']) expect(() => definitionLook('w', { glyph }, undefined)).toThrow(/window\.icon/u)
    // One grapheme of more than 8 code points: a letter with 8 marks, and with 200 marks. Q has no precomposed form with
    // U+0301, so NFC keeps each mark.
    for (const glyph of [`Q${'\u0301'.repeat(8)}`, `A${'\u0301'.repeat(200)}`]) expect(() => definitionLook('w', { glyph }, undefined)).toThrow(/window\.icon/u)
    expect(() => definitionLook('w', { glyph: '' }, undefined)).toThrow(/window\.icon/u)
    expect(() => definitionLook('w', { lucide: 'bell', glyph: 'B' }, undefined)).toThrow(/window\.icon/u)
    expect(() => definitionLook('w', undefined, 'red')).toThrow(/widgets: w: window\.color is a hex colour/u)
    expect(() => definitionLook('w', undefined, '#12345')).toThrow(/window\.color/u)
  })

  it('refuses a change of the operator with an unknown field, no field, or a bad value', () => {
    expect(parseLookChange({ color: '#ABCDEF' }, refuse)).toEqual({ color: '#abcdef' })
    expect(() => parseLookChange({ layer: 'top' }, refuse)).toThrow(/unknown field "layer"/u)
    expect(() => parseLookChange({}, refuse)).toThrow(/names no field/u)
    expect(() => parseLookChange({ color: 'blue' }, refuse)).toThrow(/^color is a hex colour/u)
  })
})

describe('dock.look.record: the window record keeps only the operator choices', () => {
  const record = { shown: true, updatedAt: 1, layer: 'top' as const, resizable: false, chosen: ['layer' as const] }

  it('stores a change as an operator choice and keeps the other window data', () => {
    const next = lookRecord(record, { color: '#ffffff' }, CHOICES)
    expect(next).toMatchObject({ shown: true, layer: 'top', resizable: false, color: '#ffffff', chosen: ['layer', 'color'] })
    expect(next.icon).toBeUndefined()
  })

  it('deletes both choices at Reset, and writes nothing when there is no choice', () => {
    const chosen = lookRecord(record, { icon: { glyph: 'Q' }, color: '#ffffff' }, CHOICES)
    const reset = resetLookRecord(chosen)
    expect(reset).toMatchObject({ shown: true, layer: 'top', chosen: ['layer'] })
    expect(reset?.icon).toBeUndefined()
    expect(reset?.color).toBeUndefined()
    expect(resetLookRecord(record)).toBeUndefined()
    expect(resetLookRecord(undefined)).toBeUndefined()
  })
})
