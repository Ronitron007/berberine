/**
 * berberine bring to front (`main_widget.widgets.list`): a click on the row of a window on screen in the Widgets tab of
 * main brings that window to the front with focus. The action `open` of main stores `minimised` false, and then the Host
 * asks Electron main with the message `berberine-window-front`. Electron main shows and focuses the window only while it
 * is visible: a window whose page still loads stays as it is. It writes no window data. A widget window shows with no
 * focus at other times (`main_widget.window_state`). The message and its parser are in
 * berberine-window-front-protocol.ts, which the Host loads with no `electron`.
 * @module berberine-window-front
 */
import { app, BrowserWindow } from 'electron'

/** How long a pick waits for macOS to make berberine the active app. After that, an activation is not of this pick. */
const ACTIVATION_WAIT_MS = 1000

let endWait = (): void => {}

/**
 * Make berberine the active app for a pick of `window` (`switcher.pick`). Call it before the pick shows and focuses
 * `window`. The activation ends in a later turn. When `window` is on another desktop, macOS then gives the keys to a
 * widget on the desktop that it leaves, such as a widget of the layer `top`. Thus `window` takes the focus again when
 * the activation ends (activation_takes_pick_focus).
 * @param window - the window of the picked widget.
 */
export function activateFor(window: Pick<BrowserWindow, 'isDestroyed' | 'isVisible' | 'focus'>): void {
  if (process.platform !== 'darwin') return
  endWait()
  if (!app.isActive()) {
    const active = (): void => {
      endWait()
      if (!window.isDestroyed() && window.isVisible()) window.focus()
    }
    const timer = setTimeout(() => { endWait() }, ACTIVATION_WAIT_MS)
    endWait = () => {
      clearTimeout(timer)
      app.off('did-become-active', active)
    }
    app.on('did-become-active', active)
  }
  app.focus({ steal: true })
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
