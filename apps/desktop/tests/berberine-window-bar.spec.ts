/**
 * The pill of a widget window, its more menu, its chip, and its window place (window_manager.bar, window_manager.pill,
 * window_manager.move), with fakes of Electron.
 */
import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => {
  const listeners = new Map<string, (event: unknown, value: unknown) => void>()
  let nextId = 1
  /** Each native menu that the bars build: its template and the options of its popup. */
  type Item = { label?: string; type?: string; checked?: boolean; click?: () => void }
  const menus: { template: Item[]; popup: { mock: { calls: unknown[][] } } }[] = []
  return { listeners, nextId: () => nextId++, views: [] as unknown[], menus, chips: [] as unknown[] }
})

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  class FakeView {
    visible = true
    bounds = { x: 0, y: 0, width: 0, height: 0 }
    readonly webContents = Object.assign(new EventEmitter(), {
      id: fake.nextId(),
      mainFrame: { name: 'main' },
      destroyed: false,
      isDestroyed() { return this.destroyed },
      loadURL: vi.fn(async (_url: string) => {}),
      send: vi.fn(),
      close: vi.fn(),
      setWindowOpenHandler: vi.fn(),
    })
    constructor(readonly options: { webPreferences: Record<string, unknown> }) { fake.views.push(this) }
    setVisible(value: boolean) { this.visible = value }
    getVisible() { return this.visible }
    setBounds(bounds: { x: number; y: number; width: number; height: number }) { this.bounds = bounds }
    setBackgroundColor = vi.fn()
  }
  /** The window of a chip. */
  class FakeChipWindow extends EventEmitter {
    destroyed = false
    shown = false
    position: [number, number]
    size: [number, number]
    top: boolean | undefined
    allSpaces: boolean | undefined
    readonly webContents = Object.assign(new EventEmitter(), {
      id: fake.nextId(),
      mainFrame: { name: 'main' },
      isDestroyed: () => this.destroyed,
      loadURL: vi.fn(async (_url: string) => {}),
      send: vi.fn(),
      setWindowOpenHandler: vi.fn(),
    })
    constructor(readonly options: { x: number; y: number; width: number; height: number; webPreferences: Record<string, unknown> }) {
      super()
      this.position = [options.x, options.y]
      this.size = [options.width, options.height]
      fake.chips.push(this)
    }
    isDestroyed() { return this.destroyed }
    getPosition() { return this.position }
    setPosition(x: number, y: number) { this.position = [x, y] }
    setBounds(bounds: { x: number; y: number; width: number; height: number }) {
      this.position = [bounds.x, bounds.y]
      this.size = [bounds.width, bounds.height]
    }
    setAlwaysOnTop(value: boolean) { this.top = value }
    setVisibleOnAllWorkspaces(value: boolean) { this.allSpaces = value }
    showInactive() { this.shown = true }
    destroy() {
      this.destroyed = true
      this.emit('closed')
    }
  }
  return {
    BrowserWindow: FakeChipWindow,
    Menu: {
      buildFromTemplate: (template: never) => {
        const menu = { template, popup: vi.fn() }
        fake.menus.push(menu)
        return menu
      },
    },
    WebContentsView: FakeView,
    ipcMain: { on: (channel: string, listener: (event: unknown, value: unknown) => void) => { fake.listeners.set(channel, listener) } },
    screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
  }
})

const {
  WidgetWindowBars, barBounds, chipWidth, menuFits, pillWide, WIDGET_BAR_HEIGHT, WIDGET_BAR_URL, WIDGET_CHIP_HEIGHT, WIDGET_CHIP_MAX_WIDTH,
  WIDGET_CHIP_MIN_WIDTH, WIDGET_CHIP_URL, WIDGET_MENU_GAP, WIDGET_MENU_HEIGHT, WIDGET_MENU_WIDTH, WIDGET_PILL_INSET, WIDGET_PILL_WIDE_WIDTH,
  WIDGET_PILL_WIDTH, HOVER_POLL_MS, DRAG_POLL_MS,
} = await import('../src/berberine-window-bar.ts')
const {
  WIDGET_BAR_IPC, parseBarCommand, parseBarMessage, parseChipCommand, parseChipMessage,
} = await import('../src/berberine-window-bar-protocol.ts')
const {
  choiceBody, defaultPosition, newWindowData, parseWindowData, placeChip, placeWindow, settleChoice, touchesDisplay,
  withPending, WIDGET_GAP,
} = await import('../src/berberine-window-place.ts')

type View = InstanceType<typeof import('electron').WebContentsView> & { visible: boolean; bounds: { width: number; height: number } }

function fakeWindow(bounds = { x: 100, y: 100, width: 320, height: 300 }) {
  return Object.assign(new EventEmitter(), {
    bounds,
    visible: true,
    destroyed: false,
    contentView: { addChildView: vi.fn() },
    webContents: new EventEmitter(),
    isDestroyed() { return this.destroyed },
    isVisible() { return this.visible },
    getBounds() { return this.bounds },
    getContentBounds() { return this.bounds },
    getPosition() { return [this.bounds.x, this.bounds.y] },
  })
}

function make(size = { width: 320, height: 300 }) {
  const owner = {
    toggle: vi.fn(), close: vi.fn(), minimise: vi.fn(), restore: vi.fn(), movable: vi.fn(() => true), drag: vi.fn(),
    dragChip: vi.fn(),
  }
  const bars = new WidgetWindowBars(owner, 'bar-preload.cjs')
  let cursor = { x: -1000, y: -1000 }
  bars.cursorPoint = () => cursor
  const window = fakeWindow({ x: 100, y: 100, ...size })
  const bar = bars.attach('sample', window as never, { layer: 'top', locked: false })
  const view = bar.view as unknown as View
  const sender = view.webContents as unknown as { id: number; mainFrame: unknown }
  const send = (value: unknown, from: { id: number; mainFrame: unknown } = sender, frame: unknown = from.mainFrame) => {
    fake.listeners.get(WIDGET_BAR_IPC.command)?.({ sender: from, senderFrame: frame }, value)
  }
  return { owner, bars, window, bar, view, send, setCursor: (point: { x: number; y: number }) => { cursor = point } }
}

afterEach(() => { vi.useRealTimers() })

/** The pill at the top-right corner of a window 320 points wide. */
const PILL = { x: 320 - WIDGET_PILL_INSET - WIDGET_PILL_WIDTH, y: WIDGET_PILL_INSET, width: WIDGET_PILL_WIDTH, height: WIDGET_BAR_HEIGHT }
/** The pill and the menu under it, with the same top-right corner. */
const MENU = {
  x: 320 - WIDGET_PILL_INSET - WIDGET_MENU_WIDTH, y: WIDGET_PILL_INSET, width: WIDGET_MENU_WIDTH,
  height: WIDGET_BAR_HEIGHT + WIDGET_MENU_GAP + WIDGET_MENU_HEIGHT,
}

describe('the bar view', () => {
  it('sits over the page as a hidden, isolated pill 24 points high at the top-right corner', () => {
    const f = make()
    expect(f.window.contentView.addChildView).toHaveBeenCalledWith(f.view)
    expect(f.view.visible).toBe(false)
    expect(f.view.bounds).toEqual(PILL)
    expect((f.view as unknown as { options: { webPreferences: Record<string, unknown> } }).options.webPreferences)
      .toMatchObject({ preload: 'bar-preload.cjs', sandbox: true, contextIsolation: true, nodeIntegration: false })
  })

  it('shows while the mouse is over a shown window, and hides when it leaves', () => {
    vi.useFakeTimers()
    const f = make()
    f.bars.watch()
    f.setCursor({ x: 150, y: 150 })
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.visible).toBe(true)
    f.setCursor({ x: 50, y: 50 })
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.visible).toBe(false)
    f.setCursor({ x: 150, y: 150 })
    f.window.visible = false
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.visible).toBe(false)
  })
})

describe('the bar channel', () => {
  it('takes the items only from the main frame of a bar view', () => {
    const f = make()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    f.send('lock', { id: 99_999, mainFrame: {} })
    const sender = f.view.webContents as unknown as { id: number; mainFrame: unknown }
    f.send('layer', sender, { name: 'child' })
    f.send('close', sender, { name: 'child' })
    f.send('reset')
    expect(f.owner.toggle).not.toHaveBeenCalled()
    expect(f.owner.close).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(4)
    f.send('lock')
    f.send('layer')
    f.send('close')
    expect(f.owner.toggle.mock.calls).toEqual([['sample', 'lock'], ['sample', 'layer']])
    expect(f.owner.close.mock.calls).toEqual([['sample']])
    warn.mockRestore()
  })

  it('sends the layer, the lock, and the menu to the bar', () => {
    const f = make()
    const contents = f.view.webContents as unknown as { send: ReturnType<typeof vi.fn> }
    f.bar.setState({ layer: 'normal', locked: true })
    expect(contents.send).toHaveBeenLastCalledWith(WIDGET_BAR_IPC.state, { layer: 'normal', locked: true, menu: false, wide: false })
    f.send('more')
    expect(contents.send).toHaveBeenLastCalledWith(WIDGET_BAR_IPC.state, { layer: 'normal', locked: true, menu: true, wide: false })
  })
})

describe('the more menu', () => {
  const menuOf = (f: ReturnType<typeof make>) => {
    const contents = f.view.webContents as unknown as { send: ReturnType<typeof vi.fn> }
    return contents.send.mock.lastCall?.[1] as { menu: boolean } | undefined
  }

  it('grows the view under the pill, and keeps the top-right corner', () => {
    const f = make()
    f.send('more')
    expect(f.view.bounds).toEqual(MENU)
    expect(menuOf(f)?.menu).toBe(true)
    f.send('more')
    expect(f.view.bounds).toEqual(PILL)
    expect(menuOf(f)?.menu).toBe(false)
  })

  it('closes on a choice, and the choice reaches the owner', () => {
    for (const item of ['layer', 'lock', 'minimise', 'close'] as const) {
      const f = make()
      f.send('more')
      f.send(item)
      expect(f.view.bounds).toEqual(PILL)
      expect(menuOf(f)?.menu).toBe(false)
      expect(item === 'close' ? f.owner.close : item === 'minimise' ? f.owner.minimise : f.owner.toggle).toHaveBeenCalledTimes(1)
    }
  })

  it('closes with no choice on a dismiss of the bar, a press on the page, a drag on the grip, and when the mouse leaves the window', () => {
    vi.useFakeTimers()
    const f = make()
    f.send('more')
    f.send('dismiss')
    expect(f.view.bounds).toEqual(PILL)
    f.send('more')
    f.window.webContents.emit('input-event', {}, { type: 'mouseMove' })
    expect(f.view.bounds).toEqual(MENU)
    f.window.webContents.emit('input-event', {}, { type: 'mouseDown' })
    expect(f.view.bounds).toEqual(PILL)
    f.send('more')
    f.send('drag-start')
    expect(f.view.bounds).toEqual(PILL)
    f.send('drag-end')
    f.bars.watch()
    f.setCursor({ x: 150, y: 150 })
    vi.advanceTimersByTime(HOVER_POLL_MS)
    f.send('more')
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(MENU)
    f.setCursor({ x: 50, y: 50 })
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(PILL)
    expect(f.view.visible).toBe(false)
    expect(f.owner.toggle).not.toHaveBeenCalled()
    expect(f.owner.close).not.toHaveBeenCalled()
  })

  it('opens the same items as a native menu when the menu does not fit the window', () => {
    for (const size of [{ width: 80, height: 80 }, { width: 200, height: 120 }, { width: 160, height: 300 }]) {
      expect(menuFits(size)).toBe(false)
      const f = make(size)
      const built = fake.menus.length
      f.bar.setState({ layer: 'normal', locked: true })
      f.send('more')
      expect(fake.menus.length).toBe(built + 1)
      const menu = fake.menus.at(-1)!
      expect(menu.template.map(item => [item.label ?? item.type, item.checked])).toEqual([
        ['Keep on top', false], ['Lock position', true], ['separator', undefined], ['Minimise', undefined], ['Close', undefined],
      ])
      // The view stays the pill, and the native menu opens under it.
      const pill = barBounds(size, false)
      expect(f.view.bounds).toEqual(pill)
      expect(menu.popup.mock.calls[0]?.[0]).toMatchObject({ window: f.window, x: pill.x, y: pill.y + pill.height + WIDGET_MENU_GAP })
      for (const item of menu.template) item.click?.()
      expect(f.owner.toggle.mock.calls).toEqual([['sample', 'layer'], ['sample', 'lock']])
      expect(f.owner.minimise.mock.calls).toEqual([['sample']])
      expect(f.owner.close.mock.calls).toEqual([['sample']])
    }
    expect(menuFits({ width: 174, height: 157 })).toBe(true)
    expect(menuFits({ width: 174, height: 156 })).toBe(false)
  })

  it('closes the menu in the window when the window becomes too small for it', () => {
    const f = make()
    f.send('more')
    expect(f.view.bounds).toEqual(MENU)
    f.window.bounds = { ...f.window.bounds, width: 80, height: 80 }
    f.window.emit('resize')
    expect(f.view.bounds).toEqual(barBounds({ width: 80, height: 80 }, false))
  })

  it('stays inside a small window', () => {
    const inner = 80 - WIDGET_PILL_INSET
    expect(barBounds({ width: 80, height: 80 }, true)).toEqual({ x: 0, y: WIDGET_PILL_INSET, width: inner, height: inner })
    expect(barBounds({ width: 80, height: 80 }, false))
      .toEqual({ x: inner - WIDGET_PILL_WIDTH, y: WIDGET_PILL_INSET, width: WIDGET_PILL_WIDTH, height: WIDGET_BAR_HEIGHT })
  })
})

/** The wide pill at the top-right corner of a window 320 points wide: the narrow pill grown to the left. */
const WIDE = {
  x: 320 - WIDGET_PILL_INSET - WIDGET_PILL_WIDE_WIDTH, y: WIDGET_PILL_INSET, width: WIDGET_PILL_WIDE_WIDTH, height: WIDGET_BAR_HEIGHT,
}

describe('the width rule of the pill', () => {
  const content = { width: 320, height: 300 }
  // Points in the content of the window: on the grip (in the narrow pill), on the Close button (in the wide pill and
  // outside the narrow pill), and on the page.
  const grip = { x: PILL.x + 14, y: PILL.y + 12 }
  const closeButton = { x: WIDE.x + 12, y: WIDE.y + 12 }
  const page = { x: 50, y: 200 }
  const rule = (point: { x: number; y: number } | undefined, wide: boolean, more: { menu?: boolean; drag?: boolean } = {}) =>
    pillWide({ content, point, wide, menu: more.menu ?? false, drag: more.drag ?? false })

  it('makes the pill wide only when the point is in the narrow pill', () => {
    expect(rule(grip, false)).toBe(true)
    expect(rule(closeButton, false)).toBe(false)
    expect(rule(page, false)).toBe(false)
    expect(rule(undefined, false)).toBe(false)
    expect(rule(page, false, { menu: true })).toBe(false)
    expect(rule(page, false, { drag: true })).toBe(false)
  })

  it('keeps the pill wide while the point is in the wide pill, the menu is open, or a drag lasts', () => {
    expect(rule(grip, true)).toBe(true)
    expect(rule(closeButton, true)).toBe(true)
    expect(rule(page, true)).toBe(false)
    expect(rule(undefined, true)).toBe(false)
    expect(rule(page, true, { menu: true })).toBe(true)
    expect(rule(undefined, true, { drag: true })).toBe(true)
  })

  it('keeps the narrow pill in a window too narrow for the wide pill', () => {
    const narrow = { width: WIDGET_PILL_WIDE_WIDTH + WIDGET_PILL_INSET - 1, height: 300 }
    const inPill = { x: narrow.width - WIDGET_PILL_INSET - 10, y: WIDGET_PILL_INSET + 10 }
    expect(pillWide({ content: narrow, point: inPill, wide: false, menu: false, drag: false })).toBe(false)
    expect(pillWide({ content: narrow, point: inPill, wide: true, menu: true, drag: true })).toBe(false)
    const fits = { width: narrow.width + 1, height: 300 }
    const fitsPoint = { x: fits.width - WIDGET_PILL_INSET - 10, y: WIDGET_PILL_INSET + 10 }
    expect(pillWide({ content: fits, point: fitsPoint, wide: false, menu: false, drag: false })).toBe(true)
  })
})

describe('the wide pill', () => {
  // Screen points for the window of make() at 100, 100.
  const onGrip = { x: 100 + PILL.x + 14, y: 100 + PILL.y + 12 }
  const onClose = { x: 100 + WIDE.x + 12, y: 100 + WIDE.y + 12 }
  const onPage = { x: 150, y: 300 }
  const stateOf = (f: ReturnType<typeof make>) => {
    const contents = f.view.webContents as unknown as { send: ReturnType<typeof vi.fn> }
    return contents.send.mock.lastCall?.[1] as { menu: boolean; wide: boolean } | undefined
  }

  it('has the bounds of the narrow pill grown to the left, with the same top-right corner', () => {
    expect(barBounds({ width: 320, height: 300 }, false, true)).toEqual(WIDE)
    expect(WIDE.x + WIDE.width).toBe(PILL.x + PILL.width)
    expect(WIDE.width).toBeGreaterThan(PILL.width)
  })

  it('grows when the point goes into the narrow pill, stays with the point on the Close button, and shrinks on the page', () => {
    vi.useFakeTimers()
    const f = make()
    f.bars.watch()
    f.setCursor(onPage)
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect([f.view.visible, f.view.bounds]).toEqual([true, PILL])
    f.setCursor(onGrip)
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(WIDE)
    expect(stateOf(f)?.wide).toBe(true)
    f.setCursor(onClose)
    vi.advanceTimersByTime(HOVER_POLL_MS * 3)
    expect(f.view.bounds).toEqual(WIDE)
    expect(stateOf(f)?.wide).toBe(true)
    f.setCursor(onPage)
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(PILL)
    expect(stateOf(f)?.wide).toBe(false)
    f.setCursor(onGrip)
    vi.advanceTimersByTime(HOVER_POLL_MS)
    f.setCursor({ x: 50, y: 50 })
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect([f.view.visible, f.view.bounds, stateOf(f)?.wide]).toEqual([false, PILL, false])
  })

  it('runs the hover check at once on the hint of the bar page, and takes the width only from the mouse point', () => {
    const f = make()
    f.setCursor(onPage)
    f.send('hover')
    expect([f.view.visible, f.view.bounds]).toEqual([true, PILL])
    f.setCursor(onGrip)
    f.send('hover')
    expect(f.view.bounds).toEqual(WIDE)
    expect(stateOf(f)).toMatchObject({ menu: false, wide: true })
    f.setCursor(onPage)
    f.send('hover')
    expect(f.view.bounds).toEqual(PILL)
    expect(f.owner.close).not.toHaveBeenCalled()
    expect(f.owner.minimise).not.toHaveBeenCalled()
  })

  it('holds the menu under the wide pill, and stays wide while the menu is open and while a drag lasts', () => {
    vi.useFakeTimers()
    const f = make()
    f.bars.watch()
    f.setCursor(onGrip)
    vi.advanceTimersByTime(HOVER_POLL_MS)
    f.send('more')
    expect(barBounds({ width: 320, height: 300 }, true, true)).toEqual(MENU)
    expect(f.view.bounds).toEqual(MENU)
    expect(stateOf(f)).toMatchObject({ menu: true, wide: true })
    f.setCursor(onPage)
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(MENU)
    expect(stateOf(f)).toMatchObject({ menu: true, wide: true })
    f.send('dismiss')
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(PILL)
    expect(stateOf(f)).toMatchObject({ menu: false, wide: false })
    // The owner of the fake does not move the window, so the point leaves the pill while the drag lasts.
    f.setCursor(onGrip)
    vi.advanceTimersByTime(HOVER_POLL_MS)
    f.send('drag-start')
    f.setCursor(onPage)
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(WIDE)
    f.send('drag-end')
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(PILL)
  })

  it('opens the native menu under the wide pill, and stays wide while the native menu is open', () => {
    vi.useFakeTimers()
    // The wide pill fits in this window, and the menu in the window does not.
    const size = { width: 200, height: 120 }
    expect(menuFits(size)).toBe(false)
    const f = make(size)
    f.bars.watch()
    const narrow = barBounds(size, false)
    const wide = barBounds(size, false, true)
    // The mouse of the operator is on the more button when the operator clicks it.
    f.setCursor({ x: 100 + narrow.x + narrow.width - 12, y: 100 + narrow.y + 12 })
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(wide)
    f.send('more')
    const menu = fake.menus.at(-1)!
    const options = menu.popup.mock.calls[0]?.[0] as { x: number; y: number; callback: () => void }
    expect({ x: options.x, y: options.y }).toEqual({ x: wide.x, y: wide.y + wide.height + WIDGET_MENU_GAP })
    // The mouse goes onto the native menu: in the window, under the pill, and out of the wide pill.
    f.setCursor({ x: 100 + wide.x + 20, y: 100 + wide.y + wide.height + WIDGET_MENU_GAP + 20 })
    vi.advanceTimersByTime(HOVER_POLL_MS * 3)
    expect(f.view.bounds).toEqual(wide)
    expect(stateOf(f)?.wide).toBe(true)
    // The native menu closes with no choice, and the next check makes the pill narrow.
    options.callback()
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(narrow)
    expect(stateOf(f)?.wide).toBe(false)
  })

  it('stays narrow in a window too narrow for it, and becomes narrow when its window becomes too narrow', () => {
    const edge = WIDGET_PILL_WIDE_WIDTH + WIDGET_PILL_INSET
    expect(barBounds({ width: edge - 1, height: 300 }, false, true)).toEqual(barBounds({ width: edge - 1, height: 300 }, false))
    expect(barBounds({ width: edge, height: 300 }, false, true))
      .toEqual({ x: 0, y: WIDGET_PILL_INSET, width: WIDGET_PILL_WIDE_WIDTH, height: WIDGET_BAR_HEIGHT })
    const small = make({ width: 80, height: 80 })
    small.setCursor({ x: 100 + 80 - WIDGET_PILL_INSET - 10, y: 100 + WIDGET_PILL_INSET + 10 })
    small.send('hover')
    // The bar sends no state when the width does not change.
    expect([small.view.visible, small.view.bounds, stateOf(small)?.wide ?? false])
      .toEqual([true, barBounds({ width: 80, height: 80 }, false), false])
    const f = make()
    f.setCursor(onGrip)
    f.send('hover')
    expect(f.view.bounds).toEqual(WIDE)
    f.window.bounds = { ...f.window.bounds, width: edge - 1 }
    f.window.emit('resize')
    expect(f.view.bounds).toEqual(barBounds({ width: edge - 1, height: 300 }, false))
    expect(stateOf(f)?.wide).toBe(false)
  })
})

describe('the bar page', () => {
  it('keeps its CSP with no script, and has the red Close button and the yellow Minimise button left of the grip', () => {
    const page = decodeURIComponent(WIDGET_BAR_URL.slice(WIDGET_BAR_URL.indexOf(',') + 1))
    expect(page).toContain('content="default-src \'none\'; style-src \'unsafe-inline\'"')
    expect(page).not.toMatch(/<script/i)
    const at = (name: string) => page.indexOf(`data-bar="${name}"`)
    expect(at('pill')).toBeGreaterThan(-1)
    expect([at('pill') < at('close-button'), at('close-button') < at('minimise-button'), at('minimise-button') < at('grip'), at('grip') < at('more')])
      .toEqual([true, true, true, true])
    expect(page).toContain('[data-bar=close-button]{background:#FF5F57')
    expect(page).toContain('[data-bar=minimise-button]{background:#FEBC2E')
  })
})

describe('a drag on the grip', () => {
  it('follows the mouse from Electron main and ends with one last move', () => {
    vi.useFakeTimers()
    const f = make()
    f.setCursor({ x: 130, y: 110 })
    f.send('drag-start')
    f.setCursor({ x: 190, y: 155 })
    vi.advanceTimersByTime(DRAG_POLL_MS)
    expect(f.owner.drag).toHaveBeenLastCalledWith('sample', { x: 160, y: 145 }, false, { x: 100, y: 100 })
    expect(f.bars.dragging('sample')).toBe(true)
    f.setCursor({ x: 200, y: 160 })
    f.send('drag-end')
    expect(f.owner.drag).toHaveBeenLastCalledWith('sample', { x: 170, y: 150 }, true, { x: 100, y: 100 })
    expect(f.bars.dragging('sample')).toBe(false)
    const calls = f.owner.drag.mock.calls.length
    vi.advanceTimersByTime(DRAG_POLL_MS * 5)
    expect(f.owner.drag).toHaveBeenCalledTimes(calls)
  })

  it('does not start on a locked window', () => {
    vi.useFakeTimers()
    const f = make()
    f.owner.movable.mockReturnValue(false)
    f.send('drag-start')
    vi.advanceTimersByTime(DRAG_POLL_MS * 5)
    f.send('drag-end')
    expect(f.owner.drag).not.toHaveBeenCalled()
  })
})

type ChipWindow = {
  options: { x: number; y: number; width: number; height: number; webPreferences: Record<string, unknown> }
  position: [number, number]
  size: [number, number]
  shown: boolean
  destroyed: boolean
  top: boolean | undefined
  allSpaces: boolean | undefined
  webContents: {
    id: number
    mainFrame: unknown
    loadURL: ReturnType<typeof vi.fn>
    send: ReturnType<typeof vi.fn>
    emit(name: string, ...args: unknown[]): boolean
  }
}

describe('the chip', () => {
  const text = { title: 'Sample', value: '7', layer: 'top' as const, position: { x: 100, y: 100 } }
  const open = async (f: ReturnType<typeof make>, state: typeof text = text) => {
    const before = fake.chips.length
    f.bar.setChip(state)
    expect(fake.chips.length).toBe(before + 1)
    const chip = fake.chips.at(-1) as ChipWindow
    await vi.waitFor(() => { expect(chip.shown).toBe(true) })
    chip.webContents.emit('did-finish-load')
    const sender = chip.webContents
    const send = (value: unknown) => { fake.listeners.get(WIDGET_BAR_IPC.command)?.({ sender, senderFrame: sender.mainFrame }, value) }
    return { chip, send }
  }

  it('opens as a separate window at its given place, with the bar preload, preferred size mode, the text, and the layer', async () => {
    const f = make()
    const { chip } = await open(f, { ...text, position: { x: 240, y: 180 } })
    expect(chip.options).toMatchObject({
      x: 240, y: 180, width: WIDGET_CHIP_MIN_WIDTH, height: WIDGET_CHIP_HEIGHT,
      transparent: true, frame: false, acceptFirstMouse: true, show: false,
    })
    expect(chip.options.webPreferences).toMatchObject({
      preload: 'bar-preload.cjs', sandbox: true, contextIsolation: true, nodeIntegration: false, enablePreferredSizeMode: true,
    })
    expect(chip.webContents.loadURL).toHaveBeenCalledWith(WIDGET_CHIP_URL)
    expect(chip.webContents.send).toHaveBeenLastCalledWith(WIDGET_BAR_IPC.chip, { title: 'Sample', value: '7' })
    expect([chip.top, chip.allSpaces]).toEqual([true, true])
  })

  it('takes a new text, layer, and place, resizes from preferred-size-changed while keeping its place, and closes with undefined', async () => {
    const f = make()
    const { chip } = await open(f)
    chip.position = [400, 300]
    f.bar.setChip({ title: 'Sample', value: '12345', layer: 'normal', position: { x: 100, y: 100 } })
    chip.webContents.emit('preferred-size-changed', {}, { width: 142.2, height: WIDGET_CHIP_HEIGHT })
    expect(fake.chips.at(-1)).toBe(chip)
    expect(chip.position).toEqual([400, 300])
    expect(chip.size).toEqual([143, WIDGET_CHIP_HEIGHT])
    expect(chip.webContents.send).toHaveBeenLastCalledWith(WIDGET_BAR_IPC.chip, { title: 'Sample', value: '12345' })
    expect([chip.top, chip.allSpaces]).toEqual([false, false])
    f.bar.setChip({ title: 'Sample', value: '12345', layer: 'normal', position: { x: 220, y: 160 } })
    expect(chip.position).toEqual([220, 160])
    f.bar.setChip(undefined)
    expect(chip.destroyed).toBe(true)
  })

  it('opens the window on a press with no move, and keeps its place', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const f = make()
    const { chip, send } = await open(f)
    f.setCursor({ x: 120, y: 110 })
    send('chip-press')
    f.setCursor({ x: 122, y: 108 })
    vi.advanceTimersByTime(DRAG_POLL_MS)
    send('chip-release')
    expect(f.owner.restore.mock.calls).toEqual([['sample']])
    expect(f.owner.dragChip).not.toHaveBeenCalled()
    expect(chip.position).toEqual([100, 100])
  })

  it('moves with the mouse during a press, reports the end position to the owner, and does not open the window', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const f = make()
    const { chip, send } = await open(f)
    f.setCursor({ x: 120, y: 110 })
    send('chip-press')
    expect(f.bars.chipDragging('sample')).toBe(true)
    f.setCursor({ x: 180, y: 150 })
    vi.advanceTimersByTime(DRAG_POLL_MS)
    expect(chip.position).toEqual([160, 140])
    f.setCursor({ x: 200, y: 170 })
    send('chip-release')
    send('chip-release')
    expect(f.bars.chipDragging('sample')).toBe(false)
    expect(chip.position).toEqual([180, 160])
    expect(f.owner.dragChip.mock.calls).toEqual([['sample', { x: 180, y: 160 }]])
    expect(f.owner.restore).not.toHaveBeenCalled()
    vi.advanceTimersByTime(DRAG_POLL_MS * 5)
    expect(chip.position).toEqual([180, 160])
  })

  it('takes only its press and release, and the bar view can not send them', async () => {
    const f = make()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { send } = await open(f)
    send('minimise')
    send('close')
    f.send('chip-press')
    f.send('chip-release')
    expect(f.owner.minimise).not.toHaveBeenCalled()
    expect(f.owner.close).not.toHaveBeenCalled()
    expect(f.owner.restore).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(4)
    warn.mockRestore()
  })

  it('closes with its window', async () => {
    const f = make()
    const { chip } = await open(f)
    f.window.emit('closed')
    expect(chip.destroyed).toBe(true)
  })

  it('clamps a measured chip width from the smallest to the largest width', () => {
    expect(chipWidth(24)).toBe(WIDGET_CHIP_MIN_WIDTH)
    expect(chipWidth(Number.NaN)).toBe(WIDGET_CHIP_MIN_WIDTH)
    expect(chipWidth(182.1)).toBe(183)
    expect(chipWidth(420)).toBe(WIDGET_CHIP_MAX_WIDTH)
  })
})

describe('the bar protocol', () => {
  it('parses only known commands and states', () => {
    const commands = ['drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'lock', 'minimise', 'close', 'hover']
    expect(commands.map(parseBarCommand)).toEqual(commands)
    expect([undefined, 'hide', 'chip-press', 1, { kind: 'lock' }].map(parseBarCommand)).toEqual([undefined, undefined, undefined, undefined, undefined])
    expect(['chip-press', 'chip-release'].map(parseChipCommand)).toEqual(['chip-press', 'chip-release'])
    expect(['minimise', 'drag-start', undefined].map(parseChipCommand)).toEqual([undefined, undefined, undefined])
    expect(parseChipMessage({ title: 'Sample', value: '' })).toEqual({ title: 'Sample', value: '' })
    expect(parseChipMessage({ title: 'Sample' })).toBeUndefined()
    expect(parseChipMessage({ title: 3, value: '1' })).toBeUndefined()
    expect(parseBarMessage({ layer: 'normal', locked: false, menu: true, wide: true })).toEqual({ layer: 'normal', locked: false, menu: true, wide: true })
    expect(parseBarMessage({ layer: 'normal', locked: false })).toBeUndefined()
    expect(parseBarMessage({ layer: 'normal', locked: false, menu: true })).toBeUndefined()
    expect(parseBarMessage({ layer: 'normal', locked: false, menu: true, wide: 'yes' })).toBeUndefined()
    expect(parseBarMessage({ layer: 'desktop', locked: false, menu: false, wide: false })).toBeUndefined()
    expect(parseBarMessage({ layer: 'top', locked: 'yes', menu: false, wide: false })).toBeUndefined()
  })
})

describe('the window place', () => {
  const area = { x: 0, y: 30, width: 1440, height: 870 }
  const displays = [{ x: 0, y: 0, width: 1440, height: 900 }]

  it('gives one default column at the left edge of the primary display', () => {
    expect(defaultPosition(0, area, { width: 320, height: 300 })).toEqual({ x: WIDGET_GAP, y: 30 + WIDGET_GAP })
    expect(defaultPosition(1, area, { width: 320, height: 300 })).toEqual({ x: WIDGET_GAP, y: 30 + WIDGET_GAP + 316 })
    expect(defaultPosition(9, area, { width: 320, height: 300 }).y).toBe(30 + 870 - 300)
  })

  it('keeps a stored position on a display, and uses the default position off the displays, for both layers', () => {
    const data = { ...newWindowData(), position: { x: 500, y: 400 } }
    expect(placeWindow(data, 0, area, displays)).toEqual({ x: 500, y: 400 })
    expect(placeWindow({ ...data, position: { x: 3000, y: 400 } }, 0, area, displays)).toEqual({ x: WIDGET_GAP, y: 30 + WIDGET_GAP })
    expect(placeWindow({ ...data, layer: 'normal', position: undefined }, 0, area, displays)).toEqual({ x: WIDGET_GAP, y: 30 + WIDGET_GAP })
  })

  it('counts a window that overlaps a display edge as on the display', () => {
    expect(touchesDisplay({ x: 1430, y: 10, width: 320, height: 300 }, displays)).toBe(true)
    expect(touchesDisplay({ x: 1440, y: 10, width: 320, height: 300 }, displays)).toBe(false)
    expect(touchesDisplay({ x: -320, y: 10, width: 320, height: 300 }, displays)).toBe(false)
  })

  it('gives a new widget the layer top, no lock, no position, 320 by 300, no resize, and no chip', () => {
    expect(newWindowData()).toEqual({
      layer: 'top', locked: false, position: undefined, width: 320, height: 300, resizable: false, minimised: false,
      chipPosition: undefined,
    })
  })

  it('keeps a stored chip position on a display, and falls back to the window position off the displays', () => {
    const size = { width: WIDGET_CHIP_MIN_WIDTH, height: WIDGET_CHIP_HEIGHT }
    expect(placeChip({ x: 600, y: 420 }, { x: 100, y: 100 }, displays, size)).toEqual({ x: 600, y: 420 })
    expect(placeChip({ x: 3000, y: 420 }, { x: 100, y: 100 }, displays, size)).toEqual({ x: 100, y: 100 })
    expect(placeChip(undefined, { x: 100, y: 100 }, displays, size)).toEqual({ x: 100, y: 100 })
  })
})

describe('the window data of the Host', () => {
  const host = {
    layer: 'top' as const, locked: false, position: { x: 40, y: 50 }, width: 400, height: 200, resizable: true,
    minimised: false, chipPosition: undefined,
  }
  const noChip = { title: undefined, value: undefined }

  it('parses the window data of a frame, and gives the default for each missing or bad field', () => {
    expect(parseWindowData({
      shown: false, layer: 'normal', locked: true, x: -20, y: 60, chipX: 310, chipY: 220, width: 400, height: 200,
      resizable: true, minimised: true, chosen: ['x', 'y', 'chipX', 'chipY'],
    }, true, { title: 'Sample', value: '7' }))
      .toEqual({
        shown: false, layer: 'normal', locked: true, position: { x: -20, y: 60 }, chipPosition: { x: 310, y: 220 },
        width: 400, height: 200, resizable: true, minimised: true, chip: { title: 'Sample', value: '7' },
      })
    expect(parseWindowData(undefined, false)).toEqual({ ...newWindowData(), shown: false, chip: noChip })
    expect(parseWindowData({ layer: 'desktop', x: 5, chipX: 9, width: 50, height: 200, locked: 'yes', minimised: 'yes' }, undefined, { title: 4, value: '' }))
      .toEqual({ ...newWindowData(), shown: true, chip: noChip })
    expect(parseWindowData({}, true, { title: 'T'.repeat(100) }).chip.title).toBe('T'.repeat(64))
  })

  it('shows each choice that waits over the data of the Host', () => {
    expect(withPending(host, undefined)).toEqual(host)
    expect(withPending(host, { layer: 'normal', position: { x: 1, y: 2 }, chipPosition: { x: 9, y: 8 }, size: { width: 500, height: 300 } }))
      .toEqual({ ...host, layer: 'normal', position: { x: 1, y: 2 }, chipPosition: { x: 9, y: 8 }, width: 500, height: 300 })
    expect(withPending({ ...host, resizable: false }, { locked: true })).toEqual({ ...host, resizable: false, locked: true })
    expect(withPending(host, { minimised: true })).toEqual({ ...host, minimised: true })
    expect(withPending({ ...host, minimised: true }, { minimised: false })).toEqual(host)
  })

  it('sends a choice as the body of the route, and keeps only a choice that changed during the send', () => {
    expect(choiceBody({ layer: 'normal', locked: true, position: { x: 1, y: 2 }, chipPosition: { x: 7, y: 8 }, size: { width: 500, height: 300 } }))
      .toEqual({ layer: 'normal', locked: true, x: 1, y: 2, chipX: 7, chipY: 8, width: 500, height: 300 })
    expect(choiceBody({ shown: false })).toEqual({ shown: false })
    expect(choiceBody({ minimised: true })).toEqual({ minimised: true })
    expect(choiceBody({ minimised: false })).toEqual({ minimised: false })
    expect(settleChoice({ minimised: false, layer: 'normal' }, { minimised: true })).toEqual({ minimised: false, layer: 'normal' })
    expect(settleChoice({ minimised: true }, { minimised: true })).toBeUndefined()
    expect(settleChoice({ chipPosition: { x: 7, y: 8 } }, { chipPosition: { x: 7, y: 8 } })).toBeUndefined()
    expect(settleChoice({ chipPosition: { x: 9, y: 8 } }, { chipPosition: { x: 7, y: 8 } })).toEqual({ chipPosition: { x: 9, y: 8 } })
    expect(settleChoice({ shown: false, layer: 'normal' }, { shown: false })).toEqual({ layer: 'normal' })
    expect(settleChoice({ shown: false }, { layer: 'top' })).toEqual({ shown: false })
    expect(settleChoice({ layer: 'normal', position: { x: 1, y: 2 } }, { layer: 'normal', position: { x: 1, y: 2 } })).toBeUndefined()
    expect(settleChoice({ layer: 'top', locked: true }, { layer: 'normal' })).toEqual({ layer: 'top', locked: true })
    expect(settleChoice({ position: { x: 3, y: 2 } }, { position: { x: 1, y: 2 } })).toEqual({ position: { x: 3, y: 2 } })
    expect(settleChoice(undefined, { layer: 'top' })).toBeUndefined()
  })
})
