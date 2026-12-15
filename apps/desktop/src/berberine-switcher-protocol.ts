/**
 * berberine switcher protocol: the IPC channel between the switcher page and Electron main (`switcher.window` in
 * `docs/specs/switcher.md`). The switcher page talks only to Electron main, over its own channel. Electron main accepts
 * a command only from the main frame of the switcher window. The bar preload, the switcher window, and the tests import
 * this module, so it imports only the parse of a look.
 * @module berberine-switcher-protocol
 */
import { parseDockLook, type DockLook } from './berberine-dock-protocol.ts'

/** The channels of the switcher. Only the webContents of the switcher window may send on `command`. */
export const WIDGET_SWITCHER_IPC = { command: 'berberine-switcher:command', state: 'berberine-switcher:state' } as const

/** The path of the switcher page in the shell build. Electron main loads it from the file route of the origin `app`. */
export const SWITCHER_PAGE_PATH = '/widget/switcher.html'

/** One item of the switcher (`switcher.list`): one widget window that is open on screen or in the dock. */
export interface SwitcherItem {
  readonly slug: string
  readonly title: string
  /** The chip value, or an empty text for none. */
  readonly value: string
  /** Undefined in a frame of an older Host: the item then shows the default glyph. */
  readonly look: DockLook | undefined
  /** True for a widget in the dock: its item shows a mark that says so. */
  readonly docked: boolean
}

/** One state message of Electron main to the switcher page: the items of one open of the switcher, and the selection. */
export interface SwitcherMessage {
  /** The count of opens since the start of Electron main. A command names the open that it belongs to. */
  readonly session: number
  readonly items: readonly SwitcherItem[]
  /** The index of the selection in `items`. */
  readonly selected: number
}

/**
 * One command of the switcher page (`switcher.flow`), for the open `session`. `step` moves the selection: 1 to the next
 * item, -1 to the item before. `pick` picks the selection, or the item of `slug` for a click. `close` closes the switcher
 * with no pick, for Escape.
 */
export type SwitcherCommand =
  | { readonly session: number; readonly step: 1 | -1 }
  | { readonly session: number; readonly pick: true | string }
  | { readonly session: number; readonly close: true }

/** A record of the fields of an object, or undefined for any other value. */
function fields(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

/**
 * Parse one state message of Electron main in the switcher page.
 * @param value - the argument of the IPC message.
 * @returns the message, or undefined for any other value. An item with a bad field drops the whole message.
 */
export function parseSwitcherMessage(value: unknown): SwitcherMessage | undefined {
  const message = fields(value)
  if (message === undefined || !Number.isSafeInteger(message.session) || !Array.isArray(message.items)) return undefined
  const { selected } = message
  if (typeof selected !== 'number' || !Number.isSafeInteger(selected) || selected < 0 || selected >= Math.max(1, message.items.length)) return undefined
  const items: SwitcherItem[] = []
  for (const entry of message.items) {
    const item = fields(entry)
    if (item === undefined || typeof item.slug !== 'string' || typeof item.title !== 'string' || typeof item.value !== 'string' || typeof item.docked !== 'boolean') return undefined
    items.push({ slug: item.slug, title: item.title, value: item.value, look: parseDockLook(item.look), docked: item.docked })
  }
  return { session: message.session as number, items, selected }
}

/**
 * Parse one command of the switcher page at the boundary.
 * @param value - the argument of the IPC message.
 * @returns the command, or undefined for any other value.
 */
export function parseSwitcherCommand(value: unknown): SwitcherCommand | undefined {
  const command = fields(value)
  const session = command?.session
  if (command === undefined || typeof session !== 'number' || !Number.isSafeInteger(session)) return undefined
  if (command.step === 1 || command.step === -1) return { session, step: command.step }
  if (command.pick === true || (typeof command.pick === 'string' && command.pick !== '')) return { session, pick: command.pick }
  if (command.close === true) return { session, close: true }
  return undefined
}
