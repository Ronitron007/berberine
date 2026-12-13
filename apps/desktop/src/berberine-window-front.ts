/**
 * berberine bring to front (`main_widget.widgets.list`): a click on the row of a window on screen in the Widgets tab of
 * main brings that window to the front with focus. The action `show` of main stores the shown state through the path of
 * Show, and then the Host asks Electron main with the message `berberine-window-front`. Electron main shows and focuses
 * the window only while it is visible: a hidden window and a minimised window, whose chip shows, stay as they are. It
 * writes no window data. A widget window shows with no focus at other times (`main_widget.window_state`).
 * @module berberine-window-front
 */
import { BrowserWindow } from 'electron'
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

/**
 * Bring `window` to the front with focus, when it is visible. `show()` orders the window to the front and makes it key;
 * `focus()` gives its page the keys.
 * @param window - the window of the slug, or undefined for a slug with no window.
 * @returns true when the window came to the front.
 */
export function frontWindow(window: Pick<BrowserWindow, 'isDestroyed' | 'isVisible' | 'show' | 'focus'> | undefined): boolean {
  if (window === undefined || window.isDestroyed() || !window.isVisible()) return false
  window.show()
  window.focus()
  return true
}

/**
 * The widget window that shows `page`, the webContents of its page view (`captureTarget` of berberine-windows.ts). The
 * page is a view over the window, so the window is the one whose content view has it.
 * @param page - the page of the slug, or undefined for a slug with no window.
 */
export function windowOfPage(page: object | undefined): BrowserWindow | undefined {
  if (page === undefined) return undefined
  return BrowserWindow.getAllWindows().find(window => window.contentView.children.some(view => 'webContents' in view && view.webContents === page))
}
