/**
 * The rejected loads of a widget window (agent_library.serving.failures), with fakes of Electron and of the Host
 * stream. The fake window emits the document events in the order of a standalone test of Electron 44.7.0. Also the
 * windows that the global keys act on (window_manager.shortcuts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WidgetPages } from '../src/berberine-origin.ts'

const fake = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  /** One `loadURL` call. The test settles it as Electron does. */
  interface Load {
    readonly url: string
    readonly resolve: () => void
    readonly reject: (error: unknown) => void
  }
  const windows: FakeWindow[] = []
  class FakeWindow extends EventEmitter {
    visible = false
    destroyed = false
    readonly loads: Load[] = []
    readonly webContents = Object.assign(new EventEmitter(), {
      loading: true,
      crashed: false,
      setWindowOpenHandler: () => {},
      isLoading() { return this.loading },
      isCrashed() { return this.crashed },
    })

    constructor(readonly options: Record<string, unknown>) {
      super()
      windows.push(this)
    }

    loadURL(url: string): Promise<void> {
      this.webContents.loading = true
      return new Promise((resolve, reject) => { this.loads.push({ url, resolve, reject }) })
    }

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
    getSize() { return [320, 300] }
  }
  /** Each chip that a bar shows, or undefined for no chip. */
  const chips: Array<object | undefined> = []
  return { FakeWindow, windows, chips }
})

vi.mock('electron', () => ({
  BrowserWindow: fake.FakeWindow,
  screen: {
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }),
    getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1440, height: 900 } }],
    on: () => {},
  },
}))
// The bar has its own spec (berberine-window-bar.spec.ts).
vi.mock('../src/berberine-window-bar.ts', () => ({
  // The chip sizes of berberine-window-bar.ts, for the place of a chip.
  WIDGET_CHIP_HEIGHT: 28,
  WIDGET_CHIP_MIN_WIDTH: 64,
  WidgetWindowBars: class {
    attach() { return { setState: () => {}, setChip: (chip: object | undefined) => { fake.chips.push(chip) } } }
    watch() {}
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
/** Longer than the waits of a rejected load (`LOAD_FAILURE_SETTLE_MS`, two times). */
const SETTLE_MS = 1000
/** The render process of the fake documents. Each new document gets its own render frame, as in Electron 44. */
const PROCESS = 4
const FIRST_FRAME = 1
const SECOND_FRAME = 8

let open: InstanceType<typeof DesktopWidgetWindows> | undefined

/** The error of a rejected `loadURL`, with the fields that Electron gives it. */
function loadError(errno: number, code: string, url: string): Error {
  return Object.assign(new Error(`${code} (${String(errno)}) loading '${url}'`), { errno, code, url })
}

/**
 * The abort of a document that a load replaced, as Electron 44 gives it to the newer load: its `did-fail-load` has an
 * empty description, so `code` is empty, and `url` is the URL of the replaced document.
 */
function replacedAbort(url: string): Error {
  return loadError(-3, '', url)
}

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

/** A main-frame document commits in its render frame. */
function commit(window: FakeWindow, url: string, frame: number): void {
  window.webContents.emit('did-frame-navigate', {}, url, 200, 'OK', true, PROCESS, frame)
}

/** The main-frame document of a render frame ends its load. */
function finish(window: FakeWindow, frame: number): void {
  window.webContents.emit('did-frame-finish-load', {}, true, PROCESS, frame)
}

/** The late abort of the replaced document of a render frame: its `did-fail-load` with errno -3. */
function lateAbort(window: FakeWindow, url: string, frame: number): void {
  window.webContents.emit('did-fail-load', {}, -3, '', url, true, PROCESS, frame)
}

/** An error page replaces the document, in another render process. */
function errorPage(window: FakeWindow, url: string): void {
  window.webContents.emit('did-fail-provisional-load', {}, -2, 'ERR_FAILED', url, true, PROCESS + 1, 4)
  window.webContents.emit('did-fail-load', {}, -2, 'ERR_FAILED', url, true, PROCESS + 1, 4)
}

/** The window stops loading. */
function stop(window: FakeWindow): void {
  window.webContents.loading = false
  window.webContents.emit('did-stop-loading', {})
}

/** The renderer of the window ends: one failure of the page. */
function crash(window: FakeWindow): void {
  window.webContents.crashed = true
  window.webContents.emit('render-process-gone', {}, { reason: 'crashed' })
}

function urls(window: FakeWindow): string[] {
  return window.loads.map(load => load.url)
}

/**
 * Open the window of the slug with the page state `before`. Its first document commits and still loads. Then the page
 * state `after` makes the window load again, and Electron rejects the first load with the abort of the second.
 */
async function switchWindow(before: WidgetPages, after: WidgetPages, shown = true): Promise<FakeWindow> {
  serveHello(shown)
  const windows = new DesktopWidgetWindows()
  open = windows
  windows.setPages(before)
  windows.hostReady('http://127.0.0.1:1', 'cookie')
  await vi.waitFor(() => { expect(fake.windows).toHaveLength(1) })
  const window = fake.windows[0]!
  commit(window, window.loads[0]!.url, FIRST_FRAME)
  windows.setPages(after)
  expect(window.loads).toHaveLength(2)
  window.loads[0]!.reject(loadError(-3, 'ERR_ABORTED', window.loads[1]!.url))
  return window
}

/** The second load commits and ends its load, the replaced document sends its abort, and the load rejects with it. */
async function abortedButLoaded(window: FakeWindow, error: Error): Promise<void> {
  commit(window, window.loads[1]!.url, SECOND_FRAME)
  lateAbort(window, window.loads[0]!.url, FIRST_FRAME)
  finish(window, SECOND_FRAME)
  window.loads[1]!.reject(error)
  await vi.advanceTimersByTimeAsync(0)
  stop(window)
  await vi.advanceTimersByTimeAsync(SETTLE_MS)
}

beforeEach(() => {
  vi.useFakeTimers()
  fake.windows.length = 0
  fake.chips.length = 0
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
    // No failure counted: the first crash loads the page one more time, not the shell with the notice.
    crash(window)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE])
  })

  it('with the URL of the shell, when the page loads in a window that the operator hid: no failure, and the window stays hidden', async () => {
    const window = await switchWindow(NO_PAGE, WITH_PAGE, false)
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
    window.loads[1]!.reject(replacedAbort(SHELL))
    await vi.advanceTimersByTimeAsync(0)
    stop(window)
    await vi.advanceTimersByTimeAsync(SETTLE_MS)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE])
    expect(window.visible).toBe(false)
    // The second failure in 60 s loads the shared shell with the notice.
    crash(window)
    expect(urls(window)).toEqual([SHELL, PAGE, PAGE, FAILED])
  })

  it('when the renderer ends during the wait: one failure, and the window does not show', async () => {
    const window = await switchWindow(NO_PAGE, WITH_PAGE)
    commit(window, PAGE, SECOND_FRAME)
    lateAbort(window, SHELL, FIRST_FRAME)
    finish(window, SECOND_FRAME)
    window.loads[1]!.reject(replacedAbort(SHELL))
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
    window.loads[1]!.reject(loadError(-2, 'ERR_FAILED', PAGE))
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
    window.loads[1]!.reject(loadError(-2, 'ERR_FAILED', SHELL))
    await vi.advanceTimersByTimeAsync(SETTLE_MS)
    expect(window.destroyed).toBe(true)
  })
})

describe('the windows of the global keys (window_manager.shortcuts)', () => {
  it('gives each window with its shown state, and their Minimise makes the window a chip', async () => {
    serveHello(true)
    const windows = new DesktopWidgetWindows()
    open = windows
    windows.setPages(NO_PAGE)
    windows.hostReady('http://127.0.0.1:1', 'cookie')
    await vi.waitFor(() => { expect(fake.windows).toHaveLength(1) })
    const window = fake.windows[0]!
    window.visible = true
    const before = windows.shortcutWindows()
    expect(before.windows).toEqual([{ slug: SLUG, shown: true, minimised: false, window }])
    // Minimise all must minimise: a Minimise with false would open a chip, and this window would stay as it is.
    before.minimise(SLUG)
    expect(windows.shortcutWindows().windows[0]!.minimised).toBe(true)
    expect(window.visible).toBe(false)
    expect(fake.chips.at(-1)).toMatchObject({ title: SLUG })
  })
})
