export const WIDGET_BAR_IPC = { command: 'berberine-bar:command', state: 'berberine-bar:state' } as const

export type WidgetLayer = 'top' | 'normal'

export type WidgetBarCommand =
  | 'drag-start' | 'drag-end' | 'more' | 'dismiss' | 'layer' | 'reset' | 'minimise' | 'header-double-click' | 'unlock'

export interface WidgetBarState {
  readonly watching: boolean
  readonly watcherLabel: string
  readonly watcherTip: string
  readonly layer: WidgetLayer
  readonly title: string
}

export interface WidgetBarMessage extends WidgetBarState {
  readonly locked: boolean
  readonly menu: boolean
  readonly hover: boolean
  readonly focused: boolean
}

const COMMANDS: ReadonlySet<unknown> = new Set<WidgetBarCommand>([
  'drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'reset', 'minimise', 'header-double-click', 'unlock',
])

export function parseBarCommand(value: unknown): WidgetBarCommand | undefined {
  return COMMANDS.has(value) ? value as WidgetBarCommand : undefined
}

export function parseBarMessage(value: unknown): WidgetBarMessage | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { layer, title, locked, menu, hover, focused, watching, watcherLabel, watcherTip } = value as Partial<Record<keyof WidgetBarMessage, unknown>>
  if ((layer !== 'top' && layer !== 'normal') || typeof title !== 'string' || typeof locked !== 'boolean') return undefined
  if (typeof menu !== 'boolean' || typeof hover !== 'boolean' || typeof focused !== 'boolean') return undefined
  if (typeof watching !== 'boolean' || typeof watcherLabel !== 'string' || typeof watcherTip !== 'string') return undefined
  return { layer, title, locked, menu, hover, focused, watching, watcherLabel, watcherTip }
}
