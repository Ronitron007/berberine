import { BrowserWindow, Menu, nativeImage, Tray, type App } from 'electron'
import { Menubar } from 'electron-menubar'
import { widgetHost } from './berberine-origin.ts'
import { DETAIL_DEADLINE_MS, showPanelDetail } from './berberine-panel-detail.ts'
import { SETUP_URL } from './berberine-setup-window.ts'
import { followSkinFill } from './berberine-skin.ts'

export const PANEL_URL = `dsh-app://${widgetHost('main')}/widget/main.html?slug=main`
const PANEL_WIDTH = 420
const PANEL_HEIGHT = 600
export const START_DEADLINE_MS = 30_000
export const PANEL_CRASH_WINDOW_MS = 60_000
export const PANEL_FIRST_TAB_EVENT = 'berberine-panel-first-tab'

export interface DesktopMenuBarOptions {
  readonly about: () => void
  readonly checkForUpdates?: () => void
  readonly iconPath: string
  readonly quit: () => void
  readonly failed: (error: Error, source: 'main' | 'renderer') => void
  readonly attention: () => void
  readonly setupGuide: () => void
  readonly panelLoaded?: () => void
}

export class DesktopMenuBar {
  readonly tray: Tray
  contextMenu: Menu
  private readonly menubar: Menubar
  private readonly options: DesktopMenuBarOptions
  private updateMenuLabel = 'Check for Updates…'
  private readonly startDeadline: ReturnType<typeof setTimeout>
  private closingByClick = false
  private focusedBefore: BrowserWindow | undefined
  private crashes: number[] = []
  private disposed = false
  private detailRequests = 0

  constructor(app: App, options: DesktopMenuBarOptions) {
    const image = nativeImage.createFromPath(options.iconPath)
    if (image.isEmpty()) throw new Error(`berberine-menu-bar: no icon at ${options.iconPath}`)
    image.setTemplateImage(true)
    this.options = options
    this.tray = new Tray(image)
    this.tray.on('click', () => { this.closingByClick = this.panel?.isVisible() === true })
    this.contextMenu = this.buildContextMenu()
    this.menubar = new Menubar(app, {
      tray: this.tray,
      icon: image,
      index: PANEL_URL,
      tooltip: 'berberine',
      contextMenu: this.contextMenu,
      preloadWindow: true,
      showDockIcon: true,
      activateWithApp: false,
      browserWindow: {
        width: PANEL_WIDTH,
        height: PANEL_HEIGHT,
        resizable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        hiddenInMissionControl: true,
        title: 'berberine',
        paintWhenInitiallyHidden: false,
        webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
      },
    })
    this.startDeadline = setTimeout(() => {
      options.failed(new Error(`berberine-menu-bar: the menu bar did not start in ${String(START_DEADLINE_MS / 1000)} s; the icon has no panel, or no click and no menu`), 'main')
    }, START_DEADLINE_MS)
    this.menubar.once('before-load', () => {
      clearTimeout(this.startDeadline)
      const panel = this.menubar.window
      const loaded = options.panelLoaded
      if (panel !== undefined && loaded !== undefined) panel.webContents.once('did-finish-load', () => { loaded() })
    })
    this.menubar.on('show', () => {
      const focused = BrowserWindow.getFocusedWindow() ?? undefined
      this.focusedBefore = focused === this.panel ? this.focusedBefore : focused
    })
    this.menubar.on('after-show', () => {
      this.raise()
      options.attention()
    })
    this.menubar.on('after-hide', () => {
      if (this.closingByClick) this.giveFocusBack(app)
      this.closingByClick = false
      this.focusedBefore = undefined
    })
    this.menubar.on('before-load', () => {
      const panel = this.menubar.window
      if (panel === undefined) return
      followSkinFill(panel, panel)
      panel.webContents.on('devtools-opened', () => { this.raise() })
      panel.webContents.on('devtools-closed', () => { this.raise() })
      panel.webContents.setWindowOpenHandler((details) => {
        if (details.url === SETUP_URL) options.setupGuide()
        return { action: 'deny' }
      })
      panel.webContents.on('will-navigate', (event) => { event.preventDefault() })
      panel.on('focus', () => { options.attention() })
      panel.webContents.on('render-process-gone', (_event, details) => {
        if (details.reason === 'clean-exit' || panel.isDestroyed()) return
        const now = Date.now()
        this.crashes = [...this.crashes.filter(at => now - at < PANEL_CRASH_WINDOW_MS), now]
        if (this.crashes.length >= 2) {
          options.failed(new Error(`berberine-menu-bar: the renderer of the panel ended two times in ${String(PANEL_CRASH_WINDOW_MS / 1000)} s (${details.reason})`), 'renderer')
          return
        }
        console.warn(`berberine-menu-bar: the renderer of the panel ended (${details.reason}); the panel loads its page again`)
        void panel.webContents.loadURL(PANEL_URL).catch((error: unknown) => { console.warn('berberine-menu-bar: the panel did not load its page again', error) })
      })
    })
  }

  get panel(): BrowserWindow | undefined {
    return this.menubar.window
  }

  private raise(): void {
    this.panel?.setAlwaysOnTop(true, 'pop-up-menu')
  }

  setUpdateMenuLabel(label: string): void {
    if (this.options.checkForUpdates === undefined || this.updateMenuLabel === label) return
    this.updateMenuLabel = label
    this.contextMenu = this.buildContextMenu()
    this.menubar.setContextMenu(this.contextMenu)
  }

  private buildContextMenu(): Menu {
    const updateItem = this.options.checkForUpdates === undefined
      ? []
      : [{ label: this.updateMenuLabel, click: this.options.checkForUpdates }]
    return Menu.buildFromTemplate([
      { label: 'Open berberine', click: () => { this.open() } },
      { label: 'Setup Guide…', click: () => { this.options.setupGuide() } },
      ...updateItem,
      { label: 'About berberine', click: this.options.about },
      { type: 'separator' },
      { label: 'Quit berberine', click: () => { this.options.quit() } },
    ])
  }

  open(options: { readonly firstTab?: boolean, readonly detail?: string } = {}): void {
    const panel = this.panel
    if (options.firstTab === true && panel !== undefined && !panel.isDestroyed()) {
      void panel.webContents.executeJavaScript(`window.dispatchEvent(new Event(${JSON.stringify(PANEL_FIRST_TAB_EVENT)})); true`)
        .catch((error: unknown) => { console.warn('berberine-menu-bar: the panel did not show its first tab', error) })
    }
    if (options.detail !== undefined) {
      const request = ++this.detailRequests
      const current = (): boolean => !this.disposed && request === this.detailRequests
      const page = () => { const window = this.panel; return window === undefined || window.isDestroyed() ? undefined : window.webContents }
      void showPanelDetail(page, options.detail, current).then((shown) => {
        if (!shown && current()) console.warn(`berberine-menu-bar: the panel did not show the detail of ${options.detail ?? ''} in ${String(DETAIL_DEADLINE_MS / 1000)} s`)
      })
    }
    void this.menubar.showWindow().catch((error: unknown) => { console.warn('berberine-menu-bar: the panel did not open', error) })
  }

  private giveFocusBack(app: App): void {
    const panel = this.panel
    const before = this.focusedBefore
    this.focusedBefore = undefined
    if (before !== undefined && !before.isDestroyed() && before !== panel && before.isVisible()) {
      before.focus()
      return
    }
    const shown = BrowserWindow.getAllWindows().filter(window => window !== panel && window.isVisible())
    app.hide()
    for (const window of shown) window.showInactive()
  }

  dispose(): void {
    this.disposed = true
    clearTimeout(this.startDeadline)
    this.menubar.destroy()
    if (!this.tray.isDestroyed()) this.tray.destroy()
  }
}
