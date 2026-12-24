import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WidgetPages } from '../src/berberine-origin.ts'

const fake = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  interface Load {
    readonly url: string
    readonly resolve: () => void
    readonly reject: (error: unknown) => void
  }
  const windows: FakeWindow[] = []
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
    readonly webContents = Object.assign(new EventEmitter(), { loadURL: () => { throw new Error('the window itself loads no page') } })

    constructor(readonly options: { width: number; height: number } & Record<string, unknown>) {
      super()
      windows.push(this)
    }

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
    setBackgroundColor() {}
    setMovable() {}
    setPosition() {}
    getPosition() { return [0, 0] }
    getSize() { return [this.options.width, this.options.height] }
  }
  const docks: Array<readonly object[]> = []
  return { FakeWindow, FakeView, windows, docks }
})

vi.mock('electron', () => ({
  nativeTheme: { shouldUseDarkColors: false, on: () => {}, removeListener: () => {} },
  BrowserWindow: fake.FakeWindow,
  WebContentsView: fake.FakeView,
  screen: {
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }),
    getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1440, height: 900 } }],
    on: () => {},
  },
}))
vi.mock('../src/berberine-window-bar.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../src/berberine-window-bar.ts')>(),
  WidgetWindowBars: class {
    attach() { return { setState: () => {}, load: () => {}, unload: () => {} } }
    watch() {}
    stop() {}
  },
}))
vi.mock('../src/berberine-dock.ts', () => ({
  WidgetDock: class {
    setItems(items: readonly object[]) { fake.docks.push(items) }
    stop() {}
  },
}))

const { DesktopWidgetWindows } = await import('../src/berberine-windows.ts')
const { widgetUrl } = await import('../src/berberine-origin.ts')

type FakeWindow = InstanceType<typeof fake.FakeWindow>

const SLUG = 'create-window'
const SHELL = widgetUrl(SLUG, 'shell')
const PAGE = widgetUrl(SLUG, 'page')
const FAILED = widgetUrl(SLUG, 'failed')
const ROOT = '/profile/berberine-widgets'
const WITH_PAGE: WidgetPages = { root: ROOT, pages: new Map([[SLUG, 'stamp-1']]) }
const NEW_PAGE: WidgetPages = { root: ROOT, pages: new Map([[SLUG, 'stamp-2']]) }
const NO_PAGE: WidgetPages = { root: ROOT, pages: new Map() }
const SETTLE_MS = 1000
const PROCESS = 4
const FIRST_FRAME = 1
const SECOND_FRAME = 8

let open: InstanceType<typeof DesktopWidgetWindows> | undefined

function loadError(errno: number, code: string, url: string): Error {
  return Object.assign(new Error(`${code} (${String(errno)}) loading '${url}'`), { errno, code, url })
}

function replacedAbort(url: string): Error {
  return loadError(-3, '', url)
}

function serveHello(minimised: boolean): void {
  vi.stubGlobal('fetch', async (_url: URL, init: { signal: AbortSignal }) => {
    const frame = JSON.stringify({ type: 'hello', slugs: [SLUG], windows: { [SLUG]: { minimised } } })
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`data: ${frame}\n\n`))
        init.signal.addEventListener('abort', () => { controller.error(init.signal.reason) })
      },
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  })
}

function commit(window: FakeWindow, url: string, frame: number): void {
  window.page.webContents.emit('did-frame-navigate', {}, url, 200, 'OK', true, PROCESS, frame)
}

function finish(window: FakeWindow, frame: number): void {
  window.page.webContents.emit('did-frame-finish-load', {}, true, PROCESS, frame)
}

function lateAbort(window: FakeWindow, url: string, frame: number): void {
  window.page.webContents.emit('did-fail-load', {}, -3, '', url, true, PROCESS, frame)
}

function errorPage(window: FakeWindow, url: string): void {
  window.page.webContents.emit('did-fail-provisional-load', {}, -2, 'ERR_FAILED', url, true, PROCESS + 1, 4)
  window.page.webContents.emit('did-fail-load', {}, -2, 'ERR_FAILED', url, true, PROCESS + 1, 4)
}

function stop(window: FakeWindow): void {
  window.page.webContents.loading = false
  window.page.webContents.emit('did-stop-loading', {})
}

function crash(window: FakeWindow): void {
  window.page.webContents.crashed = true
  window.page.webContents.emit('render-process-gone', {}, { reason: 'crashed' })
}

function urls(window: FakeWindow): string[] {
  return window.page.loads.map(load => load.url)
}

function loadsOf(window: FakeWindow): FakeWindow['page']['loads'] {
  return window.page.loads
}

async function switchWindow(before: WidgetPages, after: WidgetPages, minimised = false): Promise<FakeWindow> {
  serveHello(minimised)
  const windows = new DesktopWidgetWindows()
  open = windows
  windows.setPages(before)
  windows.hostReady('http://127.0.0.1:1', 'cookie')
  await vi.waitFor(() => { expect(fake.windows).toHaveLength(1) })
  const window = fake.windows[0]!
  commit(window, loadsOf(window)[0]!.url, FIRST_FRAME)
  windows.setPages(after)
  expect(loadsOf(window)).toHaveLength(2)
  loadsOf(window)[0]!.reject(loadError(-3, 'ERR_ABORTED', loadsOf(window)[1]!.url))
  return window
}

async function abortedButLoaded(window: FakeWindow, error: Error): Promise<void> {
  commit(window, loadsOf(window)[1]!.url, SECOND_FRAME)
  lateAbort(window, loadsOf(window)[0]!.url, FIRST_FRAME)
  finish(window, SECOND_FRAME)
  loadsOf(window)[1]!.reject(error)
  await vi.advanceTimersByTimeAsync(0)
  stop(window)
  await vi.advanceTimersByTimeAsync(SETTLE_MS)
}

beforeEach(() => {
  vi.useFakeTimers()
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
})

describe('a load of the page of a slug that rejects with errno -3', () => {
  it.each([
    ['an empty code', replacedAbort(SHELL)],
    ['the code ERR_ABORTED', loadError(-3, 'ERR_ABORTED', SHELL)],
  ])('with %s and the URL of the shell, when the page loads: no failure, and the window shows', async (_code, error) => {
    const window = await switchWindow(NO_PAGE, WITH_PAGE)
    await abortedButLoaded(window, error)
    expect(urls(window)).toEqual([SHELL, PAGE])
    expect(window.visible).toBe(true)
    crash(window)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE])
  })

  it('with the URL of the shell, when the page loads in a minimised window: no failure, and the window does not show', async () => {
    const window = await switchWindow(NO_PAGE, WITH_PAGE, true)
    await abortedButLoaded(window, replacedAbort(SHELL))
    expect(urls(window)).toEqual([SHELL, PAGE])
    expect(window.visible).toBe(false)
    crash(window)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE])
  })

  it('with the URL of the page itself, when a load of the same page replaced the first one and the page loads: no failure', async () => {
    const window = await switchWindow(WITH_PAGE, NEW_PAGE)
    expect(urls(window)).toEqual([PAGE, PAGE])
    await abortedButLoaded(window, replacedAbort(PAGE))
    expect(urls(window)).toEqual([PAGE, PAGE])
    expect(window.visible).toBe(true)
    crash(window)
    expect(urls(window)).toEqual([PAGE, PAGE, PAGE])
  })

  it('when the page does not load: one failure', async () => {
    const window = await switchWindow(NO_PAGE, WITH_PAGE)
    lateAbort(window, SHELL, FIRST_FRAME)
    errorPage(window, PAGE)
    loadsOf(window)[1]!.reject(replacedAbort(SHELL))
    await vi.advanceTimersByTimeAsync(0)
    stop(window)
    await vi.advanceTimersByTimeAsync(SETTLE_MS)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE])
    expect(window.visible).toBe(false)
    crash(window)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE, FAILED])
  })

  it('when the renderer ends during the wait: one failure, and the window does not show', async () => {
    const window = await switchWindow(NO_PAGE, WITH_PAGE)
    commit(window, PAGE, SECOND_FRAME)
    lateAbort(window, SHELL, FIRST_FRAME)
    finish(window, SECOND_FRAME)
    loadsOf(window)[1]!.reject(replacedAbort(SHELL))
    await vi.advanceTimersByTimeAsync(0)
    crash(window)
    stop(window)
    await vi.advanceTimersByTimeAsync(SETTLE_MS)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE])
    expect(window.visible).toBe(false)
    crash(window)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE, FAILED])
  })

  it('counts one failure for another error', async () => {
    const window = await switchWindow(NO_PAGE, WITH_PAGE)
    loadsOf(window)[1]!.reject(loadError(-2, 'ERR_FAILED', PAGE))
    await vi.advanceTimersByTimeAsync(SETTLE_MS)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE])
    crash(window)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE, FAILED])
  })
})

describe('a load of the shared shell', () => {
  it('that rejects with errno -3 and loads keeps the window, and the window shows', async () => {
    const window = await switchWindow(WITH_PAGE, NO_PAGE)
    expect(urls(window)).toEqual([PAGE, SHELL])
    await abortedButLoaded(window, replacedAbort(PAGE))
    expect(window.destroyed).toBe(false)
    expect(window.visible).toBe(true)
  })

  it('that rejects with another error destroys the window, as before', async () => {
    const window = await switchWindow(WITH_PAGE, NO_PAGE)
    loadsOf(window)[1]!.reject(loadError(-2, 'ERR_FAILED', SHELL))
    await vi.advanceTimersByTimeAsync(SETTLE_MS)
    expect(window.destroyed).toBe(true)
  })
})

describe('the window of a slug', () => {
  it('is 28 points higher than the page of its window data, and loads the page in a view under the header', async () => {
    serveHello(false)
    const windows = new DesktopWidgetWindows()
    open = windows
    windows.setPages(NO_PAGE)
    windows.hostReady('http://127.0.0.1:1', 'cookie')
    await vi.waitFor(() => { expect(fake.windows).toHaveLength(1) })
    const window = fake.windows[0]!
    expect(window.options).toMatchObject({ width: 320, height: 328, minWidth: 80, minHeight: 108, maxWidth: 4096, maxHeight: 4124 })
    expect(window.views).toHaveLength(1)
    expect(window.page.bounds).toEqual({ x: 0, y: 28, width: 320, height: 300 })
    expect(window.page.options).toMatchObject({ webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true } })
    expect(urls(window)).toEqual([SHELL])
    loadsOf(window)[0]!.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(window.visible).toBe(true)
  })
})

describe('the windows of the global keys (window_manager.shortcuts)', () => {
  it('gives each window with its minimised state, and their Minimise puts the window in the dock', async () => {
    serveHello(false)
    const windows = new DesktopWidgetWindows()
    open = windows
    windows.setPages(NO_PAGE)
    windows.hostReady('http://127.0.0.1:1', 'cookie')
    await vi.waitFor(() => { expect(fake.windows).toHaveLength(1) })
    const window = fake.windows[0]!
    window.visible = true
    const before = windows.shortcutWindows()
    expect(before.windows).toEqual([{ slug: SLUG, minimised: false, window }])
    before.minimise(SLUG)
    expect(windows.shortcutWindows().windows[0]!.minimised).toBe(true)
    expect(window.visible).toBe(false)
    expect(fake.docks.at(-1)).toMatchObject([{ slug: SLUG, title: SLUG }])
  })
})
