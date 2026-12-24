import { isWidgetSlug } from './berberine-origin.ts'

export const SCREENSHOT_MESSAGE = 'berberine-screenshot'

export interface ScreenshotRequest {
  readonly callId: number
  readonly slug: string
}

export function parseScreenshotRequest(message: unknown): ScreenshotRequest | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId, slug } = message as Record<string, unknown>
  if (type !== SCREENSHOT_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId) || !isWidgetSlug(slug)) return undefined
  return { callId, slug }
}

export type ScreenshotRefusal = 'no-window' | 'window-loading' | 'capture-failed'

export type ScreenshotAnswer =
  | {
    readonly ok: true
    readonly png: string
    readonly width: number
    readonly height: number
    readonly scaledFrom?: { readonly width: number; readonly height: number }
  }
  | { readonly ok: false; readonly code: ScreenshotRefusal; readonly message: string }
