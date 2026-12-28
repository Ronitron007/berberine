export const FILTER_ABOVE = 10

export function showsFilter(count: number): boolean {
  return count > FILTER_ABOVE
}

export function isCardStatus(kind: string): boolean {
  return kind === 'failed' || kind === 'safe-mode'
}

export function dataHeld(widget: { status: { kind: string, dataHeld?: true | undefined } }): boolean {
  return widget.status.dataHeld === true
}

export function widgetOff(widget: { status: { kind: string }, turnedOff?: boolean | undefined }): boolean {
  return widget.turnedOff === true || widget.status.kind === 'turned-off'
}

export interface EyeRow {
  status: { kind: string }
  turnedOff?: boolean | undefined
  windowData?: { minimised?: boolean | undefined } | undefined
}

export function openOnScreen(widget: EyeRow): boolean {
  return !widgetOff(widget) && widget.windowData !== undefined && widget.windowData.minimised !== true
}

export function eyeAction(widget: EyeRow): 'open' | 'minimise' | undefined {
  if (widgetOff(widget) || widget.windowData === undefined) return undefined
  return openOnScreen(widget) ? 'minimise' : 'open'
}

export function eyePressed(widget: EyeRow): boolean {
  return openOnScreen(widget)
}

export function eyeLabel(widget: EyeRow, name: string): string {
  const action = eyeAction(widget)
  if (action === undefined) return `${name} has no window`
  return action === 'minimise' ? `Minimise ${name}` : `Open ${name}`
}

export function matchesQuery(widget: { slug: string, title?: string | undefined }, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (needle === '') return true
  return widget.slug.toLowerCase().includes(needle) || (widget.title ?? '').toLowerCase().includes(needle)
}
