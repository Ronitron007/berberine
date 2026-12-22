/**
 * berberine dock: one window of Electron main with one item for each minimised widget (`dock.window` in
 * `docs/specs/dock.md`). The dock replaces the chip of `window_manager.pill`. It sits at the right edge of the work area
 * of the primary display, in the middle of its height (`berberine-dock-place.ts`). Electron main makes it when the first
 * widget is minimised, and hides it when no widget is minimised. The dock stays above each app window, on each Space,
 * also over an app in full screen, and a first click on it works also when another app is in front, as the chip did.
 * The operator can not move it. Electron main reads the mouse itself (`screen.getCursorScreenPoint()`, or the hover
 * hook of the smoke check), so the page never says where the mouse is: on hover, the dock grows to the left, and its
 * page shows the title and the chip value of each item. The page is a page of the shell build, loaded from its file.
 * It has the bar preload, which gives it the dock channel only. Electron main accepts a command only from the main
 * frame of the dock window, so no widget origin can reach the dock. A click on an item opens its window. A right click
 * on an item shows a native menu with Open, Settings…, and Close (`dock.window.menu`). An item whose
 * widget asked for attention carries `attentionAt` (`dock.attention`): the page shows the dot and jiggles the item one
 * time for a new value. Electron main counts nothing: the runtime applies the limit.
 * @module berberine-dock
 */
import { fileURLToPath } from 'node:url'
import { BrowserWindow, ipcMain, Menu, screen, type IpcMainEvent } from 'electron'
import { DOCK_PAGE_PATH, parseDockCommand, WIDGET_DOCK_IPC, type DockItem, type DockMessage } from './berberine-dock-protocol.ts'
import { dockLayout, dockOrder } from './berberine-dock-place.ts'
import type { ScreenPoint, ScreenRect } from './berberine-window-place.ts'

/** The hover check reads the mouse 10 times each second while the dock shows, as the hover check of the header. */
const DOCK_POLL_MS = 100
/** The URL of the dock page: the file of the shell build on the origin `app`. */
export const DOCK_URL = `dsh-app://app${DOCK_PAGE_PATH}`

/** The bar preload, next to the main bundle. The path comes at the first use, so a test can load this module. */
const barPreload = (): string => fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))

/** One item for the dock, with the time of its Minimise for the order. */
export interface WidgetDockEntry extends DockItem {
  readonly minimisedAt: number | undefined
}

/** What the dock asks of the owner of the window data. */
export interface WidgetDockOwner {
  /** The operator clicked the item of `slug`: the window opens again at its last size and place. */
  open(slug: string): void
  /**
   * Settings… in the menu of the item of `slug`: the panel opens on the detail of the widget (`dock.window.menu`).
   * Undefined with no panel: the menu then has no Settings… item.
   */
  settings?: ((slug: string) => void) | undefined
  /** Close in the menu of the item of `slug`: the widget turns off, as with Turn off of the panel (`dock.window.menu`). */
  turnOff(slug: string): void
}

/** True when the point is in the rectangle. */
function inRect(rect: ScreenRect, point: ScreenPoint): boolean {
  return point.x >= rect.x && point.x < rect.x + rect.width && point.y >= rect.y && point.y < rect.y + rect.height
}

/** The dock window, its items, and its hover check. */
export class WidgetDock {
  private window: BrowserWindow | undefined
  private items: readonly DockItem[] = []
  private hover = false
  private loaded = false
  private poll: ReturnType<typeof setInterval> | undefined
  private listening = false
  /** The menu of an item while it shows: the dock stays wide under it. */
  private popup: Menu | undefined

  /**
   * @param owner - the owner of the window data.
   * @param cursor - where the mouse is, in screen points: the hover hook of the bars.
   * @param preload - the bar preload.
   */
  constructor(
    private readonly owner: WidgetDockOwner,
    private readonly cursor: () => ScreenPoint,
    private readonly preload: string = barPreload(),
  ) {}

  /**
   * Show the items of the minimised widgets, the oldest Minimise at the top. With no item, the dock hides.
   * @param entries - one entry for each minimised widget, in any order.
   */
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

  /** Close the dock and stop its hover check, on app quit. */
  stop(): void {
    clearInterval(this.poll)
    this.poll = undefined
    if (this.window !== undefined && !this.window.isDestroyed()) this.window.destroy()
    this.window = undefined
  }

  /** The dock window, made at the first use. */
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
    // After a change of the displays, the dock goes to its place again (`dock.window.place`).
    screen.on('display-added', () => { this.place() })
    screen.on('display-removed', () => { this.place() })
    screen.on('display-metrics-changed', () => { this.place() })
  }

  /** Accept a command only from the main frame of the dock window, and only for a slug of an item. */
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

  /**
   * The menu of the item of `slug` at the mouse point (`dock.window.menu`). macOS closes it on a choice, a click outside,
   * and Escape. Settings… leaves the window minimised and the item in the dock. Close asks for no confirmation, because
   * Turn on of the panel undoes it. The item goes when the Host says that the widget is off.
   */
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

  /** Put the dock at its place for the count of items and the hover state. */
  private place(): void {
    const window = this.window
    if (window === undefined || window.isDestroyed() || this.items.length === 0) return
    window.setBounds(dockLayout(screen.getPrimaryDisplay().workArea, this.items.length, this.hover).bounds)
  }

  /** The hover check: the dock is wide while the mouse is over it. */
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
