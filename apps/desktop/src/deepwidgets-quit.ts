/**
 * deepWidgets: the Quit control of the main panel (`main_widget.panel`). The page talks only to the host, so the host
 * asks Electron main over IPC with the message `deepwidgets-quit`. Electron main calls the same quit function as the
 * menu item Quit of the menu bar icon (`DesktopMenuBarOptions.quit`), which is `app.quit()`. The confirmation is the one
 * that `before-quit` already shows.
 * @module deepwidgets-quit
 */

/** The IPC message of a quit request of the host, with `callId`. The answer has the same type and the same id. */
export const QUIT_MESSAGE = 'deepwidgets-quit'

/** The quit request of the host. */
export interface QuitRequest {
  readonly callId: number
}

/** The answer to the host: `ok` true when Electron main started the quit. */
export type QuitAnswer = { readonly ok: true } | { readonly ok: false; readonly message: string }

/** The quit request of the host, parsed at the IPC boundary, or undefined for another message. */
export function parseQuitRequest(message: unknown): QuitRequest | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId } = message as Record<string, unknown>
  if (type !== QUIT_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId)) return undefined
  return { callId }
}

/**
 * Run the quit function of Electron main for a quit request, and give the answer to the host. With no quit function,
 * or when it throws, the answer is a refusal.
 * @param quit - the quit function of the menu item Quit, or undefined in an Electron main with none.
 */
export function runQuit(quit: (() => void) | undefined): QuitAnswer {
  if (quit === undefined) return { ok: false, message: 'Electron main has no quit path' }
  try {
    quit()
    return { ok: true }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
