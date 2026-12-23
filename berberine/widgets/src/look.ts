import { z } from 'zod'
import type { WindowChoice, WindowRecord } from './index.ts'

export type WidgetIcon = { lucide: string } | { glyph: string }

export interface LookFields {
  icon?: WidgetIcon
  color?: string
}

export interface WidgetLook {
  icon: WidgetIcon
  color: string
  foreground: string
}

export const INK = '#0a0a0b'
export const FLASHBANG = '#f3f0e6'

export const LOOK_RECORD_FIELDS = {
  icon: z.union([z.object({ lucide: z.string() }).strict(), z.object({ glyph: z.string() }).strict()]).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/u).optional(),
}

export const ICON_RULE = 'is { lucide: "<name>" } with the name of a Lucide icon, such as "bell", or { glyph: "<text>" } with one or two characters of letters, digits, or marks, at most 8 code points in all, not an emoji'
export const COLOR_RULE = 'is a hex colour "#RRGGBB", such as "#3A7BD5"'

const LUCIDE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const GLYPH_TEXT = /^[\p{L}\p{N}\p{P}\p{S}][\p{L}\p{N}\p{M}\p{P}\p{S}]{0,7}$/u
const EMOJI_PART = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}\u{FE0F}\u{20E3}]/u
const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' })

function isGlyph(text: string): boolean {
  if (!GLYPH_TEXT.test(text) || EMOJI_PART.test(text)) return false
  const count = [...GRAPHEMES.segment(text)].length
  return count >= 1 && count <= 2
}

export function parseIcon(value: unknown): WidgetIcon | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  const { lucide, glyph, ...rest } = value as Record<string, unknown>
  if (Object.keys(rest).length > 0 || (lucide === undefined) === (glyph === undefined)) return undefined
  if (lucide !== undefined) return typeof lucide === 'string' && LUCIDE_NAME.test(lucide) ? { lucide } : undefined
  if (typeof glyph !== 'string') return undefined
  const text = glyph.normalize('NFC')
  return isGlyph(text) ? { glyph: text } : undefined
}

export function parseColor(value: unknown): string | undefined {
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/u.test(value) ? value.toLowerCase() : undefined
}

export function definitionLook(slug: string, icon: unknown, color: unknown): LookFields {
  const look: LookFields = {}
  if (icon !== undefined) look.icon = parseIcon(icon) ?? fail(`widgets: ${slug}: window.icon ${ICON_RULE}`)
  if (color !== undefined) look.color = parseColor(color) ?? fail(`widgets: ${slug}: window.color ${COLOR_RULE}`)
  return look
}

const fail = (message: string): never => { throw new TypeError(message) }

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

function fnv1a(text: string): number {
  let hash = 0x811c9dc5
  for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0
  return hash
}

function hslHex(hue: number, saturation: number, lightness: number): string {
  const a = saturation * Math.min(lightness, 1 - lightness)
  const channel = (n: number): string => {
    const k = (n + hue / 30) % 12
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(value * 255).toString(16).padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}

export function defaultColor(slug: string): string {
  return hslHex(fnv1a(slug) % 360, 0.45, 0.55)
}

export function defaultGlyph(title: string, slug: string): string {
  const firsts = title.split(/[\s_-]+/u).flatMap((word) => /[\p{L}\p{N}]/u.exec(word)?.[0] ?? []).slice(0, 2)
  const letters = firsts.length > 0 ? firsts : [/\p{L}/u.exec(slug)?.[0] ?? slug.charAt(0)]
  return letters.map((letter) => {
    const point = letter.toUpperCase().codePointAt(0)
    return point === undefined ? letter : String.fromCodePoint(point)
  }).join('')
}

function luminance(color: string): number {
  const channel = (at: number): number => {
    const value = Number.parseInt(color.slice(at, at + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

export function contrastRatio(first: string, second: string): number {
  const [a, b] = [luminance(first), luminance(second)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

export function foregroundOn(color: string): string {
  return contrastRatio(color, INK) >= contrastRatio(color, FLASHBANG) ? INK : FLASHBANG
}

export function resolveLook(choice: LookFields, definition: LookFields, title: string, slug: string): WidgetLook {
  const color = choice.color ?? definition.color ?? defaultColor(slug)
  return { icon: choice.icon ?? definition.icon ?? { glyph: defaultGlyph(title, slug) }, color, foreground: foregroundOn(color) }
}

export function lookRecord(current: WindowRecord | undefined, change: LookFields, choices: readonly WindowChoice[]): WindowRecord {
  const chosen = new Set<WindowChoice>(current?.chosen ?? [])
  const next: WindowRecord = { ...current, updatedAt: Date.now() }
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

export function resetLookRecord(current: WindowRecord | undefined): WindowRecord | undefined {
  const chosen = current?.chosen ?? []
  if (current === undefined || (current.icon === undefined && current.color === undefined && !chosen.includes('icon') && !chosen.includes('color'))) return undefined
  const next: WindowRecord = { ...current, updatedAt: Date.now(), chosen: chosen.filter((field) => field !== 'icon' && field !== 'color') }
  delete next.icon
  delete next.color
  return next
}
