/**
 * berberine widget screenshot (`window_manager.tools` in `docs/specs/window-manager.md`): IPC request and answer types
 * between Host and Electron main. Host and packaging scripts load this module under plain Node, so it must not
 * import `electron`. The Electron main capture implementation lives in `berberine-screenshot.ts`.
 * @module berberine-screenshot-protocol
 */
import { isWidgetSlug } from './berberine-origin.ts'

/** The IPC message of the screenshot, from the Host and back, with the same `callId`. Same name as `@berberine/mcp`. */
export const SCREENSHOT_MESSAGE = 'berberine-screenshot'

/** The request of the Host. */
export interface ScreenshotRequest {
  readonly callId: number
  readonly slug: string
}

/**
 * The request of the Host, parsed at the IPC boundary, or undefined for another message.
 * @param message - one IPC message of the Host.
 * @returns the validated screenshot request, or undefined when the message is not a valid request.
 */
export function parseScreenshotRequest(message: unknown): ScreenshotRequest | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId, slug } = message as Record<string, unknown>
  if (type !== SCREENSHOT_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId) || !isWidgetSlug(slug)) return undefined
  return { callId, slug }
}

/**
 * Why Electron main gives no image. `window-loading` is a state that ends soon: the page loads, or its renderer ended
 * and the page has no image until it loads again.
 */
export type ScreenshotRefusal = 'no-window' | 'window-loading' | 'capture-failed'

/**
 * The answer to the Host: the PNG in base64 with its size in pixels, or a refusal. `scaledFrom` is the size of the page
 * in device pixels when the image is scaled down to `SCREENSHOT_MAX_SIDE`.
 */
export type ScreenshotAnswer =
  | {
    readonly ok: true
    readonly png: string
    readonly width: number
    readonly height: number
    readonly scaledFrom?: { readonly width: number; readonly height: number }
  }
  | { readonly ok: false; readonly code: ScreenshotRefusal; readonly message: string }
