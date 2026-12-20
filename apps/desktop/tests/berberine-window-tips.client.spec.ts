// @vitest-environment jsdom
/**
 * The tooltip view of the header of a widget window (window_manager.header, the items Tooltips and Tooltip view, plan
 * row wm.mark_tips). The page is the real header page of berberine-window-bar.ts with the real bar preload, and the bars
 * are the real WidgetWindowBars of Electron main. Fakes of Electron join them: the state messages of Electron main reach
 * the preload, the commands of the preload reach Electron main, and executeJavaScript runs on the page. jsdom has no
 * layout, so the rects of the controls come from a small model of the header row of a window 320 points wide.
 */
import { EventEmitter } from 'node:events'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  /** The listener of Electron main on each channel, and of the preload on each channel. */
  main: new Map<string, (event: unknown, value: unknown) => void>(),
  page: new Map<string, (event: unknown, value: unknown) => void>(),
  /** The header view of the test, and its webContents: the only sender of the preload. */
  view: undefined as { bounds: { x: number; y: number; width: number; height: number } } | undefined,
  contents: undefined as (import('node:events').EventEmitter & { mainFrame: unknown, executeJavaScript: (code: string) => Promise<unknown> }) | undefined,
}))

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  const { runInThisContext } = await import('node:vm')
  class FakeView {
    bounds = { x: 0, y: 0, width: 0, height: 0 }
    readonly webContents = Object.assign(new EventEmitter(), {
      id: 1,
      mainFrame: { name: 'main' },
      isDestroyed: () => false,
      loadURL: vi.fn(async () => {}),
      close: vi.fn(),
      setWindowOpenHandler: vi.fn(),
      // Electron main sends each state message to the preload on the page.
      send: (channel: string, value: unknown) => { fake.page.get(channel)?.({}, value) },
      // The page has no script: Electron main runs the script of the label on it.
      executeJavaScript: async (code: string): Promise<unknown> => runInThisContext(code),
    })
    constructor() {
      fake.view = this
      fake.contents = this.webContents
    }
    setBounds(bounds: { x: number; y: number; width: number; height: number }) { this.bounds = bounds }
    setBackgroundColor = vi.fn()
  }
  return {
    WebContentsView: FakeView,
    Menu: { buildFromTemplate: () => ({ popup: vi.fn() }) },
    ipcMain: { on: (channel: string, listener: (event: unknown, value: unknown) => void) => { fake.main.set(channel, listener) } },
    ipcRenderer: {
      on: (channel: string, listener: (event: unknown, value: unknown) => void) => { fake.page.set(channel, listener) },
      // Each command of the preload reaches Electron main from the main frame of the header view.
      send: (channel: string, value: unknown) => {
        const sender = fake.contents
        fake.main.get(channel)?.({ sender, senderFrame: sender?.mainFrame }, value)
      },
    },
    screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
  }
})

const { WidgetWindowBars, HOVER_POLL_MS, WIDGET_BAR_URL } = await import('../src/berberine-window-bar.ts')
const { WIDGET_HEADER_HEIGHT } = await import('../src/berberine-window-header.ts')
const { TIP_DELAY_MS } = await import('../src/berberine-window-tips.ts')

/** The texts of the spec (window_manager.header). */
const TIPS = {
  'window-button': 'Click to minimise.',
  'lock-mark': 'Position locked. Click to unlock.',
  'layer-mark': 'Shows on all desktops. Click to show it only on this desktop.',
  more: 'Click for the window menu.',
} as const
type Control = keyof typeof TIPS

/** The window: 320 points wide, with a page of 300 points under the header, at 100, 100 on the screen. */
const WINDOW = { x: 100, y: 100, width: 320, height: 300 + WIDGET_HEADER_HEIGHT }
type Rect = { x: number; y: number; width: number; height: number }

const at = (name: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(`[data-bar="${name}"]`)
  if (element === null) throw new Error(`the header page has no ${name}`)
  return element
}
const tip = (): HTMLElement => at('tip')
const shows = (element: Element): boolean => getComputedStyle(element).display !== 'none'

/**
 * The rect of each control in the header row, as Chromium lays it out: the window button at the left while it shows,
 * and from the right edge the more button (which keeps its place at rest), the all-desktops mark, and the lock mark
 * while they show. The label: 5.5 points for each character, at most 240 and the width of the window less 8, 21 high,
 * at the left of its style, 2 points under the header.
 */
function layout(element: Element): Rect {
  const name = element instanceof HTMLElement ? element.dataset.bar : undefined
  if (name === 'tip') {
    const width = Math.min(Math.ceil((element.textContent ?? '').length * 5.5), 240, WINDOW.width - 8)
    return { x: Number.parseFloat((element as HTMLElement).style.left || '4'), y: WIDGET_HEADER_HEIGHT + 2, width, height: 21 }
  }
  if (name === undefined || !shows(element)) return { x: 0, y: 0, width: 0, height: 0 }
  if (name === 'presence') return { x: 160, y: 2, width: 90, height: 24 }
  if (name === 'window-button') return { x: 4, y: 4, width: 20, height: 20 }
  let right = WINDOW.width - 4
  for (const item of ['more', 'layer-mark', 'lock-mark'] as const) {
    if (!shows(at(item))) continue
    const width = item === 'more' ? 20 : 16
    right -= width
    if (item === name) return { x: right, y: 4, width, height: 20 }
  }
  return { x: 0, y: 0, width: 0, height: 0 }
}

beforeAll(async () => {
  const html = decodeURIComponent(WIDGET_BAR_URL.slice(WIDGET_BAR_URL.indexOf(',') + 1))
  const page = new DOMParser().parseFromString(html, 'text/html')
  document.replaceChild(document.adoptNode(page.documentElement), document.documentElement)
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: WINDOW.width })
  Object.defineProperty(globalThis, 'innerWidth', { configurable: true, value: WINDOW.width })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const { x, y, width, height } = layout(this)
    return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) }
  })
  await import('../src/preload-widget-bar.ts')
  window.dispatchEvent(new Event('DOMContentLoaded'))
})

/** The bars of the running test: each test stops them at its end, so one label shows at a time. */
let live: InstanceType<typeof WidgetWindowBars> | undefined

afterEach(() => {
  live?.stop()
  live = undefined
  vi.useRealTimers()
})

/** A header of a window with no focus, locked, with the layer top, and the mouse far away. */
function make() {
  vi.useFakeTimers()
  const owner = {
    toggleLayer: vi.fn(), reset: vi.fn(), minimise: vi.fn(), movable: vi.fn(() => false), drag: vi.fn(), unlock: vi.fn(),
  }
  const window = Object.assign(new EventEmitter(), {
    destroyed: false, visible: true,
    contentView: { addChildView: vi.fn() },
    isDestroyed() { return this.destroyed },
    isVisible() { return this.visible },
    isFocused: () => false,
    getBounds: () => WINDOW,
    getContentBounds: () => WINDOW,
    getPosition: () => [WINDOW.x, WINDOW.y],
  })
  const bars = new WidgetWindowBars(owner, 'bar-preload.cjs')
  live = bars
  let cursor = { x: -1000, y: -1000 }
  bars.cursorPoint = () => cursor
  bars.attach('sample', window as never, new EventEmitter() as never, { layer: 'top', title: 'Sample' })
  const view = fake.view
  const contents = fake.contents
  if (view === undefined || contents === undefined) throw new Error('the bars made no header view')
  contents.emit('did-finish-load')
  bars.watch()
  /** Put the mouse on a point of the window, in points of the window, and let one hover check read it. */
  const pointAt = async (point: { x: number; y: number }) => {
    cursor = { x: WINDOW.x + point.x, y: WINDOW.y + point.y }
    await vi.advanceTimersByTimeAsync(HOVER_POLL_MS)
  }
  /** Put the mouse on the page, so the header shows its controls, and then on the middle of a control. */
  const onControl = async (name: Control) => {
    await pointAt({ x: 160, y: 200 })
    const { x, y, width, height } = at(name).getBoundingClientRect()
    await pointAt({ x: x + width / 2, y: y + height / 2 })
  }
  return { owner, bars, window, view, contents, pointAt, onControl, away: () => { cursor = { x: -1000, y: -1000 } } }
}

/** The label as it shows: its text and its rect, or null while it hides. */
const label = (): { text: string; box: Rect } | null => tip().hidden ? null : { text: tip().textContent ?? '', box: tip().getBoundingClientRect() }

describe('the tooltip view of the header (window_manager.header)', () => {
  it('has no title attribute on a control or a mark: each keeps its tooltip for the label, and its aria-label', () => {
    for (const name of Object.keys(TIPS) as Control[]) {
      expect(at(name).hasAttribute('title')).toBe(false)
      expect(at(name).dataset.tip).toBe(TIPS[name])
      expect(at(name).getAttribute('aria-label')).toBeTruthy()
    }
    expect(tip().getAttribute('role')).toBe('tooltip')
    expect(tip().hidden).toBe(true)
  })

  it.each(Object.keys(TIPS) as Control[])('shows the label of %s after a hover of 500 ms in a window with no focus, inside the window', async (name) => {
    const f = make()
    await f.onControl(name)
    expect(document.querySelector<HTMLElement>('[data-berberine-bar]')?.dataset.focused).toBe('false')
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS - 1)
    expect(label()).toBeNull()
    expect(f.view.bounds.height).toBe(WIDGET_HEADER_HEIGHT)
    await vi.advanceTimersByTimeAsync(1)
    const shown = label()
    expect(shown?.text).toBe(TIPS[name])
    // The label is under the header, inside the window, and the header view grows down to hold it.
    expect(shown?.box.y).toBeGreaterThanOrEqual(WIDGET_HEADER_HEIGHT)
    expect(shown?.box.x).toBeGreaterThanOrEqual(4)
    expect((shown?.box.x ?? 0) + (shown?.box.width ?? 0)).toBeLessThanOrEqual(WINDOW.width - 4)
    expect(f.view.bounds).toEqual({ x: 0, y: 0, width: WINDOW.width, height: (shown?.box.y ?? 0) + (shown?.box.height ?? 0) })
    f.away()
    await vi.advanceTimersByTimeAsync(HOVER_POLL_MS)
    expect(label()).toBeNull()
    expect(f.view.bounds.height).toBe(WIDGET_HEADER_HEIGHT)
  })

  it('aligns the label to the right near the right edge, and to the control at the left', async () => {
    const f = make()
    await f.onControl('layer-mark')
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS)
    const right = label()?.box
    expect((right?.x ?? 0) + (right?.width ?? 0)).toBe(WINDOW.width - 4)
    await f.onControl('window-button')
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS)
    expect(label()?.box.x).toBe(4)
  })

  it('keeps the label while the pointer moves on the control, and hides it when the pointer leaves the control', async () => {
    const f = make()
    await f.onControl('lock-mark')
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS)
    const mark = at('lock-mark').getBoundingClientRect()
    await f.pointAt({ x: mark.x + 2, y: mark.y + 2 })
    expect(label()?.text).toBe(TIPS['lock-mark'])
    // The title is the drag area: no control, so the label hides, and no other label shows there.
    await f.pointAt({ x: 160, y: 14 })
    expect(label()).toBeNull()
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS * 2)
    expect(label()).toBeNull()
    expect(f.view.bounds.height).toBe(WIDGET_HEADER_HEIGHT)
  })

  it('shows one label at a time: the next control after a rest gets its own label', async () => {
    const f = make()
    await f.onControl('lock-mark')
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS)
    const mark = at('layer-mark').getBoundingClientRect()
    await f.pointAt({ x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 })
    expect(label()).toBeNull()
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS)
    expect(label()?.text).toBe(TIPS['layer-mark'])
    expect(document.querySelectorAll('[role=tooltip]')).toHaveLength(1)
  })

  it('hides the label when the operator clicks, and shows no label while the menu is open', async () => {
    const f = make()
    await f.onControl('more')
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS)
    expect(label()?.text).toBe(TIPS.more)
    at('more').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(label()).toBeNull()
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS * 2)
    expect(label()).toBeNull()
    expect(f.view.bounds.height).toBeGreaterThan(WIDGET_HEADER_HEIGHT + 100)
  })

  it('draws no label for a mark that keeps its place after a click, until the mouse leaves the header', async () => {
    const f = make()
    await f.onControl('layer-mark')
    at('layer-mark').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(f.owner.toggleLayer).toHaveBeenCalledOnce()
    const mark = at('layer-mark').getBoundingClientRect()
    await f.pointAt({ x: mark.x + 2, y: mark.y + 2 })
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS * 2)
    expect(at('layer-mark').dataset.ghost).toBeDefined()
    expect(label()).toBeNull()
    at('header').dispatchEvent(new MouseEvent('pointerleave'))
  })

  it('hides the label when the window hides', async () => {
    const f = make()
    await f.onControl('window-button')
    await vi.advanceTimersByTimeAsync(TIP_DELAY_MS)
    expect(label()).not.toBeNull()
    f.window.visible = false
    f.window.emit('hide')
    await vi.advanceTimersByTimeAsync(0)
    expect(label()).toBeNull()
    expect(f.view.bounds.height).toBe(WIDGET_HEADER_HEIGHT)
  })
})

it('shows all agents without focus and clears the visible tip when the host disconnects', async () => {
  const f = make()
  f.bars.setWatchers({ sample: [{ harness: 'Claude Code', count: 2 }, { harness: 'Codex', count: 1 }] })
  expect(at('harness').textContent).toBe('Claude Code +1')
  await f.pointAt({ x: 163, y: 10 })
  await vi.advanceTimersByTimeAsync(TIP_DELAY_MS)
  expect(label()?.text).toBe('Listening: Claude Code (2), Codex')
  f.bars.setWatchers({ sample: [{ harness: 'Codex', count: 1 }] })
  await vi.advanceTimersByTimeAsync(HOVER_POLL_MS + TIP_DELAY_MS)
  expect(label()?.text).toBe('Listening: Codex')
  f.bars.setWatchers({})
  await vi.advanceTimersByTimeAsync(HOVER_POLL_MS)
  expect(label()).toBeNull()
  expect(shows(at('presence'))).toBe(false)
})

it.each(['lock-mark', 'layer-mark'] as const)('keeps the %s label under a still pointer when the listening agents change', async (name) => {
  const f = make()
  await f.onControl(name)
  await vi.advanceTimersByTimeAsync(TIP_DELAY_MS)
  expect(label()?.text).toBe(TIPS[name])
  f.bars.setWatchers({ sample: [{ harness: 'Codex', count: 1 }] })
  await vi.advanceTimersByTimeAsync(HOVER_POLL_MS)
  expect(label()?.text).toBe(TIPS[name])
  f.bars.setWatchers({})
  await vi.advanceTimersByTimeAsync(HOVER_POLL_MS)
  expect(label()?.text).toBe(TIPS[name])
})

it('drops a presence label still being found when the listeners end', async () => {
  const f = make()
  f.bars.setWatchers({ sample: [{ harness: 'Codex', count: 1 }] })
  await f.pointAt({ x: 163, y: 10 })
  // Hold the answer of the first label script, as a slow renderer would, while its result is already decided.
  const { contents } = f
  const run = contents.executeJavaScript
  let release = () => {}
  contents.executeJavaScript = (code) => {
    contents.executeJavaScript = run
    const answer = run(code)
    return new Promise((resolve) => { release = () => { resolve(answer) } })
  }
  await vi.advanceTimersByTimeAsync(TIP_DELAY_MS)
  f.bars.setWatchers({})
  release()
  await vi.advanceTimersByTimeAsync(HOVER_POLL_MS + TIP_DELAY_MS)
  expect(label()).toBeNull()
  expect(f.view.bounds.height).toBe(WIDGET_HEADER_HEIGHT)
})
