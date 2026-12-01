/**
 * The pill of a widget window, its more menu, and its window place (window_manager.bar, window_manager.pill,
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
  return { listeners, nextId: () => nextId++, views: [] as unknown[], menus }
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
  return {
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
  WidgetWindowBars, barBounds, menuFits, WIDGET_BAR_HEIGHT, WIDGET_MENU_GAP, WIDGET_MENU_HEIGHT, WIDGET_MENU_WIDTH, WIDGET_PILL_INSET,
  WIDGET_PILL_WIDTH,
  HOVER_POLL_MS, DRAG_POLL_MS,
} = await import('../src/deepwidgets-window-bar.ts')
const { WIDGET_BAR_IPC, parseBarCommand, parseBarMessage } = await import('../src/deepwidgets-window-bar-protocol.ts')
const {
  choiceBody, defaultPosition, newWindowData, parseWindowData, placeWindow, settleChoice, touchesDisplay, withPending, WIDGET_GAP,
} = await import('../src/deepwidgets-window-place.ts')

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
  const owner = { toggle: vi.fn(), close: vi.fn(), movable: vi.fn(() => true), drag: vi.fn() }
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
    expect(contents.send).toHaveBeenLastCalledWith(WIDGET_BAR_IPC.state, { layer: 'normal', locked: true, menu: false })
    f.send('more')
    expect(contents.send).toHaveBeenLastCalledWith(WIDGET_BAR_IPC.state, { layer: 'normal', locked: true, menu: true })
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
    for (const item of ['layer', 'lock', 'close'] as const) {
      const f = make()
      f.send('more')
      f.send(item)
      expect(f.view.bounds).toEqual(PILL)
      expect(menuOf(f)?.menu).toBe(false)
      expect(item === 'close' ? f.owner.close : f.owner.toggle).toHaveBeenCalledTimes(1)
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
        ['Keep on top', false], ['Lock position', true], ['separator', undefined], ['Close', undefined],
      ])
      // The view stays the pill, and the native menu opens under it.
      const pill = barBounds(size, false)
      expect(f.view.bounds).toEqual(pill)
      expect(menu.popup.mock.calls[0]?.[0]).toMatchObject({ window: f.window, x: pill.x, y: pill.y + pill.height + WIDGET_MENU_GAP })
      for (const item of menu.template) item.click?.()
      expect(f.owner.toggle.mock.calls).toEqual([['sample', 'layer'], ['sample', 'lock']])
      expect(f.owner.close.mock.calls).toEqual([['sample']])
    }
    expect(menuFits({ width: 174, height: 131 })).toBe(true)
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

describe('the bar protocol', () => {
  it('parses only known commands and states', () => {
    const commands = ['drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'lock', 'close']
    expect(commands.map(parseBarCommand)).toEqual(commands)
    expect([undefined, 'hide', 'minimise', 1, { kind: 'lock' }].map(parseBarCommand)).toEqual([undefined, undefined, undefined, undefined, undefined])
    expect(parseBarMessage({ layer: 'normal', locked: false, menu: true })).toEqual({ layer: 'normal', locked: false, menu: true })
    expect(parseBarMessage({ layer: 'normal', locked: false })).toBeUndefined()
    expect(parseBarMessage({ layer: 'desktop', locked: false, menu: false })).toBeUndefined()
    expect(parseBarMessage({ layer: 'top', locked: 'yes', menu: false })).toBeUndefined()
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

  it('gives a new widget the layer top, no lock, no position, 320 by 300, and no resize', () => {
    expect(newWindowData()).toEqual({ layer: 'top', locked: false, position: undefined, width: 320, height: 300, resizable: false })
  })
})

describe('the window data of the Host', () => {
  const host = { layer: 'top' as const, locked: false, position: { x: 40, y: 50 }, width: 400, height: 200, resizable: true }

  it('parses the window data of a frame, and gives the default for each missing or bad field', () => {
    expect(parseWindowData({ shown: false, layer: 'normal', locked: true, x: -20, y: 60, width: 400, height: 200, resizable: true, chosen: ['x', 'y'] }, true))
      .toEqual({ shown: false, layer: 'normal', locked: true, position: { x: -20, y: 60 }, width: 400, height: 200, resizable: true })
    expect(parseWindowData(undefined, false)).toEqual({ ...newWindowData(), shown: false })
    expect(parseWindowData({ layer: 'desktop', x: 5, width: 50, height: 200, locked: 'yes' }, undefined)).toEqual({ ...newWindowData(), shown: true })
  })

  it('shows each choice that waits over the data of the Host', () => {
    expect(withPending(host, undefined)).toEqual(host)
    expect(withPending(host, { layer: 'normal', position: { x: 1, y: 2 }, size: { width: 500, height: 300 } }))
      .toEqual({ ...host, layer: 'normal', position: { x: 1, y: 2 }, width: 500, height: 300 })
    expect(withPending({ ...host, resizable: false }, { locked: true })).toEqual({ ...host, resizable: false, locked: true })
  })

  it('sends a choice as the body of the route, and keeps only a choice that changed during the send', () => {
    expect(choiceBody({ layer: 'normal', locked: true, position: { x: 1, y: 2 }, size: { width: 500, height: 300 } }))
      .toEqual({ layer: 'normal', locked: true, x: 1, y: 2, width: 500, height: 300 })
    expect(choiceBody({ shown: false })).toEqual({ shown: false })
    expect(settleChoice({ shown: false, layer: 'normal' }, { shown: false })).toEqual({ layer: 'normal' })
    expect(settleChoice({ shown: false }, { layer: 'top' })).toEqual({ shown: false })
    expect(settleChoice({ layer: 'normal', position: { x: 1, y: 2 } }, { layer: 'normal', position: { x: 1, y: 2 } })).toBeUndefined()
    expect(settleChoice({ layer: 'top', locked: true }, { layer: 'normal' })).toEqual({ layer: 'top', locked: true })
    expect(settleChoice({ position: { x: 3, y: 2 } }, { position: { x: 1, y: 2 } })).toEqual({ position: { x: 3, y: 2 } })
    expect(settleChoice(undefined, { layer: 'top' })).toBeUndefined()
  })
})
