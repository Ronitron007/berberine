/**
 * The size paths of a widget window (window_manager.data, window_manager.header, window_manager.move), with fakes of
 * Electron and of the Host stream: the size of the window data is the size of the page, and the window is the header
 * higher. The checks cover the open, a `window_set` of the size, a resize by the operator, a Turn off and Turn on, and
 * the limits of 80 and 4096 points.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  const windows: FakeWindow[] = []
  /** The view of the page under the header. Its page loads at once. */
  class FakeView {
    bounds = { x: 0, y: 0, width: 0, height: 0 }
    readonly webContents = Object.assign(new EventEmitter(), {
      setWindowOpenHandler: () => {},
      isLoading: () => false,
      isCrashed: () => false,
      isDestroyed: () => false,
      isFocused: () => false,
      focus() {},
      close() {},
      loadURL: async (_url: string) => {},
    })

    constructor(readonly options: Record<string, unknown>) {}
    setBounds(bounds: { x: number; y: number; width: number; height: number }) { this.bounds = bounds }
    /** The last fill that Electron main set (skins.surfaces). */
    fill: string | undefined
    setBackgroundColor(color: string) { this.fill = color }
  }
  class FakeWindow extends EventEmitter {
    visible = false
    destroyed = false
    resizable: boolean
    size: [number, number]
    position: [number, number]
    /** Each size that Electron main set with setSize. */
    readonly sizes: [number, number][] = []
    readonly views: FakeView[] = []
    readonly contentView = { addChildView: (view: FakeView) => { this.views.push(view) } }
    readonly webContents = new EventEmitter()

    constructor(readonly options: { x: number; y: number; width: number; height: number; resizable: boolean } & Record<string, unknown>) {
      super()
      this.size = [options.width, options.height]
      this.position = [options.x, options.y]
      this.resizable = options.resizable
      windows.push(this)
    }

    /** The view of the page. */
    get page(): FakeView {
      const view = this.views[0]
      if (view === undefined) throw new Error('the window has no page view')
      return view
    }

    getContentBounds() { return { x: 0, y: 0, width: this.size[0], height: this.size[1] } }
    getBounds() { return { x: this.position[0], y: this.position[1], width: this.size[0], height: this.size[1] } }
    getSize() { return this.size }
    getPosition() { return this.position }
    setSize(width: number, height: number) {
      this.size = [width, height]
      this.sizes.push([width, height])
      this.emit('resize')
    }

    setPosition(x: number, y: number) { this.position = [x, y] }
    setResizable(value: boolean) { this.resizable = value }
    isDestroyed() { return this.destroyed }
    destroy() {
      this.destroyed = true
      this.emit('closed')
    }

    isVisible() { return this.visible }
    showInactive() { this.visible = true }
    hide() { this.visible = false }
    setVisibleOnAllWorkspaces() {}
    setAlwaysOnTop() {}
    setMovable() {}
  }
  return { FakeWindow, FakeView, windows }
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
    dragging() { return false }
  },
}))
// The dock has its own spec (berberine-dock.spec.ts).
vi.mock('../src/berberine-dock.ts', () => ({ WidgetDock: class { setItems() {} stop() {} } }))

const { DesktopWidgetWindows } = await import('../src/berberine-windows.ts')

const SLUG = 'sized'

/** The Host: its stream, which the test feeds frame by frame, and each body of `POST /api/widget-windows/<slug>`. */
const host: { stream: ReadableStreamDefaultController<Uint8Array> | undefined; posts: unknown[] } = {
  stream: undefined,
  posts: [],
}
let open: InstanceType<typeof DesktopWidgetWindows> | undefined

/** Send one frame on the stream of the Host. */
function push(frame: object): void {
  host.stream?.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`))
}

/** The window data of the slug in a frame of the Host: a page of `width` by `height` that resizes. */
function sized(width: number, height: number): Record<string, unknown> {
  return { layer: 'top', locked: false, width, height, resizable: true, minimised: false, chosen: [] }
}

/** Start the windows with a Host whose `hello` lists the slug with `window`. Gives the window of the slug. */
async function start(window: Record<string, unknown>): Promise<InstanceType<typeof fake.FakeWindow>> {
  vi.stubGlobal('fetch', async (_url: URL, init: { method?: string; body?: string; signal: AbortSignal }) => {
    if (init.method === 'POST') {
      host.posts.push(JSON.parse(String(init.body)))
      return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } })
    }
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        host.stream = controller
        push({ type: 'hello', slugs: [SLUG], shown: { [SLUG]: true }, windows: { [SLUG]: window } })
        init.signal.addEventListener('abort', () => { controller.error(init.signal.reason) })
      },
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  })
  const windows = new DesktopWidgetWindows()
  open = windows
  windows.setPages({ root: '/profile/berberine-widgets', pages: new Map() })
  windows.hostReady('http://127.0.0.1:1', 'cookie')
  await vi.waitFor(() => { expect(fake.windows.at(-1)?.visible).toBe(true) })
  return fake.windows.at(-1)!
}

beforeEach(() => {
  fake.windows.length = 0
  host.stream = undefined
  host.posts.length = 0
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  open?.stop()
  open = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the size of a widget window', () => {
  it('opens the window 28 points higher than the page of its record, with the limits of 80 and 4096 for the page', async () => {
    const window = await start(sized(400, 200))
    expect(window.options).toMatchObject({ width: 400, height: 228, resizable: true })
    expect(window.options).toMatchObject({ minWidth: 80, minHeight: 108, maxWidth: 4096, maxHeight: 4124 })
    expect(window.page.bounds).toEqual({ x: 0, y: 28, width: 400, height: 200 })
    // skins.surfaces: the page view has the card colour of the active skin, the light skin here.
    expect(window.page.fill).toBe('#F4F5F6')
  })

  it('takes a size of an agent (window_set) as the page size, and the window grows by the header', async () => {
    const window = await start(sized(400, 200))
    push({ type: 'window', slug: SLUG, shown: true, window: sized(500, 300) })
    await vi.waitFor(() => { expect(window.sizes.at(-1)).toEqual([500, 328]) })
    expect(window.page.bounds).toEqual({ x: 0, y: 28, width: 500, height: 300 })
    // The size of an agent is not an operator choice: nothing goes to the route.
    expect(host.posts).toEqual([])
  })

  it('stores the page size after a resize of the operator, and the frame of that size does not resize the window again', async () => {
    const window = await start(sized(400, 200))
    window.size = [640, 428]
    window.emit('resize')
    window.emit('resized')
    await vi.waitFor(() => { expect(host.posts).toEqual([{ width: 640, height: 400 }]) })
    expect(window.page.bounds).toEqual({ x: 0, y: 28, width: 640, height: 400 })
    push({ type: 'window', slug: SLUG, shown: true, window: { ...sized(640, 400), chosen: ['width', 'height'] } })
    await new Promise((resolve) => { setTimeout(resolve, 50) })
    expect(window.sizes).toEqual([])
    expect(window.size).toEqual([640, 428])
  })

  it('stores no size after a resize of a window that does not resize', async () => {
    const window = await start({ ...sized(400, 200), resizable: false })
    window.size = [640, 428]
    window.emit('resized')
    await new Promise((resolve) => { setTimeout(resolve, 50) })
    expect(host.posts).toEqual([])
  })

  it('opens the window again with the size of the record after a Turn off and a Turn on', async () => {
    const first = await start(sized(400, 200))
    push({ type: 'removed', slug: SLUG })
    await vi.waitFor(() => { expect(first.destroyed).toBe(true) })
    push({ type: 'added', slug: SLUG, shown: true, window: { ...sized(640, 400), chosen: ['width', 'height'] } })
    await vi.waitFor(() => { expect(fake.windows).toHaveLength(2) })
    const second = fake.windows[1]!
    expect(second.options).toMatchObject({ width: 640, height: 428 })
    expect(second.page.bounds).toEqual({ x: 0, y: 28, width: 640, height: 400 })
  })

  it('takes a page of 80 and of 4096 points, and a size outside them gives the default page of 320 by 300', async () => {
    const window = await start(sized(400, 200))
    push({ type: 'window', slug: SLUG, shown: true, window: sized(80, 80) })
    await vi.waitFor(() => { expect(window.sizes.at(-1)).toEqual([80, 108]) })
    push({ type: 'window', slug: SLUG, shown: true, window: sized(4096, 4096) })
    await vi.waitFor(() => { expect(window.sizes.at(-1)).toEqual([4096, 4124]) })
    push({ type: 'window', slug: SLUG, shown: true, window: sized(79, 300) })
    await vi.waitFor(() => { expect(window.sizes.at(-1)).toEqual([320, 328]) })
    push({ type: 'window', slug: SLUG, shown: true, window: sized(4096, 4097) })
    await new Promise((resolve) => { setTimeout(resolve, 50) })
    expect(window.sizes.at(-1)).toEqual([320, 328])
    expect(window.sizes).toEqual([[80, 108], [4096, 4124], [320, 328]])
  })
})
