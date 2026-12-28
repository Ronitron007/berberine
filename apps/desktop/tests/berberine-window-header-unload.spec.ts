import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { electron, fake } from './helpers/switcher-electron.ts'

interface FakeDock { open: (slug: string) => void; items: readonly { slug: string; title: string }[] }
const dock = vi.hoisted((): FakeDock => ({ open: () => {}, items: [] }))

vi.mock('electron', async () => (await import('./helpers/switcher-electron.ts')).electron)
vi.mock('../src/berberine-dock.ts', () => ({
  WidgetDock: class {
    constructor(owner: { open: (slug: string) => void }) { dock.open = owner.open }
    setItems(items: typeof dock.items) { dock.items = items }
    stop() {}
  },
}))

const { DesktopWidgetWindows } = await import('../src/berberine-windows.ts')
const { HOVER_POLL_MS } = await import('../src/berberine-window-bar.ts')
const { WIDGET_BAR_IPC } = await import('../src/berberine-window-bar-protocol.ts')
const { WIDGET_SWITCHER_IPC } = await import('../src/berberine-switcher-protocol.ts')
const { skinValues } = await import('../src/berberine-skin.ts')

const SLUG = 'sample'
const DATA = { layer: 'top', locked: false, width: 320, height: 300, resizable: false, minimised: false, chosen: [] }
type View = InstanceType<typeof fake.FakeView>
type Window = InstanceType<typeof fake.FakeWindow>

let stream: ReadableStreamDefaultController<Uint8Array> | undefined
let widgets: InstanceType<typeof DesktopWidgetWindows> | undefined
const states: string[] = []

const push = (frame: object): void => { stream?.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`)) }
const settled = async (): Promise<void> => { await vi.advanceTimersByTimeAsync(20) }
const send = (data: object, chip?: object, slug = SLUG): void => {
  push({ type: 'window', slug, window: { ...DATA, ...data }, ...(chip === undefined ? {} : { chip }) })
}
const change = async (data: object, chip?: object, slug = SLUG): Promise<void> => {
  send(data, chip, slug)
  await settled()
}
const windowOf = (slug = SLUG): Window => fake.windows.find(window => window.options.title === `berberine ${slug}`)!
const isHeader = (view: View): boolean => view.options.webPreferences?.preload !== undefined
const headerOf = (slug = SLUG): View | undefined => windowOf(slug).children.find(isHeader)
const liveHeaders = (): View[] => fake.views.filter(view => isHeader(view) && !view.closed)
const command = (view: View | undefined, value: string): void => {
  if (view === undefined) throw new Error('the window has no header')
  fake.listeners.get(WIDGET_BAR_IPC.command)?.({ sender: view.webContents, senderFrame: view.webContents.mainFrame }, value)
}
const drawHeader = (slug = SLUG): unknown => {
  headerOf(slug)?.webContents.emit('did-finish-load')
  return headerOf(slug)?.sent.at(-1)
}
const minimise = (slug = SLUG): void => { command(headerOf(slug), 'minimise') }
const focused = (): string[] => fake.windows.filter(window => window.focused).map(window => String(window.options.title))

async function start(items: Record<string, object> = { [SLUG]: {} }): Promise<InstanceType<typeof DesktopWidgetWindows>> {
  vi.stubGlobal('fetch', async (_url: URL, init: { method?: string; signal: AbortSignal }) => {
    if (init.method === 'POST') return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        stream = controller
        push({
          type: 'hello', slugs: Object.keys(items),
          windows: Object.fromEntries(Object.entries(items).map(([slug, data]) => [slug, { ...DATA, ...data }])),
          chips: { [SLUG]: { title: 'Sample', value: '' } },
        })
        init.signal.addEventListener('abort', () => { controller.error(init.signal.reason) })
      },
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  })
  const open = new DesktopWidgetWindows({ mark: () => {}, hello: () => {}, windowGone: () => {}, windowState: (slug, state) => { states.push(`${slug} ${state}`) } })
  widgets = open
  open.setPages({ root: '/profile/berberine-widgets', pages: new Map() })
  open.hostReady('http://127.0.0.1:1', 'cookie')
  await settled()
  return open
}

beforeEach(() => {
  vi.useFakeTimers()
  fake.windows.length = 0
  fake.views.length = 0
  fake.stack.length = 0
  fake.listeners.clear()
  states.length = 0
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  widgets?.stop()
  widgets = undefined
  electron.nativeTheme.shouldUseDarkColors = false
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('a new name of a widget', () => {
  it('shows at once in the header, in the dock item, and in the switcher', async () => {
    const open = await start({ [SLUG]: {}, other: {} })
    await change({}, { title: 'Groceries' })
    expect(drawHeader()).toMatchObject({ title: 'Groceries' })
    open.switcher.press(1)
    const switcher = fake.windows.find(window => window.loads.some(url => url.endsWith('/switcher.html')))
    switcher?.webContents.emit('did-finish-load')
    const sent = switcher?.sent.at(-1) as { items: { slug: string; title: string }[] } | undefined
    expect(sent?.items.find(item => item.slug === SLUG)?.title).toBe('Groceries')
    await change({ minimised: true }, { title: 'Weekly groceries' })
    expect(dock.items).toMatchObject([{ slug: SLUG, title: 'Weekly groceries' }])
  })
})

describe('the header of a minimised widget (window_manager.header)', () => {
  it('ends the header at a minimise and keeps the page, which still gives a screenshot', async () => {
    const open = await start()
    expect(windowOf().visible).toBe(true)
    expect(windowOf().children.map(isHeader)).toEqual([false, true])
    minimise()
    await settled()
    expect(windowOf().visible).toBe(false)
    expect(liveHeaders()).toEqual([])
    expect(windowOf().children).toEqual([windowOf().page])
    expect(windowOf().page).toMatchObject({ closed: false, loads: 1 })
    expect(open.captureTarget(SLUG)).toMatchObject({ page: windowOf().page?.webContents, loaded: true, minimised: true })
  })

  it('opens at once with the focus in the page, and the header that loads later gets the state and leaves the keys there', async () => {
    await start()
    minimise()
    await settled()
    dock.open(SLUG)
    expect(windowOf()).toMatchObject({ visible: true, focused: true })
    expect(windowOf().children.map(isHeader), 'the header is above the page').toEqual([false, true])
    await settled()
    expect(drawHeader()).toMatchObject({ title: 'Sample', layer: 'top', locked: false, focused: true, menu: false })
    expect(windowOf().page?.webContents.isFocused()).toBe(true)
  })

  it('tells the startup record of a minimise and of an open', async () => {
    await start()
    states.length = 0
    minimise()
    expect(states).toEqual(['sample minimised'])
    dock.open(SLUG)
    expect(states).toEqual(['sample minimised', 'sample visible'])
  })

  it.each(['light', 'dark'] as const)('has the card colour behind the header strip in the skin %s until the header draws', async (skin) => {
    electron.nativeTheme.shouldUseDarkColors = skin === 'dark'
    await start()
    expect(windowOf().fill).toBe(skinValues(skin).card)
  })

  it('gives the new header each change that came while the widget was minimised', async () => {
    const open = await start()
    await change({ minimised: true })
    expect(liveHeaders()).toEqual([])
    await change({ minimised: true, layer: 'normal', locked: true }, { title: 'New title', value: '3' })
    open.bars.setWatchers({ [SLUG]: [{ harness: 'Codex', count: 1 }] })
    await change({ layer: 'normal', locked: true }, { title: 'New title', value: '3' })
    expect(windowOf().visible).toBe(true)
    expect(focused(), 'an open by an agent takes no focus').toEqual([])
    expect(drawHeader()).toMatchObject({ title: 'New title', layer: 'normal', locked: true, watcherLabel: 'Codex', focused: false })
  })

  it('shows the controls on hover again after an open', async () => {
    const open = await start()
    minimise()
    await vi.advanceTimersByTimeAsync(HOVER_POLL_MS * 2)
    dock.open(SLUG)
    const { x, y } = windowOf().getBounds()
    open.bars.cursorPoint = () => ({ x: x + 5, y: y + 5 })
    await vi.advanceTimersByTimeAsync(HOVER_POLL_MS * 2)
    expect(drawHeader()).toMatchObject({ hover: true })
  })

  it('makes no header for a widget that starts minimised, until it opens', async () => {
    await start({ [SLUG]: { minimised: true } })
    expect(windowOf().children.map(isHeader)).toEqual([false])
    dock.open(SLUG)
    expect(windowOf().visible).toBe(true)
    expect(drawHeader()).toMatchObject({ title: 'Sample' })
  })

  it('stays minimised after a fast minimise, open, and minimise, and opens again', async () => {
    await start()
    minimise()
    dock.open(SLUG)
    const late = headerOf()
    minimise()
    late?.webContents.emit('did-finish-load')
    await settled()
    expect(windowOf().visible).toBe(false)
    expect(liveHeaders()).toEqual([])
    dock.open(SLUG)
    expect(windowOf().visible).toBe(true)
    expect(liveHeaders()).toHaveLength(1)
  })

  it('loads the header again when its renderer ends during an open, and not after a minimise', async () => {
    await start()
    const first = headerOf()
    minimise()
    first?.webContents.emit('render-process-gone', {}, { reason: 'killed' })
    expect(first?.loads).toBe(1)
    dock.open(SLUG)
    headerOf()?.webContents.emit('render-process-gone', {}, { reason: 'crashed' })
    expect(headerOf()?.loads).toBe(2)
    expect(drawHeader()).toMatchObject({ title: 'Sample' })
  })

  it('ends a drag at a minimise, and the next header can drag', async () => {
    const open = await start()
    command(headerOf(), 'drag-start')
    expect(open.bars.dragging(SLUG)).toBe(true)
    await change({ minimised: true })
    expect(open.bars.dragging(SLUG)).toBe(false)
    await change({ minimised: false })
    command(headerOf(), 'drag-start')
    expect(open.bars.dragging(SLUG)).toBe(true)
  })

  it('closes each view when the widget goes while its header loads', async () => {
    await start()
    minimise()
    dock.open(SLUG)
    push({ type: 'removed', slug: SLUG })
    await settled()
    expect(windowOf().destroyed).toBe(true)
    expect(fake.views.filter(view => !view.closed)).toEqual([])
  })

  it('keeps one header and the same listeners after 20 minimises and opens', async () => {
    await start()
    const count = (source: { eventNames(): (string | symbol)[]; listenerCount(name: string | symbol): number }): number =>
      source.eventNames().reduce((sum, name) => sum + source.listenerCount(name), 0)
    const listeners = (): number[] => [count(windowOf()), count(windowOf().page!.webContents)]
    const before = listeners()
    for (let cycle = 0; cycle < 20; cycle += 1) {
      minimise()
      await settled()
      dock.open(SLUG)
      await settled()
    }
    expect(windowOf().visible).toBe(true)
    expect(liveHeaders()).toHaveLength(1)
    expect(windowOf().children).toHaveLength(2)
    expect(listeners()).toEqual(before)
  })
})

describe('the focus and the order of windows whose headers still load (window_manager.header)', () => {
  const MINIMISED = { minimised: true }

  it('leaves the focus with the window that the user took after the open', async () => {
    await start({ a: MINIMISED, c: {} })
    dock.open('a')
    windowOf('c').focus()
    drawHeader('a')
    await vi.advanceTimersByTimeAsync(5_000)
    expect(focused()).toEqual(['berberine c'])
  })

  it('gives the focus to the last of two opens when its header is ready first', async () => {
    await start({ a: MINIMISED, b: MINIMISED })
    dock.open('a')
    dock.open('b')
    expect(focused()).toEqual(['berberine b'])
    drawHeader('b')
    drawHeader('a')
    await vi.advanceTimersByTimeAsync(5_000)
    expect(focused()).toEqual(['berberine b'])
    expect(fake.stack.at(-1)).toBe(windowOf('b'))
  })

  it('gives the focus to a switcher pick of a widget that an agent has just opened', async () => {
    const open = await start({ a: MINIMISED, c: {} })
    open.switcher.prepare()
    await change({}, undefined, 'a')
    windowOf('c').focus()
    open.switcher.press(1)
    const panel = windowOf('switcher').webContents
    fake.listeners.get(WIDGET_SWITCHER_IPC.command)?.({ sender: panel, senderFrame: panel.mainFrame }, { session: 1, pick: 'a' })
    expect(focused()).toEqual(['berberine a'])
    expect(fake.stack.at(-1)).toBe(windowOf('a'))
  })

  it('puts the windows of Open all on the screen in the order of the opens', async () => {
    await start({ a: MINIMISED, b: MINIMISED, c: MINIMISED })
    for (const slug of ['a', 'b', 'c']) send({}, undefined, slug)
    await settled()
    const order = [windowOf('a'), windowOf('b'), windowOf('c')]
    expect(fake.stack).toEqual(order)
    for (const slug of ['c', 'a', 'b']) drawHeader(slug)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(fake.stack).toEqual(order)
  })
})
