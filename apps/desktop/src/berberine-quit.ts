export const QUIT_MESSAGE = 'berberine-quit'

export interface QuitRequest {
  readonly callId: number
}

export type QuitAnswer = { readonly ok: true } | { readonly ok: false; readonly message: string }

export function parseQuitRequest(message: unknown): QuitRequest | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId } = message as Record<string, unknown>
  if (type !== QUIT_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId)) return undefined
  return { callId }
}

export function runQuit(quit: (() => void) | undefined): QuitAnswer {
  if (quit === undefined) return { ok: false, message: 'Electron main has no quit path' }
  try {
    quit()
    return { ok: true }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
