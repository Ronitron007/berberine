/**
 * Layout rules of the Widgets tab (`main_widget.widgets`). The page uses these to place tiles, to pin failed widgets,
 * and to choose the widgets that Show all and Hide all call. The rules are pure so a test can run them with no page.
 * @module @deepwidgets/shell/main-widget/grid
 */

/** Show the filter when the tab has more widgets than this. Ten widgets have no filter; eleven do. */
export const FILTER_ABOVE = 10

/** True when the tab shows the filter field. `count` is every widget on the tab, including failed ones. */
export function showsFilter(count: number): boolean {
  return count > FILTER_ABOVE
}

/** How the tile grid lays out `count` tiles. Failed widgets are not in `count`: they are cards, not tiles. */
export interface TileLayout {
  /** Two columns up to six tiles, three from seven. */
  columns: 2 | 3
  /** The first tile spans the row when there are at most three tiles. */
  lead: boolean
  /** Seven or more tiles use the compact tile. */
  compact: boolean
}

/**
 * The grid for `count` tiles. At most three: the first tile spans the row. Four to six: two columns. Seven or more:
 * three columns, compact.
 */
export function tileLayout(count: number): TileLayout {
  if (count <= 3) return { columns: 2, lead: true, compact: false }
  if (count <= 6) return { columns: 2, lead: false, compact: false }
  return { columns: 3, lead: false, compact: true }
}

/** A failed widget or a widget that safe mode keeps off. Those are cards above the grid, not tiles. */
export function isPinnedStatus(kind: string): boolean {
  return kind === 'failed' || kind === 'safe-mode'
}

/** True when the operator turned the widget off. In safe mode the status stays `safe-mode` and `turnedOff` says so. */
export function widgetOff(widget: { status: { kind: string }, turnedOff?: boolean | undefined }): boolean {
  return widget.turnedOff === true || widget.status.kind === 'turned-off'
}

/**
 * The face of a tile. `shown` gets the teal strip. `hidden` is muted. `off` is dimmed and has no eye action.
 * A widget with no window is `hidden` unless it is off.
 */
export function tileFace(widget: { status: { kind: string }, turnedOff?: boolean | undefined, window?: string | undefined }): 'shown' | 'hidden' | 'off' {
  if (widgetOff(widget)) return 'off'
  return widget.window === 'shown' ? 'shown' : 'hidden'
}

/**
 * Split the list into pinned cards and tiles, keeping the order inside each group. Pinned cards render first.
 * @param widgets - the rows of the tab, in the order the host gave them.
 */
export function partitionWidgets<T extends { status: { kind: string } }>(widgets: readonly T[]): { pinned: T[], tiles: T[] } {
  const pinned: T[] = []
  const tiles: T[] = []
  for (const widget of widgets) (isPinnedStatus(widget.status.kind) ? pinned : tiles).push(widget)
  return { pinned, tiles }
}

/** True when `query` is empty or it occurs in the title or the slug. The match ignores case and surrounding space. */
export function matchesQuery(widget: { slug: string, title?: string | undefined }, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (needle === '') return true
  return widget.slug.toLowerCase().includes(needle) || (widget.title ?? '').toLowerCase().includes(needle)
}

/** The slugs Show all calls: each widget whose window is hidden. A widget with no window is not here. */
export function showAllSlugs(widgets: readonly { slug: string, window?: string | undefined }[]): string[] {
  return widgets.filter((widget) => widget.window === 'hidden').map((widget) => widget.slug)
}

/** The slugs Hide all calls: each widget whose window is shown. */
export function hideAllSlugs(widgets: readonly { slug: string, window?: string | undefined }[]): string[] {
  return widgets.filter((widget) => widget.window === 'shown').map((widget) => widget.slug)
}
