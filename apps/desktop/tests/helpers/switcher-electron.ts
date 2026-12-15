/**
 * Fakes of Electron for the specs of the widget switcher (berberine-switcher.spec.ts, berberine-switcher-pick.spec.ts):
 * windows that show, focus, and blur as macOS does for one app, the channel of ipcMain, and one display. A spec mocks
 * `electron` with {@link electron}.
 */
import { EventEmitter } from 'node:events'

const windows: FakeWindow[] = []
const listeners = new Map<string, (event: unknown, value: unknown) => void>()
const focusApp = (_options: unknown) => {}
class FakeView {
  readonly webContents = Object.assign(new EventEmitter(), {
    setWindowOpenHandler: () => {},
    isLoading: () => false,
    isCrashed: () => false,
    isDestroyed: () => false,
    isFocused: () => false,
    focus() {},
    close() {},
    loadURL: async (_url: string) => {},
  })

  setBounds() {}
  setBackgroundColor() {}
}
class FakeWindow extends EventEmitter {
  visible = false
  destroyed = false
  focused = false
  /** The calls that show or focus the window, in their order. */
  readonly calls: string[] = []
  bounds: { x: number; y: number; width: number; height: number }
  level: unknown[] = []
  /** The URLs that the webContents of the window loaded. */
  readonly loads: string[] = []
  readonly contentView = { addChildView: () => {} }
  readonly webContents = Object.assign(new EventEmitter(), {
    mainFrame: { name: 'main' },
    isDestroyed: () => this.destroyed,
    loadURL: async (url: string) => { this.loads.push(url) },
    send: (..._args: unknown[]) => {},
    setWindowOpenHandler: () => {},
  })

  constructor(readonly options: { x: number; y: number; width: number; height: number; type?: string; title?: string }) {
    super()
    this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height }
    windows.push(this)
  }

  getContentBounds() { return { x: 0, y: 0, width: this.bounds.width, height: this.bounds.height } }
  getBounds() { return this.bounds }
  setBounds(bounds: { x: number; y: number; width: number; height: number }) { this.bounds = bounds }
  getSize() { return [this.bounds.width, this.bounds.height] }
  getPosition() { return [this.bounds.x, this.bounds.y] }
  setSize() {}
  setPosition() {}
  setResizable() {}
  setMovable() {}
  setVisibleOnAllWorkspaces() {}
  setAlwaysOnTop(...args: unknown[]) { this.level = args }
  isDestroyed() { return this.destroyed }
  destroy() {
    this.destroyed = true
    this.emit('closed')
  }

  isVisible() { return this.visible }
  isFocused() { return this.focused }
  showInactive() {
    this.visible = true
    this.calls.push('showInactive')
  }

  show() {
    this.visible = true
    this.calls.push('show')
  }

  focus() {
    this.calls.push('focus')
    if (!this.visible || this.focused) return
    for (const window of windows) if (window !== this && window.focused) window.blur()
    this.focused = true
    this.emit('focus')
  }

  blur() {
    if (!this.focused) return
    this.focused = false
    this.emit('blur')
  }

  hide() {
    this.visible = false
    this.blur()
  }
}
export const fake = { FakeWindow, FakeView, windows, listeners, app: { focus: focusApp } }

/** The module `electron` of the fakes. */
export const electron = {
  app: fake.app,
  BrowserWindow: FakeWindow,
  WebContentsView: FakeView,
  ipcMain: { on: (channel: string, listener: (event: unknown, value: unknown) => void) => { listeners.set(channel, listener) } },
  screen: {
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 25, width: 1440, height: 875 } }),
    getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1440, height: 900 } }],
    getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 25, width: 1440, height: 875 } }),
    getCursorScreenPoint: () => ({ x: 10, y: 10 }),
    on: () => {},
  },
}
