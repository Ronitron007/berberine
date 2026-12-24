import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  type Command = (event: unknown, value: unknown) => void
  let nextId = 1
  class FakeView {
    closed = false
    loads = 0
    readonly sent: Record<string, unknown>[] = []
    readonly webContents = Object.assign(new EventEmitter(), {
      id: nextId++,
      mainFrame: { name: 'main' },
      setWindowOpenHandler: () => {},
      isLoading: () => false,
      isCrashed: () => false,
      isDestroyed: () => this.closed,
      isFocused: () => false,
      focus: () => {},
      close: () => { this.closed = true },
      loadURL: async (_url: string) => { this.loads += 1 },
      send: (_channel: string, message: Record<string, unknown>) => { this.sent.push(message) },
      executeJavaScript: async () => null,
    })

    constructor(readonly options: { webPreferences: { preload?: string } }) { views.push(this) }
    get isHeader() { return this.options.webPreferences.preload !== undefined }
    setBounds() {}
    setBackgroundColor() {}
  }
  class FakeWindow extends EventEmitter {
    visible = false
    destroyed = false
    focused = false
    shows = 0
    children: FakeView[] = []
    readonly contentView = {
      addChildView: (view: FakeView) => { this.children.push(view) },
      removeChildView: (view: FakeView) => { this.children = this.children.filter(item => item !== view) },
    }

    constructor(readonly options: { x: number; y: number; width: number; height: number }) {
      super()
      windows.push(this)
    }

    getBounds() { return { x: 0, y: 0, width: this.options.width, height: this.options.height } }
    getContentBounds() { return this.getBounds() }
    getSize() { return [this.options.width, this.options.height] }
    getPosition() { return [0, 0] }
    setSize() {}
    setPosition() {}
    setResizable() {}
    setMovable() {}
    setVisibleOnAllWorkspaces() {}
    setAlwaysOnTop() {}
    isDestroyed() { return this.destroyed }
    isVisible() { return this.visible }
    isFocused() { return this.focused }
    show() { this.visible = true }
    showInactive() {
      this.visible = true
      this.shows += 1
    }

    focus() {
      this.focused = true
      this.emit('focus')
    }

    hide() {
      this.visible = false
      this.focused = false
      this.emit('blur')
      this.emit('hide')
    }

    destroy() {
      this.destroyed = true
      this.emit('closed')
    }
  }
  const windows: FakeWindow[] = []
  const views: FakeView[] = []
  const commands = new Map<string, Command>()
  const dock: { open: (slug: string) => void } = { open: () => {} }
  return { FakeWindow, FakeView, windows, views, commands, dock }
})

vi.mock('electron', () => ({
  app: { isActive: () => true, focus: () => {}, on: () => {}, off: () => {} },
  nativeTheme: { shouldUseDarkColors: false, on: () => {}, removeListener: () => {} },
  BrowserWindow: fake.FakeWindow,
  WebContentsView: fake.FakeView,
  Menu: { buildFromTemplate: () => ({ popup: () => {} }) },
  ipcMain: { on: (channel: string, listener: (event: unknown, value: unknown) => void) => { fake.commands.set(channel, listener) } },
  screen: {
    getCursorScreenPoint: () => ({ x: 5, y: 5 }),
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }),
    getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1440, height: 900 } }],
    on: () => {},
  },
}))
vi.mock('../src/berberine-dock.ts', () => ({
  WidgetDock: class {
    constructor(owner: { open: (slug: string) => void }) { fake.dock.open = owner.open }
    setItems() {}
    stop() {}
  },
}))

const { DesktopWidgetWindows } = await import('../src/berberine-windows.ts')
const { HEADER_LIMIT_MS } = await import('../src/berberine-window-bar.ts')
const { WIDGET_BAR_IPC } = await import('../src/berberine-window-bar-protocol.ts')

const SLUG = 'sample'
const DATA = { layer: 'top', locked: false, width: 320, height: 300, resizable: false, minimised: false, chosen: [] }
type View = InstanceType<typeof fake.FakeView>

let stream: ReadableStreamDefaultController<Uint8Array> | undefined
let widgets: InstanceType<typeof DesktopWidgetWindows> | undefined

const push = (frame: object): void => { stream?.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`)) }
const settled = async (): Promise<void> => { await vi.advanceTimersByTimeAsync(20) }
const change = async (data: object, chip?: object): Promise<void> => {
  push({ type: 'window', slug: SLUG, window: { ...DATA, ...data }, ...(chip === undefined ? {} : { chip }) })
  await settled()
}
const sample = () => fake.windows[0]!
const headers = (): View[] => fake.views.filter(view => view.isHeader && !view.closed)
const command = (view: View, value: string): void => {
  fake.commands.get(WIDGET_BAR_IPC.command)?.({ sender: view.webContents, senderFrame: view.webContents.mainFrame }, value)
}
const drawHeader = (view: View | undefined = headers()[0]): void => {
  if (view === undefined) throw new Error('no header loads')
  view.webContents.emit('did-finish-load')
  command(view, 'ready')
}
const minimise = (): void => { command(headers()[0]!, 'minimise') }

async function start(data: object = {}): Promise<InstanceType<typeof DesktopWidgetWindows>> {
  vi.stubGlobal('fetch', async (_url: URL, init: { method?: string; signal: AbortSignal }) => {
    if (init.method === 'POST') return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        stream = controller
        push({ type: 'hello', slugs: [SLUG], windows: { [SLUG]: { ...DATA, ...data } }, chips: { [SLUG]: { title: 'Sample', value: '' } } })
        init.signal.addEventListener('abort', () => { controller.error(init.signal.reason) })
      },
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  })
  const open = new DesktopWidgetWindows()
  widgets = open
  open.setPages({ root: '/profile/berberine-widgets', pages: new Map() })
  open.hostReady('http://127.0.0.1:1', 'cookie')
  await settled()
  return open
}

async function startShown(): Promise<InstanceType<typeof DesktopWidgetWindows>> {
  const open = await start()
  drawHeader()
  expect(sample().visible).toBe(true)
  return open
}

beforeEach(() => {
  vi.useFakeTimers()
  fake.windows.length = 0
  fake.views.length = 0
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  widgets?.stop()
  widgets = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the header of a minimised widget (window_manager.header)', () => {
  it('ends the header at a minimise and keeps the page, which still gives a screenshot', async () => {
    const open = await startShown()
    minimise()
    await settled()
    expect(sample().visible).toBe(false)
    expect(headers()).toEqual([])
    expect(sample().children).toHaveLength(1)
    const [page] = sample().children
    expect(page).toMatchObject({ isHeader: false, closed: false, loads: 1 })
    expect(open.captureTarget(SLUG)).toMatchObject({ page: page?.webContents, loaded: true, minimised: true })
  })

  it('shows the window only with a header that is drawn, and then with the focus', async () => {
    await startShown()
    minimise()
    await settled()
    fake.dock.open(SLUG)
    await settled()
    expect(headers()).toHaveLength(1)
    expect(sample().visible, 'the header is not ready').toBe(false)
    drawHeader()
    expect(sample().visible).toBe(true)
    expect(sample().focused).toBe(true)
    expect(sample().children.at(-1), 'the header is above the page').toBe(headers()[0])
    expect(headers()[0]?.sent.at(-1)).toMatchObject({ title: 'Sample', layer: 'top', locked: false, focused: true, menu: false })
  })

  it('gives the new header each change that came while the widget was minimised', async () => {
    const open = await startShown()
    await change({ minimised: true })
    expect(headers()).toEqual([])
    await change({ minimised: true, layer: 'normal', locked: true }, { title: 'New title', value: '3' })
    open.bars.setWatchers({ [SLUG]: [{ harness: 'Codex', count: 1 }] })
    await change({ layer: 'normal', locked: true }, { title: 'New title', value: '3' })
    drawHeader()
    expect(sample().visible).toBe(true)
    expect(sample().focused, 'an open by an agent takes no focus').toBe(false)
    expect(headers()[0]?.sent.at(-1)).toMatchObject({ title: 'New title', layer: 'normal', locked: true, watcherLabel: 'Codex', focused: false })
  })

  it('does not hold the window back for longer than the limit when the header never loads', async () => {
    await startShown()
    minimise()
    fake.dock.open(SLUG)
    await vi.advanceTimersByTimeAsync(HEADER_LIMIT_MS - 1)
    expect(sample().visible).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(sample().visible).toBe(true)
    expect(sample().focused).toBe(true)
  })

  it('makes no header for a widget that starts minimised, until it opens', async () => {
    await start({ minimised: true })
    expect(sample().children.map(view => view.isHeader)).toEqual([false])
    fake.dock.open(SLUG)
    drawHeader()
    expect(sample().visible).toBe(true)
  })

  it('stays minimised after a fast minimise, open, and minimise, and opens again', async () => {
    await startShown()
    minimise()
    fake.dock.open(SLUG)
    const late = headers()[0]!
    minimise()
    drawHeader(late)
    push({ type: 'front', slug: SLUG })
    await vi.advanceTimersByTimeAsync(HEADER_LIMIT_MS * 2)
    expect(sample().visible).toBe(false)
    expect(headers()).toEqual([])
    fake.dock.open(SLUG)
    drawHeader()
    expect(sample().visible).toBe(true)
  })

  it('takes the click on Open in the panel while the header loads, and gives the window the focus when it shows', async () => {
    const open = await startShown()
    await change({ minimised: true })
    expect(open.front(SLUG)).toBe(false)
    await change({ minimised: false })
    expect(open.front(SLUG)).toBe(true)
    expect(sample().visible).toBe(false)
    drawHeader()
    expect(sample()).toMatchObject({ visible: true, focused: true })
  })

  it('loads the header again when its renderer ends during an open, and not after a minimise', async () => {
    await startShown()
    const first = headers()[0]!
    minimise()
    first.webContents.emit('render-process-gone', {}, { reason: 'killed' })
    expect(first.loads).toBe(1)
    fake.dock.open(SLUG)
    const next = headers()[0]!
    next.webContents.emit('render-process-gone', {}, { reason: 'crashed' })
    expect(next.loads).toBe(2)
    drawHeader(next)
    expect(sample().visible).toBe(true)
  })

  it('ends a drag at a minimise, and the next header can drag', async () => {
    const open = await startShown()
    command(headers()[0]!, 'drag-start')
    expect(open.bars.dragging(SLUG)).toBe(true)
    await change({ minimised: true })
    expect(open.bars.dragging(SLUG)).toBe(false)
    await change({ minimised: false })
    drawHeader()
    command(headers()[0]!, 'drag-start')
    expect(open.bars.dragging(SLUG)).toBe(true)
  })

  it('closes the header and shows nothing when the widget goes while its header loads', async () => {
    await startShown()
    minimise()
    fake.dock.open(SLUG)
    push({ type: 'removed', slug: SLUG })
    await vi.advanceTimersByTimeAsync(HEADER_LIMIT_MS * 2)
    expect(sample().destroyed).toBe(true)
    expect(sample().visible).toBe(false)
    expect(fake.views.filter(view => !view.closed)).toEqual([])
  })

  it('keeps one header and the same listeners after 20 minimises and opens', async () => {
    await startShown()
    const count = (source: { eventNames(): (string | symbol)[]; listenerCount(name: string | symbol): number }): number =>
      source.eventNames().reduce((sum, name) => sum + source.listenerCount(name), 0)
    const listeners = (): number[] => [count(sample()), count(sample().children[0]!.webContents)]
    const before = listeners()
    for (let cycle = 0; cycle < 20; cycle += 1) {
      minimise()
      await settled()
      fake.dock.open(SLUG)
      drawHeader()
      await settled()
    }
    expect(sample().visible).toBe(true)
    expect(headers()).toHaveLength(1)
    expect(sample().children).toHaveLength(2)
    expect(listeners()).toEqual(before)
  })
})
