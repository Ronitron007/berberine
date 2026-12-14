/**
 * berberine dock protocol: the IPC channel between the dock page and Electron main (`dock.window` in
 * `docs/specs/dock.md`). The dock page talks only to Electron main, over its own channel. Electron main accepts a
 * command only from the main frame of the dock window, so no widget origin can reach the dock. The bar preload, the
 * dock window, and the parse of the frames import this module, so it imports nothing.
 * @module berberine-dock-protocol
 */

/** The channels of the dock. Only the webContents of the dock window may send on `command`. */
export const WIDGET_DOCK_IPC = { command: 'berberine-dock:command', state: 'berberine-dock:state' } as const

/** The path of the dock page in the shell build. Electron main loads it from the file route of the origin `app`. */
export const DOCK_PAGE_PATH = '/widget/dock.html'

/** The icon of a widget (`dock.look.definition`): a Lucide name or a glyph. */
export type DockIcon = { readonly lucide: string } | { readonly glyph: string }

/** The look of a widget (`dock.look.record`): its icon, its colour, and the colour of the icon on it. */
export interface DockLook {
  readonly icon: DockIcon
  readonly color: string
  readonly foreground: string
}

/** One item of the dock (`dock.window.items`): one minimised widget. */
export interface DockItem {
  readonly slug: string
  readonly title: string
  /** The chip value, or an empty text for none. */
  readonly value: string
  /** Undefined in a frame of an older Host: the item then shows the default glyph. */
  readonly look: DockLook | undefined
  /**
   * The time of the last accepted attention while the item has its dot (`dock.attention`), else undefined. The item
   * shows the dot while it is set, and the dock page jiggles the item one time for a new value.
   */
  readonly attentionAt: number | undefined
}

/** One state message of Electron main to the dock page: the items, the oldest at the top, and the hover state. */
export interface DockMessage {
  readonly items: readonly DockItem[]
  /** True while the mouse is over the dock: the dock is wide, and each item shows its title and its chip value. */
  readonly hover: boolean
}

/**
 * One command of the dock page: a click on the item of `open`, or a right click on the item of `menu`
 * (`dock.window.menu`). The page names only the slug: Electron main makes the menu.
 */
export type DockCommand = { readonly open: string } | { readonly menu: string }

const HEX_COLOUR = /^#[0-9A-Fa-f]{6}$/u

/** A record of the fields of an object, or undefined for any other value. */
function fields(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

/**
 * Parse one look at the boundary: the `look` of the window data of a frame, or of a dock message.
 * @param value - the look, or any other value.
 * @returns the look, or undefined for a value with another shape.
 */
export function parseDockLook(value: unknown): DockLook | undefined {
  const look = fields(value)
  const icon = fields(look?.icon)
  if (look === undefined || icon === undefined) return undefined
  const { color, foreground } = look
  if (typeof color !== 'string' || !HEX_COLOUR.test(color) || typeof foreground !== 'string' || !HEX_COLOUR.test(foreground)) return undefined
  if (typeof icon.lucide === 'string' && icon.lucide !== '') return { icon: { lucide: icon.lucide }, color, foreground }
  if (typeof icon.glyph === 'string' && icon.glyph !== '') return { icon: { glyph: icon.glyph }, color, foreground }
  return undefined
}

/**
 * Parse one state message of Electron main in the dock page.
 * @param value - the argument of the IPC message.
 * @returns the message, or undefined for any other value. An item with a bad field drops the whole message.
 */
export function parseDockMessage(value: unknown): DockMessage | undefined {
  const message = fields(value)
  if (message === undefined || !Array.isArray(message.items) || typeof message.hover !== 'boolean') return undefined
  const items: DockItem[] = []
  for (const entry of message.items) {
    const item = fields(entry)
    if (item === undefined || typeof item.slug !== 'string' || typeof item.title !== 'string' || typeof item.value !== 'string') return undefined
    const attentionAt = typeof item.attentionAt === 'number' && Number.isSafeInteger(item.attentionAt) ? item.attentionAt : undefined
    items.push({ slug: item.slug, title: item.title, value: item.value, look: parseDockLook(item.look), attentionAt })
  }
  return { items, hover: message.hover }
}

/**
 * Parse one command of the dock page at the boundary.
 * @param value - the argument of the IPC message.
 * @returns the command, or undefined for any other value.
 */
export function parseDockCommand(value: unknown): DockCommand | undefined {
  const command = fields(value)
  if (typeof command?.open === 'string' && command.open !== '') return { open: command.open }
  if (typeof command?.menu === 'string' && command.menu !== '') return { menu: command.menu }
  return undefined
}
