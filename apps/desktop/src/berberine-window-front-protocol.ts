import { isWidgetSlug } from './berberine-origin.ts'

export const FRONT_MESSAGE = 'berberine-window-front'

export interface FrontRequest {
  readonly callId: number
  readonly slug: string
}

export function parseFrontRequest(message: unknown): FrontRequest | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId, slug } = message as Record<string, unknown>
  if (type !== FRONT_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId) || !isWidgetSlug(slug)) return undefined
  return { callId, slug }
}
