/**
 * The dock (dock.window): its place and size, the order of its items, the parse of its channel, and its window with fakes
 * of Electron. The place is a pure function of the work area, the count of items, and the hover state.
 */
import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  listeners: new Map<string, (event: unknown, value: unknown) => void>(),
  windows: new Array<object>(),
  area: { x: 0, y: 25, width: 1512, height: 920 },
  menus: new Array<{ template: { label?: string; type?: string; click?: () => void }[]; popup: { window: unknown; callback: () => void } | undefined }>(),
}))

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  class FakeWindow extends EventEmitter {
    destroyed = false
    visible = false
    bounds: { x: number; y: number; width: number; height: number }
    allSpaces: unknown[] = []
    top = false
    readonly webContents = Object.assign(new EventEmitter(), {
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
    showInactive() { this.visible = true }
    hide() { this.visible = false }
    getBounds() { return this.bounds }
    setBounds(bounds: { x: number; y: number; width: number; height: number }) { this.bounds = bounds }
    setAlwaysOnTop(value: boolean) { this.top = value }
    setVisibleOnAllWorkspaces(...args: unknown[]) { this.allSpaces = args }
    destroy() { this.destroyed = true; this.emit('closed') }
  }
  return {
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
})

const { dockColumnHeight, dockLayout, dockOrder, DOCK_EDGE_GAP, DOCK_HOVER_WIDTH, DOCK_REST_WIDTH } = await import('../src/berberine-dock-place.ts')
const { parseDockCommand, parseDockLook, parseDockMessage, WIDGET_DOCK_IPC } = await import('../src/berberine-dock-protocol.ts')
const { DOCK_URL, WidgetDock } = await import('../src/berberine-dock.ts')

const area = { x: 0, y: 25, width: 1512, height: 920 }
const right = (rect: { x: number; width: number }) => rect.x + rect.width

describe('the place of the dock', () => {
  it('puts one item 8 points from the right edge of the work area, in the middle of its height', () => {
    const { bounds, scroll } = dockLayout(area, 1, false)
    expect(DOCK_EDGE_GAP).toBe(8)
    expect(right(bounds)).toBe(area.x + area.width - 8)
    expect(bounds).toEqual({ x: 1464, y: 25 + (920 - 40) / 2, width: DOCK_REST_WIDTH, height: 40 })
    expect(scroll).toBe(false)
  })

  it('grows down and up from the middle for many items, as one column of 28-point items with gaps of 6 points', () => {
    expect(dockColumnHeight(3)).toBe(6 + 3 * 28 + 2 * 6 + 6)
    const { bounds } = dockLayout(area, 5, false)
    expect(bounds.height).toBe(dockColumnHeight(5))
    expect(bounds.y - area.y).toBe(area.y + area.height - (bounds.y + bounds.height))
    expect(right(bounds)).toBe(area.x + area.width - 8)
  })

  it('grows to the left on hover, and its right edge does not move', () => {
    const rest = dockLayout(area, 3, false).bounds
    const hover = dockLayout(area, 3, true).bounds
    expect(hover.width).toBe(DOCK_HOVER_WIDTH)
    expect(hover.width).toBeGreaterThan(rest.width)
    expect(right(hover)).toBe(right(rest))
    expect([hover.y, hover.height]).toEqual([rest.y, rest.height])
  })

  it('takes at most 80% of the height of the work area, and then scrolls', () => {
    const many = dockLayout(area, 40, false)
    expect(dockColumnHeight(40)).toBeGreaterThan(area.height * 0.8)
    expect(many.bounds.height).toBe(Math.floor(area.height * 0.8))
    expect(many.scroll).toBe(true)
    expect(many.bounds.y - area.y).toBe(area.y + area.height - (many.bounds.y + many.bounds.height))
    expect(dockLayout(area, 21, false).scroll).toBe(false)
  })

  it('follows a work area that does not start at 0', () => {
    const shifted = { x: -1440, y: 40, width: 1440, height: 860 }
    const { bounds } = dockLayout(shifted, 2, false)
    expect(right(bounds)).toBe(-8)
    expect(bounds.y).toBe(40 + Math.round((860 - dockColumnHeight(2)) / 2))
  })
})

describe('the order of the items', () => {
  it('puts the oldest Minimise at the top, a record from before the dock first, and breaks a tie by slug', () => {
    const items = [{ slug: 'b', minimisedAt: 30 }, { slug: 'c', minimisedAt: undefined }, { slug: 'a', minimisedAt: 30 }, { slug: 'd', minimisedAt: 10 }]
    expect(dockOrder(items).map(item => item.slug)).toEqual(['c', 'd', 'a', 'b'])
  })
})

describe('the dock channel', () => {
  const look = { icon: { lucide: 'bell' }, color: '#F5E663', foreground: '#0A0A0B' }

  it('parses only a look, a state, and a command of the right shape', () => {
    expect(parseDockLook(look)).toEqual(look)
    expect(parseDockLook({ ...look, icon: { glyph: 'Q' } })).toEqual({ ...look, icon: { glyph: 'Q' } })
    for (const bad of [undefined, { ...look, color: 'yellow' }, { ...look, icon: {} }, { ...look, foreground: 1 }]) expect(parseDockLook(bad)).toBeUndefined()
    const item = { slug: 'sample', title: 'Sample', value: '7', look }
    expect(parseDockMessage({ items: [item], hover: true })).toEqual({ items: [item], hover: true })
    expect(parseDockMessage({ items: [{ ...item, look: 'x' }], hover: false })).toEqual({ items: [{ ...item, look: undefined }], hover: false })
    expect(parseDockMessage({ items: [{ ...item, value: 7 }], hover: false })).toBeUndefined()
    expect(parseDockMessage({ items: [], hover: 'yes' })).toBeUndefined()
    // dock.attention: an item keeps a whole attentionAt, and a bad one gives no dot.
    expect(parseDockMessage({ items: [{ ...item, attentionAt: 1800 }], hover: false })?.items[0]?.attentionAt).toBe(1800)
    for (const bad of [1.5, '1800', null]) expect(parseDockMessage({ items: [{ ...item, attentionAt: bad }], hover: false })?.items[0]?.attentionAt).toBeUndefined()
    expect(parseDockCommand({ open: 'sample' })).toEqual({ open: 'sample' })
    expect(parseDockCommand({ menu: 'sample' })).toEqual({ menu: 'sample' })
    for (const bad of [undefined, 'sample', { open: '' }, { open: 3 }, { menu: '' }, { menu: ['sample'] }]) expect(parseDockCommand(bad)).toBeUndefined()
  })
})

type Window = {
  options: Record<string, unknown> & { webPreferences: Record<string, unknown> }
  visible: boolean
  bounds: { x: number; y: number; width: number; height: number }
  top: boolean
  allSpaces: unknown[]
  webContents: EventEmitter & { mainFrame: unknown; loadURL: ReturnType<typeof vi.fn>; send: ReturnType<typeof vi.fn> }
}

describe('the dock window', () => {
  afterEach(() => {
    vi.useRealTimers()
    fake.windows.length = 0
    fake.menus.length = 0
  })
  const entry = (slug: string, minimisedAt: number, attentionAt?: number) => ({ slug, title: slug, value: '', look: undefined, minimisedAt, attentionAt })
  const make = () => {
    const open = vi.fn()
    let cursor = { x: -1, y: -1 }
    const dock = new WidgetDock({ open, turnOff: vi.fn() }, () => cursor, 'bar-preload.cjs')
    return { dock, open, setCursor: (point: { x: number; y: number }) => { cursor = point } }
  }

  it('opens at its place on the first item with the flags of the chip, shows when its page loads, and hides with no item', async () => {
    const { dock } = make()
    dock.setItems([entry('sample', 2), entry('canvas', 1)])
    const window = fake.windows.at(-1) as Window
    expect(window.options).toMatchObject({
      frame: false, transparent: true, acceptFirstMouse: true, alwaysOnTop: true, skipTaskbar: true, show: false, movable: false,
    })
    expect(window.options.webPreferences).toMatchObject({ preload: 'bar-preload.cjs', sandbox: true, contextIsolation: true, nodeIntegration: false })
    expect(window.top).toBe(true)
    expect(window.allSpaces).toEqual([true, { visibleOnFullScreen: true, skipTransformProcessType: true }])
    expect(window.webContents.loadURL).toHaveBeenCalledWith(DOCK_URL)
    expect(window.bounds).toEqual(dockLayout(fake.area, 2, false).bounds)
    window.webContents.emit('did-finish-load')
    expect(window.visible).toBe(true)
    expect(window.webContents.send).toHaveBeenLastCalledWith(WIDGET_DOCK_IPC.state, {
      items: [entry('canvas', 1), entry('sample', 2)].map(({ minimisedAt: _at, ...item }) => item), hover: false,
    })
    dock.setItems([])
    expect(window.visible).toBe(false)
    dock.setItems([entry('sample', 3)])
    expect(fake.windows).toHaveLength(1)
    expect(window.visible).toBe(true)
    dock.stop()
  })

  it('sends the attentionAt of an item to its page, and a new attentionAt alone sends a new state (dock.attention)', () => {
    const { dock } = make()
    dock.setItems([entry('sample', 1)])
    const window = fake.windows.at(-1) as Window
    window.webContents.emit('did-finish-load')
    window.webContents.send.mockClear()
    dock.setItems([entry('sample', 1, 1800)])
    expect(window.webContents.send).toHaveBeenLastCalledWith(WIDGET_DOCK_IPC.state, {
      items: [{ slug: 'sample', title: 'sample', value: '', look: undefined, attentionAt: 1800 }], hover: false,
    })
    window.webContents.send.mockClear()
    dock.setItems([entry('sample', 1, 1800)])
    expect(window.webContents.send).not.toHaveBeenCalled()
    dock.stop()
  })

  it('grows on hover from the mouse point of Electron main, and opens only the item of a click from its own page', () => {
    vi.useFakeTimers()
    const { dock, open, setCursor } = make()
    dock.setItems([entry('sample', 1)])
    const window = fake.windows.at(-1) as Window
    window.webContents.emit('did-finish-load')
    const rest = window.bounds
    setCursor({ x: rest.x + 4, y: rest.y + 4 })
    vi.advanceTimersByTime(100)
    expect(window.bounds).toEqual(dockLayout(fake.area, 1, true).bounds)
    expect(window.webContents.send).toHaveBeenLastCalledWith(WIDGET_DOCK_IPC.state, expect.objectContaining({ hover: true }))
    setCursor({ x: 0, y: 0 })
    vi.advanceTimersByTime(100)
    expect(window.bounds).toEqual(rest)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const receive = fake.listeners.get(WIDGET_DOCK_IPC.command)
    const sender = window.webContents
    receive?.({ sender, senderFrame: sender.mainFrame }, { open: 'sample' })
    receive?.({ sender, senderFrame: sender.mainFrame }, { open: 'canvas' })
    receive?.({ sender, senderFrame: { name: 'child' } }, { open: 'sample' })
    receive?.({ sender: new EventEmitter(), senderFrame: undefined }, { open: 'sample' })
    expect(open.mock.calls).toEqual([['sample']])
    expect(warn).toHaveBeenCalledTimes(3)
    warn.mockRestore()
    dock.stop()
  })

  it('shows the menu of an item for a right click from its own page, with Open, Settings…, and Close (dock.window.menu)', () => {
    vi.useFakeTimers()
    const open = vi.fn()
    const settings = vi.fn()
    const turnOff = vi.fn()
    const owner: ConstructorParameters<typeof WidgetDock>[0] = { open, turnOff }
    let cursor = { x: -1, y: -1 }
    const dock = new WidgetDock(owner, () => cursor, 'bar-preload.cjs')
    dock.setItems([entry('sample', 1), entry('canvas', 2)])
    const window = fake.windows.at(-1) as Window
    window.webContents.emit('did-finish-load')
    const receive = fake.listeners.get(WIDGET_DOCK_IPC.command)
    const sender = window.webContents
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const labels = (menu: (typeof fake.menus)[number] | undefined) => menu?.template.map(item => item.label ?? item.type)
    // With no panel, the menu has no Settings….
    receive?.({ sender, senderFrame: sender.mainFrame }, { menu: 'sample' })
    expect(fake.menus.map(labels)).toEqual([['Open', 'separator', 'Close']])
    owner.settings = settings
    receive?.({ sender, senderFrame: sender.mainFrame }, { menu: 'canvas' })
    const menu = fake.menus.at(-1)
    expect(labels(menu)).toEqual(['Open', 'Settings…', 'separator', 'Close'])
    expect(menu?.popup?.window).toBe(window)
    // The dock stays wide while the menu shows, also with the mouse on the menu outside the dock.
    vi.advanceTimersByTime(100)
    expect(window.bounds).toEqual(dockLayout(fake.area, 2, true).bounds)
    menu?.template[1]?.click?.()
    expect(settings.mock.calls).toEqual([['canvas']])
    expect(open).not.toHaveBeenCalled()
    menu?.template[0]?.click?.()
    expect(open.mock.calls).toEqual([['canvas']])
    expect(turnOff).not.toHaveBeenCalled()
    menu?.template.at(-1)?.click?.()
    expect(turnOff.mock.calls).toEqual([['canvas']])
    expect(open).toHaveBeenCalledTimes(1)
    menu?.popup?.callback()
    vi.advanceTimersByTime(100)
    expect(window.bounds).toEqual(dockLayout(fake.area, 2, false).bounds)
    // A command from another frame, from another sender, or for a slug with no item shows no menu.
    receive?.({ sender, senderFrame: { name: 'child' } }, { menu: 'sample' })
    receive?.({ sender: new EventEmitter(), senderFrame: undefined }, { menu: 'sample' })
    receive?.({ sender, senderFrame: sender.mainFrame }, { menu: 'other' })
    expect(fake.menus).toHaveLength(2)
    expect(warn).toHaveBeenCalledTimes(3)
    warn.mockRestore()
    cursor = { x: 0, y: 0 }
    dock.stop()
  })
})
