import { fileURLToPath } from 'node:url'
import { BrowserWindow, ipcMain, Menu, screen, type IpcMainEvent } from 'electron'
import { DOCK_PAGE_PATH, parseDockCommand, WIDGET_DOCK_IPC, type DockItem, type DockMessage } from './berberine-dock-protocol.ts'
import { besideDock, dockLayout, dockOrder, dockPointer } from './berberine-dock-place.ts'
import { clearReveal, DOCK_HIDDEN, newsPeek, peekReveal, revealView, stepReveal, type DockReveal, type DockTimes } from './berberine-dock-reveal.ts'
import type { ScreenPoint, ScreenRect, ScreenSize } from './berberine-window-place.ts'

const DOCK_POLL_MS = 100
export const DOCK_URL = `dsh-app://app${DOCK_PAGE_PATH}`

const barPreload = (): string => fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))

export interface WidgetDockEntry extends DockItem {
  readonly minimisedAt: number | undefined
}

export interface DockNativeItem extends WidgetDockEntry {
  open(): void
}

export interface WidgetDockOwner {
  open(slug: string): void
  settings?: ((slug: string) => void) | undefined
  turnOff(slug: string): void
}

export class WidgetDock {
  private window: BrowserWindow | undefined
  private items: readonly DockItem[] = []
  private entries: readonly WidgetDockEntry[] = []
  private widgets: readonly WidgetDockEntry[] = []
  private natives: readonly DockNativeItem[] = []
  private readonly known = new Map<string, DockTimes>()
  private reveal: DockReveal = DOCK_HIDDEN
  private hides = false
  private loaded = false
  private poll: ReturnType<typeof setInterval> | undefined
  private listening = false
  private popup: Menu | undefined

  constructor(
    private readonly owner: WidgetDockOwner,
    private readonly cursor: () => ScreenPoint,
    private readonly preload: string = barPreload(),
  ) {}

  setHides(hides: boolean): void {
    this.hides = hides
    this.tick()
  }

  setItems(entries: readonly WidgetDockEntry[]): void {
    this.widgets = entries
    this.sync()
  }

  setNative(items: readonly DockNativeItem[]): void {
    this.natives = items
    this.sync()
  }

  beside(slug: string, size: ScreenSize): ScreenPoint | undefined {
    const index = this.items.findIndex(item => item.slug === slug)
    return index === -1 ? undefined : besideDock(screen.getPrimaryDisplay().workArea, this.items.length, index, size)
  }

  private sync(): void {
    const entries = [...this.widgets, ...this.natives]
    const docked = new Set(this.items.map(item => item.slug))
    const items = dockOrder(entries).map(({ slug, title, value, look, attentionAt }) => ({ slug, title, value, look, attentionAt }))
    const changed = JSON.stringify(items) !== JSON.stringify(this.items)
    this.entries = entries
    this.items = items
    this.announce(docked)
    if (!changed) return
    if (items.length === 0) {
      this.reveal = clearReveal(this.reveal, Date.now())
      this.endPoll()
    } else {
      this.open()
      this.poll ??= setInterval(() => { this.tick() }, DOCK_POLL_MS)
      this.reveal = this.next()
    }
    this.render()
  }

  private endPoll(): void {
    if (this.items.length > 0 || revealView(this.reveal).inView) return
    clearInterval(this.poll)
    this.poll = undefined
  }

  stop(): void {
    clearInterval(this.poll)
    this.poll = undefined
    this.reveal = DOCK_HIDDEN
    if (this.window !== undefined && !this.window.isDestroyed()) this.window.destroy()
    this.window = undefined
  }

  private open(): BrowserWindow {
    if (this.window !== undefined && !this.window.isDestroyed()) return this.window
    this.listen()
    const window = new BrowserWindow({
      ...this.bounds(),
      frame: false,
      transparent: true,
      roundedCorners: false,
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
    this.reveal = DOCK_HIDDEN
    window.setAlwaysOnTop(true, 'status')
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    window.once('closed', () => { if (this.window === window) this.window = undefined })
    const contents = window.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('did-finish-load', () => {
      if (this.window !== window) return
      this.loaded = true
      this.announce(new Set())
      this.reveal = this.next()
      this.render()
    })
    contents.on('render-process-gone', (_event, details) => {
      console.warn(`berberine-dock: the renderer of the dock ended (${details.reason}); the dock loads again`)
      this.loaded = false
      this.reveal = DOCK_HIDDEN
      this.endPoll()
      if (window.isDestroyed()) return
      window.hide()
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
    const native = this.natives.find(item => item.slug === slug)
    if (native !== undefined) {
      if ('open' in command) native.open()
      else this.popMenu(window, [{ label: 'Open', click: () => { native.open() } }])
      return
    }
    if ('open' in command) this.owner.open(slug)
    else this.showMenu(window, slug)
  }

  private showMenu(window: BrowserWindow, slug: string): void {
    const { settings } = this.owner
    this.popMenu(window, [
      { label: 'Open', click: () => { this.owner.open(slug) } },
      ...settings === undefined ? [] : [{ label: 'Settings…', click: () => { settings(slug) } }],
      { type: 'separator' },
      { label: 'Close', click: () => { this.owner.turnOff(slug) } },
    ])
  }

  private popMenu(window: BrowserWindow, items: Electron.MenuItemConstructorOptions[]): void {
    const menu = Menu.buildFromTemplate(items)
    this.popup = menu
    menu.popup({ window, callback: () => { if (this.popup === menu) this.popup = undefined } })
  }

  private announce(docked: ReadonlySet<string>): void {
    if (!this.loaded) return
    const now = Date.now()
    const peek = newsPeek(this.entries, docked, this.known, now)
    if (this.hides) this.reveal = peekReveal(this.reveal, now, peek)
  }

  private next(): DockReveal {
    if (!this.loaded) return this.reveal
    const empty = this.items.length === 0
    const pointer = empty ? 'away' : dockPointer(this.bounds(), this.cursor())
    return stepReveal(this.reveal, { now: Date.now(), pointer, menu: !empty && this.popup !== undefined, hides: this.hides || empty })
  }

  private tick(): void {
    const next = this.next()
    if (next === this.reveal) return
    this.reveal = next
    this.render()
    this.endPoll()
  }

  private render(): void {
    const window = this.window
    if (window === undefined || window.isDestroyed()) return
    const { inView } = revealView(this.reveal)
    if (!inView && window.isVisible()) window.hide()
    this.place()
    this.send()
    if (inView && !window.isVisible()) window.showInactive()
  }

  private bounds(): ScreenRect {
    return dockLayout(screen.getPrimaryDisplay().workArea, this.items.length, revealView(this.reveal).wide).bounds
  }

  private place(): void {
    if (this.window === undefined || this.window.isDestroyed() || this.items.length === 0) return
    this.window.setBounds(this.bounds())
  }

  private send(): void {
    const contents = this.window?.webContents
    const { shown, wide } = revealView(this.reveal)
    const message: DockMessage = { items: this.items, hover: wide, shown }
    if (contents !== undefined && !contents.isDestroyed() && this.loaded) contents.send(WIDGET_DOCK_IPC.state, message)
  }
}
