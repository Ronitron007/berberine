import { app, BrowserWindow } from 'electron'

const ACTIVATION_WAIT_MS = 1000

let endWait = (): void => {}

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

export function frontWindow(window: Pick<BrowserWindow, 'isDestroyed' | 'isVisible' | 'show' | 'focus'> | undefined): boolean {
  if (window === undefined || window.isDestroyed() || !window.isVisible()) return false
  window.show()
  window.focus()
  return true
}

export function windowOfPage(page: object | undefined): BrowserWindow | undefined {
  if (page === undefined) return undefined
  return BrowserWindow.getAllWindows().find(window => window.contentView.children.some(view => 'webContents' in view && view.webContents === page))
}
