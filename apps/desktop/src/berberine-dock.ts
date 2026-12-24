import { fileURLToPath } from 'node:url'
import { BrowserWindow, ipcMain, Menu, screen, type IpcMainEvent } from 'electron'
import { DOCK_PAGE_PATH, parseDockCommand, WIDGET_DOCK_IPC, type DockItem, type DockMessage } from './berberine-dock-protocol.ts'
import { dockLayout, dockOrder } from './berberine-dock-place.ts'
import type { ScreenPoint, ScreenRect } from './berberine-window-place.ts'

const DOCK_POLL_MS = 100
export const DOCK_URL = `dsh-app://app${DOCK_PAGE_PATH}`

const barPreload = (): string => fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))

export interface WidgetDockEntry extends DockItem {
  readonly minimisedAt: number | undefined
}

export interface WidgetDockOwner {
  open(slug: string): void
  settings?: ((slug: string) => void) | undefined
  turnOff(slug: string): void
}

function inRect(rect: ScreenRect, point: ScreenPoint): boolean {
  return point.x >= rect.x && point.x < rect.x + rect.width && point.y >= rect.y && point.y < rect.y + rect.height
}

export class WidgetDock {
  private window: BrowserWindow | undefined
  private items: readonly DockItem[] = []
  private hover = false
  private loaded = false
  private poll: ReturnType<typeof setInterval> | undefined
  private listening = false
  private popup: Menu | undefined

  constructor(
    private readonly owner: WidgetDockOwner,
    private readonly cursor: () => ScreenPoint,
    private readonly preload: string = barPreload(),
  ) {}

  setItems(entries: readonly WidgetDockEntry[]): void {
    const items = dockOrder(entries).map(({ slug, title, value, look, attentionAt }) => ({ slug, title, value, look, attentionAt }))
    if (JSON.stringify(items) === JSON.stringify(this.items)) return
    this.items = items
    if (items.length === 0) {
      this.setHover(false)
      clearInterval(this.poll)
      this.poll = undefined
      if (this.window !== undefined && !this.window.isDestroyed()) this.window.hide()
      return
    }
    const window = this.open()
    this.place()
    this.send()
    if (this.loaded && !window.isVisible()) window.showInactive()
    this.poll ??= setInterval(() => { this.tick() }, DOCK_POLL_MS)
  }

  stop(): void {
    clearInterval(this.poll)
    this.poll = undefined
    if (this.window !== undefined && !this.window.isDestroyed()) this.window.destroy()
    this.window = undefined
  }

  private open(): BrowserWindow {
    if (this.window !== undefined && !this.window.isDestroyed()) return this.window
    this.listen()
    const { bounds } = dockLayout(screen.getPrimaryDisplay().workArea, this.items.length, false)
    const window = new BrowserWindow({
      ...bounds,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      acceptFirstMouse: true,
      alwaysOnTop: true,
      show: false,
      title: 'berberine dock',
      webPreferences: { preload: this.preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true },
    })
    this.window = window
    this.loaded = false
    window.setAlwaysOnTop(true)
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    window.once('closed', () => { if (this.window === window) this.window = undefined })
    const contents = window.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('did-finish-load', () => {
      if (this.window !== window) return
      this.loaded = true
      this.send()
      if (this.items.length > 0 && !window.isVisible()) window.showInactive()
    })
    contents.on('render-process-gone', (_event, details) => {
      console.warn(`berberine-dock: the renderer of the dock ended (${details.reason}); the dock loads again`)
      this.loaded = false
      if (window.isDestroyed()) return
      void contents.loadURL(DOCK_URL).catch(() => undefined) // ignore-error: the dock stays blank until the next start
    })
    void contents.loadURL(DOCK_URL).catch((error: unknown) => { console.warn('berberine-dock: the dock page did not load', error) })
    return window
  }

  private listen(): void {
    if (this.listening) return
    this.listening = true
    ipcMain.on(WIDGET_DOCK_IPC.command, this.receive)
    screen.on('display-added', () => { this.place() })
    screen.on('display-removed', () => { this.place() })
    screen.on('display-metrics-changed', () => { this.place() })
  }

  private readonly receive = (event: IpcMainEvent, value: unknown): void => {
    const window = this.window
    const own = window !== undefined && !window.isDestroyed() && event.sender === window.webContents
    if (!own || event.senderFrame !== event.sender.mainFrame) {
      console.warn('berberine-dock: dropped a dock message from a sender that is not the dock')
      return
    }
    const command = parseDockCommand(value)
    const slug = command === undefined ? undefined : 'open' in command ? command.open : command.menu
    if (command === undefined || slug === undefined || !this.items.some(item => item.slug === slug)) {
      console.warn('berberine-dock: dropped an unknown dock message')
      return
    }
    if ('open' in command) this.owner.open(slug)
    else this.showMenu(window, slug)
  }

  private showMenu(window: BrowserWindow, slug: string): void {
    const { settings } = this.owner
    const menu = Menu.buildFromTemplate([
      { label: 'Open', click: () => { this.owner.open(slug) } },
      ...settings === undefined ? [] : [{ label: 'Settings…', click: () => { settings(slug) } }],
      { type: 'separator' },
      { label: 'Close', click: () => { this.owner.turnOff(slug) } },
    ])
    this.popup = menu
    menu.popup({ window, callback: () => { if (this.popup === menu) this.popup = undefined } })
  }

  private place(): void {
    const window = this.window
    if (window === undefined || window.isDestroyed() || this.items.length === 0) return
    window.setBounds(dockLayout(screen.getPrimaryDisplay().workArea, this.items.length, this.hover).bounds)
  }

  private tick(): void {
    const window = this.window
    if (window === undefined || window.isDestroyed() || !window.isVisible()) return
    this.setHover(this.popup !== undefined || inRect(window.getBounds(), this.cursor()))
  }

  private setHover(hover: boolean): void {
    if (this.hover === hover) return
    this.hover = hover
    this.place()
    this.send()
  }

  private send(): void {
    const contents = this.window?.webContents
    const message: DockMessage = { items: this.items, hover: this.hover }
    if (contents !== undefined && !contents.isDestroyed() && this.loaded) contents.send(WIDGET_DOCK_IPC.state, message)
  }
}
