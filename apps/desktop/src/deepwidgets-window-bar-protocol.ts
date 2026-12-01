/**
 * deepWidgets window bar protocol: the IPC channel between the bar of a widget window and Electron main
 * (`window_manager.bar` and `window_manager.pill` in `docs/specs/window-manager.md`). The bar preload and Electron main
 * both import this module, so it imports nothing.
 * @module deepwidgets-window-bar-protocol
 */

/** The channels of the bar. Only the webContents of a bar view may send on `command`. */
export const WIDGET_BAR_IPC = { command: 'deepwidgets-bar:command', state: 'deepwidgets-bar:state' } as const

/** The layer of a widget window (`window_manager.terms`). */
export type WidgetLayer = 'top' | 'normal'

/**
 * One message of the bar to Electron main. `drag-start` and `drag-end` frame one drag on the grip: Electron main reads
 * the mouse itself while the drag lasts. `more` opens or closes the more menu, and `dismiss` closes it with no choice
 * (Escape, or a press in the bar view outside the pill and the menu). `layer`, `lock`, and `close` are the items Keep on
 * top, Lock position, and Close of the menu (`window_manager.pill`).
 */
export type WidgetBarCommand = 'drag-start' | 'drag-end' | 'more' | 'dismiss' | 'layer' | 'lock' | 'close'

/** The layer and the lock of a window: the menu shows a check mark for the layer `top` and for the lock. */
export interface WidgetBarState {
  readonly layer: WidgetLayer
  readonly locked: boolean
}

/** One state message of Electron main to the bar: the state of the window, and true while the more menu is open. */
export interface WidgetBarMessage extends WidgetBarState {
  readonly menu: boolean
}

const COMMANDS: ReadonlySet<unknown> = new Set<WidgetBarCommand>(['drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'lock', 'close'])

/**
 * Parse one message of the bar at the boundary.
 * @param value - the argument of the IPC message.
 * @returns the command, or undefined for any other value.
 */
export function parseBarCommand(value: unknown): WidgetBarCommand | undefined {
  return COMMANDS.has(value) ? value as WidgetBarCommand : undefined
}

/**
 * Parse one state message of Electron main in the bar.
 * @param value - the argument of the IPC message.
 * @returns the message, or undefined for any other value.
 */
export function parseBarMessage(value: unknown): WidgetBarMessage | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { layer, locked, menu } = value as { layer?: unknown; locked?: unknown; menu?: unknown }
  if ((layer !== 'top' && layer !== 'normal') || typeof locked !== 'boolean' || typeof menu !== 'boolean') return undefined
  return { layer, locked, menu }
}
