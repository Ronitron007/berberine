/**
 * The layout rules of the Widgets tab (`main_widget.widgets`). The page uses them to place the tiles, to put failed
 * widgets in cards above the grid, and to choose the widgets of Show all and Hide all. The rules are pure, so a test
 * runs them with no page (`apps/desktop/tests/deepwidgets-main-grid.spec.ts`).
 * @module @deepwidgets/shell/main-widget/grid
 */

/** The tab shows the filter when it has more widgets than this. Ten widgets have no filter, and eleven have one. */
export const FILTER_ABOVE = 10

/** True when the tab shows the filter field. `count` is each widget of the tab, also a failed one. */
export function showsFilter(count: number): boolean {
  return count > FILTER_ABOVE
}

/** How the grid lays out `count` tiles. A failed widget is a card, not a tile, so it is not in `count`. */
export interface TileLayout {
  /** Two columns up to six tiles, three from seven. */
  columns: 2 | 3
  /** The first tile spans the row when the grid has at most three tiles. */
  lead: boolean
  /** Seven or more tiles are compact. */
  compact: boolean
}

/**
 * The grid for `count` tiles. At most three: the first tile spans the row. Four to six: two columns. Seven or more:
 * three columns, and the tiles are compact.
 */
export function tileLayout(count: number): TileLayout {
  if (count <= 3) return { columns: 2, lead: true, compact: false }
  if (count <= 6) return { columns: 2, lead: false, compact: false }
  return { columns: 3, lead: false, compact: true }
}

/** A failed widget, or a widget that safe mode keeps off. Each one is a card above the grid, not a tile. */
export function isCardStatus(kind: string): boolean {
  return kind === 'failed' || kind === 'safe-mode'
}

/** True when the operator turned the widget off. In safe mode the status stays `safe-mode`, and `turnedOff` tells it. */
export function widgetOff(widget: { status: { kind: string }, turnedOff?: boolean | undefined }): boolean {
  return widget.turnedOff === true || widget.status.kind === 'turned-off'
}

/**
 * The face of a tile. `shown` has the Hive strip. `hidden` is muted. `off` is dimmed, and its eye does nothing. A widget
 * with no window is `hidden`, unless it is off.
 */
export function tileFace(widget: { status: { kind: string }, turnedOff?: boolean | undefined, window?: string | undefined }): 'shown' | 'hidden' | 'off' {
  if (widgetOff(widget)) return 'off'
  return widget.window === 'shown' ? 'shown' : 'hidden'
}

/**
 * The action of the eye of a tile: `hide` for a window that shows, `show` for a hidden window, and none for a tile that
 * is off or a widget with no window. The eye of a tile that is off does nothing.
 */
export function eyeAction(widget: { status: { kind: string }, turnedOff?: boolean | undefined, window?: string | undefined }): 'show' | 'hide' | undefined {
  if (widgetOff(widget) || widget.window === undefined) return undefined
  return widget.window === 'shown' ? 'hide' : 'show'
}

/**
 * Split the list into the cards and the tiles. Each group keeps the order of the host.
 * @param widgets - the rows of the tab, in the order that the host gave them.
 */
export function partitionWidgets<T extends { status: { kind: string } }>(widgets: readonly T[]): { cards: T[], tiles: T[] } {
  const cards: T[] = []
  const tiles: T[] = []
  for (const widget of widgets) (isCardStatus(widget.status.kind) ? cards : tiles).push(widget)
  return { cards, tiles }
}

/** True when `query` is empty, or the title or the slug holds it. The match ignores case and the spaces around it. */
export function matchesQuery(widget: { slug: string, title?: string | undefined }, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (needle === '') return true
  return widget.slug.toLowerCase().includes(needle) || (widget.title ?? '').toLowerCase().includes(needle)
}

/** The slugs that Show all calls `show` for: each widget with a hidden window. A widget with no window is not here. */
export function showAllSlugs(widgets: readonly { slug: string, window?: string | undefined }[]): string[] {
  return widgets.filter((widget) => widget.window === 'hidden').map((widget) => widget.slug)
}

/** The slugs that Hide all calls `hide` for: each widget with a window that shows. */
export function hideAllSlugs(widgets: readonly { slug: string, window?: string | undefined }[]): string[] {
  return widgets.filter((widget) => widget.window === 'shown').map((widget) => widget.slug)
}
