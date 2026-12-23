// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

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

function resolve(value, vars, seen = []) {
  const text = value.trim()
  const hex = /^#([0-9a-f]{6})$/i.exec(text)
  if (hex !== null) return [0, 2, 4].map((at) => parseInt(hex[1].slice(at, at + 2), 16))
  const ref = /^var\((--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(text)
  if (ref !== null) {
    if (seen.includes(ref[1])) throw new Error(`a var() loop: ${[...seen, ref[1]].join(' -> ')}`)
    if (vars[ref[1]] !== undefined) return resolve(vars[ref[1]], vars, [...seen, ref[1]])
    if (ref[2] !== undefined) return resolve(ref[2], vars, seen)
    throw new Error(`${ref[1]} has no berberine value (${[...seen, ref[1]].join(' -> ')})`)
  }
  const mix = /^color-mix\(in srgb,\s*(.+?)\s+(\d+(?:\.\d+)?)%\s*,\s*(.+)\)$/.exec(text)
  if (mix !== null) {
    const a = resolve(mix[1], vars, seen)
    const b = resolve(mix[3], vars, seen)
    const p = Number(mix[2]) / 100
    return a.map((channel, at) => channel * p + b[at] * (1 - p))
  }
  throw new Error(`can not read the colour ${text}`)
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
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

const SKINS = { light: LIGHT, dark: DARK }

describe.each(Object.entries(MAPS))('contrast of the tokens through %s', (_file, map) => {
  describe.each(Object.entries(SKINS))('%s', (_skin, tokens) => {
    const vars = { ...tokens, ...map }
    it.each(PAIRS)('%s', (_name, front, back, least) => {
      const value = ratio(resolve(front, vars), resolve(back, vars))
      expect(Math.round(value * 100) / 100, `${front} on ${back}`).toBeGreaterThanOrEqual(least)
    })
  })
})
