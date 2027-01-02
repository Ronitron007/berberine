import type { ScreenPoint, ScreenRect, ScreenSize } from './berberine-window-place.ts'

export const DOCK_ITEM_SIZE = 28
export const DOCK_ITEM_GAP = 6
export const DOCK_PADDING = 6
export const DOCK_EDGE_GAP = 8
export const DOCK_EDGE_STRIP = 2
export const DOCK_HOVER_WIDTH = 220
export const DOCK_REST_WIDTH = DOCK_ITEM_SIZE + 2 * DOCK_PADDING
export const DOCK_MAX_SHARE = 0.8

export function dockColumnHeight(count: number): number {
  const items = Math.max(0, count)
  return 2 * DOCK_PADDING + items * DOCK_ITEM_SIZE + Math.max(0, items - 1) * DOCK_ITEM_GAP
}

export interface DockLayout {
  readonly bounds: ScreenRect
  readonly scroll: boolean
}

export function dockLayout(area: ScreenRect, count: number, wide: boolean): DockLayout {
  const column = dockColumnHeight(count)
  const limit = Math.floor(area.height * DOCK_MAX_SHARE)
  const height = Math.min(column, limit)
  const width = wide ? DOCK_HOVER_WIDTH : DOCK_REST_WIDTH
  const x = area.x + area.width - DOCK_EDGE_GAP - width
  const y = area.y + Math.round((area.height - height) / 2)
  return { bounds: { x, y, width, height }, scroll: column > limit }
}

export function besideDock(area: ScreenRect, count: number, index: number, size: ScreenSize): ScreenPoint {
  const { bounds } = dockLayout(area, count, true)
  const item = bounds.y + DOCK_PADDING + index * (DOCK_ITEM_SIZE + DOCK_ITEM_GAP) + DOCK_ITEM_SIZE / 2
  const middle = Math.min(item, bounds.y + bounds.height - DOCK_PADDING)
  return {
    x: Math.max(area.x, bounds.x - DOCK_EDGE_GAP - size.width),
    y: Math.round(Math.max(area.y, Math.min(middle - size.height / 2, area.y + area.height - size.height))),
  }
}

export type DockPointer = 'edge' | 'gap' | 'dock' | 'away'

export function dockPointer(bounds: ScreenRect, point: ScreenPoint): DockPointer {
  const edge = bounds.x + bounds.width + DOCK_EDGE_GAP
  if (point.y < bounds.y || point.y >= bounds.y + bounds.height || point.x < bounds.x || point.x >= edge) return 'away'
  if (point.x < bounds.x + bounds.width) return 'dock'
  return point.x >= edge - DOCK_EDGE_STRIP ? 'edge' : 'gap'
}

export interface DockOrder {
  readonly slug: string
  readonly minimisedAt: number | undefined
}

export function dockOrder<T extends DockOrder>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (a.minimisedAt ?? 0) - (b.minimisedAt ?? 0) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
}
