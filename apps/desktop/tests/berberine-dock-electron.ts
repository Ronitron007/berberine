import { EventEmitter } from 'node:events'
import { vi } from 'vitest'
import type { Mock } from 'vitest'

export const fake = {
  listeners: new Map<string, (event: unknown, value: unknown) => void>(),
  windows: new Array<FakeWindow>(),
  area: { x: 0, y: 25, width: 1512, height: 920 },
  menus: new Array<{
    template: { label?: string; type?: string; click?: () => void }[]
    popup: { window: unknown; callback: () => void } | undefined
  }>(),
}

type Contents = EventEmitter & {
  mainFrame: { name: string }
  isDestroyed: () => boolean
  loadURL: Mock<(url: string) => Promise<void>>
  send: Mock<(channel: string, message: unknown) => void>
  setWindowOpenHandler: Mock<(handler: unknown) => void>
}

export class FakeWindow extends EventEmitter {
  destroyed = false
  visible = false
  bounds: { x: number; y: number; width: number; height: number }
  allSpaces: unknown[] = []
  level: unknown[] = []
  readonly webContents: Contents = Object.assign(new EventEmitter(), {
    mainFrame: { name: 'main' },
    isDestroyed: () => this.destroyed,
    loadURL: vi.fn(async (_url: string) => {}),
    send: vi.fn(),
    setWindowOpenHandler: vi.fn(),
  })
  constructor(readonly options: { x: number; y: number; width: number; height: number; webPreferences: Record<string, unknown> }) {
    super()
    this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height }
    fake.windows.push(this)
  }
  isDestroyed() { return this.destroyed }
  isVisible() { return this.visible }
  shownWith: unknown = undefined
  showInactive() {
    const message = this.webContents.send.mock.lastCall?.[1] as { hover: boolean; shown: boolean } | undefined
    this.shownWith = { bounds: this.bounds, message: message && { hover: message.hover, shown: message.shown } }
    this.visible = true
  }
  hide() { this.visible = false }
  getBounds() { return this.bounds }
  setBounds(bounds: { x: number; y: number; width: number; height: number }) { this.bounds = bounds }
  setAlwaysOnTop(...args: unknown[]) { this.level = args }
  setVisibleOnAllWorkspaces(...args: unknown[]) { this.allSpaces = args }
  destroy() { this.destroyed = true; this.emit('closed') }
}

export const fakeElectron = {
  BrowserWindow: FakeWindow,
  ipcMain: { on: (channel: string, listener: (event: unknown, value: unknown) => void) => { fake.listeners.set(channel, listener) } },
  Menu: {
    buildFromTemplate: (template: { label?: string; type?: string; click?: () => void }[]) => {
      const menu = { template, popup: undefined as { window: unknown; callback: () => void } | undefined }
      fake.menus.push(menu)
      return { popup: (options: { window: unknown; callback: () => void }) => { menu.popup = options } }
    },
  },
  screen: { getPrimaryDisplay: () => ({ workArea: fake.area }), on: () => {} },
}
