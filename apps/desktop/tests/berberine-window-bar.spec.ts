/**
 * The header of a widget window, its more menu, its window button, its marks, its chip, the window size, and the window
 * place (window_manager.bar, window_manager.header, window_manager.pill, window_manager.move), with fakes of Electron.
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
  WidgetWindowBars, barBounds, chipWidth, menuFits, pageBounds, pageSize, windowButtonStep, windowSize, WIDGET_BAR_URL,
  WIDGET_CHIP_HEIGHT, WIDGET_CHIP_MAX_WIDTH, WIDGET_CHIP_MIN_WIDTH, WIDGET_CHIP_URL, WIDGET_HEADER_HEIGHT, WIDGET_MENU_GAP,
  WIDGET_MENU_HEIGHT, WIDGET_MENU_INSET, WIDGET_MENU_WIDTH, WINDOW_BUTTON_TOOLTIP, WINDOW_BUTTON_WAIT_MS, HOVER_POLL_MS, DRAG_POLL_MS,
  HEADER_DRAG_SLOP,
} = await import('../src/berberine-window-bar.ts')
const {
  WIDGET_BAR_IPC, parseBarCommand, parseBarMessage, parseChipCommand, parseChipMessage,
} = await import('../src/berberine-window-bar-protocol.ts')
const {
  choiceBody, defaultPosition, newWindowData, parseWindowData, placeChip, placeWindow, settleChoice, touchesDisplay,
  withPending, WIDGET_GAP,
} = await import('../src/berberine-window-place.ts')

type View = InstanceType<typeof import('electron').WebContentsView> & { visible: boolean; bounds: { width: number; height: number } }

/** A widget window of 320 by 300 points of page: the window is the header higher. */
function fakeWindow(bounds = { x: 100, y: 100, width: 320, height: 300 + WIDGET_HEADER_HEIGHT }) {
  return Object.assign(new EventEmitter(), {
    bounds,
    visible: true,
    focused: false,
    destroyed: false,
    contentView: { addChildView: vi.fn() },
    webContents: new EventEmitter(),
    isDestroyed() { return this.destroyed },
    isVisible() { return this.visible },
    isFocused() { return this.focused },
    getBounds() { return this.bounds },
    getContentBounds() { return this.bounds },
    getPosition() { return [this.bounds.x, this.bounds.y] },
  })
}

/** The header of a window with `size` of content, with the mouse far away and the state of a new widget. */
function make(size = { width: 320, height: 300 + WIDGET_HEADER_HEIGHT }) {
  const owner = {
    toggle: vi.fn(), reset: vi.fn(), close: vi.fn(), minimise: vi.fn(), restore: vi.fn(), movable: vi.fn(() => true), drag: vi.fn(),
    dragChip: vi.fn(),
  }
  const bars = new WidgetWindowBars(owner, 'bar-preload.cjs')
  let cursor = { x: -1000, y: -1000 }
  bars.cursorPoint = () => cursor
  const window = fakeWindow({ x: 100, y: 100, ...size })
  const page = new EventEmitter()
  const bar = bars.attach('sample', window as never, page as never, { layer: 'top', locked: false, title: 'Sample' })
  const view = bar.view as unknown as View
  const sender = view.webContents as unknown as { id: number; mainFrame: unknown }
  const send = (value: unknown, from: { id: number; mainFrame: unknown } = sender, frame: unknown = from.mainFrame) => {
    fake.listeners.get(WIDGET_BAR_IPC.command)?.({ sender: from, senderFrame: frame }, value)
  }
  /** The last state message of Electron main to the header page. */
  const state = () => (view.webContents as unknown as { send: ReturnType<typeof vi.fn> }).send.mock.lastCall?.[1] as
    { layer: string; locked: boolean; title: string; menu: boolean; hover: boolean; focused: boolean } | undefined
  return { owner, bars, window, page, bar, view, send, state, setCursor: (point: { x: number; y: number }) => { cursor = point } }
}

afterEach(() => { vi.useRealTimers() })

/** The header at the top of a window 320 points wide. */
const HEADER = { x: 0, y: 0, width: 320, height: WIDGET_HEADER_HEIGHT }
/** The header and the menu under it. */
const MENU = { x: 0, y: 0, width: 320, height: WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP + WIDGET_MENU_HEIGHT }
/** The header page, as its HTML. */
const PAGE = decodeURIComponent(WIDGET_BAR_URL.slice(WIDGET_BAR_URL.indexOf(',') + 1))

describe('the window size', () => {
  it('makes the window 28 points higher than the page of the window data, and puts the page under the header', () => {
    expect(WIDGET_HEADER_HEIGHT).toBe(28)
    expect(windowSize({ width: 320, height: 300 })).toEqual({ width: 320, height: 328 })
    expect(pageSize({ width: 320, height: 328 })).toEqual({ width: 320, height: 300 })
    expect(pageSize(windowSize({ width: 80, height: 80 }))).toEqual({ width: 80, height: 80 })
    expect(pageBounds({ width: 320, height: 328 })).toEqual({ x: 0, y: 28, width: 320, height: 300 })
    // The header and the page do not overlap: the page starts where the header ends.
    const header = barBounds({ width: 320, height: 328 }, false)
    expect(header.y + header.height).toBe(pageBounds({ width: 320, height: 328 }).y)
  })
})

describe('the header view', () => {
  it('sits over the top of the window as an isolated view 28 points high, the full width of the window', () => {
    const f = make()
    expect(f.window.contentView.addChildView).toHaveBeenCalledWith(f.view)
    expect(f.view.visible).toBe(true)
    expect(f.view.bounds).toEqual(HEADER)
    expect((f.view as unknown as { options: { webPreferences: Record<string, unknown> } }).options.webPreferences)
      .toMatchObject({ preload: 'bar-preload.cjs', sandbox: true, contextIsolation: true, nodeIntegration: false })
  })

  it('shows its controls while the mouse is over a shown window, and hides them when it leaves; the header stays', () => {
    vi.useFakeTimers()
    const f = make()
    f.bars.watch()
    f.setCursor({ x: 150, y: 150 })
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.state()?.hover).toBe(true)
    f.setCursor({ x: 50, y: 50 })
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.state()?.hover).toBe(false)
    expect(f.view.visible).toBe(true)
    f.setCursor({ x: 150, y: 150 })
    f.window.visible = false
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.state()?.hover).toBe(false)
  })

  it('tells the header the focus of the window, so the controls and the marks are grey in an inactive window', () => {
    const f = make()
    f.window.emit('focus')
    expect(f.state()?.focused).toBe(true)
    f.window.emit('blur')
    expect(f.state()?.focused).toBe(false)
  })
})

describe('the bar channel', () => {
  it('takes the commands only from the main frame of a header view', () => {
    const f = make()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    f.send('lock', { id: 99_999, mainFrame: {} })
    const sender = f.view.webContents as unknown as { id: number; mainFrame: unknown }
    f.send('layer', sender, { name: 'child' })
    f.send('close', sender, { name: 'child' })
    f.send('hover')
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

  it('sends the layer, the lock, the title, the menu, the hover, and the focus to the header, and only a change', () => {
    const f = make()
    const contents = f.view.webContents as unknown as { send: ReturnType<typeof vi.fn> }
    f.bar.setState({ layer: 'normal', locked: true, title: 'Counter' })
    expect(contents.send).toHaveBeenLastCalledWith(WIDGET_BAR_IPC.state, {
      layer: 'normal', locked: true, title: 'Counter', menu: false, hover: false, focused: false,
    })
    const sends = contents.send.mock.calls.length
    f.bar.setState({ layer: 'normal', locked: true, title: 'Counter' })
    expect(contents.send).toHaveBeenCalledTimes(sends)
    f.send('more')
    expect(contents.send).toHaveBeenLastCalledWith(WIDGET_BAR_IPC.state, {
      layer: 'normal', locked: true, title: 'Counter', menu: true, hover: false, focused: false,
    })
  })
})

describe('the more menu', () => {
  it('grows the view down under the header, inside the window', () => {
    const f = make()
    f.send('more')
    expect(f.view.bounds).toEqual(MENU)
    expect(f.state()?.menu).toBe(true)
    f.send('more')
    expect(f.view.bounds).toEqual(HEADER)
    expect(f.state()?.menu).toBe(false)
  })

  it('closes on a choice, and the choice reaches the owner', () => {
    for (const item of ['lock', 'layer', 'reset', 'minimise', 'close'] as const) {
      const f = make()
      f.send('more')
      f.send(item)
      expect(f.view.bounds).toEqual(HEADER)
      expect(f.state()?.menu).toBe(false)
      const called = item === 'close' ? f.owner.close : item === 'minimise' ? f.owner.minimise : item === 'reset' ? f.owner.reset : f.owner.toggle
      expect(called).toHaveBeenCalledTimes(1)
    }
  })

  it('closes with no choice on a dismiss, a press on the page, a drag on the header, and when the mouse leaves the window', () => {
    vi.useFakeTimers()
    const f = make()
    f.send('more')
    f.send('dismiss')
    expect(f.view.bounds).toEqual(HEADER)
    f.send('more')
    f.page.emit('input-event', {}, { type: 'mouseMove' })
    expect(f.view.bounds).toEqual(MENU)
    f.page.emit('input-event', {}, { type: 'mouseDown' })
    expect(f.view.bounds).toEqual(HEADER)
    f.send('more')
    f.send('drag-start')
    expect(f.view.bounds).toEqual(HEADER)
    f.send('drag-end')
    f.bars.watch()
    f.setCursor({ x: 150, y: 150 })
    vi.advanceTimersByTime(HOVER_POLL_MS)
    f.send('more')
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(MENU)
    f.setCursor({ x: 50, y: 50 })
    vi.advanceTimersByTime(HOVER_POLL_MS)
    expect(f.view.bounds).toEqual(HEADER)
    expect(f.state()?.hover).toBe(false)
    for (const called of [f.owner.toggle, f.owner.reset, f.owner.close, f.owner.minimise]) expect(called).not.toHaveBeenCalled()
  })

  it('opens the same items as a native menu when the menu does not fit the window', () => {
    for (const size of [{ width: 80, height: 108 }, { width: 200, height: 148 }, { width: 160, height: 328 }]) {
      expect(menuFits(size)).toBe(false)
      const f = make(size)
      const built = fake.menus.length
      f.bar.setState({ layer: 'normal', locked: true, title: 'Sample' })
      f.send('more')
      expect(fake.menus.length).toBe(built + 1)
      const menu = fake.menus.at(-1)!
      expect(menu.template.map(item => [item.label ?? item.type, item.checked])).toEqual([
        ['Lock Position', true], ['Show on All Desktops', false], ['separator', undefined], ['Reset Position', undefined],
        ['separator', undefined], ['Minimise', undefined], ['Close', undefined],
      ])
      // The view stays the header, and the native menu opens under the more button.
      expect(f.view.bounds).toEqual(barBounds(size, false))
      expect(menu.popup.mock.calls[0]?.[0]).toMatchObject({ window: f.window, y: WIDGET_HEADER_HEIGHT })
      for (const item of menu.template) item.click?.()
      expect(f.owner.toggle.mock.calls).toEqual([['sample', 'lock'], ['sample', 'layer']])
      expect(f.owner.reset.mock.calls).toEqual([['sample']])
      expect(f.owner.minimise.mock.calls).toEqual([['sample']])
      expect(f.owner.close.mock.calls).toEqual([['sample']])
    }
    const room = WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP + WIDGET_MENU_HEIGHT + WIDGET_MENU_INSET
    const wide = WIDGET_MENU_WIDTH + 2 * WIDGET_MENU_INSET
    expect(menuFits({ width: wide, height: room })).toBe(true)
    expect(menuFits({ width: wide - 1, height: room })).toBe(false)
    expect(menuFits({ width: wide, height: room - 1 })).toBe(false)
    expect(menuFits({ width: 320, height: 328 })).toBe(true)
  })

  it('closes the menu in the window when the window becomes too small for it', () => {
    const f = make()
    f.send('more')
    expect(f.view.bounds).toEqual(MENU)
    f.window.bounds = { ...f.window.bounds, width: 80, height: 108 }
    f.window.emit('resize')
    expect(f.view.bounds).toEqual({ x: 0, y: 0, width: 80, height: WIDGET_HEADER_HEIGHT })
  })

  it('stays inside a small window', () => {
    expect(barBounds({ width: 80, height: 108 }, true)).toEqual({ x: 0, y: 0, width: 80, height: 108 })
    expect(barBounds({ width: 80, height: 20 }, false)).toEqual({ x: 0, y: 0, width: 80, height: 20 })
  })
})

describe('the click rule of the window button', () => {
  it('waits 300 ms after a first click, closes on a second click in that time, and minimises when the wait ends', () => {
    expect(WINDOW_BUTTON_WAIT_MS).toBe(300)
    const first = windowButtonStep(undefined, { kind: 'click', at: 1000 })
    expect(first).toEqual({ waitEnds: 1300, action: undefined })
    expect(windowButtonStep(first.waitEnds, { kind: 'click', at: 1299 })).toEqual({ waitEnds: undefined, action: 'close' })
    expect(windowButtonStep(first.waitEnds, { kind: 'wait-end' })).toEqual({ waitEnds: undefined, action: 'minimise' })
    // A click after the end of a wait whose timer did not run yet: the first click minimises.
    expect(windowButtonStep(first.waitEnds, { kind: 'click', at: 1300 })).toEqual({ waitEnds: undefined, action: 'minimise' })
    expect(windowButtonStep(undefined, { kind: 'wait-end' })).toEqual({ waitEnds: undefined, action: undefined })
  })

  it('minimises the window on a single click only after the wait of 300 ms', () => {
    vi.useFakeTimers()
    const f = make()
    f.send('window-button')
    vi.advanceTimersByTime(WINDOW_BUTTON_WAIT_MS - 1)
    expect(f.owner.minimise).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(f.owner.minimise.mock.calls).toEqual([['sample']])
    vi.advanceTimersByTime(1000)
    expect(f.owner.minimise).toHaveBeenCalledTimes(1)
    expect(f.owner.close).not.toHaveBeenCalled()
  })

  it('closes the window on a double click, and does not minimise it', () => {
    vi.useFakeTimers()
    const f = make()
    f.send('window-button')
    vi.advanceTimersByTime(150)
    f.send('window-button')
    expect(f.owner.close.mock.calls).toEqual([['sample']])
    vi.advanceTimersByTime(1000)
    expect(f.owner.minimise).not.toHaveBeenCalled()
    expect(f.owner.close).toHaveBeenCalledTimes(1)
  })

  it('takes two clicks further apart than the wait as two single clicks, also on a locked window', () => {
    vi.useFakeTimers()
    const f = make()
    f.owner.movable.mockReturnValue(false)
    f.send('window-button')
    vi.advanceTimersByTime(WINDOW_BUTTON_WAIT_MS + 100)
    f.send('window-button')
    vi.advanceTimersByTime(WINDOW_BUTTON_WAIT_MS)
    expect(f.owner.minimise).toHaveBeenCalledTimes(2)
    expect(f.owner.close).not.toHaveBeenCalled()
  })

  it('starts no wait for a third click of the double click that closed the window, so the hidden window does not minimise', () => {
    vi.useFakeTimers()
    const f = make()
    // The owner hides the window at a Close, as the windows module does.
    f.owner.close.mockImplementation(() => {
      f.window.visible = false
      f.window.emit('hide')
    })
    f.send('window-button')
    vi.advanceTimersByTime(100)
    f.send('window-button')
    // The third click was in the queue of the header before the window hid.
    f.send('window-button')
    vi.advanceTimersByTime(1000)
    expect(f.owner.close).toHaveBeenCalledTimes(1)
    expect(f.owner.minimise).not.toHaveBeenCalled()
  })

  it('takes the further clicks of the gesture that closed the window as part of it, also while the window still shows', () => {
    vi.useFakeTimers()
    const f = make()
    f.send('window-button')
    vi.advanceTimersByTime(100)
    f.send('window-button')
    for (let click = 0; click < 3; click += 1) {
      vi.advanceTimersByTime(WINDOW_BUTTON_WAIT_MS - 50)
      f.send('window-button')
    }
    vi.advanceTimersByTime(1000)
    expect(f.owner.close).toHaveBeenCalledTimes(1)
    expect(f.owner.minimise).not.toHaveBeenCalled()
    // A click after the end of the gesture is a new single click.
    f.send('window-button')
    vi.advanceTimersByTime(WINDOW_BUTTON_WAIT_MS)
    expect(f.owner.minimise).toHaveBeenCalledTimes(1)
  })

  it('starts no wait for a click while the window is hidden', () => {
    vi.useFakeTimers()
    const f = make()
    f.window.visible = false
    f.send('window-button')
    f.send('window-button')
    vi.advanceTimersByTime(1000)
    expect(f.owner.minimise).not.toHaveBeenCalled()
    expect(f.owner.close).not.toHaveBeenCalled()
  })

  it('drops the wait when the window closes', () => {
    vi.useFakeTimers()
    const f = make()
    f.send('window-button')
    f.window.emit('closed')
    vi.advanceTimersByTime(1000)
    expect(f.owner.minimise).not.toHaveBeenCalled()
  })

  it('drops the wait at a drag that starts in the wait: the window does not minimise during the drag', () => {
    vi.useFakeTimers()
    const f = make()
    f.setCursor({ x: 130, y: 110 })
    f.send('window-button')
    vi.advanceTimersByTime(100)
    f.send('drag-start')
    f.setCursor({ x: 190, y: 155 })
    vi.advanceTimersByTime(WINDOW_BUTTON_WAIT_MS)
    expect(f.owner.minimise).not.toHaveBeenCalled()
    f.send('drag-end')
    vi.advanceTimersByTime(1000)
    expect(f.owner.minimise).not.toHaveBeenCalled()
    expect(f.owner.drag).toHaveBeenLastCalledWith('sample', { x: 160, y: 145 }, true, { x: 100, y: 100 })
  })

  it('drops the wait at Close in the wait: the window closes and does not minimise', () => {
    vi.useFakeTimers()
    const f = make()
    f.send('window-button')
    vi.advanceTimersByTime(100)
    f.send('close')
    vi.advanceTimersByTime(1000)
    expect(f.owner.close.mock.calls).toEqual([['sample']])
    expect(f.owner.minimise).not.toHaveBeenCalled()
  })

  it('drops the wait at each other command in the wait', () => {
    for (const command of ['more', 'dismiss', 'layer', 'lock', 'reset', 'minimise', 'header-double-click']) {
      vi.useFakeTimers()
      const f = make()
      f.send('window-button')
      vi.advanceTimersByTime(100)
      f.send(command)
      vi.advanceTimersByTime(1000)
      // Only the command itself can minimise: Minimise and the double click on the drag area, one time each.
      expect(f.owner.minimise).toHaveBeenCalledTimes(command === 'minimise' || command === 'header-double-click' ? 1 : 0)
      vi.useRealTimers()
    }
  })

  it('keeps the wait at the release of a press, which comes between the two clicks of a double click', () => {
    vi.useFakeTimers()
    const f = make()
    f.send('window-button')
    f.send('drag-end')
    vi.advanceTimersByTime(100)
    f.send('drag-end')
    f.send('window-button')
    vi.advanceTimersByTime(1000)
    expect(f.owner.close.mock.calls).toEqual([['sample']])
    expect(f.owner.minimise).not.toHaveBeenCalled()
  })

  it('drops the wait when the window hides in the wait, as at a Hide of the panel', () => {
    vi.useFakeTimers()
    const f = make()
    f.send('window-button')
    vi.advanceTimersByTime(100)
    f.window.emit('hide')
    vi.advanceTimersByTime(1000)
    expect(f.owner.minimise).not.toHaveBeenCalled()
    expect(f.owner.close).not.toHaveBeenCalled()
  })
})

describe('the header page', () => {
  it('keeps its CSP with no script, and has the window button, the title, the marks, and the more button in order', () => {
    expect(PAGE).toContain('content="default-src \'none\'; style-src \'unsafe-inline\'"')
    expect(PAGE).not.toMatch(/<script/i)
    const at = (name: string) => PAGE.indexOf(`data-bar="${name}"`)
    const order = ['header', 'window-button', 'title', 'layer-mark', 'lock-mark', 'more', 'menu', 'lock', 'layer', 'reset', 'minimise', 'close']
    expect(order.map(at).every(index => index > -1)).toBe(true)
    expect(order.map(at)).toEqual([...order.map(at)].sort((a, b) => a - b))
    // No red and yellow circles (window_manager.header).
    expect(PAGE).not.toMatch(/#FF5F57|#FEBC2E/i)
  })

  it('shows a mark only while its setting is on, and the controls only on hover or while the menu is open', () => {
    expect(PAGE).toContain('[data-bar=layer-mark],[data-bar=lock-mark]{width:16px;display:none}')
    expect(PAGE).toContain('[data-layer=top] [data-bar=layer-mark],[data-locked=true] [data-bar=lock-mark],')
    expect(PAGE).toContain('[data-bar=window-button]{width:20px;display:none}')
    expect(PAGE).toContain('[data-hover=true] [data-bar=window-button]{display:flex}')
    expect(PAGE).toContain('[data-bar=more]{width:20px;visibility:hidden}')
    expect(PAGE).toContain('[data-hover=true] [data-bar=more],[data-menu=true] [data-bar=more]{visibility:visible}')
    expect(PAGE).toContain('[data-focused=false] [data-bar=header] button{color:var(--muted)}')
  })

  it('keeps a mark that the operator clicked off in its place with no ink, so no other control moves under the mouse', () => {
    // The preload sets data-ghost on a clicked mark until the mouse leaves the header (berberine-window-bar-preload).
    expect(PAGE).toContain('[data-bar=layer-mark][data-ghost],[data-bar=lock-mark][data-ghost]{display:flex}')
    expect(PAGE).toContain('[data-layer=normal] [data-bar=layer-mark][data-ghost],[data-locked=false] [data-bar=lock-mark][data-ghost]{opacity:0}')
    // The more button keeps its place at rest (visibility, not display), so the marks do not move when the controls show.
    expect(PAGE).not.toContain('[data-bar=more]{width:20px;display:none}')
  })

  it('gives the title the space that the controls and the marks leave, with an ellipsis when it is cut', () => {
    expect(PAGE).toContain('display:grid;grid-template-columns:minmax(max-content,1fr) minmax(0,max-content) minmax(max-content,1fr)')
    const title = /\[data-bar=title\]\{([^}]*)\}/.exec(PAGE)?.[1] ?? ''
    expect(title).toContain('min-width:0')
    expect(title).toContain('overflow:hidden')
    expect(title).toContain('text-overflow:ellipsis')
    expect(title).toContain('white-space:nowrap')
    expect(title).toContain('pointer-events:none')
    expect(title).not.toMatch(/position:absolute|left:|right:/)
    // The three columns: the window button, the title, and the marks with the more button.
    const at = (name: string) => PAGE.indexOf(`data-bar="${name}"`)
    expect([at('start'), at('window-button'), at('title'), at('end'), at('layer-mark')]).toEqual([...[at('start'), at('window-button'), at('title'), at('end'), at('layer-mark')]].sort((a, b) => a - b))
  })

  it('gives each control and each mark a tooltip that says what a click does', () => {
    const tip = (name: string) => new RegExp(`data-bar="${name}"[^>]* title="([^"]+)"`).exec(PAGE)?.[1]
    expect(tip('window-button')).toBe(WINDOW_BUTTON_TOOLTIP)
    expect(WINDOW_BUTTON_TOOLTIP).toBe('Click to minimise. Double-click to close.')
    expect(tip('lock-mark')).toMatch(/click to unlock/i)
    expect(tip('layer-mark')).toMatch(/click to show it only on this desktop/i)
    expect(tip('more')).toMatch(/click/i)
  })

  it('names the menu items Lock Position, Show on All Desktops, Reset Position, Minimise, and Close', () => {
    const item = /role="menuitem(?:checkbox)?" data-bar="([a-z]+)"[^>]*>.*?<span>([^<]+)<\/span>/g
    const items = [...PAGE.matchAll(item)].map(match => [match[1], match[2]])
    expect(items).toEqual([['lock', 'Lock Position'], ['layer', 'Show on All Desktops'], ['reset', 'Reset Position'], ['minimise', 'Minimise'], ['close', 'Close']])
  })
})

describe('a drag on the header', () => {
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

  it('does not move the window for a jitter of the slop, so a press and a release with a small move store no position', () => {
    vi.useFakeTimers()
    expect(HEADER_DRAG_SLOP).toBe(3)
    const f = make()
    f.setCursor({ x: 130, y: 110 })
    f.send('drag-start')
    f.setCursor({ x: 133, y: 107 })
    vi.advanceTimersByTime(DRAG_POLL_MS * 3)
    f.send('drag-end')
    expect(f.owner.drag).not.toHaveBeenCalled()
  })

  it('moves the window by the full move of the mouse once the mouse passes the slop', () => {
    vi.useFakeTimers()
    const f = make()
    f.setCursor({ x: 130, y: 110 })
    f.send('drag-start')
    f.setCursor({ x: 134, y: 110 })
    vi.advanceTimersByTime(DRAG_POLL_MS)
    expect(f.owner.drag).toHaveBeenLastCalledWith('sample', { x: 104, y: 100 }, false, { x: 100, y: 100 })
    // Back inside the slop: the window still follows.
    f.setCursor({ x: 131, y: 110 })
    f.send('drag-end')
    expect(f.owner.drag).toHaveBeenLastCalledWith('sample', { x: 101, y: 100 }, true, { x: 100, y: 100 })
  })

  it('minimises at a double click on the drag area, unless one of its two presses moved the window', () => {
    vi.useFakeTimers()
    const f = make()
    f.setCursor({ x: 130, y: 110 })
    const press = (to: { x: number; y: number }) => {
      f.send('drag-start')
      f.setCursor(to)
      vi.advanceTimersByTime(DRAG_POLL_MS)
      f.send('drag-end')
    }
    // Two presses with a jitter of one point: no move, so the double click minimises.
    press({ x: 131, y: 110 })
    press({ x: 131, y: 111 })
    f.send('header-double-click')
    expect(f.owner.drag).not.toHaveBeenCalled()
    expect(f.owner.minimise).toHaveBeenCalledTimes(1)
    // A second press that moves the window: the double click does not minimise.
    press({ x: 131, y: 111 })
    press({ x: 170, y: 140 })
    f.send('header-double-click')
    expect(f.owner.minimise).toHaveBeenCalledTimes(1)
    // A first press that moved the window: the double click does not minimise either.
    press({ x: 200, y: 160 })
    press({ x: 200, y: 160 })
    f.send('header-double-click')
    expect(f.owner.minimise).toHaveBeenCalledTimes(1)
    // Two later presses with no move: the double click minimises again.
    press({ x: 200, y: 160 })
    press({ x: 200, y: 160 })
    f.send('header-double-click')
    expect(f.owner.minimise).toHaveBeenCalledTimes(2)
  })

  it('ends the drag when the window hides', () => {
    vi.useFakeTimers()
    const f = make()
    f.setCursor({ x: 130, y: 110 })
    f.send('drag-start')
    f.window.emit('hide')
    expect(f.bars.dragging('sample')).toBe(false)
    f.setCursor({ x: 190, y: 155 })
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

  it('takes only its press and release, and the header view can not send them', async () => {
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
    const commands = [
      'drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'lock', 'reset', 'minimise', 'close', 'window-button', 'header-double-click',
    ]
    expect(commands.map(parseBarCommand)).toEqual(commands)
    expect([undefined, 'hide', 'hover', 'chip-press', 1, { kind: 'lock' }].map(parseBarCommand)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined])
    expect(['chip-press', 'chip-release'].map(parseChipCommand)).toEqual(['chip-press', 'chip-release'])
    expect(['minimise', 'drag-start', undefined].map(parseChipCommand)).toEqual([undefined, undefined, undefined])
    expect(parseChipMessage({ title: 'Sample', value: '' })).toEqual({ title: 'Sample', value: '' })
    expect(parseChipMessage({ title: 'Sample' })).toBeUndefined()
    expect(parseChipMessage({ title: 3, value: '1' })).toBeUndefined()
    const message = { layer: 'normal', locked: false, title: 'Sample', menu: true, hover: true, focused: false }
    expect(parseBarMessage(message)).toEqual(message)
    expect(parseBarMessage({ ...message, title: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, hover: 'yes' })).toBeUndefined()
    expect(parseBarMessage({ ...message, focused: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, layer: 'desktop' })).toBeUndefined()
    expect(parseBarMessage({ ...message, locked: 'yes' })).toBeUndefined()
    expect(parseBarMessage(null)).toBeUndefined()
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
