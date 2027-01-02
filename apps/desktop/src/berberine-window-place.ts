import type { WidgetLayer } from './berberine-window-bar-protocol.ts'
import { parseDockLook, type DockLook } from './berberine-dock-protocol.ts'

export interface ScreenPoint {
  readonly x: number
  readonly y: number
}

export interface ScreenSize {
  readonly width: number
  readonly height: number
}

export interface ScreenRect extends ScreenPoint {
  readonly width: number
  readonly height: number
}

export interface WidgetWindowData {
  layer: WidgetLayer
  locked: boolean
  position: ScreenPoint | undefined
  width: number
  height: number
  resizable: boolean
  minimised: boolean
  minimisedAt: number | undefined
  attentionAt: number | undefined
}

export interface WidgetChipText {
  readonly title: string | undefined
  readonly value: string | undefined
}

export interface HostWindowData extends WidgetWindowData {
  readonly chip: WidgetChipText
  readonly look: DockLook | undefined
}

export interface PendingChoice {
  readonly layer?: WidgetLayer
  readonly locked?: boolean
  readonly position?: ScreenPoint
  readonly size?: { readonly width: number; readonly height: number }
  readonly minimised?: boolean
}

export const WIDGET_WIDTH = 320
export const WIDGET_HEIGHT = 300
export const WIDGET_SIZE_MIN = 80
export const WIDGET_SIZE_MAX = 4096
export const WIDGET_GAP = 16

export function newWindowData(): WidgetWindowData {
  return {
    layer: 'top', locked: false, position: undefined, width: WIDGET_WIDTH, height: WIDGET_HEIGHT, resizable: false,
    minimised: false, minimisedAt: undefined, attentionAt: undefined,
  }
}

export const CHIP_TEXT_MAX = 64

const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' })

const chipPart = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== ''
    ? value.length <= CHIP_TEXT_MAX ? value : [...GRAPHEMES.segment(value)].slice(0, CHIP_TEXT_MAX).map(({ segment }) => segment).join('')
    : undefined

const isSize = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= WIDGET_SIZE_MIN && (value as number) <= WIDGET_SIZE_MAX

export function parseWindowData(value: unknown, chip?: unknown): HostWindowData {
  const data = newWindowData()
  const frame = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  const placed = Number.isSafeInteger(frame.x) && Number.isSafeInteger(frame.y)
  const position = placed ? { x: frame.x as number, y: frame.y as number } : undefined
  const sized = isSize(frame.width) && isSize(frame.height)
  const text = typeof chip === 'object' && chip !== null ? chip as Record<string, unknown> : {}
  return {
    layer: frame.layer === 'normal' ? 'normal' : 'top',
    locked: frame.locked === true,
    position,
    width: sized ? frame.width as number : data.width,
    height: sized ? frame.height as number : data.height,
    resizable: frame.resizable === true,
    minimised: frame.minimised === true,
    minimisedAt: Number.isSafeInteger(frame.minimisedAt) ? frame.minimisedAt as number : undefined,
    attentionAt: frame.attention === true && Number.isSafeInteger(frame.attentionAt) ? frame.attentionAt as number : undefined,
    chip: { title: chipPart(text.title), value: chipPart(text.value) },
    look: parseDockLook(frame.look),
  }
}

export function withPending(host: WidgetWindowData, pending: PendingChoice | undefined): WidgetWindowData {
  return {
    layer: pending?.layer ?? host.layer,
    locked: pending?.locked ?? host.locked,
    position: pending?.position ?? host.position,
    width: pending?.size?.width ?? host.width,
    height: pending?.size?.height ?? host.height,
    resizable: host.resizable,
    minimised: pending?.minimised ?? host.minimised,
    minimisedAt: host.minimisedAt,
    attentionAt: pending?.minimised === false ? undefined : host.attentionAt,
  }
}

export function choiceBody(pending: PendingChoice): Record<string, unknown> {
  return {
    ...(pending.layer === undefined ? {} : { layer: pending.layer }),
    ...(pending.locked === undefined ? {} : { locked: pending.locked }),
    ...(pending.position === undefined ? {} : { x: pending.position.x, y: pending.position.y }),
    ...(pending.size === undefined ? {} : { width: pending.size.width, height: pending.size.height }),
    ...(pending.minimised === undefined ? {} : { minimised: pending.minimised }),
  }
}

export function settleChoice(pending: PendingChoice | undefined, sent: PendingChoice): PendingChoice | undefined {
  if (pending === undefined) return undefined
  const same = (a: ScreenPoint | PendingChoice['size'] | undefined, b: typeof a): boolean => JSON.stringify(a) === JSON.stringify(b)
  const rest: { -readonly [K in keyof PendingChoice]: PendingChoice[K] } = {}
  if (pending.layer !== undefined && pending.layer !== sent.layer) rest.layer = pending.layer
  if (pending.locked !== undefined && pending.locked !== sent.locked) rest.locked = pending.locked
  if (pending.position !== undefined && !same(pending.position, sent.position)) rest.position = pending.position
  if (pending.size !== undefined && !same(pending.size, sent.size)) rest.size = pending.size
  if (pending.minimised !== undefined && pending.minimised !== sent.minimised) rest.minimised = pending.minimised
  return Object.keys(rest).length === 0 ? undefined : rest
}

export function defaultPosition(row: number, area: ScreenRect, size: { readonly width: number; readonly height: number }): ScreenPoint {
  const x = area.x + WIDGET_GAP
  const y = Math.min(area.y + WIDGET_GAP + row * (size.height + WIDGET_GAP), area.y + area.height - size.height)
  return { x, y }
}

export function touchesDisplay(window: ScreenRect, displays: readonly ScreenRect[]): boolean {
  return displays.some(display => window.x < display.x + display.width && display.x < window.x + window.width
    && window.y < display.y + display.height && display.y < window.y + window.height)
}

export function placeWindow(data: WidgetWindowData, row: number, area: ScreenRect, displays: readonly ScreenRect[]): ScreenPoint {
  const stored = data.position
  if (stored !== undefined && touchesDisplay({ ...stored, width: data.width, height: data.height }, displays)) return stored
  return defaultPosition(row, area, data)
}
