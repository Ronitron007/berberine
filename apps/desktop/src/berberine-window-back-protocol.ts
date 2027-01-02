import { isWidgetSlug, widgetHost } from './berberine-origin.ts'

export const WIDGET_BACK_IPC = { command: 'berberine-back:command', turn: 'berberine-back:turn' } as const

export const FLIP_MS = 420

const BACK_PAGE = `dsh-app://${widgetHost('main')}/widget/back.html`

export type WidgetSide = 'front' | 'back'

export interface BackTurn {
  readonly to: WidgetSide
  readonly ms: number
  readonly image: string | undefined
}

export type BackCommand = 'ready' | 'turning' | 'done'

const COMMANDS: ReadonlySet<unknown> = new Set<BackCommand>(['ready', 'turning', 'done'])

export function backUrl(slug: string): string {
  return `${BACK_PAGE}?widget=${encodeURIComponent(slug)}`
}

export function isBackPage(href: string): boolean {
  if (!href.startsWith(`${BACK_PAGE}?`)) return false
  return isWidgetSlug(new URL(href).searchParams.get('widget'))
}

export function parseBackCommand(value: unknown): BackCommand | undefined {
  return COMMANDS.has(value) ? value as BackCommand : undefined
}

export function parseBackTurn(value: unknown): BackTurn | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { to, ms, image } = value as Partial<Record<keyof BackTurn, unknown>>
  if ((to !== 'front' && to !== 'back') || typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return undefined
  if (image !== undefined && (typeof image !== 'string' || !image.startsWith('data:image/png;base64,'))) return undefined
  return { to, ms, image }
}
