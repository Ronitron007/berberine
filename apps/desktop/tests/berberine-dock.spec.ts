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
    shownWith: unknown = undefined
    showInactive() {
      const message = this.webContents.send.mock.lastCall?.[1] as { hover: boolean; shown: boolean } | undefined
      this.shownWith = { bounds: this.bounds, message: message && { hover: message.hover, shown: message.shown } }
      this.visible = true
    }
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

  it('grows to the left when it opens, and its right edge does not move', () => {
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
    expect(parseDockMessage({ items: [item], hover: true, shown: true })).toEqual({ items: [item], hover: true, shown: true })
    expect(parseDockMessage({ items: [{ ...item, look: 'x' }], hover: false, shown: false })).toEqual({ items: [{ ...item, look: undefined }], hover: false, shown: false })
    expect(parseDockMessage({ items: [{ ...item, value: 7 }], hover: false, shown: false })).toBeUndefined()
    expect(parseDockMessage({ items: [], hover: 'yes', shown: true })).toBeUndefined()
    expect(parseDockMessage({ items: [], hover: true })).toBeUndefined()
    expect(parseDockMessage({ items: [{ ...item, attentionAt: 1800 }], hover: false, shown: true })?.items[0]?.attentionAt).toBe(1800)
    for (const bad of [1.5, '1800', null]) expect(parseDockMessage({ items: [{ ...item, attentionAt: bad }], hover: false, shown: true })?.items[0]?.attentionAt).toBeUndefined()
    expect(parseDockCommand({ open: 'sample' })).toEqual({ open: 'sample' })
    expect(parseDockCommand({ menu: 'sample' })).toEqual({ menu: 'sample' })
    for (const bad of [undefined, 'sample', { open: '' }, { open: 3 }, { menu: '' }, { menu: ['sample'] }]) expect(parseDockCommand(bad)).toBeUndefined()
  })
})

type Window = {
  options: Record<string, unknown> & { webPreferences: Record<string, unknown> }
  visible: boolean
  shownWith: unknown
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
  const START = 1_000_000
  const AWAY = { x: 0, y: 0 }
  const area = fake.area
  const edgeAt = (count: number) => ({ x: area.x + area.width - 1, y: dockLayout(area, count, false).bounds.y + 4 })
  const make = (entries: ReturnType<typeof entry>[], settings?: (slug: string) => void) => {
    vi.useFakeTimers({ now: START })
    const open = vi.fn()
    const turnOff = vi.fn()
    let cursor = AWAY
    const dock = new WidgetDock({ open, turnOff, settings }, () => cursor, 'bar-preload.cjs')
    dock.setItems(entries)
    const window = fake.windows.at(-1) as Window
    const point = (at: { x: number; y: number }, ms: number) => { cursor = at; vi.advanceTimersByTime(ms) }
    const sender = window.webContents
    const command = (value: unknown, from: { sender: unknown; senderFrame: unknown } = { sender, senderFrame: sender.mainFrame }) => {
      fake.listeners.get(WIDGET_DOCK_IPC.command)?.(from, value)
    }
    return { dock, open, turnOff, window, point, command, load: () => { sender.emit('did-finish-load') } }
  }
  const OLD = START - 60_000
  const lastMessage = (window: Window) => window.webContents.send.mock.lastCall?.[1] as { items: { slug: string }[]; hover: boolean; shown: boolean } | undefined

  it('opens on the first item with the flags of the chip and square window corners, and is hidden at rest', () => {
    const { dock, window, load, point } = make([entry('sample', OLD + 2), entry('canvas', OLD + 1)])
    expect(window.options).toMatchObject({
      frame: false, transparent: true, roundedCorners: false, acceptFirstMouse: true, alwaysOnTop: true, skipTaskbar: true, show: false, movable: false,
    })
    expect(window.options.webPreferences).toMatchObject({ preload: 'bar-preload.cjs', sandbox: true, contextIsolation: true, nodeIntegration: false })
    expect(window.top).toBe(true)
    expect(window.allSpaces).toEqual([true, { visibleOnFullScreen: true, skipTransformProcessType: true }])
    expect(window.webContents.loadURL).toHaveBeenCalledWith(DOCK_URL)
    expect(window.bounds).toEqual(dockLayout(area, 2, false).bounds)
    load()
    point(AWAY, 2000)
    expect(window.visible).toBe(false)
    expect(window.webContents.send).toHaveBeenLastCalledWith(WIDGET_DOCK_IPC.state, {
      items: [entry('canvas', 1), entry('sample', 2)].map(({ minimisedAt: _at, ...item }) => item), hover: false, shown: false,
    })
    dock.stop()
  })

  it('opens wide for a pointer in the edge strip, but not above the dock, and hides after the pointer leaves (dock.hide)', () => {
    const { dock, window, load, point } = make([entry('sample', OLD)])
    load()
    const edge = edgeAt(1)
    point({ x: edge.x, y: dockLayout(area, 1, false).bounds.y - 1 }, 3000)
    expect(window.visible).toBe(false)
    point(edge, 200)
    expect(window.visible).toBe(false)
    point(edge, 100)
    expect(window.visible).toBe(true)
    expect(window.shownWith).toEqual({ bounds: dockLayout(area, 1, true).bounds, message: { hover: true, shown: true } })
    point({ x: edge.x - 4, y: edge.y }, 3000)
    expect(window.visible).toBe(true)
    point(AWAY, 300)
    expect(lastMessage(window)).toMatchObject({ hover: true, shown: true })
    point(AWAY, 100)
    expect(lastMessage(window)).toMatchObject({ hover: true, shown: false })
    expect(window.visible).toBe(true)
    expect(window.bounds).toEqual(dockLayout(area, 1, true).bounds)
    point(AWAY, 200)
    expect(window.visible).toBe(false)
    dock.stop()
  })

  it('peeks narrow for a widget that becomes minimised, counted from the load of its page (dock.hide.peek)', () => {
    const { dock, window, load, point } = make([entry('sample', START)])
    point(AWAY, 1000)
    expect(window.visible).toBe(false)
    load()
    expect(window.visible).toBe(true)
    expect(window.shownWith).toEqual({ bounds: dockLayout(area, 1, false).bounds, message: { hover: false, shown: true } })
    point(AWAY, 1400)
    expect(lastMessage(window)).toMatchObject({ shown: true })
    point(AWAY, 100)
    expect(lastMessage(window)).toMatchObject({ hover: false, shown: false })
    point(AWAY, 200)
    expect(window.visible).toBe(false)
    dock.setItems([entry('sample', START), entry('canvas', Date.now())])
    expect(window.visible).toBe(true)
    expect(window.bounds).toEqual(dockLayout(area, 2, false).bounds)
    dock.stop()
  })

  it('peeks longer for a new attention, and sends the attention with the shown state (dock.attention)', () => {
    const { dock, window, load, point } = make([entry('sample', OLD)])
    load()
    dock.setItems([entry('sample', OLD, START)])
    expect(window.visible).toBe(true)
    expect(window.webContents.send).toHaveBeenLastCalledWith(WIDGET_DOCK_IPC.state, {
      items: [{ slug: 'sample', title: 'sample', value: '', look: undefined, attentionAt: START }], hover: false, shown: true,
    })
    window.webContents.send.mockClear()
    dock.setItems([entry('sample', OLD, START)])
    expect(window.webContents.send).not.toHaveBeenCalled()
    point(AWAY, 2900)
    expect(lastMessage(window)?.shown ?? true).toBe(true)
    point(AWAY, 300)
    expect(window.visible).toBe(false)
    dock.stop()
  })

  it('clears its page when the last item goes, and hides only after the page had time to paint', () => {
    const { dock, window, load, point } = make([entry('sample', START)])
    load()
    expect(window.visible).toBe(true)
    dock.setItems([])
    expect(lastMessage(window)).toEqual({ items: [], hover: false, shown: false })
    expect(window.visible).toBe(true)
    point(AWAY, 200)
    expect(window.visible).toBe(false)
    dock.setItems([entry('sample', Date.now())])
    expect(fake.windows).toHaveLength(1)
    expect(window.visible).toBe(true)
    dock.stop()
  })

  it('hides with no item left, also under a pointer at the edge and an open menu, and then stops its poll', () => {
    const { dock, window, load, point, command } = make([entry('sample', OLD)])
    load()
    point(edgeAt(1), 300)
    command({ menu: 'sample' })
    dock.setItems([])
    point(edgeAt(1), 200)
    expect(window.visible).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    point(edgeAt(1), 1000)
    expect(window.visible).toBe(false)
    dock.stop()
  })

  it('stops its poll when its renderer ends while the dock clears with no item left', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { dock, window, load } = make([entry('sample', START)])
    load()
    dock.setItems([])
    window.webContents.emit('render-process-gone', {}, { reason: 'crashed' })
    expect(window.visible).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    warn.mockRestore()
    dock.stop()
  })

  it('hides when its renderer ends, and the edge strip opens it after the new load', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { dock, window, load, point } = make([entry('sample', START)])
    load()
    window.webContents.emit('render-process-gone', {}, { reason: 'crashed' })
    expect(window.visible).toBe(false)
    point(edgeAt(1), 1000)
    expect(window.visible).toBe(false)
    load()
    point(edgeAt(1), 300)
    expect(window.visible).toBe(true)
    warn.mockRestore()
    dock.stop()
  })

  it('opens only the item of a click from its own page', () => {
    const { dock, open, command, load, window } = make([entry('sample', START)])
    load()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    command({ open: 'sample' })
    command({ open: 'canvas' })
    command({ open: 'sample' }, { sender: window.webContents, senderFrame: { name: 'child' } })
    command({ open: 'sample' }, { sender: new EventEmitter(), senderFrame: undefined })
    expect(open.mock.calls).toEqual([['sample']])
    expect(warn).toHaveBeenCalledTimes(3)
    warn.mockRestore()
    dock.stop()
  })

  const labels = (menu: (typeof fake.menus)[number] | undefined) => menu?.template.map(item => item.label ?? item.type)

  it('shows the menu of an item with Open, Settings…, and Close, and stays open while the menu is open (dock.window.menu)', () => {
    const settings = vi.fn()
    const { dock, open, turnOff, window, load, point, command } = make([entry('sample', OLD), entry('canvas', OLD + 1)], settings)
    load()
    point(edgeAt(2), 300)
    command({ menu: 'canvas' })
    const menu = fake.menus.at(-1)
    expect(labels(menu)).toEqual(['Open', 'Settings…', 'separator', 'Close'])
    expect(menu?.popup?.window).toBe(window)
    point(AWAY, 10_000)
    expect(window.visible).toBe(true)
    expect(window.bounds).toEqual(dockLayout(area, 2, true).bounds)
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
    point(AWAY, 600)
    expect(window.visible).toBe(false)
    dock.stop()
  })

  it('shows no Settings… with no panel, and no menu for another sender or an unknown slug (dock.window.menu)', () => {
    const { dock, window, load, command } = make([entry('sample', OLD)])
    load()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    command({ menu: 'sample' })
    expect(fake.menus.map(labels)).toEqual([['Open', 'separator', 'Close']])
    command({ menu: 'sample' }, { sender: window.webContents, senderFrame: { name: 'child' } })
    command({ menu: 'sample' }, { sender: new EventEmitter(), senderFrame: undefined })
    command({ menu: 'other' })
    expect(fake.menus).toHaveLength(1)
    expect(warn).toHaveBeenCalledTimes(3)
    warn.mockRestore()
    dock.stop()
  })
})
