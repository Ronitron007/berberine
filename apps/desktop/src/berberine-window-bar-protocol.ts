/**
 * berberine window bar protocol: the IPC channel between the header of a widget window and Electron main
 * (`window_manager.bar` and `window_manager.header` in `docs/specs/window-manager.md`). The dock has its own channel
 * (`berberine-dock-protocol.ts`). The bar preload and Electron main both import this module, so it imports nothing.
 * @module berberine-window-bar-protocol
 */

/** The channels of the bar. Only the webContents of a header view may send on `command`. */
export const WIDGET_BAR_IPC = { command: 'berberine-bar:command', state: 'berberine-bar:state' } as const

/** The layer of a widget window (`window_manager.terms`). */
export type WidgetLayer = 'top' | 'normal'

/**
 * One message of the header to Electron main (`window_manager.header`). `drag-start` and `drag-end` frame one drag on
 * the drag area of the header: Electron main reads the mouse itself while the drag lasts. `more` opens or closes the
 * more menu: the more button sends it, and so do a right click and a Control-click on the header. `dismiss` closes the
 * menu with no choice (Escape, or a press in the header view outside the header and the menu). `layer`, `reset`,
 * and `minimise` are the items Show on All Desktops, Reset Position, and Minimise of the menu. A click of the window
 * button also sends `minimise`. A click on the all-desktops mark sends `layer`: the mark shows only while the layer is
 * `top`, so the click turns it off. A click on the lock mark sends `unlock`: Electron main sends `locked` false, and only
 * when the window is locked. The header has no command that locks a window: the panel sets the lock. A double click on the
 * drag area sends `header-double-click`: Electron main minimises the window, unless one of the two presses moved it.
 */
export type WidgetBarCommand =
  | 'drag-start' | 'drag-end' | 'more' | 'dismiss' | 'layer' | 'reset' | 'minimise' | 'header-double-click' | 'unlock'

/**
 * The layer and the title of a window. The header shows the title, and an all-desktops mark for the layer `top`. The
 * menu shows a check mark at Show on All Desktops for the layer `top`.
 */
export interface WidgetBarState {
  readonly watching: boolean
  readonly watcherLabel: string
  readonly watcherTip: string
  readonly layer: WidgetLayer
  readonly title: string
}

/**
 * One state message of Electron main to the header: the state of the window, true while the window is locked (the
 * header then shows its lock mark), true while the more menu is open, true while the mouse is over the window (the
 * header then shows its controls), and true while the window has the focus (else the controls and the marks are grey).
 */
export interface WidgetBarMessage extends WidgetBarState {
  readonly locked: boolean
  readonly menu: boolean
  readonly hover: boolean
  readonly focused: boolean
}

const COMMANDS: ReadonlySet<unknown> = new Set<WidgetBarCommand>([
  'drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'reset', 'minimise', 'header-double-click', 'unlock',
])

/**
 * Parse one message of the header at the boundary.
 * @param value - the argument of the IPC message.
 * @returns the command, or undefined for any other value.
 */
export function parseBarCommand(value: unknown): WidgetBarCommand | undefined {
  return COMMANDS.has(value) ? value as WidgetBarCommand : undefined
}

/**
 * Parse one state message of Electron main in the header.
 * @param value - the argument of the IPC message.
 * @returns the message, or undefined for any other value.
 */
export function parseBarMessage(value: unknown): WidgetBarMessage | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { layer, title, locked, menu, hover, focused, watching, watcherLabel, watcherTip } = value as Partial<Record<keyof WidgetBarMessage, unknown>>
  if ((layer !== 'top' && layer !== 'normal') || typeof title !== 'string' || typeof locked !== 'boolean') return undefined
  if (typeof menu !== 'boolean' || typeof hover !== 'boolean' || typeof focused !== 'boolean') return undefined
  if (typeof watching !== 'boolean' || typeof watcherLabel !== 'string' || typeof watcherTip !== 'string') return undefined
  return { layer, title, locked, menu, hover, focused, watching, watcherLabel, watcherTip }
}
