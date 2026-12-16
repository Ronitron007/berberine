/**
 * berberine: the small window of an update dialog on macOS, where the DSH window stays hidden (`main_widget.provisional`)
 * and has no place for an overlay. A message box with no parent is no way out: Electron calls `-[NSAlert runModal]`, which
 * stops each click in the app until the operator answers it. This window blocks nothing.
 *
 * It is a `panel`, as the switcher: it takes the keys also when macOS refuses to activate the app. It shows over the
 * widget windows, on each Space, and over an app in full screen, on the display of the mouse, where the operator clicked.
 * `DesktopUpdateDialog` owns its content, its one instance, and its close.
 * @module berberine-message-window
 */
import { BrowserWindow, nativeTheme, screen } from 'electron'
import type { DesktopUpdateOverlay } from './update-overlay.ts'

/** The page of the window: the script of `update-dialog.html` on the skin tokens of berberine. */
export const MESSAGE_PAGE = 'dsh-app://shell/berberine-message.html'
/** The width of the window in points. The page gives the height. */
export const MESSAGE_WIDTH = 360

/** A dialog surface that is a window of its own. */
export interface DesktopMessageWindow extends DesktopUpdateOverlay {
  /** Take the height of the page. The first call also shows the window with the focus. */
  fit(height: number): void
}

/**
 * Make the hidden window. It shows at the first `fit`, so the operator never sees an empty window.
 * @param preload - the preload of the update dialog.
 */
export function openMessageWindow(preload: string): DesktopMessageWindow {
  const window = new BrowserWindow({
    width: MESSAGE_WIDTH,
    height: 160,
    type: 'panel',
    show: false,
    frame: false,
    alwaysOnTop: true,
    acceptFirstMouse: true,
    skipTaskbar: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: 'berberine',
    // The fill of the page (`--dsw-alias-bg-base`) until its first paint.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0A0A0B' : '#F4F5F6',
    webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true },
  })
  // Over the widget windows of the layer `top`, and under the menu of the menu bar icon.
  window.setAlwaysOnTop(true, 'modal-panel')
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  let placed = false
  const mouseDisplay = () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  /** Put the window in the upper half of the display of the mouse, as a system alert. */
  const place = (height: number): void => {
    const area = mouseDisplay().workArea
    const tall = Math.min(height, area.height)
    window.setBounds({
      x: Math.round(area.x + (area.width - MESSAGE_WIDTH) / 2), y: Math.round(area.y + (area.height - tall) / 3),
      width: MESSAGE_WIDTH, height: tall,
    })
  }
  const focus = (): void => {
    window.show()
    window.focus()
  }
  return {
    webContents: window.webContents,
    fit(height) {
      if (window.isDestroyed()) return
      const tall = Math.ceil(height)
      if (!placed) {
        placed = true
        place(tall)
        focus()
        return
      }
      const bounds = window.getBounds()
      const area = screen.getDisplayMatching(bounds).workArea
      const fitted = Math.min(tall, area.height)
      window.setBounds({ ...bounds, y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - fitted)), height: fitted })
    },
    focus() {
      // Before the first `fit` the window has no content; that call gives the focus.
      if (window.isDestroyed() || !placed) return
      const bounds = window.getBounds()
      if (screen.getDisplayMatching(bounds).id !== mouseDisplay().id) place(bounds.height)
      focus()
    },
    destroy() { if (!window.isDestroyed()) window.destroy() },
    isDestroyed: () => window.isDestroyed(),
    async loadURL(url) {
      try { await window.loadURL(url) }
      catch (error) {
        console.warn('berberine-message-window: the page did not load', error)
        throw error
      }
    },
  }
}
