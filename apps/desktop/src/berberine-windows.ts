import { join } from 'node:path'
import { BrowserWindow, screen, WebContentsView } from 'electron'
import { EventSourceParserStream } from 'eventsource-parser/stream'
import { widgetRoute, widgetUrl, type WidgetPages } from './berberine-origin.ts'
import { parseWidgetEvent, type WidgetFrameItem } from './berberine-window-frames.ts'
import { servePageFile } from './berberine-page-path.ts'
import type { CaptureTarget } from './berberine-screenshot.ts'
import { bringAllToFront, type ShortcutWindows } from './berberine-shortcuts.ts'
import {
  ChoiceSend, sendWindowChoice, shownData, type WidgetHostTarget, type WindowChoice,
} from './berberine-window-choice.ts'
import { WidgetBack } from './berberine-window-back.ts'
import { WidgetWindowBars } from './berberine-window-bar.ts'
import { followSkinFill } from './berberine-skin.ts'
import { WidgetDock, type WidgetDockOwner } from './berberine-dock.ts'
import { turnOffWidget } from './berberine-turn-off.ts'
import { bringWidget, WidgetSwitcher } from './berberine-switcher.ts'
import { NO_WINDOW_MARKS, type WindowMarks, type WindowState } from './berberine-startup.ts'
import type { WidgetWindow } from './berberine-window-entry.ts'
import { reportPageUse, WINDOW_USE_MESSAGE, type ReportWindowUse } from './berberine-window-use.ts'
import { unlockChosen } from './berberine-window-lock.ts'
import { activateFor } from './berberine-window-front.ts'
import { backFits, pageBounds, pageSize, windowSize, WIDGET_HEADER_HEIGHT } from './berberine-window-header.ts'
import type { WidgetLayer } from './berberine-window-bar-protocol.ts'
import {
  newWindowData, placeWindow, WIDGET_SIZE_MAX, WIDGET_SIZE_MIN, type HostWindowData, type ScreenPoint,
  type WidgetWindowData,
} from './berberine-window-place.ts'

const RETRY_FIRST_MS = 500
const RETRY_MAX_MS = 10_000
const PAGE_FAILURE_WINDOW_MS = 60_000
const LOAD_FAILURE_SETTLE_MS = 250
const NATIVE_MOVE_SETTLE_MS = 300
const CHOICE_RETRY_MS = 1_000
const OPEN_FOCUS_MS = 5_000

export interface WidgetOriginServers {
  readonly shell: (request: Request, index: boolean) => Promise<Response>
  readonly forward: (request: Request) => Promise<Response>
}

export class DesktopWidgetWindows {
  private readonly windows = new Map<string, WidgetWindow>()
  private readonly data = new Map<string, WidgetWindowData>()
  private readonly host = new Map<string, HostWindowData>()
  private readonly pending = new Map<string, WindowChoice>()
  private readonly sending = new Map<string, ChoiceSend>()
  private readonly listed = new Set<string>()
  private opening: { entry: WidgetWindow; until: number } | undefined
  readonly bars = new WidgetWindowBars({
    toggleLayer: (slug) => { this.toggleLayer(slug) },
    unlock: (slug) => { unlockChosen(this.windows.get(slug)?.window, this.data.get(slug), (choice) => { this.choose(slug, choice) }) },
    reset: (slug) => { this.resetChosen(slug) },
    minimise: (slug) => { this.minimiseChosen(slug, true) },
    close: (slug) => { void this.closeChosen(slug) },
    settings: (slug) => { this.openSettings(slug) },
    done: (slug) => { this.windows.get(slug)?.back.done() },
    movable: slug => this.data.get(slug)?.locked === false,
    drag: (slug, point, done, start) => { this.dragged(slug, point, done, start) },
  })
  private readonly dockOwner: WidgetDockOwner = {
    open: (slug) => { this.openFromDock(slug) },
    turnOff: (slug) => { void turnOffWidget(this.target, slug, 'dock') },
  }
  readonly dock = new WidgetDock(this.dockOwner, () => this.bars.cursorPoint())
  readonly switcher = new WidgetSwitcher({
    widgets: () => [...this.windows].filter(([, { window, closing }]) => !window.isDestroyed() && !closing).map(([slug]) => {
      const frame = this.host.get(slug)
      return { slug, title: frame?.chip.title ?? slug, value: frame?.chip.value ?? '', look: frame?.look, minimised: this.data.get(slug)?.minimised === true }
    }),
    focusedSlug: () => [...this.windows].find(([, { window }]) => !window.isDestroyed() && window.isFocused())?.[0],
    pick: (slug, docked) => { if (docked) this.openFromDock(slug); else bringWidget(this.windows.get(slug)?.window, true) },
    refocus: (slug) => { bringWidget(this.windows.get(slug)?.window, false) },
  }, () => this.bars.cursorPoint())
  private watchingDisplays = false
  private pages: WidgetPages | undefined
  private target: WidgetHostTarget | undefined
  private reading: AbortController | undefined
  private retry: ReturnType<typeof setTimeout> | undefined
  private failures = 0
  private stopped = false
  private opens = 0

  constructor(private readonly startup: WindowMarks = NO_WINDOW_MARKS, private readonly reportUse: ReportWindowUse = () => {}) {}

  setDockSettings(settings: (slug: string) => void): void {
    this.dockOwner.settings = settings
  }

  setPages(pages: WidgetPages): void {
    this.pages = pages
    for (const [slug, entry] of this.windows) {
      const stamp = pages.pages.get(slug)
      if (stamp === entry.stamp || entry.window.isDestroyed()) continue
      entry.stamp = stamp
      entry.failures = []
      entry.mode = stamp === undefined ? 'shell' : 'page'
      console.info(`berberine-windows: the page link of ${slug} changed; the window loads the ${entry.mode === 'page' ? 'page of the slug' : 'shared shell'}`)
      this.load(slug, entry)
    }
  }

  async handle(request: Request, slug: string, servers: WidgetOriginServers): Promise<Response> {
    const folder = this.pages?.pages.has(slug) === true ? join(this.pages.root, slug, 'page') : undefined
    const route = widgetRoute(slug, new URL(request.url).pathname, folder !== undefined)
    if (route.kind === 'status') return new Response(null, { status: route.status })
    if (route.kind === 'api') return servers.forward(request)
    if (route.kind === 'shell') return servers.shell(request, route.index)
    const answer = await servePageFile(request, folder ?? '', route.path, false)
    if (answer.status === 404 && route.orShell) return servers.shell(request, false)
    return answer
  }

  captureTarget(slug: string): CaptureTarget | undefined {
    const entry = this.windows.get(slug)
    if (entry === undefined || entry.window.isDestroyed() || entry.page.webContents.isDestroyed()) return undefined
    return { page: entry.page.webContents, loaded: entry.loaded === true, minimised: this.data.get(slug)?.minimised === true }
  }

  hostReady(url: string, cookie: string): void {
    if (this.stopped) return
    this.target = { url, cookie }
    this.failures = 0
    this.opens = 0
    this.connect()
  }

  hostGone(): void {
    this.target = undefined
    this.halt()
  }

  stop(): void {
    this.stopped = true
    this.target = undefined
    this.halt()
    this.bars.stop()
    this.dock.stop()
    this.switcher.stop()
    for (const { window } of this.windows.values()) if (!window.isDestroyed()) window.hide()
  }

  private halt(): void {
    clearTimeout(this.retry)
    this.retry = undefined
    this.reading?.abort()
    this.reading = undefined
    this.listed.clear()
  }

  private connect(): void {
    this.halt()
    const target = this.target
    if (this.stopped || target === undefined) return
    const reading = new AbortController()
    this.reading = reading
    const attempt = ++this.opens
    let failure = 'the stream ended'
    void this.read(target, reading.signal, attempt).catch((error: unknown) => {
      if (!reading.signal.aborted) console.warn('berberine-windows: GET /api/widgets/events failed', error)
      failure = error instanceof Error ? error.message : String(error)
    }).finally(() => {
      if (this.reading !== reading) return
      this.reading = undefined
      this.startup.mark('stream-fail', { attempt, error: failure })
      const wait = Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 2 ** this.failures)
      this.failures += 1
      this.startup.mark('stream-retry', { waitMs: wait })
      this.retry = setTimeout(() => { this.connect() }, wait)
    })
  }

  private async read(target: WidgetHostTarget, signal: AbortSignal, attempt: number): Promise<void> {
    const response = await fetch(new URL('/api/widgets/events', target.url), {
      headers: { accept: 'text/event-stream', cookie: target.cookie },
      signal,
    })
    if (!response.ok || response.body === null) {
      await response.body?.cancel()
      throw new Error(`GET /api/widgets/events answered ${String(response.status)}`)
    }
    this.startup.mark('stream-open', { attempt })
    const events = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream())
    for await (const event of events) {
      if (signal.aborted) return
      const frame = parseWidgetEvent(event.data)
      if (frame === undefined) continue
      if (frame.type === 'hello') {
        this.failures = 0
        const minimised = (slug: string, host: boolean): boolean => this.pending.get(slug)?.minimised ?? host
        this.startup.hello(frame.slugs.map(({ slug, data }) => ({ slug, expected: !minimised(slug, data.minimised) })))
        this.sync(frame.slugs)
      }
      else if (frame.type === 'added' || frame.type === 'window') this.obey(frame.slug, frame.data)
      else if (frame.type === 'front') this.bringToFront(frame.slug)
      else {
        this.listed.delete(frame.slug)
        this.close(frame.slug)
      }
    }
  }

  private sync(slugs: readonly WidgetFrameItem[]): void {
    const listed = new Set(slugs.map(item => item.slug))
    this.listed.clear()
    for (const slug of [...this.windows.keys()]) if (!listed.has(slug)) this.close(slug)
    for (const { slug, data } of slugs) this.obey(slug, data)
  }

  private obey(slug: string, frame: HostWindowData): void {
    if (this.stopped) return
    this.listed.add(slug)
    this.host.set(slug, frame)
    this.sending.get(slug)?.frame(frame)
    const pending = this.pending.get(slug)
    const next = shownData(frame, pending)
    const entry = this.windows.get(slug)
    if (entry === undefined || entry.window.isDestroyed()) {
      this.data.set(slug, next)
      this.open(slug)
    } else {
      this.apply(slug, entry, next)
      this.present(slug, entry)
    }
    this.flush(slug)
  }

  private open(slug: string): void {
    this.watchDisplays()
    const data = this.dataOf(slug)
    const row = this.windows.size
    const place = this.placeOf(data, row)
    const size = windowSize(data)
    const window = new BrowserWindow({
      x: place.x,
      y: place.y,
      width: size.width,
      height: size.height,
      resizable: data.resizable,
      minWidth: WIDGET_SIZE_MIN,
      minHeight: WIDGET_SIZE_MIN + WIDGET_HEADER_HEIGHT,
      maxWidth: WIDGET_SIZE_MAX,
      maxHeight: WIDGET_SIZE_MAX + WIDGET_HEADER_HEIGHT,
      movable: !data.locked,
      frame: false,
      alwaysOnTop: data.layer === 'top',
      acceptFirstMouse: true,
      show: false,
      title: `berberine ${slug}`,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
    })
    const page = new WebContentsView({ webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true } })
    followSkinFill(window, window)
    followSkinFill(page, window)
    window.contentView.addChildView(page)
    page.setBounds(pageBounds(window.getContentBounds()))
    const contents = page.webContents
    const stamp = this.pages?.pages.get(slug)
    const bar = this.bars.attach(slug, window, contents, { layer: data.layer, title: this.titleOf(slug) })
    const back = new WidgetBack({ slug, window, page: contents, bar })
    const entry: WidgetWindow = { window, mode: stamp === undefined ? 'shell' : 'page', stamp, loads: 0, counted: 0, failures: [], row, page, bar, back, nativeMove: false, nativeMoving: false, closing: false }
    this.windows.set(slug, entry)
    this.switcher.order.opened(slug)
    this.startup.mark('window-created', { slug, minimised: data.minimised })
    window.on('resize', () => {
      if (!window.isDestroyed()) page.setBounds(pageBounds(window.getContentBounds()))
    })
    window.on('focus', () => {
      if (!window.isFocused()) return
      this.opening = undefined
      if (!back.focus() && !contents.isDestroyed() && !contents.isFocused()) contents.focus()
      if (this.windows.get(slug) === entry) this.switcher.order.focused(slug)
    })
    window.once('closed', () => {
      clearTimeout(entry.nativeMoveTimer)
      if (this.windows.get(slug) === entry) this.windows.delete(slug)
      if (!contents.isDestroyed()) contents.close({ waitForBeforeUnload: false })
    })
    reportPageUse(contents, slug, this.reportUse)
    this.setLayer(window, data.layer)
    window.on('will-move', () => {
      entry.nativeMove = true
      entry.nativeMoving = false
    })
    window.on('moved', () => {
      if (!entry.nativeMove || window.isDestroyed()) return
      entry.nativeMoving = true
      clearTimeout(entry.nativeMoveTimer)
      entry.nativeMoveTimer = setTimeout(() => { this.nativeMoved(slug, entry) }, NATIVE_MOVE_SETTLE_MS)
    })
    window.on('resized', () => { this.resized(slug, entry) })
    contents.on('content-bounds-updated', () => {
      entry.nativeMove = false
      clearTimeout(entry.nativeMoveTimer)
    })
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('render-process-gone', (_event, details) => {
      if (entry.mode === 'page' && !this.stopped && !window.isDestroyed()) this.pageFailed(slug, entry, entry.loads, `its renderer ended (${details.reason})`)
    })
    this.trackDocument(entry)
    this.load(slug, entry)
    this.present(slug, entry)
  }

  private present(slug: string, entry: WidgetWindow): void {
    const { window } = entry
    if (window.isDestroyed()) return
    if (this.offScreen(slug, entry)) {
      entry.back.drop()
      window.hide()
      entry.bar.unload()
    } else {
      entry.bar.load()
      if (entry.loaded === true && !window.isVisible()) {
        window.showInactive()
        this.bars.watch()
      }
    }
    this.syncDock()
    this.report(slug, entry)
  }

  private report(slug: string, entry: WidgetWindow): void {
    const state: WindowState = this.data.get(slug)?.minimised === true ? 'minimised'
      : entry.loaded === true ? 'visible' : 'not-loaded'
    this.startup.windowState(slug, state)
    const onScreen = state === 'visible'
    if (onScreen && entry.onScreen !== true) this.reportUse({ type: WINDOW_USE_MESSAGE, slug, did: 'shown' })
    entry.onScreen = onScreen
  }

  private syncDock(): void {
    const items = [...this.windows]
      .filter(([slug, entry]) => !entry.window.isDestroyed() && this.data.get(slug)?.minimised === true)
      .map(([slug]) => {
        const frame = this.host.get(slug)
        const data = this.data.get(slug)
        return { slug, title: frame?.chip.title ?? slug, value: frame?.chip.value ?? '', look: frame?.look, minimisedAt: data?.minimisedAt, attentionAt: data?.attentionAt }
      })
    this.dock.setItems(items)
  }

  private load(slug: string, entry: WidgetWindow): void {
    const { window, mode } = entry
    if (window.isDestroyed()) return
    const load = ++entry.loads
    const url = widgetUrl(slug, mode)
    entry.document = undefined
    entry.settle = undefined
    this.startup.mark('load-start', { slug, load, mode })
    const ended = (): void => {
      if (window.isDestroyed() || this.stopped || load !== entry.loads) return
      entry.loaded = true
      this.startup.mark('load-end', { slug, load })
      if (!this.offScreen(slug, entry)) {
        window.showInactive()
        this.bars.watch()
        if (this.opening?.entry === entry && Date.now() < this.opening.until) this.takeFocus(entry)
      }
      this.report(slug, entry)
    }
    const failed = (error: unknown): void => {
      console.warn(`berberine-windows: the window of ${slug} did not load ${url}`, error)
      this.startup.mark('load-fail', { slug, load, error: error instanceof Error ? error.message : String(error) })
      if (mode !== 'page' || this.stopped) { window.destroy(); return }
      setTimeout(() => { if (!window.isDestroyed()) this.pageFailed(slug, entry, load, 'its load failed') }, LOAD_FAILURE_SETTLE_MS)
    }
    const contents = entry.page.webContents
    void contents.loadURL(url).then(ended, (error: unknown) => {
      if (window.isDestroyed() || load !== entry.loads) return
      if ((error as { errno?: unknown } | undefined)?.errno !== -3) { failed(error); return }
      entry.settle = () => {
        entry.settle = undefined
        setTimeout(() => {
          if (window.isDestroyed() || this.stopped || load !== entry.loads) return
          const document = entry.document
          if (contents.isCrashed() || document?.url !== url || !document.done) { failed(error); return }
          console.info(`berberine-windows: the window of ${slug} loaded ${url}, though Electron rejected the load with errno -3`)
          ended()
        }, LOAD_FAILURE_SETTLE_MS)
      }
      if (!contents.isLoading()) entry.settle()
    })
  }

  private trackDocument(entry: WidgetWindow): void {
    const contents = entry.page.webContents
    const own = (processId: number, routingId: number): boolean =>
      entry.document?.processId === processId && entry.document.routingId === routingId
    contents.on('did-frame-navigate', (_event, url, _code, _text, isMainFrame, processId, routingId) => {
      if (isMainFrame) entry.document = { url, processId, routingId, done: false }
    })
    contents.on('did-fail-provisional-load', (_event, _code, _description, _url, isMainFrame) => {
      if (isMainFrame) entry.document = undefined
    })
    contents.on('did-fail-load', (_event, code, _description, _url, isMainFrame, processId, routingId) => {
      if (isMainFrame && code !== -3 && own(processId, routingId)) entry.document = undefined
    })
    contents.on('did-frame-finish-load', (_event, isMainFrame, processId, routingId) => {
      if (isMainFrame && entry.document !== undefined && own(processId, routingId)) entry.document.done = true
    })
    contents.on('did-stop-loading', () => { if (!contents.isLoading()) entry.settle?.() })
  }

  private pageFailed(slug: string, entry: WidgetWindow, attempt: number, reason: string): void {
    if (attempt !== entry.loads || entry.counted === attempt || entry.mode !== 'page' || this.stopped) return
    entry.counted = attempt
    const now = Date.now()
    entry.failures = [...entry.failures.filter(at => now - at < PAGE_FAILURE_WINDOW_MS), now]
    if (entry.failures.length >= 2) {
      entry.mode = 'failed'
      console.warn(`berberine-windows: the page of ${slug} failed again in ${String(PAGE_FAILURE_WINDOW_MS / 1000)} s: ${reason}; the window loads the shared shell with the notice`)
    } else {
      console.warn(`berberine-windows: the page of ${slug} failed: ${reason}; the window loads the page one more time`)
    }
    this.load(slug, entry)
  }

  private offScreen(slug: string, { closing }: WidgetWindow): boolean {
    return closing || this.data.get(slug)?.minimised === true
  }

  private async closeChosen(slug: string): Promise<void> {
    const entry = this.windows.get(slug)
    if (entry === undefined || entry.closing) return
    entry.closing = true
    this.present(slug, entry)
    const off = await turnOffWidget(this.target, slug, 'header')
    if (this.windows.get(slug) !== entry || this.stopped) return
    entry.closing = false
    if (off) this.close(slug)
    else this.present(slug, entry)
  }

  private close(slug: string): void {
    this.pending.delete(slug)
    this.sending.get(slug)?.drop()
    const entry = this.windows.get(slug)
    this.windows.delete(slug)
    this.startup.windowGone(slug)
    if (entry !== undefined && !entry.window.isDestroyed()) entry.window.destroy()
    this.syncDock()
  }

  private apply(slug: string, entry: WidgetWindow, next: WidgetWindowData): void {
    const prev = this.data.get(slug) ?? next
    this.data.set(slug, next)
    const { window } = entry
    if (window.isDestroyed()) return
    if (prev.layer !== next.layer) this.setLayer(window, next.layer)
    if (prev.locked !== next.locked) window.setMovable(!next.locked)
    entry.bar.setState({ layer: next.layer, title: this.titleOf(slug) })
    if (prev.resizable !== next.resizable) window.setResizable(next.resizable)
    const sized = prev.width !== next.width || prev.height !== next.height
    if (sized) {
      const size = windowSize(next)
      window.setSize(size.width, size.height)
    }
    const moved = prev.position?.x !== next.position?.x || prev.position?.y !== next.position?.y
    if ((moved || sized) && !this.bars.dragging(slug) && !(entry.nativeMove && entry.nativeMoving)) {
      const place = this.placeOf(next, entry.row)
      const [x = 0, y = 0] = window.getPosition()
      if (place.x !== x || place.y !== y) this.moveTo(entry, place)
    }
  }

  private setLayer(window: BrowserWindow, layer: WidgetLayer): void {
    window.setAlwaysOnTop(layer === 'top')
    window.setVisibleOnAllWorkspaces(layer === 'top', { skipTransformProcessType: true })
  }

  private choose(slug: string, choice: WindowChoice): void {
    this.pending.set(slug, { ...this.pending.get(slug), ...choice })
    this.flush(slug)
  }

  private flush(slug: string): void {
    const pending = this.pending.get(slug)
    const target = this.target
    if (pending === undefined || target === undefined || this.stopped || this.sending.has(slug) || !this.listed.has(slug)) return
    const send = new ChoiceSend(pending.reset === true ? { reset: true } : pending)
    this.sending.set(slug, send)
    void this.send(target, slug, send.choice).then((outcome) => {
      this.sending.delete(slug)
      if (this.stopped) return
      if (outcome === 'later') {
        if (this.target !== target) this.flush(slug)
        else setTimeout(() => { this.flush(slug) }, CHOICE_RETRY_MS)
        return
      }
      const { rest, rematch } = send.settle(this.pending.get(slug), outcome)
      if (rest === undefined) this.pending.delete(slug)
      else this.pending.set(slug, rest)
      if (rematch) this.rematch(slug)
      this.flush(slug)
    })
  }

  private send(target: WidgetHostTarget, slug: string, choice: WindowChoice): Promise<'stored' | 'refused' | 'later'> {
    return sendWindowChoice(target, slug, choice, () => this.target === target)
  }

  private rematch(slug: string): void {
    const host = this.host.get(slug)
    const entry = this.windows.get(slug)
    if (host === undefined || entry === undefined) return
    this.apply(slug, entry, shownData(host, this.pending.get(slug)))
    this.present(slug, entry)
  }

  private dataOf(slug: string): WidgetWindowData {
    let data = this.data.get(slug)
    if (data === undefined) {
      data = newWindowData()
      this.data.set(slug, data)
    }
    return data
  }

  private placeOf(data: WidgetWindowData, row: number): ScreenPoint {
    const window = { ...data, ...windowSize(data) }
    return placeWindow(window, row, screen.getPrimaryDisplay().workArea, screen.getAllDisplays().map(display => display.bounds))
  }

  private titleOf(slug: string): string {
    return this.host.get(slug)?.chip.title ?? slug
  }

  private moveTo(entry: WidgetWindow, point: ScreenPoint): void {
    if (entry.window.isDestroyed()) return
    entry.nativeMove = false
    entry.window.setPosition(point.x, point.y)
  }

  private watchDisplays(): void {
    if (this.watchingDisplays) return
    this.watchingDisplays = true
    screen.on('display-removed', () => { this.displaysChanged() })
    screen.on('display-metrics-changed', () => { this.displaysChanged() })
  }

  private displaysChanged(): void {
    for (const entry of this.windows.values()) entry.nativeMove = false
    for (const [slug, entry] of this.windows) {
      const data = this.data.get(slug)
      if (data === undefined || entry.window.isDestroyed()) continue
      const [x = 0, y = 0] = entry.window.getPosition()
      const place = this.placeOf({ ...data, position: { x, y } }, entry.row)
      if (place.x !== x || place.y !== y) this.moveTo(entry, place)
    }
  }

  private toggleLayer(slug: string): void {
    const entry = this.windows.get(slug)
    const data = this.data.get(slug)
    if (entry === undefined || data === undefined || entry.window.isDestroyed()) return
    data.layer = data.layer === 'top' ? 'normal' : 'top'
    this.setLayer(entry.window, data.layer)
    this.choose(slug, { layer: data.layer })
    entry.bar.setState({ layer: data.layer, title: this.titleOf(slug) })
  }

  private resetChosen(slug: string): void {
    const entry = this.windows.get(slug)
    const data = this.data.get(slug)
    if (entry === undefined || data === undefined || entry.window.isDestroyed()) return
    data.position = undefined
    const { position: _position, ...rest } = this.pending.get(slug) ?? {}
    this.pending.set(slug, { ...rest, reset: true })
    const place = this.placeOf(data, entry.row)
    const [x = 0, y = 0] = entry.window.getPosition()
    if (place.x !== x || place.y !== y) this.moveTo(entry, place)
    this.flush(slug)
  }

  shortcutWindows(): ShortcutWindows {
    const minimised = (slug: string): boolean => this.data.get(slug)?.minimised === true
    const windows = [...this.windows].filter(([, { closing }]) => !closing).map(([slug, { window }]) => ({ slug, window, minimised: minimised(slug) }))
    return { windows, minimise: (slug) => { this.minimiseChosen(slug, true) } }
  }

  private bringToFront(slug: string): void {
    const { windows, minimise } = this.shortcutWindows()
    bringAllToFront({ windows: windows.filter(item => item.slug === slug), minimise })
  }

  private minimiseChosen(slug: string, minimised: boolean): void {
    const entry = this.windows.get(slug)
    const data = this.data.get(slug)
    if (entry === undefined || data === undefined || entry.window.isDestroyed() || data.minimised === minimised) return
    data.minimised = minimised
    if (minimised) data.minimisedAt = Date.now()
    else data.attentionAt = undefined
    this.present(slug, entry)
    this.choose(slug, { minimised })
  }

  private openSettings(slug: string): void {
    const entry = this.windows.get(slug)
    if (entry === undefined || entry.window.isDestroyed()) return
    const { settings } = this.dockOwner
    if (settings !== undefined && !backFits(entry.window.getContentBounds())) settings(slug)
    else entry.back.open()
  }

  private openFromDock(slug: string): void {
    this.minimiseChosen(slug, false)
    const entry = this.windows.get(slug)
    if (entry === undefined || entry.window.isDestroyed()) return
    if (entry.window.isVisible()) this.takeFocus(entry)
    else this.opening = { entry, until: Date.now() + OPEN_FOCUS_MS }
  }

  private takeFocus({ window }: WidgetWindow): void {
    this.opening = undefined
    activateFor(window)
    window.focus()
  }

  private dragged(slug: string, point: ScreenPoint, done: boolean, start: ScreenPoint): void {
    const entry = this.windows.get(slug)
    const data = this.data.get(slug)
    if (entry === undefined || data === undefined || entry.window.isDestroyed()) return
    this.moveTo(entry, point)
    if (!done) return
    const [x = start.x, y = start.y] = entry.window.getPosition()
    if (x === start.x && y === start.y) return
    data.position = { x, y }
    this.choose(slug, { position: data.position })
  }

  private nativeMoved(slug: string, entry: WidgetWindow): void {
    const data = this.data.get(slug)
    if (!entry.nativeMove || data === undefined || entry.window.isDestroyed()) return
    entry.nativeMove = false
    const [x = 0, y = 0] = entry.window.getPosition()
    if (data.position?.x === x && data.position.y === y) return
    data.position = { x, y }
    this.choose(slug, { position: data.position })
  }

  private resized(slug: string, entry: WidgetWindow): void {
    const data = this.data.get(slug)
    if (data === undefined || !data.resizable || entry.window.isDestroyed()) return
    const [windowWidth, windowHeight] = entry.window.getSize()
    if (windowWidth === undefined || windowHeight === undefined) return
    const { width, height } = pageSize({ width: windowWidth, height: windowHeight })
    if (width === data.width && height === data.height) return
    data.width = width
    data.height = height
    this.choose(slug, { size: { width, height } })
  }
}
