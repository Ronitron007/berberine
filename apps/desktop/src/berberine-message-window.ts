import { BrowserWindow, screen } from 'electron'
import { windowFill } from './berberine-skin.ts'
import type { ScreenPoint, ScreenSize } from './berberine-window-place.ts'
import type { DesktopUpdateOverlay } from './update-overlay.ts'

export const MESSAGE_PAGE = 'dsh-app://shell/berberine-message.html'
export const MESSAGE_WIDTH = 360

export interface DesktopMessageWindow extends DesktopUpdateOverlay {
  fit(height: number): void
  aim(options: Pick<MessageWindowOptions, 'beside' | 'quiet'>): void
}

export type MessagePlace = (item: string, size: ScreenSize) => ScreenPoint | undefined

export interface MessageWindowOptions {
  readonly beside?: string | undefined
  readonly quiet?: boolean | undefined
  readonly place?: MessagePlace | undefined
}

export function openMessageWindow(preload: string, options: MessageWindowOptions = {}): DesktopMessageWindow {
  let { beside, quiet } = options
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
    backgroundColor: windowFill(),
    webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true },
  })
  window.setAlwaysOnTop(true, 'modal-panel')
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  let placed = false
  const mouseDisplay = () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const place = (height: number): void => {
    const item = beside === undefined ? undefined : options.place?.(beside, { width: MESSAGE_WIDTH, height })
    if (item !== undefined) {
      window.setBounds({ ...item, width: MESSAGE_WIDTH, height })
      return
    }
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
    aim(next) {
      quiet = next.quiet
      if (next.beside === beside) return
      beside = next.beside
      placed = false
    },
    fit(height) {
      if (window.isDestroyed()) return
      const tall = Math.ceil(height)
      if (!placed) {
        placed = true
        place(tall)
        if (quiet === true) window.showInactive()
        else focus()
        return
      }
      const bounds = window.getBounds()
      const area = screen.getDisplayMatching(bounds).workArea
      const fitted = Math.min(tall, area.height)
      window.setBounds({ ...bounds, y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - fitted)), height: fitted })
    },
    focus() {
      if (window.isDestroyed() || !placed) return
      const bounds = window.getBounds()
      if (beside === undefined && screen.getDisplayMatching(bounds).id !== mouseDisplay().id) place(bounds.height)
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
