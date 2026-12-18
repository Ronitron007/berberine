/**
 * berberine switcher: one window of Electron main that lists the widgets while the operator holds the next key
 * (`switcher` in `docs/specs/switcher.md`). The keys are global keys of `berberine-shortcuts.ts`: the next key
 * (⌃⌥→ by default) and the back key, its modifiers with ←. A press opens the switcher with the selection on the second item. While the switcher has
 * the keys, the global keys stop (`DesktopShortcuts.holdForSwitcher`), so each press of an arrow key reaches the page as
 * one `keydown` and moves the selection one time only. The page reads the release, the `keyup` of the last held modifier,
 * and a release picks the selection. A pick uses the open path of the dock for a widget in the dock, and the path
 * of `frontWindow` for a widget that is open on screen. Escape closes the switcher with no pick, and the focus goes back
 * to the widget that had it. A loss of focus also closes it, and what took the focus keeps it.
 *
 * The switcher is a `BrowserWindow` of the type `panel`: it takes the keys and the app in front stays in front
 * (`results.switcher_panel` of `dock_spaces`). Electron main makes it once and keeps it hidden between uses, so the first
 * press does not wait for a page load. The page is a page of the shell build, loaded from its file, with the bar preload,
 * which gives it the switcher channel only. Electron main accepts a command only from the main frame of the switcher
 * window, and only for the open that it shows. Electron main keeps the order of the last focus in memory, from the
 * `focus` event of each widget window ({@link FocusOrder}).
 * @module berberine-switcher
 */
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, ipcMain, screen, type IpcMainEvent } from 'electron'
import { parseSwitcherCommand, SWITCHER_PAGE_PATH, WIDGET_SWITCHER_IPC, type SwitcherItem, type SwitcherMessage } from './berberine-switcher-protocol.ts'
import { frontWindow } from './berberine-window-front.ts'
import type { ScreenPoint } from './berberine-window-place.ts'
import {
  FocusOrder, openSelection, stepSelection, switcherLayout, switcherList, type SwitcherStep, type SwitcherWidget,
} from './berberine-switcher-list.ts'

export {
  FocusOrder, openSelection, stepSelection, switcherLayout, switcherList, type SwitcherStep, type SwitcherWidget,
} from './berberine-switcher-list.ts'

/** The URL of the switcher page: the file of the shell build on the origin `app`. */
export const SWITCHER_URL = `dsh-app://app${SWITCHER_PAGE_PATH}`

/** The bar preload, next to the main bundle. The path comes at the first use, so a test can load this module. */
const barPreload = (): string => fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))

/**
 * Bring the widget window `window` to the front with the focus (`switcher.pick`). A pick takes the path of a row of On
 * screen in the panel, `frontWindow`, and makes berberine the active app, as a dock click does. A close with no pick
 * (`pick` false) only gives the focus back. A minimised window stays as it is.
 * @param window - the window of the widget, or undefined for a widget with no window.
 * @param pick - true for a pick, false for the focus after a close with no pick.
 */
export function bringWidget(window: BrowserWindow | undefined, pick: boolean): void {
  if (window === undefined || window.isDestroyed() || !window.isVisible()) return
  if (!pick) {
    window.focus()
    return
  }
  if (process.platform === 'darwin') app.focus({ steal: true })
  frontWindow(window)
}

/** What the switcher asks of the owner of the widget windows. */
export interface WidgetSwitcherOwner {
  /** Each widget window that Electron main holds, also a minimised one. */
  widgets(): readonly SwitcherWidget[]
  /** The slug of the widget window that has the focus now, or undefined when no widget window has it. */
  focusedSlug(): string | undefined
  /**
   * Pick the widget of `slug` (`switcher.pick`): a widget in the dock leaves the dock through the path of a dock click,
   * and a widget that is open on screen comes to the front. Each pick makes berberine the active app.
   */
  pick(slug: string, docked: boolean): void
  /** Give the focus back to the window of `slug`: the close of the switcher with no pick. */
  refocus(slug: string): void
}

/** One open of the switcher: its items, the selection, and the widget that had the focus before it opened. */
interface SwitcherOpen {
  readonly session: number
  readonly items: readonly SwitcherItem[]
  selected: number
  readonly before: string | undefined
}

/** The switcher window, its open state, and its channel. */
export class WidgetSwitcher {
  /** The order of the last focus. The widget windows give it their opens and their focus events. */
  readonly order = new FocusOrder()
  private window: BrowserWindow | undefined
  private loaded = false
  private listening = false
  private session = 0
  private current: SwitcherOpen | undefined
  private hold: (on: boolean) => void = () => {}
  private stopped = false

  /**
   * @param owner - the owner of the widget windows.
   * @param cursor - where the mouse is, in screen points. The switcher opens on the display that has it.
   * @param preload - the bar preload.
   */
  constructor(
    private readonly owner: WidgetSwitcherOwner,
    private readonly cursor: () => ScreenPoint = () => screen.getCursorScreenPoint(),
    private readonly preload: string = barPreload(),
  ) {}

  /**
   * Give the switcher the hold of the global keys: true while the switcher has the keys, so a press of an arrow key
   * reaches the page and not the global key (`DesktopShortcuts.holdForSwitcher`).
   */
  setKeyHold(hold: (on: boolean) => void): void {
    this.hold = hold
  }

  /** True while the switcher is open. */
  get isOpen(): boolean {
    return this.current !== undefined
  }

  /** The items of the switcher now, in the order of the last focus. */
  list(): SwitcherItem[] {
    return switcherList(this.owner.widgets(), this.order)
  }

  /** Make the switcher window and load its page, so the first press does not wait for a page load. */
  prepare(): void {
    if (!this.stopped) this.open()
  }

  /**
   * A press of the next key or the back key (`switcher.flow`). A closed switcher opens with the selection on the second
   * item, or on the last item for the back key. With no item, a press does nothing. An open switcher moves the selection.
   * @param step - 1 for the next key, -1 for the back key.
   */
  press(step: SwitcherStep): void {
    if (this.stopped) return
    const current = this.current
    if (current !== undefined) {
      this.move(current, step)
      // The switcher did not get the keys yet: a press asks again.
      const window = this.window
      if (window !== undefined && !window.isDestroyed() && !window.isFocused()) window.focus()
      return
    }
    const items = this.list()
    if (items.length === 0) return
    const window = this.open()
    this.session += 1
    this.current = { session: this.session, items, selected: openSelection(items.length, step), before: this.owner.focusedSlug() }
    const area = screen.getDisplayNearestPoint(this.cursor()).workArea
    window.setBounds(switcherLayout(area, items.length))
    this.send()
    // A panel takes the keys and the app in front stays in front (`results.switcher_panel`).
    window.show()
    window.focus()
  }

  /** Close the switcher window, on app quit. */
  stop(): void {
    this.stopped = true
    this.finish()
    if (this.window !== undefined && !this.window.isDestroyed()) this.window.destroy()
    this.window = undefined
  }

  /** The switcher window, made at the first use. */
  private open(): BrowserWindow {
    if (this.window !== undefined && !this.window.isDestroyed()) return this.window
    this.listen()
    const bounds = switcherLayout(screen.getDisplayNearestPoint(this.cursor()).workArea, 1)
    // A panel that takes the keys and leaves the app in front in front. Its page draws the whole look.
    const window = new BrowserWindow({
      ...bounds,
      type: 'panel',
      title: 'berberine switcher',
      show: false,
      alwaysOnTop: true,
      acceptFirstMouse: true,
      skipTaskbar: true,
      frame: false,
      transparent: true,
      hasShadow: false,
      fullscreenable: false,
      maximizable: false,
      minimizable: false,
      movable: false,
      resizable: false,
      webPreferences: { preload: this.preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true },
    })
    this.window = window
    this.loaded = false
    // Above the dock and each widget window of the layer `top` (`switcher.window`).
    window.setAlwaysOnTop(true, 'pop-up-menu')
    window.once('closed', () => { if (this.window === window) this.window = undefined })
    // The global keys stop only while the switcher has the keys. Before the focus comes, a press still reaches the
    // global key, and it moves the selection.
    window.on('focus', () => { if (this.window === window && this.current !== undefined) this.hold(true) })
    // A loss of focus closes the switcher with no pick, as a click in another app or on a widget does. What took the
    // focus keeps it.
    window.on('blur', () => { if (this.window === window) this.finish() })
    const contents = window.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('did-finish-load', () => { if (this.window === window) this.pageLoaded() })
    // An end of the page closes an open switcher with no pick, and the page loads again.
    contents.on('render-process-gone', (_event, { reason }) => {
      console.warn(`berberine-switcher: the renderer of the switcher ended (${reason}); the switcher loads again`)
      this.loaded = false
      this.close()
      if (!window.isDestroyed()) this.load(window)
    })
    this.load(window)
    return window
  }

  /** Load the switcher page. Until its load ends, the switcher sends it no state. */
  private load(window: BrowserWindow): void {
    this.loaded = false
    void window.webContents.loadURL(SWITCHER_URL).catch((error: unknown) => { console.warn('berberine-switcher: the switcher page did not load', error) })
  }

  private pageLoaded(): void {
    this.loaded = true
    this.send()
  }

  private listen(): void {
    if (this.listening) return
    this.listening = true
    ipcMain.on(WIDGET_SWITCHER_IPC.command, this.receive)
  }

  /** True for a message of the main frame of the switcher window. */
  private fromPage(event: IpcMainEvent): boolean {
    const contents = this.window?.isDestroyed() === false ? this.window.webContents : undefined
    return contents !== undefined && event.sender === contents && event.senderFrame === contents.mainFrame
  }

  /** Accept a command only from the main frame of the switcher window, and only for the open that it shows. */
  private readonly receive = (event: IpcMainEvent, value: unknown): void => {
    if (!this.fromPage(event)) {
      console.warn('berberine-switcher: dropped a switcher message from a sender that is not the switcher')
      return
    }
    const command = parseSwitcherCommand(value)
    const current = this.current
    // A command of an open that ended, such as a late release, does nothing.
    if (command === undefined || current === undefined || command.session !== current.session) return
    if ('step' in command) this.move(current, command.step)
    else if ('close' in command) this.close()
    else if (command.pick === true) this.pick(current.items[current.selected]?.slug)
    else if (current.items.some(item => item.slug === command.pick)) this.pick(command.pick)
  }

  private move(current: SwitcherOpen, step: SwitcherStep): void {
    current.selected = stepSelection(current.selected, current.items.length, step)
    this.send()
  }

  /**
   * Pick the widget of `slug` (`switcher.pick`) and close the switcher. A widget that went away while the switcher was
   * open, and the widget that had the focus, close the switcher as Escape does.
   */
  private pick(slug: string | undefined): void {
    const current = this.current
    if (current === undefined) return
    this.finish()
    const live = slug === undefined ? undefined : this.list().find(item => item.slug === slug)
    if (live === undefined || live.slug === current.before) {
      this.giveBack(current.before)
      return
    }
    this.owner.pick(live.slug, live.docked)
  }

  /** Close the switcher with no pick (`switcher.flow`): Escape, or the end of its page. The focus goes back. */
  private close(): void {
    const current = this.current
    if (current === undefined) return
    this.finish()
    this.giveBack(current.before)
  }

  /** The focus goes back to the widget window that had it. With no such window, the app in front keeps the keys. */
  private giveBack(before: string | undefined): void {
    if (before !== undefined) this.owner.refocus(before)
  }

  /** End the open: the global keys work again, and the window hides with an empty page for the next open. */
  private finish(): void {
    if (this.current === undefined) return
    this.current = undefined
    this.hold(false)
    this.send()
    const window = this.window
    if (window !== undefined && !window.isDestroyed() && window.isVisible()) window.hide()
  }

  private send(): void {
    const contents = this.window?.webContents
    if (contents === undefined || contents.isDestroyed() || !this.loaded) return
    const current = this.current
    const message: SwitcherMessage = current === undefined
      ? { session: this.session, items: [], selected: 0 }
      : { session: current.session, items: current.items, selected: current.selected }
    contents.send(WIDGET_SWITCHER_IPC.state, message)
  }
}
