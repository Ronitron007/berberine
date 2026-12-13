/**
 * berberine bring to front (`main_widget.widgets.list`): the message of a front request of the Host to Electron main.
 * The Host loads this file, and so do the package scripts under plain Node, so it must not import `electron`. The
 * window side is in berberine-window-front.ts.
 * @module berberine-window-front-protocol
 */
import { isWidgetSlug } from './berberine-origin.ts'

/** The IPC message of a front request of the Host, with `callId` and `slug`. The answer has the same type and id. */
export const FRONT_MESSAGE = 'berberine-window-front'

/** The front request of the Host. */
export interface FrontRequest {
  readonly callId: number
  readonly slug: string
}

/** The front request of the Host, parsed at the IPC boundary, or undefined for another message. */
export function parseFrontRequest(message: unknown): FrontRequest | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId, slug } = message as Record<string, unknown>
  if (type !== FRONT_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId) || !isWidgetSlug(slug)) return undefined
  return { callId, slug }
}
