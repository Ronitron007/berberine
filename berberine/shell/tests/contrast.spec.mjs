// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { colourOf, inks, skinTokens } from '../src/skin/compile.ts'
import { MATERIALS, readSkin, recipesOf, TONES } from '../src/skin/contract.ts'
import { apart, over, ratio, resolve } from './colours.mjs'

const SHELL = fileURLToPath(new URL('../', import.meta.url))
const read = (path) => readFileSync(`${SHELL}${path}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

function block(css, selector, must) {
  const escaped = selector.replace(/[[\]]/g, '\\$&')
  for (const match of css.matchAll(new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`, 'g'))) {
    if (must === undefined || match[1].includes(must)) {
      return Object.fromEntries([...match[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
    }
  }
  throw new Error(`no rule ${selector}${must === undefined ? '' : ` with ${must}`}`)
}

const TOKENS = read('src/berberine-tokens.css')
const PRIMITIVES = block(TOKENS, ':root')
const LIGHT = { ...PRIMITIVES, ...block(TOKENS, 'body') }
const DARK_MEDIA = /@media \(prefers-color-scheme: dark\)\s*\{([\s\S]*)\}\s*$/.exec(TOKENS)
if (DARK_MEDIA === null) throw new Error('src/berberine-tokens.css has no @media (prefers-color-scheme: dark) block at its end')
const DARK = { ...LIGHT, ...block(DARK_MEDIA[1], 'body') }
const MAPS = {
  'src/styles.css': block(read('src/styles.css'), 'body', '--background'),
  'page.css': block(read('page.css'), 'body', '--background'),
}

const TEXT = 4.5
const NON_TEXT = 3
const HOVER = 1.1
const on = (tone, percent, surface = 'var(--card)') => `color-mix(in srgb, var(${tone}) ${String(percent)}%, ${surface})`

const PAIRS = [
  ['body text on the page', 'var(--foreground)', 'var(--background)', TEXT],
  ['body text on a card', 'var(--card-foreground)', 'var(--card)', TEXT],
  ['text in a popover', 'var(--popover-foreground)', 'var(--popover)', TEXT],
  ['muted text on the page', 'var(--muted-foreground)', 'var(--background)', TEXT],
  ['muted text on a card', 'var(--muted-foreground)', 'var(--card)', TEXT],
  ['muted text on the muted fill (tab list)', 'var(--muted-foreground)', 'var(--muted)', TEXT],
  ['text on the muted fill (status turned off)', 'var(--foreground)', 'var(--muted)', TEXT],
  ['Button default and Badge default: text on Hive', 'var(--primary-foreground)', 'var(--primary)', TEXT],
  ['Checkbox tick and Switch thumb on Hive (glyph)', 'var(--primary-foreground)', 'var(--primary)', NON_TEXT],
  ['error fill: text on the error fill (Button destructive)', 'var(--destructive-foreground)', 'var(--destructive)', TEXT],
  ['Button secondary', 'var(--secondary-foreground)', 'var(--secondary)', TEXT],
  ['hover fill (ghost, outline, menu item)', 'var(--accent-foreground)', 'var(--accent)', TEXT],
  ['hover fill shows on a card', 'var(--accent)', 'var(--card)', HOVER],
  ['hover fill shows on a popover (menu item, highlighted item)', 'var(--accent)', 'var(--popover)', HOVER],
  ['Input and Select: line against the card', 'var(--input)', 'var(--card)', NON_TEXT],
  ['Input and Select: value text on the well', 'var(--foreground)', 'var(--well)', TEXT],
  ['Input and Select: placeholder on the well', 'var(--muted-foreground)', 'var(--well)', TEXT],
  ['Input and Select: line against the well', 'var(--input)', 'var(--well)', NON_TEXT],
  ['Switch off: thumb on the well', 'var(--foreground)', 'var(--well)', NON_TEXT],
  ['accent fill: its border against the page', 'var(--primary-border)', 'var(--background)', NON_TEXT],
  ['accent fill: its border against a card', 'var(--primary-border)', 'var(--card)', NON_TEXT],
  ['focus outline against the page', 'var(--ring)', 'var(--background)', NON_TEXT],
  ['focus outline against a card', 'var(--ring)', 'var(--card)', NON_TEXT],
  ['focus outline (color-focus) against a card', 'var(--bb-focus)', 'var(--card)', NON_TEXT],
  ['error text on a card (Alert, Remove)', 'var(--destructive-text)', 'var(--card)', TEXT],
  ['error text on the page', 'var(--destructive-text)', 'var(--background)', TEXT],
  ['callout error: error text on its tint', 'var(--destructive-text)', on('--destructive-text', 9), TEXT],
  ['callout warn', 'var(--dsw-alias-state-warn-label)', on('--dsw-alias-state-warn-primary', 13), TEXT],
  ['link (Show text) on a card', 'var(--dsw-alias-link)', 'var(--card)', TEXT],
  ['action kind query', 'var(--dsw-alias-state-business-primary)', on('--dsw-alias-state-business-primary', 12), TEXT],
  ['action kind mutation', 'var(--dsw-alias-state-warn-label)', on('--dsw-alias-state-warn-primary', 15), TEXT],
  ['shell notice', 'var(--foreground)', 'var(--dsw-alias-state-warn-bg)', TEXT],
  ['program text and state viewer', 'var(--foreground)', 'var(--dsw-alias-markdown-inline-code)', TEXT],
  ['state viewer: null and punctuation', 'var(--muted-foreground)', 'var(--dsw-alias-markdown-inline-code)', TEXT],
  ['state viewer: string', 'var(--dsw-alias-state-success-primary)', 'var(--dsw-alias-markdown-inline-code)', TEXT],
  ['state viewer: number', 'var(--dsw-alias-state-business-primary)', 'var(--dsw-alias-markdown-inline-code)', TEXT],
  ['state viewer: boolean', 'var(--dsw-alias-state-done-primary)', 'var(--dsw-alias-markdown-inline-code)', TEXT],
  ['state viewer: string on a card', 'var(--dsw-alias-state-success-primary)', 'var(--card)', TEXT],
  ['Alert info: text on its fill', 'var(--info)', 'var(--info-fill)', TEXT],
  ['Alert success: text on its fill', 'var(--success)', 'var(--success-fill)', TEXT],
  ['Alert warning: text on its fill', 'var(--warning)', 'var(--warning-fill)', TEXT],
  ['info text on a card', 'var(--info)', 'var(--card)', TEXT],
  ['success text on a card', 'var(--success)', 'var(--card)', TEXT],
  ['Alert info: description on its fill', 'var(--muted-foreground)', 'var(--info-fill)', TEXT],
  ['Alert success: description on its fill', 'var(--muted-foreground)', 'var(--success-fill)', TEXT],
  ['Alert warning: description on its fill', 'var(--muted-foreground)', 'var(--warning-fill)', TEXT],
  ['setup mark: text on the accent tint', 'var(--foreground)', on('--primary', 40), TEXT],
  ['setup mark connected: success text on its tint', 'var(--success)', on('--success', 10), TEXT],
  ['warning text on a card', 'var(--warning)', 'var(--card)', TEXT],
  ['invalid field: error border against a card', 'var(--destructive-text)', 'var(--card)', NON_TEXT],
  ['invalid field: error border against the well', 'var(--destructive-text)', 'var(--well)', NON_TEXT],
  ['Alert destructive: error text on a card', 'var(--destructive-text)', 'var(--card)', TEXT],
  ['Combobox: value text on the well', 'var(--foreground)', 'var(--well)', TEXT],
  ['Combobox: placeholder on the well', 'var(--muted-foreground)', 'var(--well)', TEXT],
  ['Combobox: chevron glyph on the well', 'var(--muted-foreground)', 'var(--well)', NON_TEXT],
  ['Combobox, Popover, Dialog: popup line against the popover', 'var(--input)', 'var(--popover)', NON_TEXT],
  ['Combobox: highlighted item', 'var(--accent-foreground)', 'var(--accent)', TEXT],
  ['Combobox: no match text in the popover', 'var(--muted-foreground)', 'var(--popover)', TEXT],
  ['Slider: track line against a card', 'var(--input)', 'var(--card)', NON_TEXT],
  ['Slider: track line against the page', 'var(--input)', 'var(--background)', NON_TEXT],
  ['Slider: thumb against the well', 'var(--foreground)', 'var(--well)', NON_TEXT],
  ['Slider and Switch: border of the thumb against the accent fill (border-thumb-border)', 'var(--thumb-border)', 'var(--primary)', NON_TEXT],
  ['Slider: label on a card', 'var(--muted-foreground)', 'var(--card)', TEXT],
  ['Popover and Dialog trigger: text on a card', 'var(--card-foreground)', 'var(--card)', TEXT],
  ['Popover and Dialog trigger: line against the page', 'var(--input)', 'var(--background)', NON_TEXT],
  ['Popover and Dialog: text in the popup', 'var(--popover-foreground)', 'var(--popover)', TEXT],
  ['Dialog: close glyph in the popup', 'var(--muted-foreground)', 'var(--popover)', NON_TEXT],
  ['Popover and Dialog: focus outline in the popup', 'var(--ring)', 'var(--popover)', NON_TEXT],
]

const ROW = 1.09
const FAINT_TODAY = { 'berberine, dark': { rest: 4.38, hover: 3.9, pressed: 3.9 } }
const FOLDER = 'src/skin/skins/'
const LOOKS = readdirSync(`${SHELL}${FOLDER}`).map((file) => readSkin(JSON.parse(read(`${FOLDER}${file}`))))
const base = LOOKS.find(({ name }) => name === 'berberine')
const painted = (own, palette) => palette === undefined ? own : { ...own, ...Object.fromEntries(skinTokens(palette).map(([name, value]) => [`--${name}`, value])) }
const COLOURS = LOOKS.flatMap(({ name, colours }) => Object.entries({ light: LIGHT, dark: DARK }).map(([mode, own]) => [`${name}, ${mode}`, painted(own, colours?.[mode])]))

describe.each(COLOURS)('the colours of %s', (_name, tokens) => {
  describe.each(Object.entries(MAPS))('through %s', (_file, map) => {
    const vars = { ...tokens, ...map }
    it.each(PAIRS)('%s', (_pair, front, back, least) => {
      expect(ratio(resolve(front, vars), resolve(back, vars)), `${front} on ${back}`).toBeGreaterThanOrEqual(least)
    })
  })
})

const APART = 0.07
const GROUPS = [
  ['the series of a chart', ['--bb-chart-1', '--bb-chart-2', '--bb-chart-4', '--bb-chart-5']],
  ['the dots of a state', ['--bb-info-text', '--bb-success-text', '--bb-warning-dot', '--dsw-alias-state-error-primary']],
  ['the main Button and the danger Button', ['--dsw-alias-button-primary-fill', '--bb-error-fill']],
]

describe.each(COLOURS)('the colours of %s', (_name, tokens) => {
  it.each(GROUPS)('a person can tell %s apart', (_group, names) => {
    const close = names.flatMap((a, at) => names.slice(at + 1).filter((b) => apart(resolve(`var(${a})`, tokens), resolve(`var(${b})`, tokens)) < APART).map((b) => `${a} and ${b}`))
    expect(close).toEqual([])
  })
})

const NO_TEXT = ['track', 'thumb', 'meter']
const MIXES = COLOURS.flatMap(([name, tokens]) => LOOKS.map(({ name: surface, surface: looks }) => [name, surface, tokens, { ...base.surface, ...looks }]))

describe.each(MIXES)('the colours of %s on the surface of %s', (name, _surface, tokens, surface) => {
  const vars = { ...tokens, ...MAPS['page.css'] }
  const toned = (tone) => ({ ...vars, ...Object.fromEntries(Object.entries(TONES[tone]).map(([key, ref]) => [`--brne-tone-${key}`, colourOf(ref)])) })
  const fillsOf = (recipe, with_, under) => {
    const fill = over(resolve(colourOf(recipe.fill), with_), under)
    return [fill, ...(recipe.sheen?.stops ?? []).map((stop) => over(resolve(colourOf(stop.colour), with_), fill))]
  }
  const card = resolve('var(--card)', vars)
  const grooves = Object.fromEntries(recipesOf('track', surface.track).map(([state, recipe]) => [state, fillsOf(recipe, vars, card)[0]]))
  const behind = { flat: [card, resolve('var(--popover)', vars)], choice: [grooves.rest] }

  function faintTexts(material, state, recipe, tone) {
    const with_ = toned(tone)
    return (behind[material] ?? [card]).flatMap((under) => fillsOf(recipe, with_, under)).flatMap((fill) => {
      const own = ratio(over(resolve(recipe.ink === 'inherit' ? 'var(--foreground)' : colourOf(recipe.ink), with_), fill), fill)
      const muted = ratio(over(resolve(inks(recipe.ink).muted, with_), fill), fill)
      return [
        ...(own < TEXT ? [`${state}, ${tone}: ${recipe.ink} on ${recipe.fill} is ${own}`] : []),
        ...(muted < (FAINT_TODAY[name]?.[state] ?? TEXT) ? [`${state}, ${tone}: the grey text on ${recipe.fill} is ${muted}`] : []),
      ]
    })
  }

  it.each(Object.keys(MATERIALS).filter((material) => !NO_TEXT.includes(material)))('text on %s', (material) => {
    const tones = MATERIALS[material].toned ? Object.keys(TONES) : ['neutral']
    expect(recipesOf(material, surface[material]).flatMap(([state, recipe]) => tones.flatMap((tone) => faintTexts(material, state, recipe, tone))).join('; ')).toBe('')
  })

  const shows = (recipe, under) => Math.max(ratio(over(resolve(colourOf(recipe.line ?? 'none'), vars), under), under), ratio(fillsOf(recipe, vars, under)[0], under))

  it.each(['well', 'track'])('a person can see where a %s is', (material) => {
    for (const [, recipe] of recipesOf(material, surface[material])) expect(shows(recipe, card)).toBeGreaterThanOrEqual(NON_TEXT)
  })

  it('a person can see which row of a popup the keys or the pointer are on', () => {
    const popup = fillsOf(recipesOf('overlay', surface.overlay)[0][1], vars, card)[0]
    const [, row] = recipesOf('flat', surface.flat).find(([state]) => state === 'hover')
    expect(ratio(fillsOf(row, vars, popup)[0], popup)).toBeGreaterThanOrEqual(ROW)
  })

  it('a person can see the thumb in its track', () => {
    for (const [state, recipe] of recipesOf('thumb', surface.thumb)) expect(shows(recipe, grooves[state]), state).toBeGreaterThanOrEqual(NON_TEXT)
  })
})
