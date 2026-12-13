/**
 * The look of a widget (spec `dock`, part `dock.look`): its icon and its colour. The definition gives them in
 * `window.icon` and `window.color`, the operator chooses them in the Settings tab of `main`, and the window record keeps
 * only the choices of the operator. {@link resolveLook} gives the look of a slug: the operator choice, else the value of
 * the current definition, else the default look. The frames of the events route, the queries of `main`, and
 * `window_get` all read it through `windowData` of the runtime.
 *
 * The runtime checks only the shape of a Lucide name. The test run gate of `widget_install` checks the name against the
 * list of `lucide-react` (`dock.look.names`, `berberine/mcp/src/icon-names.json`), and the panel draws the default
 * glyph for a name that its Lucide cannot draw.
 * @module @berberine/widgets/look
 */
import { z } from 'zod'
import type { WindowChoice, WindowRecord } from './index.ts'

/** The icon of a widget: a Lucide icon by its name, or a glyph of one or two characters (`dock.look.definition`). */
export type WidgetIcon = { lucide: string } | { glyph: string }

/** The look fields of a definition, of a change of the operator, or of the choices in the window record. */
export interface LookFields {
  icon?: WidgetIcon
  /** A hex colour `#rrggbb`, in lower case. */
  color?: string
}

/** The look of a widget, as the frames, the queries of `main`, and `window_get` give it (`dock.look.record`). */
export interface WidgetLook {
  icon: WidgetIcon
  /** The colour of the square, `#rrggbb` in lower case. */
  color: string
  /** The colour of the icon on `color`: {@link INK} or {@link FLASHBANG} (`dock.look.default`). */
  foreground: string
}

/** Ink of the brand (`docs/brand/README.md`), in lower case. */
export const INK = '#0a0a0b'
/** Flashbang of the brand (`docs/brand/README.md`), in lower case. */
export const FLASHBANG = '#f3f0e6'

/** The look fields of the window record. The record keeps a Lucide name that a later Lucide drops, so a read never fails. */
export const LOOK_RECORD_FIELDS = {
  icon: z.union([z.object({ lucide: z.string() }).strict(), z.object({ glyph: z.string() }).strict()]).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/u).optional(),
}

/** The rule of `icon` for people, in each refusal. */
export const ICON_RULE = 'is { lucide: "<name>" } with the name of a Lucide icon, such as "bell", or { glyph: "<text>" } with one or two characters of letters, digits, or marks, at most 8 code points in all, not an emoji'
/** The rule of `color` for people, in each refusal. */
export const COLOR_RULE = 'is a hex colour "#RRGGBB", such as "#3A7BD5"'

/** The shape of a Lucide name: words of lower-case letters and digits, joined by hyphens. */
const LUCIDE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
/**
 * The text of a glyph: letters, digits, punctuation marks, and symbols, each with its combining marks, at most 8 code
 * points. Thus a glyph of two syllables with vowel signs fits, and a letter with a pile of marks does not.
 */
const GLYPH_TEXT = /^[\p{L}\p{N}\p{P}\p{S}][\p{L}\p{N}\p{M}\p{P}\p{S}]{0,7}$/u
/**
 * A part of an emoji (`docs/brand/README.md`: no emoji): a pictograph, a character with emoji presentation, an emoji
 * modifier such as a skin tone, a regional indicator of a flag, the emoji selector U+FE0F, or the keycap mark U+20E3.
 */
const EMOJI_PART = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}\u{FE0F}\u{20E3}]/u
/** A glyph has one or two graphemes, the characters that a person sees, so a letter with its vowel sign, such as कि, is one. */
const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' })

/** True for the text of a glyph in NFC (`dock.look.definition`). */
function isGlyph(text: string): boolean {
  if (!GLYPH_TEXT.test(text) || EMOJI_PART.test(text)) return false
  const count = [...GRAPHEMES.segment(text)].length
  return count >= 1 && count <= 2
}

/** The icon of `value`, or undefined when it is not a Lucide name in shape or a glyph. A glyph text comes back in NFC. */
export function parseIcon(value: unknown): WidgetIcon | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  const { lucide, glyph, ...rest } = value as Record<string, unknown>
  if (Object.keys(rest).length > 0 || (lucide === undefined) === (glyph === undefined)) return undefined
  if (lucide !== undefined) return typeof lucide === 'string' && LUCIDE_NAME.test(lucide) ? { lucide } : undefined
  if (typeof glyph !== 'string') return undefined
  const text = glyph.normalize('NFC')
  return isGlyph(text) ? { glyph: text } : undefined
}

/** The colour of `value` in lower case, or undefined when it is not `#RRGGBB`. */
export function parseColor(value: unknown): string | undefined {
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/u.test(value) ? value.toLowerCase() : undefined
}

/**
 * Check `window.icon` and `window.color` of a definition at registration (`dock.look.definition`).
 * @throws {TypeError} for a bad value, with a text that names the field, as for the other fields of `window`.
 */
export function definitionLook(slug: string, icon: unknown, color: unknown): LookFields {
  const look: LookFields = {}
  if (icon !== undefined) look.icon = parseIcon(icon) ?? fail(`widgets: ${slug}: window.icon ${ICON_RULE}`)
  if (color !== undefined) look.color = parseColor(color) ?? fail(`widgets: ${slug}: window.color ${COLOR_RULE}`)
  return look
}

const fail = (message: string): never => { throw new TypeError(message) }

/**
 * Parse one change of the operator, the args of the action `setLook` of `main` without the slug: `icon`, `color`, or both.
 * @param refuse - throws the refusal of the caller with the text: `bad-request` of the runtime, which main gives as `bad-look`.
 */
export function parseLookChange(value: unknown, refuse: (message: string) => never): LookFields {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return refuse('the change must be an object with icon, color, or both')
  const { icon, color, ...rest } = value as Record<string, unknown>
  const unknown = Object.keys(rest)
  if (unknown.length > 0) return refuse(`the change has the unknown field ${JSON.stringify(unknown[0])}; it takes icon and color`)
  if (icon === undefined && color === undefined) return refuse('the change names no field; it takes icon and color')
  const change: LookFields = {}
  if (icon !== undefined) change.icon = parseIcon(icon) ?? refuse(`icon ${ICON_RULE}`)
  if (color !== undefined) change.color = parseColor(color) ?? refuse(`color ${COLOR_RULE}`)
  return change
}

/** FNV-1a, 32 bits, of the UTF-8 bytes of `text`. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5
  for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0
  return hash
}

/** The hex colour of a hue in degrees, a saturation, and a lightness from 0 to 1 (CSS Color 4, `hslToRgb`). */
function hslHex(hue: number, saturation: number, lightness: number): string {
  const a = saturation * Math.min(lightness, 1 - lightness)
  const channel = (n: number): string => {
    const k = (n + hue / 30) % 12
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(value * 255).toString(16).padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}

/** The default colour of `slug` (`dock.provisional`): the hue is FNV-1a of the slug modulo 360, at 45% saturation and 55% lightness. */
export function defaultColor(slug: string): string {
  return hslHex(fnv1a(slug) % 360, 0.45, 0.55)
}

/**
 * The default glyph (`dock.look.default`): the first letter or digit of each of the first two words of the title, in
 * capitals. A space, a hyphen, or an underscore ends a word, and a word with no letter and no digit does not count. A
 * title with no letter and no digit gives the first letter of the slug, and a slug with no letter gives its first
 * character. Each capital keeps one code point, so "ß" gives "S", and the glyph has at most two characters.
 */
export function defaultGlyph(title: string, slug: string): string {
  const firsts = title.split(/[\s_-]+/u).flatMap((word) => /[\p{L}\p{N}]/u.exec(word)?.[0] ?? []).slice(0, 2)
  const letters = firsts.length > 0 ? firsts : [/\p{L}/u.exec(slug)?.[0] ?? slug.charAt(0)]
  return letters.map((letter) => {
    const point = letter.toUpperCase().codePointAt(0)
    return point === undefined ? letter : String.fromCodePoint(point)
  }).join('')
}

/** The relative luminance of a colour `#rrggbb` (WCAG 2). */
function luminance(color: string): number {
  const channel = (at: number): number => {
    const value = Number.parseInt(color.slice(at, at + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/** The contrast ratio of two colours `#rrggbb` (WCAG 2), from 1 to 21. */
export function contrastRatio(first: string, second: string): number {
  const [a, b] = [luminance(first), luminance(second)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** The colour of the icon on `color` (`dock.look.default`): Ink or Flashbang, the one with the higher contrast. A tie gives Ink. */
export function foregroundOn(color: string): string {
  return contrastRatio(color, INK) >= contrastRatio(color, FLASHBANG) ? INK : FLASHBANG
}

/**
 * The look of a slug (`dock.look.record`): the choice of the operator, else the value of the current definition, else
 * the default look.
 * @param choice - the look fields of the window record: only operator choices.
 * @param definition - the look fields of the live definition, or none when the slug is not live.
 */
export function resolveLook(choice: LookFields, definition: LookFields, title: string, slug: string): WidgetLook {
  const color = choice.color ?? definition.color ?? defaultColor(slug)
  return { icon: choice.icon ?? definition.icon ?? { glyph: defaultGlyph(title, slug) }, color, foreground: foregroundOn(color) }
}

/**
 * The window record after a change of the look by the operator (`dock.look.record`). Each changed field is an operator
 * choice, so `chosen` names it. The other window data stays.
 * @param choices - the fields of an operator choice, in the order of `chosen` (`WINDOW_CHOICES`).
 */
export function lookRecord(current: WindowRecord | undefined, change: LookFields, choices: readonly WindowChoice[]): WindowRecord {
  const chosen = new Set<WindowChoice>(current?.chosen ?? [])
  const next: WindowRecord = { ...current, shown: current?.shown ?? true, updatedAt: Date.now() }
  if (change.icon !== undefined) {
    next.icon = change.icon
    chosen.add('icon')
  }
  if (change.color !== undefined) {
    next.color = change.color
    chosen.add('color')
  }
  return { ...next, chosen: choices.filter((field) => chosen.has(field)) }
}

/**
 * The window record after Reset of the look (`dock.look.panel`): both choices go, so the look of the definition comes
 * back. A slug with no record, or with no choice of the look, gets no write.
 */
export function resetLookRecord(current: WindowRecord | undefined): WindowRecord | undefined {
  const chosen = current?.chosen ?? []
  if (current === undefined || (current.icon === undefined && current.color === undefined && !chosen.includes('icon') && !chosen.includes('color'))) return undefined
  const next: WindowRecord = { ...current, updatedAt: Date.now(), chosen: chosen.filter((field) => field !== 'icon' && field !== 'color') }
  delete next.icon
  delete next.color
  return next
}
