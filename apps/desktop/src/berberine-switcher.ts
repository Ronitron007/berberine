import { fileURLToPath } from 'node:url'
import { BrowserWindow, ipcMain, screen, type IpcMainEvent } from 'electron'
import { parseSwitcherCommand, SWITCHER_PAGE_PATH, WIDGET_SWITCHER_IPC, type SwitcherItem, type SwitcherMessage } from './berberine-switcher-protocol.ts'
import { activateFor, frontWindow } from './berberine-window-front.ts'
import type { ScreenPoint } from './berberine-window-place.ts'
import {
  FocusOrder, openSelection, stepSelection, switcherLayout, switcherList, type SwitcherStep, type SwitcherWidget,
} from './berberine-switcher-list.ts'

export {
  FocusOrder, openSelection, stepSelection, switcherLayout, switcherList, type SwitcherStep, type SwitcherWidget,
} from './berberine-switcher-list.ts'

export const SWITCHER_URL = `dsh-app://app${SWITCHER_PAGE_PATH}`

const barPreload = (): string => fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))

export function bringWidget(window: BrowserWindow | undefined, pick: boolean): void {
  if (window === undefined || window.isDestroyed() || !window.isVisible()) return
  if (!pick) {
    window.focus()
    return
  }
  activateFor(window)
  frontWindow(window)
}

export interface WidgetSwitcherOwner {
  widgets(): readonly SwitcherWidget[]
  focusedSlug(): string | undefined
  pick(slug: string, docked: boolean): void
  refocus(slug: string): void
}

interface SwitcherOpen {
  readonly session: number
  readonly items: readonly SwitcherItem[]
  selected: number
  readonly before: string | undefined
}

export class WidgetSwitcher {
  readonly order = new FocusOrder()
  private window: BrowserWindow | undefined
  private loaded = false
  private listening = false
  private session = 0
  private current: SwitcherOpen | undefined
  private hold: (on: boolean) => void = () => {}
  private stopped = false

  constructor(
    private readonly owner: WidgetSwitcherOwner,
    private readonly cursor: () => ScreenPoint = () => screen.getCursorScreenPoint(),
    private readonly preload: string = barPreload(),
  ) {}

  setKeyHold(hold: (on: boolean) => void): void {
    this.hold = hold
  }

  get isOpen(): boolean {
    return this.current !== undefined
  }

  list(): SwitcherItem[] {
    return switcherList(this.owner.widgets(), this.order)
  }

  prepare(): void {
    if (!this.stopped) this.open()
  }

  press(step: SwitcherStep): void {
    if (this.stopped) return
    const current = this.current
    if (current !== undefined) {
      this.move(current, step)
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
    window.show()
    window.focus()
  }

  stop(): void {
    this.stopped = true
    this.finish()
    if (this.window !== undefined && !this.window.isDestroyed()) this.window.destroy()
    this.window = undefined
  }

  private open(): BrowserWindow {
    if (this.window !== undefined && !this.window.isDestroyed()) return this.window
    this.listen()
    const bounds = switcherLayout(screen.getDisplayNearestPoint(this.cursor()).workArea, 1)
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
    window.setAlwaysOnTop(true, 'pop-up-menu')
    window.once('closed', () => { if (this.window === window) this.window = undefined })
    window.on('focus', () => { if (this.window === window && this.current !== undefined) this.hold(true) })
    window.on('blur', () => { if (this.window === window) this.finish() })
    const contents = window.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('did-finish-load', () => { if (this.window === window) this.pageLoaded() })
    contents.on('render-process-gone', (_event, { reason }) => {
      console.warn(`berberine-switcher: the renderer of the switcher ended (${reason}); the switcher loads again`)
      this.loaded = false
      this.close()
      if (!window.isDestroyed()) this.load(window)
    })
    this.load(window)
    return window
  }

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

  private fromPage(event: IpcMainEvent): boolean {
    const contents = this.window?.isDestroyed() === false ? this.window.webContents : undefined
    return contents !== undefined && event.sender === contents && event.senderFrame === contents.mainFrame
  }

  private readonly receive = (event: IpcMainEvent, value: unknown): void => {
    if (!this.fromPage(event)) {
      console.warn('berberine-switcher: dropped a switcher message from a sender that is not the switcher')
      return
    }
    const command = parseSwitcherCommand(value)
    const current = this.current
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

  private close(): void {
    const current = this.current
    if (current === undefined) return
    this.finish()
    this.giveBack(current.before)
  }

  private giveBack(before: string | undefined): void {
    if (before !== undefined) this.owner.refocus(before)
  }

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
