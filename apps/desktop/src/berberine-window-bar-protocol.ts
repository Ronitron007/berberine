/**
 * berberine window bar protocol: the IPC channel between the header of a widget window and Electron main
 * (`window_manager.bar` and `window_manager.header` in `docs/specs/window-manager.md`). The chip of a minimised window
 * uses the same preload and channel. The bar preload and Electron main both import this module, so it imports nothing.
 * @module berberine-window-bar-protocol
 */

/**
 * The channels of the bar. Only the webContents of a header view or of a chip may send on `command`. `chip` carries the
 * text of a chip.
 */
export const WIDGET_BAR_IPC = { command: 'berberine-bar:command', state: 'berberine-bar:state', chip: 'berberine-bar:chip' } as const

/** The layer of a widget window (`window_manager.terms`). */
export type WidgetLayer = 'top' | 'normal'

/**
 * One message of the header to Electron main (`window_manager.header`). `drag-start` and `drag-end` frame one drag on
 * the drag area of the header: Electron main reads the mouse itself while the drag lasts. `more` opens or closes the
 * more menu: the more button sends it, and so do a right click and a Control-click on the header. `dismiss` closes the
 * menu with no choice (Escape, or a press in the header view outside the header and the menu). `layer`, `reset`,
 * `minimise`, and `close` are the items Show on All Desktops, Reset Position, Minimise, and Close of the menu. A click
 * on the all-desktops mark sends `layer`: the mark shows only while the layer is `top`, so the click turns it off. A
 * click on the lock mark sends `unlock`: Electron main sends `locked` false, and only when the window is locked. The
 * header has no command that locks a window: the panel sets the lock. A double click on the drag area sends
 * `header-double-click`: Electron main minimises the window, unless one of the two presses moved it. `window-button` is
 * one click of the window button. Electron main holds the click wait, and the click rule `windowButtonStep` of
 * `berberine-window-bar.ts` makes the clicks a Minimise or a Close.
 */
export type WidgetBarCommand =
  | 'drag-start' | 'drag-end' | 'more' | 'dismiss' | 'layer' | 'reset' | 'minimise' | 'close' | 'window-button'
  | 'header-double-click' | 'unlock'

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

/**
 * The layer and the title of a window. The header shows the title, and an all-desktops mark for the layer `top`. The
 * menu shows a check mark at Show on All Desktops for the layer `top`.
 */
export interface WidgetBarState {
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
  'drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'reset', 'minimise', 'close', 'window-button',
  'header-double-click', 'unlock',
])
const CHIP_COMMANDS: ReadonlySet<unknown> = new Set<WidgetChipCommand>(['chip-press', 'chip-release'])

/**
 * Parse one message of the header at the boundary.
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
 * Parse one state message of Electron main in the header.
 * @param value - the argument of the IPC message.
 * @returns the message, or undefined for any other value.
 */
export function parseBarMessage(value: unknown): WidgetBarMessage | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { layer, title, locked, menu, hover, focused } = value as Partial<Record<keyof WidgetBarMessage, unknown>>
  if ((layer !== 'top' && layer !== 'normal') || typeof title !== 'string' || typeof locked !== 'boolean') return undefined
  if (typeof menu !== 'boolean' || typeof hover !== 'boolean' || typeof focused !== 'boolean') return undefined
  return { layer, title, locked, menu, hover, focused }
}
