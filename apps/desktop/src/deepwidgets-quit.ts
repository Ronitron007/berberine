/**
 * deepWidgets: the Quit control of the main panel (`main_widget.panel`). The page talks only to the host, so the host
 * asks Electron main over IPC with the message `deepwidgets-quit`. Electron main calls the same quit function as the
 * menu item "Quit deepWidgets" (`DesktopMenuBarOptions.quit`), which is `app.quit()`. The confirmation is the one
 * `before-quit` already shows.
 * @module deepwidgets-quit
 */

/** The IPC message of a quit request, from the host, with `callId`. The answer uses the same message and the same id. */
export const QUIT_MESSAGE = 'deepwidgets-quit'

/** The request of the host. */
export interface QuitRequest {
  readonly callId: number
}

/** The request of the host, parsed at the IPC boundary, or undefined for another message. */
export function parseQuitRequest(message: unknown): QuitRequest | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId } = message as Record<string, unknown>
  if (type !== QUIT_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId)) return undefined
  return { callId }
}
