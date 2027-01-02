export const WIDGET_BACK_IPC = {
  command: 'berberine-back:command', stage: 'berberine-back:stage', go: 'berberine-back:go',
} as const

export const FLIP_MS = 420

const BACK_PAGE = 'dsh-app://w-main.widget/widget/back.html'
export const FLIP_URL = 'dsh-app://app/widget/flip.html'

export type WidgetSide = 'front' | 'back'

export interface StagePlace {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface FlipStage {
  readonly to: WidgetSide
  readonly ms: number
  readonly front: string
  readonly back: string
  readonly place: StagePlace
  readonly perspective: number
}

export type BackCommand = 'ready' | 'done' | 'drawn'

const COMMANDS: ReadonlySet<unknown> = new Set<BackCommand>(['ready', 'done', 'drawn'])

export function backUrl(slug: string): string {
  return `${BACK_PAGE}?widget=${encodeURIComponent(slug)}`
}

export function isBackPage(href: string): boolean {
  return href.startsWith(`${BACK_PAGE}?widget=`)
}

export function parseBackCommand(value: unknown): BackCommand | undefined {
  return COMMANDS.has(value) ? value as BackCommand : undefined
}
