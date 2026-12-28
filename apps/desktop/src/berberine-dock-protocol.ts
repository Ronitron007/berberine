export const WIDGET_DOCK_IPC = { command: 'berberine-dock:command', state: 'berberine-dock:state' } as const

export const DOCK_PAGE_PATH = '/widget/dock.html'

export type DockIcon = { readonly lucide: string } | { readonly glyph: string }

export interface DockLook {
  readonly icon: DockIcon
  readonly color: string
  readonly foreground: string
}

export interface DockItem {
  readonly slug: string
  readonly title: string
  readonly value: string
  readonly look: DockLook | undefined
  readonly attentionAt: number | undefined
}

export interface DockMessage {
  readonly items: readonly DockItem[]
  readonly hover: boolean
  readonly shown: boolean
}

export type DockCommand = { readonly open: string } | { readonly menu: string }

const HEX_COLOUR = /^#[0-9A-Fa-f]{6}$/u

function fields(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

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

export function parseDockMessage(value: unknown): DockMessage | undefined {
  const message = fields(value)
  if (message === undefined || !Array.isArray(message.items) || typeof message.hover !== 'boolean' || typeof message.shown !== 'boolean') return undefined
  const items: DockItem[] = []
  for (const entry of message.items) {
    const item = fields(entry)
    if (item === undefined || typeof item.slug !== 'string' || typeof item.title !== 'string' || typeof item.value !== 'string') return undefined
    const attentionAt = typeof item.attentionAt === 'number' && Number.isSafeInteger(item.attentionAt) ? item.attentionAt : undefined
    items.push({ slug: item.slug, title: item.title, value: item.value, look: parseDockLook(item.look), attentionAt })
  }
  return { items, hover: message.hover, shown: message.shown }
}

export function parseDockCommand(value: unknown): DockCommand | undefined {
  const command = fields(value)
  if (typeof command?.open === 'string' && command.open !== '') return { open: command.open }
  if (typeof command?.menu === 'string' && command.menu !== '') return { menu: command.menu }
  return undefined
}
