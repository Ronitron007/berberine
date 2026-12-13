/**
 * berberine dock place: the place and the size of the dock (`dock.window.place` and `dock.provisional` in
 * `docs/specs/dock.md`), and the order of its items (`dock.window.items`). Pure values and functions with no
 * Electron, so a test loads them with no fake. `berberine-dock.ts` puts the dock window with them.
 * @module berberine-dock-place
 */
import type { ScreenRect } from './berberine-window-place.ts'

/** The size of an item, in points: a square (`dock.provisional`). */
export const DOCK_ITEM_SIZE = 28
/** The gap between two items, in points. */
export const DOCK_ITEM_GAP = 6
/** The padding of the column, in points. */
export const DOCK_PADDING = 6
/** The gap between the dock and the right edge of the work area, in points (`dock.window.place`). */
export const DOCK_EDGE_GAP = 8
/** The width of the dock on hover, in points (`dock.provisional`). */
export const DOCK_HOVER_WIDTH = 220
/** The width of the dock at rest: one item and the padding at its two sides. */
export const DOCK_REST_WIDTH = DOCK_ITEM_SIZE + 2 * DOCK_PADDING
/** The highest part of the height of the work area that the dock takes. A higher column scrolls. */
export const DOCK_MAX_SHARE = 0.8

/**
 * The height of the column of `count` items with its padding, in points.
 * @param count - the count of items.
 */
export function dockColumnHeight(count: number): number {
  const items = Math.max(0, count)
  return 2 * DOCK_PADDING + items * DOCK_ITEM_SIZE + Math.max(0, items - 1) * DOCK_ITEM_GAP
}

/** The bounds of the dock window, and true when its column scrolls. */
export interface DockLayout {
  readonly bounds: ScreenRect
  readonly scroll: boolean
}

/**
 * The bounds of the dock (`dock.window.place`): a vertical column at the right edge of the work area, with
 * {@link DOCK_EDGE_GAP} points between its right edge and the right edge of the work area, in the middle of the height.
 * On hover it is {@link DOCK_HOVER_WIDTH} points wide and grows to the left: its right edge does not move. A column
 * higher than {@link DOCK_MAX_SHARE} of the work area takes that height and scrolls.
 * @param area - the work area of the primary display.
 * @param count - the count of items.
 * @param hover - true while the mouse is over the dock.
 */
export function dockLayout(area: ScreenRect, count: number, hover: boolean): DockLayout {
  const column = dockColumnHeight(count)
  const limit = Math.floor(area.height * DOCK_MAX_SHARE)
  const height = Math.min(column, limit)
  const width = hover ? DOCK_HOVER_WIDTH : DOCK_REST_WIDTH
  const x = area.x + area.width - DOCK_EDGE_GAP - width
  const y = area.y + Math.round((area.height - height) / 2)
  return { bounds: { x, y, width, height }, scroll: column > limit }
}

/** The order data of one item. */
export interface DockOrder {
  readonly slug: string
  /** The time of the last Minimise, or undefined for a record from before the dock: such an item sorts first. */
  readonly minimisedAt: number | undefined
}

/**
 * The items in the order of the dock (`dock.window.items`): the oldest `minimisedAt` at the top. The slug breaks a tie.
 * @param items - the items in any order.
 */
export function dockOrder<T extends DockOrder>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (a.minimisedAt ?? 0) - (b.minimisedAt ?? 0) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
}
