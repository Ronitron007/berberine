/**
 * The row rules of the Widgets tab (`main_widget.widgets.list`): the filter, the status that needs attention, the Turn
 * off, and the eye (`dock.eye.rules`). `groups.ts` puts each widget in its group with them. The rules are pure, so a
 * test runs them with no page (`apps/desktop/tests/berberine-main-grid.spec.ts`).
 * @module @berberine/shell/main-widget/grid
 */

/** The tab shows the filter when it has more widgets than this. Ten widgets have no filter, and eleven have one. */
export const FILTER_ABOVE = 10

/** True when the tab shows the filter field. `count` is each widget of the tab, also a failed one. */
export function showsFilter(count: number): boolean {
  return count > FILTER_ABOVE
}

/** A failed widget, or a widget that safe mode keeps off: the group Needs attention, with Reload. */
export function isCardStatus(kind: string): boolean {
  return kind === 'failed' || kind === 'safe-mode'
}

/** True when the operator turned the widget off. In safe mode the status stays `safe-mode`, and `turnedOff` tells it. */
export function widgetOff(widget: { status: { kind: string }, turnedOff?: boolean | undefined }): boolean {
  return widget.turnedOff === true || widget.status.kind === 'turned-off'
}

/** The fields of a row that the eye reads: the status, the Turn off, the shown state, and the minimised state. */
export interface EyeRow {
  status: { kind: string }
  turnedOff?: boolean | undefined
  window?: string | undefined
  windowData?: { minimised?: boolean | undefined } | undefined
}

/**
 * True when the window of the widget is open on screen (`dock.terms`): it is shown and not minimised. A widget that is off
 * and a widget with no window are not open on screen.
 */
export function openOnScreen(widget: EyeRow): boolean {
  return !widgetOff(widget) && widget.window === 'shown' && widget.windowData?.minimised !== true
}

/**
 * The action of the eye of a row (`dock.eye.rules`): `hide` for a window that is open on screen, `show` for a hidden
 * window and for a minimised window, and none for a widget that is off or has no window. In the group Off, Turn
 * on takes the place of the eye. The Show of main also sets `minimised` to false, so it opens a minimised window.
 */
export function eyeAction(widget: EyeRow): 'show' | 'hide' | undefined {
  if (widgetOff(widget) || widget.window === undefined) return undefined
  return openOnScreen(widget) ? 'hide' : 'show'
}

/** The pressed state of the eye, its `aria-pressed` (`dock.eye.rules`): true only while the window is open on screen. */
export function eyePressed(widget: EyeRow): boolean {
  return openOnScreen(widget)
}

/**
 * The label of the eye, and its tooltip (`dock.eye.rules`): the name of its action. "Hide" for a window that is open on
 * screen, "Open" for a minimised window that is shown, and "Show" for a hidden window. A widget that is off, or a widget
 * with no window, gets a label that says it has no window.
 */
export function eyeLabel(widget: EyeRow, name: string): string {
  const action = eyeAction(widget)
  if (action === undefined) return `${name} has no window`
  if (action === 'hide') return `Hide ${name}`
  return widget.window === 'shown' ? `Open ${name}` : `Show ${name}`
}

/** True when `query` is empty, or the title or the slug holds it. The match ignores case and the spaces around it. */
export function matchesQuery(widget: { slug: string, title?: string | undefined }, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (needle === '') return true
  return widget.slug.toLowerCase().includes(needle) || (widget.title ?? '').toLowerCase().includes(needle)
}
