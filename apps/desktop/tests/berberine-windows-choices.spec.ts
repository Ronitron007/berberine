/**
 * The races of an operator choice that waits for the Host (window_manager.route, main_widget.window_state), with fakes of
 * Electron and of the Host. The TLA+ model `window_state` found them: the rules MirrorConverges and RemoveForgets
 * (`docs/tasks/wm-choice-races.md`). The Host holds each answer of `POST /api/widget-windows/<slug>` until the check
 * gives it, so a check sets the order of the frames and the answers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  const windows: FakeWindow[] = []
  /** The controls that the windows give the bars: the Close of the header calls `close`. */
  const bar: { controls: { close: (slug: string) => void } | undefined } = { controls: undefined }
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
    /** The count of showInactive calls: a hidden window that shows for a moment counts one. */
    shows = 0
    /** The count of focus calls: an open that takes the keys of the operator counts one. */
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
    setMovable() {}
  }
  return { FakeWindow, FakeView, windows, bar }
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
vi.mock('../src/berberine-window-bar.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../src/berberine-window-bar.ts')>(),
  WidgetWindowBars: class {
    constructor(controls: { close: (slug: string) => void }) { fake.bar.controls = controls }
    attach() { return { setState: () => {} } }
    watch() {}
    stop() {}
    dragging() { return false }
  },
}))

// The dock has its own spec (berberine-dock.spec.ts).
vi.mock('../src/berberine-dock.ts', () => ({ WidgetDock: class { setItems() {} stop() {} } }))

const { DesktopWidgetWindows } = await import('../src/berberine-windows.ts')

const SLUG = 'raced'
const DATA = { layer: 'top', locked: false, width: 320, height: 300, resizable: false, minimised: false, chosen: [] }

type Answer = 'stored' | 'no-window'
/** The Host: its stream, each body of a POST, and the answer of each POST that waits for the check. */
const host: { stream: ReadableStreamDefaultController<Uint8Array> | undefined; posts: unknown[]; answers: ((answer: Answer) => void)[] } = {
  stream: undefined,
  posts: [],
  answers: [],
}
let open: InstanceType<typeof DesktopWidgetWindows> | undefined

function push(frame: object): void {
  host.stream?.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`))
}

/** A `window` frame of the slug with the shown state `shown`. */
function windowFrame(shown: boolean): object {
  return { type: 'window', slug: SLUG, shown, window: { ...DATA, shown } }
}

/** Give the answer of the oldest POST that waits. */
function answer(value: Answer): void {
  const give = host.answers.shift()
  if (give === undefined) throw new Error('no POST waits for an answer')
  give(value)
}

/** The windows, a few turns of the event loop later: each frame and answer before this call has its effect. */
async function settled(): Promise<void> {
  await new Promise((resolve) => { setTimeout(resolve, 30) })
}

async function start(): Promise<InstanceType<typeof fake.FakeWindow>> {
  vi.stubGlobal('fetch', async (_url: URL, init: { method?: string; body?: string; signal: AbortSignal }) => {
    if (init.method === 'POST') {
      host.posts.push(JSON.parse(String(init.body)))
      const value = await new Promise<Answer>((resolve) => { host.answers.push(resolve) })
      const body = value === 'stored'
        ? { ok: true }
        : { ok: false, error: { code: 'no-window', message: 'not live' } }
      return new Response(JSON.stringify(body), { status: value === 'stored' ? 200 : 409, headers: { 'content-type': 'application/json' } })
    }
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        host.stream = controller
        push({ type: 'hello', slugs: [SLUG], shown: { [SLUG]: true }, windows: { [SLUG]: { ...DATA, shown: true } } })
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

/** The Close of the header of the window of the slug. */
function closeChosen(): void {
  fake.bar.controls?.close(SLUG)
}

beforeEach(() => {
  fake.windows.length = 0
  host.stream = undefined
  host.posts.length = 0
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
    closeChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ shown: false }]) })
    expect(window.visible).toBe(false)
    // The Host stored the Close, then a Show of main landed. Both frames come before the answer of the POST.
    push(windowFrame(false))
    push(windowFrame(true))
    await settled()
    expect(window.visible, 'the Close waits, so it wins over the frame of the Show').toBe(false)
    answer('stored')
    await vi.waitFor(() => { expect(window.visible, 'the record says shown').toBe(true) })
  })

  it('does not show a closed window for a moment when the answer comes before the frame of the Close', async () => {
    const window = await start()
    const shows = window.shows
    closeChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ shown: false }]) })
    answer('stored')
    await settled()
    expect(window.visible, 'the frame of the Close is still on its way').toBe(false)
    push(windowFrame(false))
    await settled()
    expect(window.visible).toBe(false)
    expect(window.shows, 'the window never showed after the Close').toBe(shows)
  })

  it('shows no window again when a stored answer comes after the app quit', async () => {
    const window = await start()
    closeChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ shown: false }]) })
    push(windowFrame(false))
    push(windowFrame(true))
    await settled()
    const shows = window.shows
    open?.stop()
    answer('stored')
    await settled()
    expect(window.visible, 'a quit hides each window').toBe(false)
    expect(window.shows).toBe(shows)
  })

  it('RemoveForgets: a Close that waited during the Remove of main does not reach the next widget of the slug', async () => {
    await start()
    closeChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ shown: false }]) })
    push({ type: 'removed', slug: SLUG })
    await vi.waitFor(() => { expect(fake.windows[0]?.destroyed).toBe(true) })
    // The entry ended, so the route refuses the POST, and the choice would wait.
    answer('no-window')
    await settled()
    push({ type: 'added', slug: SLUG, shown: true, window: { ...DATA, shown: true } })
    await vi.waitFor(() => { expect(fake.windows).toHaveLength(2) })
    await vi.waitFor(() => { expect(fake.windows[1]?.visible, 'the new widget shows').toBe(true) })
    await settled()
    expect(host.posts, 'no POST sends the old Close').toEqual([{ shown: false }])
  })

  it('a stored answer of a send of the removed widget does not settle a Close of the next widget', async () => {
    await start()
    closeChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ shown: false }]) })
    push({ type: 'removed', slug: SLUG })
    push({ type: 'added', slug: SLUG, shown: true, window: { ...DATA, shown: true } })
    await vi.waitFor(() => { expect(fake.windows[1]?.visible, 'the new widget shows').toBe(true) })
    // The operator closes the new window while the send of the old widget waits for its answer.
    closeChosen()
    expect(fake.windows[1]?.visible).toBe(false)
    answer('stored')
    await vi.waitFor(() => { expect(host.posts, 'the new Close goes to the Host').toEqual([{ shown: false }, { shown: false }]) })
  })
})

describe('a minimise by an agent (window_manager.agent_minimise)', () => {
  const minimise = (minimised: boolean, shown = true): void => { push({ type: 'window', slug: SLUG, shown, window: { ...DATA, shown, minimised } }) }

  it('hides the window, and the restore shows it one time with no focus', async () => {
    const window = await start()
    const before = window.shows
    minimise(true)
    await settled()
    expect(window.visible).toBe(false)
    minimise(false)
    await settled()
    expect(window.visible).toBe(true)
    expect(window.shows).toBe(before + 1)
    expect(window.focuses).toBe(0)
    expect(host.posts).toEqual([])
  })

  it('keeps a hidden window hidden', async () => {
    const window = await start()
    minimise(true, false)
    minimise(false, false)
    await settled()
    expect(window.visible).toBe(false)
  })
})

describe('a Show by an agent (main_widget.window_state)', () => {
  it('shows a hidden window one time with no focus', async () => {
    const window = await start()
    push(windowFrame(false))
    await settled()
    expect(window.visible).toBe(false)
    const before = window.shows
    push(windowFrame(true))
    await settled()
    expect(window.visible).toBe(true)
    expect(window.shows).toBe(before + 1)
    expect(window.focuses).toBe(0)
    expect(host.posts).toEqual([])
  })

  it('shows the window one time with no focus after an operator Close that waited, when the record ends at shown', async () => {
    const window = await start()
    const before = window.shows
    closeChosen()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ shown: false }]) })
    push(windowFrame(false))
    push(windowFrame(true))
    await settled()
    expect(window.visible, 'the Close waits for its answer').toBe(false)
    answer('stored')
    await settled()
    expect(window.visible).toBe(true)
    expect(window.shows).toBe(before + 1)
    expect(window.focuses).toBe(0)
    expect(host.posts).toEqual([{ shown: false }])
  })

  it('never shows a minimised window that one change hides and takes out of the dock', async () => {
    const window = await start()
    push({ type: 'window', slug: SLUG, shown: true, window: { ...DATA, shown: true, minimised: true } })
    await settled()
    const before = window.shows
    push(windowFrame(false))
    await settled()
    expect(window.visible).toBe(false)
    expect(window.shows).toBe(before)
  })
})
