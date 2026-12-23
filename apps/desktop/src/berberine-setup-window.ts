import { randomBytes } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { BrowserWindow, screen, type App, type Rectangle } from 'electron'
import { widgetHost } from './berberine-origin.ts'
import { followSkinFill } from './berberine-skin.ts'

export const SETUP_URL = `dsh-app://${widgetHost('main')}/widget/setup.html`
export const SETUP_WIDTH = 640
export const SETUP_HEIGHT = 560
export const FIRST_RUN_RECORD = 'first-run.json'
export const OLD_MARKER = 'connect-seen'
export const CLOSE_GRACE_MS = 5_000

export function writeSkipped(file: string, step = 'welcome'): boolean {
  const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`
  try {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(temp, `${JSON.stringify({ status: 'skipped', step, at: Date.now() }, null, 2)}\n`)
    linkSync(temp, file)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') console.warn(`berberine-setup-window: the record ${file} was not written`, error)
    return false
  } finally {
    rmSync(temp, { force: true })
  }
}

export function isFirstStart(folder: string, env: NodeJS.ProcessEnv): boolean {
  if (env.BERBERINE_FIRST_RUN === 'off') return false
  const record = join(folder, FIRST_RUN_RECORD)
  if (existsSync(record)) return false
  if (existsSync(join(folder, OLD_MARKER))) {
    writeSkipped(record)
    return false
  }
  return true
}

export interface SetupWindowOptions {
  readonly app: App
  readonly record: string
  readonly iconBounds: () => Rectangle | undefined
}

export class DesktopSetupWindow {
  private window: BrowserWindow | undefined
  private readonly options: SetupWindowOptions

  constructor(options: SetupWindowOptions) {
    this.options = options
  }

  get current(): BrowserWindow | undefined {
    return this.window === undefined || this.window.isDestroyed() ? undefined : this.window
  }

  open(): void {
    const existing = this.current
    if (existing !== undefined) {
      if (existing.isMinimized()) existing.restore()
      existing.show()
      existing.focus()
      return
    }
    const icon = this.options.iconBounds()
    const area = (icon === undefined ? screen.getPrimaryDisplay() : screen.getDisplayMatching(icon)).workArea
    const window = new BrowserWindow({
      x: area.x,
      y: area.y,
      width: SETUP_WIDTH,
      height: SETUP_HEIGHT,
      useContentSize: true,
      show: false,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      title: 'berberine Setup',
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
    })
    this.window = window
    followSkinFill(window, window)
    const outer = window.getBounds()
    window.setPosition(Math.round(area.x + (area.width - outer.width) / 2), Math.round(area.y + (area.height - outer.height) / 2))
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event) => { event.preventDefault() })
    window.on('closed', () => { this.closed(window) })
    void this.options.app.dock?.show().catch((error: unknown) => { console.warn('berberine-setup-window: the Dock icon did not show', error) })
    window.show()
    void window.webContents.loadURL(SETUP_URL).catch((error: unknown) => { console.warn('berberine-setup-window: the page did not load', error) })
  }

  private closed(window: BrowserWindow): void {
    if (this.window === window) this.window = undefined
    this.options.app.dock?.hide()
    setTimeout(() => { writeSkipped(this.options.record) }, CLOSE_GRACE_MS).unref()
  }
}
