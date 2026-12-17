/**
 * The startup timeline (`startup_telemetry.timeline`, `startup_telemetry.record`), and the marks of the widget windows
 * with fakes of Electron and of the Host stream. The fakes come from `berberine-windows-abort.spec.ts`.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StartupMark, StartupTimelineOptions } from '../src/berberine-startup.ts'

const fake = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  /** One `loadURL` call. The test settles it as Electron does. */
  interface Load {
    readonly url: string
    readonly resolve: () => void
    readonly reject: (error: unknown) => void
  }
  const windows: FakeWindow[] = []
  /** The view of the page under the header (window_manager.header). Its webContents loads the page. */
  class FakeView {
    bounds = { x: 0, y: 0, width: 0, height: 0 }
    readonly loads: Load[] = []
    readonly webContents = Object.assign(new EventEmitter(), {
      loading: true,
      crashed: false,
      destroyed: false,
      setWindowOpenHandler: () => {},
      isLoading() { return this.loading },
      isCrashed() { return this.crashed },
      isDestroyed() { return this.destroyed },
      isFocused() { return false },
      focus() {},
      close() { this.destroyed = true },
      loadURL: (url: string): Promise<void> => {
        this.webContents.loading = true
        return new Promise((resolve, reject) => { this.loads.push({ url, resolve, reject }) })
      },
    })

    constructor(readonly options: Record<string, unknown>) {}
    setBounds(bounds: { x: number; y: number; width: number; height: number }) { this.bounds = bounds }
    setBackgroundColor() {}
  }
  class FakeWindow extends EventEmitter {
    visible = false
    destroyed = false
    readonly views: FakeView[] = []
    readonly contentView = { addChildView: (view: FakeView) => { this.views.push(view) } }
    /** The webContents of the window itself: it loads nothing, the page loads in its view. */
    readonly webContents = Object.assign(new EventEmitter(), { loadURL: () => { throw new Error('the window itself loads no page') } })

    constructor(readonly options: { width: number; height: number } & Record<string, unknown>) {
      super()
      windows.push(this)
    }

    /** The view of the page. */
    get page(): FakeView {
      const view = this.views[0]
      if (view === undefined) throw new Error('the window has no page view')
      return view
    }

    getContentBounds() { return { x: 0, y: 0, width: this.options.width, height: this.options.height } }
    isDestroyed() { return this.destroyed }
    destroy() { this.destroyed = true }
    isVisible() { return this.visible }
    showInactive() { this.visible = true }
    hide() { this.visible = false }
    setVisibleOnAllWorkspaces() {}
    setAlwaysOnTop() {}
    setMovable() {}
    setPosition() {}
    getPosition() { return [0, 0] }
    getSize() { return [this.options.width, this.options.height] }
  }
  /** Each list of items that the dock gets. */
  const docks: Array<readonly object[]> = []
  return { FakeWindow, FakeView, windows, docks }
})

vi.mock('electron', () => ({
  // skins.main_pages: the window fill reads the active skin, and follows the event updated.
  nativeTheme: { shouldUseDarkColors: false, on: () => {}, removeListener: () => {} },
  BrowserWindow: fake.FakeWindow,
  WebContentsView: fake.FakeView,
  screen: {
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }),
    getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1440, height: 900 } }],
    on: () => {},
  },
}))
// The bar has its own spec (berberine-window-bar.spec.ts). The sizes of the header are real (berberine-window-header.ts).
vi.mock('../src/berberine-window-bar.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../src/berberine-window-bar.ts')>(),
  WidgetWindowBars: class {
    attach() { return { setState: () => {} } }
    watch() {}
    stop() {}
  },
}))
// The dock has its own spec (berberine-dock.spec.ts).
vi.mock('../src/berberine-dock.ts', () => ({
  WidgetDock: class {
    setItems(items: readonly object[]) { fake.docks.push(items) }
    stop() {}
  },
}))

const { DesktopWidgetWindows } = await import('../src/berberine-windows.ts')
const { parseHostMark, slowestStep, StartupTimeline } = await import('../src/berberine-startup.ts')

const ORIGIN = Date.parse('2026-12-14T10:37:18.000Z')
const roots: string[] = []
let open: InstanceType<typeof DesktopWidgetWindows> | undefined

beforeEach(() => {
  vi.useFakeTimers({ now: ORIGIN + 1000 })
  fake.windows.length = 0
  fake.docks.length = 0
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  open?.stop()
  open = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const SAMPLE = { load1: 1, load5: 2, load15: 3, freeMiB: 100, totalMiB: 1000 }

/** A timeline with a fixed sample and a record file in a new folder. */
function timeline(overrides: Partial<StartupTimelineOptions> = {}): { line: InstanceType<typeof StartupTimeline>, logged: StartupMark[], file: string, warnings: string[] } {
  const root = mkdtempSync(join(tmpdir(), 'berberine-startup-'))
  roots.push(root)
  const file = join(root, 'home', 'berberine', 'startup.jsonl')
  const logged: StartupMark[] = []
  const warnings: string[] = []
  const line = new StartupTimeline({
    origin: ORIGIN,
    about: { pid: 42, version: '0.3.2', packaged: true },
    log: (mark) => { logged.push(mark) },
    warn: (text) => { warnings.push(text) },
    recordFile: () => file,
    sample: () => SAMPLE,
    ...overrides,
  })
  return { line, logged, file, warnings }
}

/** The records of the record file. */
function records(file: string): Record<string, unknown>[] {
  try {
    return readFileSync(file, 'utf8').split('\n').filter(text => text !== '').map(text => JSON.parse(text) as Record<string, unknown>)
  } catch {
    return []
  }
}

const SLUG = 'sample'

/** The Host stream: one `hello` frame that lists the slug. The stream stays open until its abort. */
function serveHello(shown: boolean): void {
  vi.stubGlobal('fetch', async (_url: URL, init: { signal: AbortSignal }) => {
    const frame = JSON.stringify({ type: 'hello', slugs: [SLUG], shown: { [SLUG]: shown } })
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`data: ${frame}\n\n`))
        init.signal.addEventListener('abort', () => { controller.error(init.signal.reason) })
      },
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  })
}

describe('startup_telemetry.timeline', () => {
  it('gives each mark its wall time and its ms since the process start, also a host mark with the time of the host', () => {
    const { line, logged } = timeline()
    line.start()
    line.hostMark({ name: 'kit-start', at: ORIGIN + 2500, extra: { deep: 1 }, note: 'x'.repeat(300) })
    expect(logged[0]).toMatchObject({ name: 'app-ready', at: ORIGIN + 1000, ms: 1000 })
    expect(logged[1]).toMatchObject({ name: 'sample', ms: 1000, ...SAMPLE })
    expect(logged[2]).toMatchObject({ name: 'kit-start', at: ORIGIN + 2500, ms: 2500 })
    expect(logged[2]).not.toHaveProperty('extra')
    expect(String(logged[2]?.note)).toHaveLength(200)
  })

  it('drops a host mark that does not parse', () => {
    expect(parseHostMark({ name: 'app-ready', at: 1 })).toBeUndefined()
    expect(parseHostMark({ name: 'kit-end', at: 'now' })).toBeUndefined()
    expect(parseHostMark(['kit-end'])).toBeUndefined()
    expect(parseHostMark(null)).toBeUndefined()
    const { line, logged } = timeline()
    line.hostMark({ name: 'nope', at: ORIGIN })
    expect(logged).toEqual([])
  })

  it('samples each 10 s until 120 s after app-ready', async () => {
    const { line, logged } = timeline()
    line.start()
    await vi.advanceTimersByTimeAsync(200_000)
    expect(logged.filter(mark => mark.name === 'sample').map(mark => mark.ms)).toEqual(Array.from({ length: 13 }, (_, n) => 1000 + n * 10_000))
  })

  it('writes one complete record when each expected window showed and the host ended the kit start and the seed install', async () => {
    const { line, file } = timeline()
    line.start()
    await vi.advanceTimersByTimeAsync(1000)
    line.mark('hello', {})
    line.hello([{ slug: 'a', expected: true }, { slug: 'b', expected: true }, { slug: 'hidden', expected: false }])
    line.windowState('hidden', 'host-hidden')
    line.windowState('a', 'not-loaded')
    await vi.advanceTimersByTimeAsync(4000)
    line.windowState('a', 'visible')
    line.windowState('b', 'not-loaded')
    await vi.advanceTimersByTimeAsync(1000)
    line.windowState('b', 'visible')
    line.hostMark({ name: 'kit-end', at: Date.now(), available: true })
    expect(records(file)).toEqual([])
    line.hostMark({ name: 'seed-end', at: Date.now(), skipped: 'off' })
    const [record, ...rest] = records(file)
    expect(rest).toEqual([])
    expect(record).toMatchObject({
      start: '2026-12-14T10:37:18.000Z', pid: 42, version: '0.3.2', packaged: true, complete: true,
      firstShownMs: 6000, allShownMs: 7000, expected: ['a', 'b'], held: [],
      slowest: { from: 'window-held a', to: 'window-show a', ms: 4000 },
    })
    line.quit()
    expect(records(file)).toHaveLength(1)
  })

  it('takes a window that the host hides after the first hello out of the expected windows', () => {
    const { line, file } = timeline()
    line.start()
    line.hello([{ slug: 'a', expected: true }, { slug: 'b', expected: true }])
    line.windowState('a', 'visible')
    line.windowState('b', 'host-hidden')
    line.hostMark({ name: 'kit-end', at: Date.now() })
    line.hostMark({ name: 'seed-end', at: Date.now() })
    expect(records(file)[0]).toMatchObject({ complete: true, expected: ['a'] })
  })

  it('writes the record at the deadline with complete false and the reason of each held window', async () => {
    const { line, file } = timeline()
    line.start()
    line.hello([{ slug: 'slow', expected: true }])
    line.windowState('slow', 'not-loaded')
    line.hostMark({ name: 'kit-end', at: Date.now() })
    line.hostMark({ name: 'seed-end', at: Date.now() })
    await vi.advanceTimersByTimeAsync(10 * 60_000 - 1)
    expect(records(file)).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(records(file)[0]).toMatchObject({ complete: false, firstShownMs: null, allShownMs: null, held: [{ slug: 'slow', reason: 'not-loaded' }] })
  })

  it('keeps the samples after the record, until 120 s after app-ready', async () => {
    const { line, file, logged } = timeline()
    line.start()
    line.hello([])
    line.hostMark({ name: 'kit-end', at: Date.now() })
    line.hostMark({ name: 'seed-end', at: Date.now() })
    expect(records(file)).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(200_000)
    expect(logged.filter(mark => mark.name === 'sample')).toHaveLength(13)
    expect((records(file)[0]?.marks as StartupMark[]).filter(mark => mark.name === 'sample')).toHaveLength(1)
  })

  it('takes a removed or minimised window out of the expected windows, and a second hello keeps the first set', () => {
    const { line, file, logged } = timeline()
    line.start()
    line.hello([{ slug: 'a', expected: true }, { slug: 'b', expected: true }, { slug: 'c', expected: true }])
    line.hello([{ slug: 'z', expected: true }])
    line.windowState('b', 'minimised')
    line.windowGone('c')
    line.windowState('a', 'visible')
    line.hostMark({ name: 'kit-end', at: Date.now() })
    line.hostMark({ name: 'seed-end', at: Date.now() })
    expect(logged.filter(mark => mark.name === 'window-held')).toMatchObject([{ slug: 'b', reason: 'minimised' }])
    expect(records(file)[0]).toMatchObject({ complete: true, expected: ['a'] })
  })

  it('writes the record at the quit with complete false, one time, and stops the samples', async () => {
    const { line, file, logged } = timeline()
    line.start()
    line.quit()
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    expect(logged.filter(mark => mark.name === 'sample')).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
    line.quit()
    expect(records(file)).toHaveLength(1)
    expect(records(file)[0]).toMatchObject({ complete: false, expected: [], held: [] })
  })

  it('with no expected window, all shown is the time of the first hello', () => {
    const { line, file } = timeline()
    line.start()
    line.hello([])
    line.hostMark({ name: 'kit-end', at: Date.now() })
    line.hostMark({ name: 'seed-end', at: Date.now() })
    expect(records(file)[0]).toMatchObject({ complete: true, allShownMs: 1000, firstShownMs: null })
  })

  it('gives one warning when the record can not be written', () => {
    const { line, warnings } = timeline({ recordFile: () => '/dev/null/startup.jsonl' })
    line.start()
    line.quit()
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^berberine-startup: the startup record was not written/u)
  })

  it('slowest: the longest gap from app-ready, with no sample', () => {
    const marks = [
      { name: 'hello', at: 0, ms: 50 }, { name: 'app-ready', at: 0, ms: 100 }, { name: 'host-spawn', at: 0, ms: 300 },
      { name: 'sample', at: 0, ms: 5000 }, { name: 'load-end', at: 0, ms: 9000, slug: 's' }, { name: 'window-show', at: 0, ms: 99_000, slug: 's' },
    ] as StartupMark[]
    expect(slowestStep(marks, 10_000)).toEqual({ from: 'host-spawn', to: 'load-end s', ms: 8700 })
    expect(slowestStep([], 1)).toBeNull()
  })
})

describe('startup_telemetry.timeline: the marks of the widget windows', () => {
  it('records window-held with the reason not-loaded for a shown window whose load did not end, and window-show when it ends', async () => {
    serveHello(true)
    const { line, logged } = timeline()
    const windows = new DesktopWidgetWindows(line)
    open = windows
    windows.hostReady('http://127.0.0.1:1', 'cookie')
    await vi.waitFor(() => { expect(fake.windows).toHaveLength(1) })
    const window = fake.windows[0]!
    const names = (): string[] => logged.map(mark => mark.name)
    expect(names()).toEqual(['stream-open', 'hello', 'window-created', 'load-start', 'window-held'])
    expect(logged.at(-1)).toMatchObject({ name: 'window-held', slug: SLUG, reason: 'not-loaded' })
    expect(window.visible).toBe(false)
    window.page.loads[0]!.resolve()
    await vi.waitFor(() => { expect(names()).toContain('window-show') })
    expect(names().slice(-2)).toEqual(['load-end', 'window-show'])
    expect(window.visible).toBe(true)
  })

  it('records window-held with the reason host-hidden for a window that the host hides, and no window-show', async () => {
    serveHello(false)
    const { line, logged } = timeline()
    const windows = new DesktopWidgetWindows(line)
    open = windows
    windows.hostReady('http://127.0.0.1:1', 'cookie')
    await vi.waitFor(() => { expect(fake.windows).toHaveLength(1) })
    fake.windows[0]!.page.loads[0]!.resolve()
    await vi.waitFor(() => { expect(logged.map(mark => mark.name)).toContain('load-end') })
    expect(logged.filter(mark => mark.name === 'window-held')).toMatchObject([{ slug: SLUG, reason: 'host-hidden' }])
    expect(logged.map(mark => mark.name)).not.toContain('window-show')
  })

  it('records stream-fail and stream-retry when the stream fails', async () => {
    vi.stubGlobal('fetch', async () => new Response('no', { status: 503 }))
    const { line, logged } = timeline()
    const windows = new DesktopWidgetWindows(line)
    open = windows
    windows.hostReady('http://127.0.0.1:1', 'cookie')
    await vi.waitFor(() => { expect(logged.map(mark => mark.name)).toContain('stream-retry') })
    expect(logged).toMatchObject([
      { name: 'stream-fail', attempt: 1, error: 'GET /api/widgets/events answered 503' },
      { name: 'stream-retry', waitMs: 500 },
    ])
  })
})
