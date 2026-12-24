import type { InputEvent } from 'electron'

export const WINDOW_USE_MESSAGE = 'berberine-window-use'

export interface WindowUseMessage {
  readonly type: typeof WINDOW_USE_MESSAGE
  readonly slug: string
  readonly did: 'shown' | 'used'
}

export interface InputSource {
  on(event: 'input-event', listener: (event: unknown, input: InputEvent) => void): unknown
}

export type ReportWindowUse = (message: WindowUseMessage) => void

const MINUTE_MS = 60 * 1000
const POINTER_INPUTS: ReadonlySet<string> = new Set(['mouseDown', 'mouseWheel', 'gestureScrollBegin', 'touchStart'])
const KEY_INPUTS: ReadonlySet<string> = new Set(['keyDown', 'rawKeyDown'])
const APP_KEYS: ReadonlySet<string> = new Set(['meta', 'command', 'cmd', 'control', 'ctrl', 'alt'])

const isUse = ({ type, modifiers = [] }: InputEvent): boolean =>
  POINTER_INPUTS.has(type) || (KEY_INPUTS.has(type) && !modifiers.some((key) => APP_KEYS.has(key.toLowerCase())))

export function reportPageUse(page: InputSource, slug: string, report: ReportWindowUse): void {
  let reportedMinute: number | undefined
  page.on('input-event', (_event, input) => {
    const minute = Math.floor(Date.now() / MINUTE_MS)
    if (minute === reportedMinute || !isUse(input)) return
    reportedMinute = minute
    report({ type: WINDOW_USE_MESSAGE, slug, did: 'used' })
  })
}
