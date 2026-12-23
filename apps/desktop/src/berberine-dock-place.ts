import type { ScreenRect } from './berberine-window-place.ts'

export const DOCK_ITEM_SIZE = 28
export const DOCK_ITEM_GAP = 6
export const DOCK_PADDING = 6
export const DOCK_EDGE_GAP = 8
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

export function dockLayout(area: ScreenRect, count: number, hover: boolean): DockLayout {
  const column = dockColumnHeight(count)
  const limit = Math.floor(area.height * DOCK_MAX_SHARE)
  const height = Math.min(column, limit)
  const width = hover ? DOCK_HOVER_WIDTH : DOCK_REST_WIDTH
  const x = area.x + area.width - DOCK_EDGE_GAP - width
  const y = area.y + Math.round((area.height - height) / 2)
  return { bounds: { x, y, width, height }, scroll: column > limit }
}

export interface DockOrder {
  readonly slug: string
  readonly minimisedAt: number | undefined
}

export function dockOrder<T extends DockOrder>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (a.minimisedAt ?? 0) - (b.minimisedAt ?? 0) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
}
