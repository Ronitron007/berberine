import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  const windows: FakeWindow[] = []
  const bar: { controls: { minimise: (slug: string) => void } | undefined } = { controls: undefined }
  const dock: { owner: { turnOff: (slug: string) => void } | undefined; slugs: string[] } = { owner: undefined, slugs: [] }
  class FakeView {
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

    setBounds() {}
    setBackgroundColor() {}
  }
  class FakeWindow extends EventEmitter {
    visible = false
    destroyed = false
    shows = 0
    focuses = 0
    readonly contentView = { addChildView: () => {} }
    readonly webContents = new EventEmitter()

    constructor(readonly options: { x: number; y: number; width: number; height: number }) {
      super()
      windows.push(this)
    }

    getContentBounds() { return { x: 0, y: 0, width: this.options.width, height: this.options.height } }
    getSize() { return [this.options.width, this.options.height] }
    getPosition() { return [this.options.x, this.options.y] }
    setSize() {}
    setPosition() {}
    setResizable() {}
    isDestroyed() { return this.destroyed }
    destroy() {
      this.destroyed = true
      this.emit('closed')
    }

    isVisible() { return this.visible }
    showInactive() {
      this.visible = true
      this.shows += 1
    }

    focus() { this.focuses += 1 }
    hide() { this.visible = false }
    setVisibleOnAllWorkspaces() {}
    setAlwaysOnTop() {}
    setBackgroundColor() {}
    setMovable() {}
  }
  return { FakeWindow, FakeView, windows, bar, dock }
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
    constructor(controls: { minimise: (slug: string) => void }) { fake.bar.controls = controls }
    attach() { return { setState: () => {}, load: () => {}, unload: () => {} } }
    watch() {}
    stop() {}
    dragging() { return false }
  },
}))

vi.mock('../src/berberine-dock.ts', () => ({
  WidgetDock: class {
    constructor(owner: { turnOff: (slug: string) => void }) { fake.dock.owner = owner }
    setItems(items: { slug: string }[]) { fake.dock.slugs = items.map(item => item.slug) }
    stop() {}
  },
}))

const { DesktopWidgetWindows } = await import('../src/berberine-windows.ts')

const SLUG = 'raced'
const DATA = { layer: 'top', locked: false, width: 320, height: 300, resizable: false, minimised: false, chosen: [] }

type Answer = 'stored' | 'no-window' | 'turned-off' | 'change-failed'
const BODIES: Record<Answer, object> = {
  'stored': { ok: true },
  'no-window': { ok: false, error: { code: 'no-window', message: 'not live' } },
  'turned-off': { ok: true, result: { ok: true, slug: 'raced', rows: [] } },
  'change-failed': { ok: true, result: { ok: false, code: 'change-failed', message: 'the row did not change' } },
}
const host: { stream: ReadableStreamDefaultController<Uint8Array> | undefined; paths: string[]; posts: unknown[]; uses: string[]; answers: ((answer: Answer) => void)[] } = {
  stream: undefined,
  paths: [],
  posts: [],
  uses: [],
  answers: [],
}
let open: InstanceType<typeof DesktopWidgetWindows> | undefined

function push(frame: object): void {
  host.stream?.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`))
}

function windowFrame(minimised: boolean): object {
  return { type: 'window', slug: SLUG, window: { ...DATA, minimised } }
}

function answer(value: Answer): void {
  const give = host.answers.shift()
  if (give === undefined) throw new Error('no POST waits for an answer')
  give(value)
}

async function settled(): Promise<void> {
  await new Promise((resolve) => { setTimeout(resolve, 30) })
}

async function start(): Promise<InstanceType<typeof fake.FakeWindow>> {
  vi.stubGlobal('fetch', async (url: URL, init: { method?: string; body?: string; signal: AbortSignal }) => {
    if (init.method === 'POST') {
      host.paths.push(url.pathname)
      host.posts.push(JSON.parse(String(init.body)))
      const value = await new Promise<Answer>((resolve) => { host.answers.push(resolve) })
      return new Response(JSON.stringify(BODIES[value]), { status: value === 'no-window' ? 409 : 200, headers: { 'content-type': 'application/json' } })
    }
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        host.stream = controller
        push({ type: 'hello', slugs: [SLUG], windows: { [SLUG]: DATA } })
        init.signal.addEventListener('abort', () => { controller.error(init.signal.reason) })
      },
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  })
  const windows = new DesktopWidgetWindows(undefined, (message) => { host.uses.push(message.did) })
  open = windows
  windows.setPages({ root: '/profile/berberine-widgets', pages: new Map() })
  windows.hostReady('http://127.0.0.1:1', 'cookie')
  await vi.waitFor(() => { expect(fake.windows.at(-1)?.visible).toBe(true) })
  return fake.windows.at(-1)!
}

function minimiseChosen(): void {
  fake.bar.controls?.minimise(SLUG)
}

beforeEach(() => {
  fake.windows.length = 0
  host.stream = undefined
  host.paths.length = 0
  host.posts.length = 0
  host.uses.length = 0
  host.answers.length = 0
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  open?.stop()
  open = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('an operator choice that waits for the Host', () => {
  it('MirrorConverges: the window takes the record again after the answer, when the frames came first', async () => {
    const window = await start()
    minimiseChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    expect(window.visible).toBe(false)
    push(windowFrame(true))
    push(windowFrame(false))
    await settled()
    expect(window.visible, 'the Minimise waits, so it wins over the frame of the Open').toBe(false)
    answer('stored')
    await vi.waitFor(() => { expect(window.visible, 'the record says open').toBe(true) })
  })

  it('does not show a minimised window for a moment when the answer comes before the frame of the Minimise', async () => {
    const window = await start()
    const shows = window.shows
    minimiseChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    answer('stored')
    await settled()
    expect(window.visible, 'the frame of the Minimise is still on its way').toBe(false)
    push(windowFrame(true))
    await settled()
    expect(window.visible).toBe(false)
    expect(window.shows, 'the window never showed after the Minimise').toBe(shows)
  })

  it('shows no window again when a stored answer comes after the app quit', async () => {
    const window = await start()
    minimiseChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    push(windowFrame(true))
    push(windowFrame(false))
    await settled()
    const shows = window.shows
    open?.stop()
    answer('stored')
    await settled()
    expect(window.visible, 'a quit hides each window').toBe(false)
    expect(window.shows).toBe(shows)
  })

  it('RemoveForgets: a Minimise that waited during the Remove of main does not reach the next widget of the slug', async () => {
    await start()
    minimiseChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    push({ type: 'removed', slug: SLUG })
    await vi.waitFor(() => { expect(fake.windows[0]?.destroyed).toBe(true) })
    answer('no-window')
    await settled()
    push({ type: 'added', slug: SLUG, window: DATA })
    await vi.waitFor(() => { expect(fake.windows).toHaveLength(2) })
    await vi.waitFor(() => { expect(fake.windows[1]?.visible, 'the new widget shows').toBe(true) })
    await settled()
    expect(host.posts, 'no POST sends the old Minimise').toEqual([{ minimised: true }])
  })

  it('a stored answer of a send of the removed widget does not settle a Minimise of the next widget', async () => {
    await start()
    minimiseChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    push({ type: 'removed', slug: SLUG })
    push({ type: 'added', slug: SLUG, window: DATA })
    await vi.waitFor(() => { expect(fake.windows[1]?.visible, 'the new widget shows').toBe(true) })
    minimiseChosen()
    expect(fake.windows[1]?.visible).toBe(false)
    answer('stored')
    await vi.waitFor(() => { expect(host.posts, 'the new Minimise goes to the Host').toEqual([{ minimised: true }, { minimised: true }]) })
  })
})

describe('a Minimise and an Open by an agent (window_manager.agent_minimise)', () => {
  it('hides the window, and the open shows it one time with no focus', async () => {
    const window = await start()
    const before = window.shows
    push(windowFrame(true))
    await settled()
    expect(window.visible).toBe(false)
    push(windowFrame(false))
    await settled()
    expect(window.visible).toBe(true)
    expect(window.shows).toBe(before + 1)
    expect(window.focuses).toBe(0)
    expect(host.posts).toEqual([])
  })

  it('brings a window on screen above the other windows with no focus at a `front` frame, and not at a `window` frame (agent_fixes.app)', async () => {
    const window = await start()
    const before = window.shows
    push(windowFrame(false))
    await settled()
    expect(window.shows, 'a window frame does not raise the window').toBe(before)
    push({ type: 'front', slug: SLUG })
    await settled()
    expect(window.shows).toBe(before + 1)
    expect(window.focuses).toBe(0)
    expect(host.posts).toEqual([])
  })

  it('raises only the window that the `front` frame names (agent_fixes.app)', async () => {
    const named = await start()
    push({ type: 'added', slug: 'other', window: DATA })
    await vi.waitFor(() => { expect(fake.windows).toHaveLength(2) })
    const other = fake.windows[1]!
    await vi.waitFor(() => { expect(other.visible).toBe(true) })
    const before = { named: named.shows, other: other.shows }
    push({ type: 'front', slug: SLUG })
    await settled()
    expect({ named: named.shows, other: other.shows }).toEqual({ named: before.named + 1, other: before.other })
  })

  it('leaves a window in the dock at a `front` frame, also while the Minimise of the operator waits (agent_fixes.app)', async () => {
    const window = await start()
    const before = window.shows
    minimiseChosen()
    push({ type: 'front', slug: SLUG })
    push({ type: 'front', slug: 'other' })
    await settled()
    expect(window.visible).toBe(false)
    expect(window.shows).toBe(before)
  })

  it('shows the window one time with no focus after an operator Minimise that waited, when the record ends at open', async () => {
    const window = await start()
    const before = window.shows
    minimiseChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    push(windowFrame(true))
    push(windowFrame(false))
    await settled()
    expect(window.visible, 'the Minimise waits for its answer').toBe(false)
    answer('stored')
    await settled()
    expect(window.visible).toBe(true)
    expect(window.shows).toBe(before + 1)
    expect(window.focuses).toBe(0)
    expect(host.posts).toEqual([{ minimised: true }])
  })
})

describe('Close of a dock item (dock.window.menu)', () => {
  async function docked(): Promise<InstanceType<typeof fake.FakeWindow>> {
    const window = await start()
    push(windowFrame(true))
    await vi.waitFor(() => { expect(fake.dock.slugs).toEqual([SLUG]) })
    return window
  }

  it('calls turnOff of main one time, and the item goes when the Host says that the widget is off', async () => {
    const window = await docked()
    fake.dock.owner?.turnOff(SLUG)
    await vi.waitFor(() => { expect(host.posts).toEqual([{ action: 'turnOff', args: { slug: SLUG } }]) })
    expect(host.paths).toEqual(['/api/widgets/main/call'])
    expect(fake.dock.slugs, 'the Host did not turn the widget off yet').toEqual([SLUG])
    push({ type: 'removed', slug: SLUG })
    answer('turned-off')
    await vi.waitFor(() => { expect(fake.dock.slugs).toEqual([]) })
    await settled()
    expect(window.destroyed).toBe(true)
    expect(host.posts).toHaveLength(1)
    expect(console.warn).not.toHaveBeenCalled()
    push({ type: 'added', slug: SLUG, window: { ...DATA, minimised: true } })
    await vi.waitFor(() => { expect(fake.dock.slugs).toEqual([SLUG]) })
    expect(fake.windows[1]?.visible).toBe(false)
  })

  it('logs a refusal of the Host and leaves the item in the dock', async () => {
    await docked()
    fake.dock.owner?.turnOff(SLUG)
    await vi.waitFor(() => { expect(host.answers).toHaveLength(1) })
    answer('change-failed')
    await vi.waitFor(() => { expect(console.warn).toHaveBeenCalledTimes(1) })
    expect(vi.mocked(console.warn).mock.calls[0]?.map(String).join(' ')).toMatch(/did not turn raced off.*change-failed/u)
    expect(fake.dock.slugs).toEqual([SLUG])
  })

  it('logs a Close while the Host is down, sends nothing, and leaves the item in the dock', async () => {
    await docked()
    open?.hostGone()
    fake.dock.owner?.turnOff(SLUG)
    await settled()
    expect(vi.mocked(console.warn).mock.calls.map(call => call.map(String).join(' '))).toEqual([expect.stringMatching(/did not turn raced off.*not ready/u)])
    expect(host.posts).toEqual([])
    expect(fake.dock.slugs).toEqual([SLUG])
  })
})

describe('the report that a window came on screen', () => {
  it('comes at the first show and at each open, and not for a frame of a window that is on screen already', async () => {
    await start()
    expect(host.uses).toEqual(['shown'])
    push(windowFrame(false))
    push(windowFrame(true))
    await settled()
    expect(host.uses).toEqual(['shown'])
    push(windowFrame(false))
    await vi.waitFor(() => { expect(host.uses).toEqual(['shown', 'shown']) })
  })

  it('does not come for a window that loads while it is minimised', async () => {
    const window = await start()
    push({ type: 'added', slug: 'docked', title: 'docked', window: { ...DATA, minimised: true } })
    await vi.waitFor(() => { expect(fake.windows.at(-1)).not.toBe(window) })
    await settled()
    expect(host.uses).toEqual(['shown'])
  })
})
