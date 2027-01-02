import { afterEach, beforeEach, expect, vi } from 'vitest'

const fake = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  const windows: FakeWindow[] = []
  const bar: { controls: { minimise: (slug: string) => void; close: (slug: string) => void; settings: (slug: string) => void } | undefined } = { controls: undefined }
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
      this.visible = false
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
  const switcher: { widgets: (() => readonly { slug: string }[]) | undefined } = { widgets: undefined }
  return { FakeWindow, FakeView, windows, bar, dock, switcher }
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
    constructor(controls: { minimise: (slug: string) => void; close: (slug: string) => void; settings: (slug: string) => void }) { fake.bar.controls = controls }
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

vi.mock('../src/berberine-switcher.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../src/berberine-switcher.ts')>(),
  WidgetSwitcher: class {
    readonly order = { opened: () => {}, focused: () => {} }
    constructor(source: { widgets: () => readonly { slug: string }[] }) { fake.switcher.widgets = source.widgets }
    stop() {}
  },
}))

const { DesktopWidgetWindows } = await import('../src/berberine-windows.ts')

export const SLUG = 'raced'
export const DATA = { layer: 'top', locked: false, width: 320, height: 300, resizable: false, minimised: false, chosen: [] }

type Answer = 'stored' | 'no-window' | 'turned-off' | 'change-failed'
const BODIES: Record<Answer, object> = {
  'stored': { ok: true },
  'no-window': { ok: false, error: { code: 'no-window', message: 'not live' } },
  'turned-off': { ok: true, result: { ok: true, slug: 'raced', rows: [] } },
  'change-failed': { ok: true, result: { ok: false, code: 'change-failed', message: 'the row did not change' } },
}
export const host: { stream: ReadableStreamDefaultController<Uint8Array> | undefined; paths: string[]; posts: unknown[]; uses: string[]; answers: ((answer: Answer) => void)[] } = {
  stream: undefined,
  paths: [],
  posts: [],
  uses: [],
  answers: [],
}
let open: InstanceType<typeof DesktopWidgetWindows> | undefined

export function push(frame: object): void {
  host.stream?.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`))
}

export function windowFrame(minimised: boolean): object {
  return { type: 'window', slug: SLUG, window: { ...DATA, minimised } }
}

export function answer(value: Answer): void {
  const give = host.answers.shift()
  if (give === undefined) throw new Error('no POST waits for an answer')
  give(value)
}

export async function settled(): Promise<void> {
  await new Promise((resolve) => { setTimeout(resolve, 30) })
}

export async function start(): Promise<ShownWindow> {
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

export const chosen = {
  minimise: (): void => { fake.bar.controls?.minimise(SLUG) },
  close: (): void => { fake.bar.controls?.close(SLUG) },
}

export function hostGone(): void {
  open?.hostGone()
}

export function endWindow(): void {
  fake.windows.at(-1)?.destroy()
}

export function pickable(): { shortcuts: string[]; switcher: string[] } {
  return {
    shortcuts: open?.shortcutWindows().windows.map(item => item.slug) ?? [],
    switcher: fake.switcher.widgets?.().map(item => item.slug) ?? [],
  }
}

export function quit(): void {
  open?.stop()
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

export interface ShownWindow {
  readonly visible: boolean
  readonly destroyed: boolean
  readonly shows: number
  readonly focuses: number
}

export const screenState: { readonly windows: readonly ShownWindow[]; readonly dock: { readonly owner: { turnOff: (slug: string) => void } | undefined; readonly slugs: readonly string[] } } = fake
