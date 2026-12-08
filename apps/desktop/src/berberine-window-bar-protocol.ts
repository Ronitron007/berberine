/**
 * berberine window bar protocol: the IPC channel between the bar of a widget window and Electron main
 * (`window_manager.bar` and `window_manager.pill` in `docs/specs/window-manager.md`). The chip of a minimised window
 * uses the same preload and channel. The bar preload and Electron main both import this module, so it imports nothing.
 * @module berberine-window-bar-protocol
 */

/**
 * The channels of the bar. Only the webContents of a bar view or of a chip may send on `command`. `chip` carries the
 * text of a chip.
 */
export const WIDGET_BAR_IPC = { command: 'berberine-bar:command', state: 'berberine-bar:state', chip: 'berberine-bar:chip' } as const

/** The layer of a widget window (`window_manager.terms`). */
export type WidgetLayer = 'top' | 'normal'

/**
 * One message of the bar to Electron main. `drag-start` and `drag-end` frame one drag on the grip: Electron main reads
 * the mouse itself while the drag lasts. `more` opens or closes the more menu, and `dismiss` closes it with no choice
 * (Escape, or a press in the bar view outside the pill and the menu). `layer`, `lock`, `minimise`, and `close` are the
 * items Keep on top, Lock position, Minimise, and Close of the menu (`window_manager.pill`). The Minimise button and
 * the Close button of the wide pill send `minimise` and `close` too (`window_manager.pill.buttons`). `hover` tells
 * Electron main that the pointer went into the pill: Electron main runs the hover check at once, and the width of the
 * pill comes from the mouse point of that check, never from the message.
 */
export type WidgetBarCommand = 'drag-start' | 'drag-end' | 'more' | 'dismiss' | 'layer' | 'lock' | 'minimise' | 'close' | 'hover'

/**
 * One message of a chip to Electron main (`window_manager.pill`). `chip-press` and `chip-release` frame one press on the
 * chip: Electron main moves the chip with the mouse while the press lasts. A press with no move is a click.
 */
export type WidgetChipCommand = 'chip-press' | 'chip-release'

/** The text of a chip: the title of the widget, and the value of its state key, or an empty text for none. */
export interface WidgetChipMessage {
  readonly title: string
  readonly value: string
}

/** The layer and the lock of a window: the menu shows a check mark for the layer `top` and for the lock. */
export interface WidgetBarState {
  readonly layer: WidgetLayer
  readonly locked: boolean
}

/**
 * One state message of Electron main to the bar: the state of the window, true while the more menu is open, and true
 * while the pill is wide (`window_manager.pill.buttons`).
 */
export interface WidgetBarMessage extends WidgetBarState {
  readonly menu: boolean
  readonly wide: boolean
}

const COMMANDS: ReadonlySet<unknown> = new Set<WidgetBarCommand>(['drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'lock', 'minimise', 'close', 'hover'])
const CHIP_COMMANDS: ReadonlySet<unknown> = new Set<WidgetChipCommand>(['chip-press', 'chip-release'])

/**
 * Parse one message of the bar at the boundary.
 * @param value - the argument of the IPC message.
 * @returns the command, or undefined for any other value.
 */
export function parseBarCommand(value: unknown): WidgetBarCommand | undefined {
  return COMMANDS.has(value) ? value as WidgetBarCommand : undefined
}

/**
 * Parse one message of a chip at the boundary.
 * @param value - the argument of the IPC message.
 * @returns the command, or undefined for any other value.
 */
export function parseChipCommand(value: unknown): WidgetChipCommand | undefined {
  return CHIP_COMMANDS.has(value) ? value as WidgetChipCommand : undefined
}

/**
 * Parse one text message of Electron main in a chip.
 * @param value - the argument of the IPC message.
 * @returns the message, or undefined for any other value.
 */
export function parseChipMessage(value: unknown): WidgetChipMessage | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { title, value: text } = value as { title?: unknown; value?: unknown }
  return typeof title === 'string' && typeof text === 'string' ? { title, value: text } : undefined
}

/**
 * Parse one state message of Electron main in the bar.
 * @param value - the argument of the IPC message.
 * @returns the message, or undefined for any other value.
 */
export function parseBarMessage(value: unknown): WidgetBarMessage | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { layer, locked, menu, wide } = value as { layer?: unknown; locked?: unknown; menu?: unknown; wide?: unknown }
  if ((layer !== 'top' && layer !== 'normal') || typeof locked !== 'boolean' || typeof menu !== 'boolean' || typeof wide !== 'boolean') return undefined
  return { layer, locked, menu, wide }
}
