/**
 * berberine: the setup window of the wizard (`first_run.wizard.window` in `docs/specs/first-run.md`). It is a normal
 * window of 640 by 560 points with a title bar, at the center of the display of the menu bar icon. It loads the page
 * `setup.html` of the shared shell from the widget origin of main. While it shows, the app shows its Dock icon, so
 * Command-Tab and the Dock reach it. One setup window at most exists.
 *
 * The first start (`first_run.wizard.first_start`): with no record `first-run.json`, the window opens by itself. A home
 * with the old marker `connect-seen` and no record is not new: Electron main writes the record with `skipped`.
 * `BERBERINE_FIRST_RUN=off` stops both.
 *
 * The page writes `skipped` when the operator closes the window before the end, with a keepalive POST at `pagehide`. That
 * POST arrives when the window closes, but the host can be down. Thus, after a close, Electron main writes `skipped`
 * when no record exists. It never replaces a record.
 * @module berberine-setup-window
 */
import { randomBytes } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { BrowserWindow, screen, type App, type Rectangle } from 'electron'
import { widgetHost } from './berberine-origin.ts'
import { followSkinFill } from './berberine-skin.ts'

/** The page of the wizard: the fourth entry of the shared shell, on the widget origin of main. */
export const SETUP_URL = `dsh-app://${widgetHost('main')}/widget/setup.html`
/** The size of the page in the setup window (`first_run.provisional`). */
export const SETUP_WIDTH = 640
export const SETUP_HEIGHT = 560
/** The record of the first run in `$DSH_HOME/berberine/`. Same name as `FIRST_RUN_RECORD` of `@berberine/widget-main`. */
export const FIRST_RUN_RECORD = 'first-run.json'
/** The marker of the first start of `connect.wizard.first_start`, in `$DSH_HOME/berberine/`. A home that has it is not new. */
export const OLD_MARKER = 'connect-seen'
/** After a close, the page has this time to write its own record, which names its last step. */
export const CLOSE_GRACE_MS = 5_000

/**
 * Write the record `skipped` at `file` when no record exists. The write makes a new file and links it to its name,
 * which fails when a record exists, so a `done` of the page is never replaced. Gives true when it wrote the record.
 * @param step - the last step of the record. Electron main does not see the step of the page, so it gives `welcome`.
 */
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

/**
 * first_run.wizard.first_start: true when this start must open the setup window. With `BERBERINE_FIRST_RUN=off` or
 * with a record, it is false. With the old marker and no record, it writes `skipped` and is false.
 * @param folder - the folder `$DSH_HOME/berberine`.
 * @param env - the environment of Electron main.
 */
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

/** What Electron main gives the setup window. */
export interface SetupWindowOptions {
  readonly app: App
  /** The path of the record `first-run.json`. */
  readonly record: string
  /** The bounds of the menu bar icon, or undefined with no icon. The window opens on the display of the icon. */
  readonly iconBounds: () => Rectangle | undefined
}

/** The one setup window, and the Dock icon while it shows. */
export class DesktopSetupWindow {
  private window: BrowserWindow | undefined
  private readonly options: SetupWindowOptions

  constructor(options: SetupWindowOptions) {
    this.options = options
  }

  /** The setup window while it exists. */
  get current(): BrowserWindow | undefined {
    return this.window === undefined || this.window.isDestroyed() ? undefined : this.window
  }

  /** Open the setup window at the step Welcome, or show the window that exists (`first_run.wizard.reopen`). */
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
    // skins.surfaces: the fill is the card colour of the active skin, and follows a change of the skin.
    followSkinFill(window, window)
    // The outer size has the title bar: center the window after it exists.
    const outer = window.getBounds()
    window.setPosition(Math.round(area.x + (area.width - outer.width) / 2), Math.round(area.y + (area.height - outer.height) / 2))
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event) => { event.preventDefault() })
    window.on('closed', () => { this.closed(window) })
    void this.options.app.dock?.show().catch((error: unknown) => { console.warn('berberine-setup-window: the Dock icon did not show', error) })
    window.show()
    void window.webContents.loadURL(SETUP_URL).catch((error: unknown) => { console.warn('berberine-setup-window: the page did not load', error) })
  }

  /** The window closed: the Dock icon goes away, and the record gets `skipped` when the page wrote none. */
  private closed(window: BrowserWindow): void {
    if (this.window === window) this.window = undefined
    this.options.app.dock?.hide()
    setTimeout(() => { writeSkipped(this.options.record) }, CLOSE_GRACE_MS).unref()
  }
}
