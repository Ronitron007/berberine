import { parseDockLook, type DockLook } from './berberine-dock-protocol.ts'

export const WIDGET_SWITCHER_IPC = { command: 'berberine-switcher:command', state: 'berberine-switcher:state' } as const

export const SWITCHER_PAGE_PATH = '/widget/switcher.html'

export interface SwitcherItem {
  readonly slug: string
  readonly title: string
  readonly value: string
  readonly look: DockLook | undefined
  readonly docked: boolean
}

export interface SwitcherMessage {
  readonly session: number
  readonly items: readonly SwitcherItem[]
  readonly selected: number
}

export type SwitcherCommand =
  | { readonly session: number; readonly step: 1 | -1 }
  | { readonly session: number; readonly pick: true | string }
  | { readonly session: number; readonly close: true }

function fields(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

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

export function parseSwitcherCommand(value: unknown): SwitcherCommand | undefined {
  const command = fields(value)
  const session = command?.session
  if (command === undefined || typeof session !== 'number' || !Number.isSafeInteger(session)) return undefined
  if (command.step === 1 || command.step === -1) return { session, step: command.step }
  if (command.pick === true || (typeof command.pick === 'string' && command.pick !== '')) return { session, pick: command.pick }
  if (command.close === true) return { session, close: true }
  return undefined
}
