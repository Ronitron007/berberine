/**
 * berberine windows: one floating panel window for each widget of the Host.
 * The spec is `widget_mvp.windows` in `docs/specs/widget-mvp.md`. Each window loads its page from the widget origin
 * of its slug (`agent_library.serving` in `docs/specs/agent-library.md`): the built page of the slug when the Host
 * lists a page link for it, else the shared shell. This module also answers the requests of a widget origin.
 * The Host keeps the window data of each slug (`main_widget.window_state`, `window_manager.data`): each frame of the
 * events stream carries the shown state, the layer, the lock, the position, and the size, and this module makes the
 * window match it. Each window has the header of `window_manager.header` (`berberine-window-bar.ts`) on top, and its
 * page in a separate view under the header. The size in the window data is the size of the page, and the window is
 * the height of the header higher. The header changes the layer, the lock, and the position of the window
 * (`window_manager.move`), its Reset Position moves the window to the default position, its Close hides the window, and
 * its Minimise makes the window a chip. A click on the chip opens the window again. This module sends each such
 * operator choice to the Host route `POST /api/widget-windows/<slug>` with the Host cookie. A choice
 * that the Host does not have yet waits here, and it wins over the frames until the Host has it: a change made while the
 * Host is down goes to the next Host.
 * @module berberine-windows
 */
import { join } from 'node:path'
import { BrowserWindow, screen, WebContentsView } from 'electron'
import { EventSourceParserStream } from 'eventsource-parser/stream'
import { isWidgetSlug, widgetRoute, widgetUrl, type WidgetPageMode, type WidgetPages } from './berberine-origin.ts'
import { servePageFile } from './berberine-page-path.ts'
import type { CaptureTarget } from './berberine-screenshot.ts'
import {
  pageBounds, pageSize, windowSize, WIDGET_CHIP_HEIGHT, WIDGET_CHIP_MIN_WIDTH, WIDGET_HEADER_HEIGHT, WidgetWindowBars, type WidgetBar,
} from './berberine-window-bar.ts'
import type { WidgetLayer } from './berberine-window-bar-protocol.ts'
import {
  choiceBody, newWindowData, parseWindowData, placeChip, placeWindow, settleChoice, withPending, WIDGET_SIZE_MAX, WIDGET_SIZE_MIN,
  type HostWindowData, type PendingChoice, type ScreenPoint, type WidgetChipText, type WidgetWindowData,
} from './berberine-window-place.ts'

/**
 * An operator choice that waits for the Host, with Reset Position of the header (`window_manager.header`). `reset` goes
 * to the route alone, because the route refuses it with a position. It deletes the stored place of the window and of
 * the chip, as the Reset position of the panel does (`window_manager.route`).
 */
interface WindowChoice extends PendingChoice {
  readonly reset?: true
}

/** One slug of a frame and its window data. */
interface WidgetFrameItem {
  readonly slug: string
  readonly data: HostWindowData
}

/** One frame of `GET /api/widgets/events` (`widget_mvp.runtime.routes`, `main_widget.window_state`, `window_manager.data`). */
type WidgetEvent =
  | { readonly type: 'hello'; readonly slugs: readonly WidgetFrameItem[] }
  | ({ readonly type: 'added' | 'window' } & WidgetFrameItem)
  | { readonly type: 'removed'; readonly slug: string }

/** The ready Host that serves the events. */
interface WidgetHostTarget {
  readonly url: string
  readonly cookie: string
}

const RETRY_FIRST_MS = 500
const RETRY_MAX_MS = 10_000
/** A second failure of an agent page in this time puts its window on the shared shell (`agent_library.serving.failures`). */
const PAGE_FAILURE_WINDOW_MS = 60_000
/** The wait before a failed load of an agent page counts, so the gone event of the same load counts first. */
const LOAD_FAILURE_SETTLE_MS = 250
/** A move by the operator with a drag area of the page sends its end position after this time with no further move. */
const NATIVE_MOVE_SETTLE_MS = 300
/** The wait before a send of an operator choice that did not reach the Host goes again, while the same Host is ready. */
const CHOICE_RETRY_MS = 1_000
/** The time limit of one send of an operator choice. */
const CHOICE_TIMEOUT_MS = 10_000

/**
 * Check one slug against the Host pattern. An invalid slug writes one warning.
 * @param slug - slug from a frame.
 */
function validSlug(slug: unknown): slug is string {
  if (isWidgetSlug(slug)) return true
  console.warn('berberine-windows: dropped an invalid slug', JSON.stringify(slug))
  return false
}

/**
 * Parse one frame at the boundary. An unknown frame gives `undefined`. Invalid slugs are dropped.
 * @param data - the `data` field of one server-sent event.
 */
function parseWidgetEvent(data: string): WidgetEvent | undefined {
  let value: unknown
  try { value = JSON.parse(data) } catch { return undefined }
  if (typeof value !== 'object' || value === null) return undefined
  type Frame = Partial<Record<'type' | 'slug' | 'slugs' | 'shown' | 'window' | 'windows' | 'chip' | 'chips', unknown>>
  const frame = value as Frame
  const record = (field: unknown): Record<string, unknown> => typeof field === 'object' && field !== null ? field as Record<string, unknown> : {}
  if (frame.type === 'hello' && Array.isArray(frame.slugs)) {
    const shown = record(frame.shown)
    const windows = record(frame.windows)
    const chips = record(frame.chips)
    return { type: 'hello', slugs: frame.slugs.filter(validSlug).map(slug => ({ slug, data: parseWindowData(windows[slug], shown[slug], chips[slug]) })) }
  }
  if ((frame.type === 'added' || frame.type === 'window') && validSlug(frame.slug)) {
    return { type: frame.type, slug: frame.slug, data: parseWindowData(frame.window, frame.shown, frame.chip) }
  }
  if (frame.type === 'removed' && validSlug(frame.slug)) return { type: 'removed', slug: frame.slug }
  return undefined
}

/**
 * The main-frame document of the current load of a window (`agent_library.serving.failures`). Each new document has
 * its own render frame, so an event of the document that the load replaced does not count for it.
 */
interface LoadDocument {
  readonly url: string
  readonly processId: number
  readonly routingId: number
  /** True after `did-frame-finish-load` of this render frame: the document loaded. */
  done: boolean
}

/** One open panel window and the page that it shows. */
interface WidgetWindow {
  readonly window: BrowserWindow
  /** `page` for the built page of the slug, `shell` for the shared shell, `failed` for the shell with the notice. */
  mode: WidgetPageMode
  /** The stamp of the page link that the window shows, or undefined for no page link. */
  stamp: string | undefined
  /** The count of loads. The result of an older load is not used. */
  loads: number
  /** The last load whose failure the policy counted. Each load attempt counts one failure at most. */
  counted: number
  /** The times of the recent failures of the agent page. */
  failures: number[]
  /** The shown state that the Host gave (`main_widget.window_state`). A hidden window loads, but it does not show. */
  shown: boolean
  /** True after a load of the window ended: a Show can show it at once. */
  loaded?: true
  /** The place of the window in the default column. */
  readonly row: number
  /** The view of the page, under the header. Its webContents loads the page of the slug. */
  readonly page: WebContentsView
  /** The header over the top of the window (`window_manager.header`). */
  readonly bar: WidgetBar
  /**
   * True from a `will-move`, which comes only for a move by the operator, such as a drag area of the page. A move of
   * this module and a change of the displays set it false: on macOS, `moved` also comes for a move from code and for a
   * move of macOS (`window_manager.move`).
   */
  nativeMove: boolean
  /**
   * True after a `moved` of the move that `nativeMove` marks. Only then does a frame wait for the drop of the operator.
   * Thus a frame waits at most {@link NATIVE_MOVE_SETTLE_MS} after the last `moved`, when `nativeMoved` ends the mark. A
   * `will-move` with no `moved` never stops a frame (stale_move_mark_blocks_frames).
   */
  nativeMoving: boolean
  /** The timer that sends the end position of a move with a drag area of the page. */
  nativeMoveTimer?: ReturnType<typeof setTimeout>
  /** The main-frame document that committed after the current load began. An error page or a failed load clears it. */
  document?: LoadDocument | undefined
  /** After a rejection with errno -3: the check that runs when the window stops loading. */
  settle?: (() => void) | undefined
}

/** How the widget origin reaches the shared shell and the Host. Electron main gives these. */
export interface WidgetOriginServers {
  /** Serve the shared shell: its document when `index` is true, else the file of the request path. */
  readonly shell: (request: Request, index: boolean) => Promise<Response>
  /** Forward a request to the Host, or give a network error while the Host is down. */
  readonly forward: (request: Request) => Promise<Response>
}

/**
 * Keep one panel window open for each slug that the Host lists, shown or hidden as the Host says.
 * A Host that becomes ready gets a new stream. The windows stay open while the Host is down;
 * the `hello` frame of the next stream syncs them and their shown state.
 */
export class DesktopWidgetWindows {
  private readonly windows = new Map<string, WidgetWindow>()
  /**
   * The window data that the window of each slug shows: the data of the Host with the choices that wait over it. It
   * stays after the window closes.
   */
  private readonly data = new Map<string, WidgetWindowData>()
  /** The window data of each slug in the last frame of the Host. */
  private readonly host = new Map<string, WidgetWindowData>()
  /** The operator choices of each slug that the Host does not have yet (`window_manager.route`). */
  private readonly pending = new Map<string, WindowChoice>()
  /** The slugs with a send in progress. A slug sends one choice at a time, so the Host gets them in their order. */
  private readonly sending = new Set<string>()
  /** The slugs that the stream of the current Host listed. A send waits for its slug, so its route exists. */
  private readonly listed = new Set<string>()
  /** The text of the chip of each slug in the last frame of the Host (`window_manager.pill`). */
  private readonly chipTexts = new Map<string, WidgetChipText>()
  /** The bars of the windows. Their controls change the window data. */
  readonly bars = new WidgetWindowBars({
    toggleLayer: (slug) => { this.toggleLayer(slug) },
    reset: (slug) => { this.resetChosen(slug) },
    close: (slug) => { this.closeChosen(slug) },
    minimise: (slug) => { this.minimiseChosen(slug, true) },
    restore: (slug) => { this.minimiseChosen(slug, false) },
    movable: slug => this.data.get(slug)?.locked === false,
    drag: (slug, point, done, start) => { this.dragged(slug, point, done, start) },
    dragChip: (slug, point) => { this.chipDragged(slug, point) },
  })
  private watchingDisplays = false
  /** The page state of the Host. It stays across a Host restart, because the page files stay. */
  private pages: WidgetPages | undefined
  private target: WidgetHostTarget | undefined
  private reading: AbortController | undefined
  private retry: ReturnType<typeof setTimeout> | undefined
  private failures = 0
  private stopped = false

  /**
   * Take the page state of the Host (`agent_library.serving.changes`). The window of each slug whose page link changed
   * loads again with the URL of the new state. A change also ends the shared shell after failures of the page.
   * @param pages - the parsed `berberine-pages` message.
   */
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

  /**
   * Answer one request on the widget origin of `slug` (`agent_library.serving.routes`).
   * @param request - a request to `dsh-app://w-<slug>.widget/`.
   * @param slug - the slug of the origin.
   * @param servers - the shared shell and the forward to the Host.
   */
  async handle(request: Request, slug: string, servers: WidgetOriginServers): Promise<Response> {
    const folder = this.pages?.pages.has(slug) === true ? join(this.pages.root, slug, 'page') : undefined
    const route = widgetRoute(slug, new URL(request.url).pathname, folder !== undefined)
    if (route.kind === 'status') return new Response(null, { status: route.status })
    if (route.kind === 'api') return servers.forward(request)
    if (route.kind === 'shell') return servers.shell(request, route.index)
    // pageFile resolves each link and refuses a path outside the folder of the slug and a `.tmp` build.
    const answer = await servePageFile(request, folder ?? '', route.path, false)
    if (answer.status === 404 && route.orShell) return servers.shell(request, false)
    return answer
  }

  /**
   * The page of the window of `slug` for the tool `widget_screenshot` (`window_manager.tools`), or undefined when no
   * window of the slug is open. The page is the webContents of the page view. The header is another view over the window.
   * @param slug - the slug of the request.
   */
  captureTarget(slug: string): CaptureTarget | undefined {
    const entry = this.windows.get(slug)
    if (entry === undefined || entry.window.isDestroyed() || entry.page.webContents.isDestroyed()) return undefined
    return { page: entry.page.webContents, shown: entry.shown, loaded: entry.loaded === true }
  }

  /**
   * Read the events of this Host. A stream of an earlier Host stops.
   * @param url - Host URL from the ready event.
   * @param cookie - Host cookie from `ready.authenticationCookie` of the ready event.
   */
  hostReady(url: string, cookie: string): void {
    if (this.stopped) return
    this.target = { url, cookie }
    this.failures = 0
    this.connect()
  }

  /** Stop the stream until the next Host is ready. The windows stay open, and the choices that wait stay. */
  hostGone(): void {
    this.target = undefined
    this.halt()
  }

  /** Stop for good on app quit. It does not wait for anything, so it cannot hold the quit. */
  stop(): void {
    this.stopped = true
    this.target = undefined
    this.halt()
    this.bars.stop()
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
    void this.read(target, reading.signal).catch((error: unknown) => {
      if (!reading.signal.aborted) console.warn('berberine-windows: GET /api/widgets/events failed', error)
    }).finally(() => {
      if (this.reading !== reading) return
      this.reading = undefined
      // The stream ended: open it again with backoff. Its `hello` syncs the windows.
      const wait = Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 2 ** this.failures)
      this.failures += 1
      this.retry = setTimeout(() => { this.connect() }, wait)
    })
  }

  private async read(target: WidgetHostTarget, signal: AbortSignal): Promise<void> {
    const response = await fetch(new URL('/api/widgets/events', target.url), {
      headers: { accept: 'text/event-stream', cookie: target.cookie },
      signal,
    })
    if (!response.ok || response.body === null) {
      await response.body?.cancel()
      throw new Error(`GET /api/widgets/events answered ${String(response.status)}`)
    }
    const events = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream())
    for await (const event of events) {
      if (signal.aborted) return
      const frame = parseWidgetEvent(event.data)
      if (frame === undefined) continue
      if (frame.type === 'hello') {
        this.failures = 0
        this.sync(frame.slugs)
      }
      else if (frame.type === 'added' || frame.type === 'window') this.obey(frame.slug, frame.data)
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

  /**
   * Obey the window data of one frame: open the window of the slug, or make the open window match the data. Each choice
   * that waits for the Host wins over the frame, so a frame from before the choice does not undo it. This holds for a
   * Close of the header too: the window stays hidden. Then the choices of the slug go to the Host.
   * @param slug - the slug of the frame.
   * @param frame - the window data of the frame.
   */
  private obey(slug: string, frame: HostWindowData): void {
    if (this.stopped) return
    this.listed.add(slug)
    const { shown: hostShown, chip, ...host } = frame
    this.host.set(slug, host)
    this.chipTexts.set(slug, chip)
    const pending = this.pending.get(slug)
    const next = shownData(host, pending)
    const shown = pending?.shown ?? hostShown
    const entry = this.windows.get(slug)
    if (entry === undefined || entry.window.isDestroyed()) {
      this.data.set(slug, next)
      this.open(slug, shown)
    } else {
      this.apply(slug, entry, next)
      this.show(slug, entry, shown)
    }
    this.flush(slug)
  }

  /**
   * Open the panel window of one slug once: no frame, shown without focus, as the trace window. The page of the slug
   * loads in a view of its own renderer under the header (`window_manager.header`), so the header never covers the
   * page. The window data of the slug gives its layer, lock, place, and the size of the page (`window_manager.move`).
   * The window is the height of the header higher. The webContents of the window itself loads nothing: the header and
   * the page cover it.
   * @param shown - false keeps the window hidden (`main_widget.window_state`).
   */
  private open(slug: string, shown: boolean): void {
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
      // A press on the header of a window of an app that is not in front also reaches the header, so one press starts a
      // drag.
      acceptFirstMouse: true,
      show: false,
      title: `berberine ${slug}`,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
    })
    const page = new WebContentsView({ webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true } })
    page.setBackgroundColor('#FFFFFF')
    window.contentView.addChildView(page)
    page.setBounds(pageBounds(window.getContentBounds()))
    const contents = page.webContents
    const stamp = this.pages?.pages.get(slug)
    const bar = this.bars.attach(slug, window, contents, { layer: data.layer, title: this.titleOf(slug) })
    const entry: WidgetWindow = { window, mode: stamp === undefined ? 'shell' : 'page', stamp, loads: 0, counted: 0, failures: [], shown, row, page, bar, nativeMove: false, nativeMoving: false }
    this.windows.set(slug, entry)
    window.on('resize', () => {
      if (!window.isDestroyed()) page.setBounds(pageBounds(window.getContentBounds()))
    })
    // panel_close_takes_widget_focus: a focus of the window, also from code, gives the keys to the page, not to the
    // empty webContents of the window.
    window.on('focus', () => {
      if (!contents.isDestroyed() && !contents.isFocused()) contents.focus()
    })
    window.once('closed', () => {
      clearTimeout(entry.nativeMoveTimer)
      if (this.windows.get(slug) === entry) this.windows.delete(slug)
      if (!contents.isDestroyed()) contents.close({ waitForBeforeUnload: false })
    })
    this.setLayer(window, data.layer)
    window.on('will-move', () => {
      entry.nativeMove = true
      entry.nativeMoving = false
    })
    window.on('moved', () => {
      if (!entry.nativeMove || window.isDestroyed()) return
      entry.nativeMoving = true
      // A move with a drag area of the page gives a `moved` for each step. The end position goes to the Host one time.
      clearTimeout(entry.nativeMoveTimer)
      entry.nativeMoveTimer = setTimeout(() => { this.nativeMoved(slug, entry) }, NATIVE_MOVE_SETTLE_MS)
    })
    window.on('resized', () => { this.resized(slug, entry) })
    // page_move_in_settle_window: a `window.moveTo` or `window.resizeTo` of the page comes here. A page move is never an
    // operator choice, so the mark of a native move and its settle end here. The page is in a view, not in the
    // webContents of the window, so the window does not take the bounds that the page asks for (inferred from Electron 44).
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
    // A minimised window opens as its chip at once. Its page loads hidden.
    this.present(slug, entry)
  }

  /** Obey the shown state of the Host. */
  private show(slug: string, entry: WidgetWindow, shown: boolean): void {
    entry.shown = shown
    this.present(slug, entry)
  }

  /**
   * Make the window and its chip match the shown state and the minimised state (`main_widget.window_state`,
   * `window_manager.pill`). A shown window that is not minimised shows with no focus, so it does not take the keys of
   * the operator. A window whose page did not load yet shows when its load ends. A shown minimised window hides, and its
   * chip shows with the last text of the Host. A hidden window hides its chip too. The window keeps its size and place
   * while it is a chip.
   */
  private present(slug: string, entry: WidgetWindow): void {
    const { window } = entry
    if (window.isDestroyed()) return
    const data = this.data.get(slug)
    const minimised = data?.minimised === true
    if (!entry.shown || minimised) window.hide()
    else if (entry.loaded === true && !window.isVisible()) {
      window.showInactive()
      this.bars.watch()
    }
    if (!entry.shown || !minimised) {
      entry.bar.setChip(undefined)
      return
    }
    const [wx = 0, wy = 0] = window.getPosition()
    const position = this.chipPlaceOf(data.chipPosition, { x: wx, y: wy })
    const text = this.chipTexts.get(slug)
    entry.bar.setChip({ title: text?.title ?? slug, value: text?.value ?? '', layer: data.layer, position })
  }

  /**
   * Load the URL of the mode of the window. A failed load of the shared shell destroys the window, as before.
   * A failed load of an agent page follows the failure policy.
   */
  private load(slug: string, entry: WidgetWindow): void {
    const { window, mode } = entry
    if (window.isDestroyed()) return
    const load = ++entry.loads
    const url = widgetUrl(slug, mode)
    // Only a document of this load tells whether this load loaded.
    entry.document = undefined
    entry.settle = undefined
    const ended = (): void => {
      if (window.isDestroyed() || this.stopped || load !== entry.loads) return
      entry.loaded = true
      if (entry.shown && this.data.get(slug)?.minimised !== true) {
        window.showInactive()
        this.bars.watch()
      }
    }
    const failed = (error: unknown): void => {
      console.warn(`berberine-windows: the window of ${slug} did not load ${url}`, error)
      if (mode !== 'page' || this.stopped) { window.destroy(); return }
      // A renderer that ends during the load also rejects the load. The wait lets the gone event of the same attempt
      // count first, so the attempt counts one failure, not two.
      setTimeout(() => { if (!window.isDestroyed()) this.pageFailed(slug, entry, load, 'its load failed') }, LOAD_FAILURE_SETTLE_MS)
    }
    const contents = entry.page.webContents
    void contents.loadURL(url).then(ended, (error: unknown) => {
      // A newer load stopped this one.
      if (window.isDestroyed() || load !== entry.loads) return
      if ((error as { errno?: unknown } | undefined)?.errno !== -3) { failed(error); return }
      // errno -3 decides nothing (`agent_library.serving.failures`). Electron rejects a load with the first main-frame
      // `did-fail-load` after the call, and a document that this load replaced while it still loaded sends its abort
      // (-3) then, with an empty code and the URL of either load. When the window stops loading, the document of this
      // load tells whether its page loaded. The check waits as a failed load does, so the gone event of a renderer that
      // ended counts first, and a dead renderer never shows.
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

  /**
   * Keep the main-frame document of the current load of a window (`agent_library.serving.failures`). An event of
   * another render frame, such as the late abort (-3) of the document that a load replaced, does not change it.
   */
  private trackDocument(entry: WidgetWindow): void {
    const contents = entry.page.webContents
    const own = (processId: number, routingId: number): boolean =>
      entry.document?.processId === processId && entry.document.routingId === routingId
    contents.on('did-frame-navigate', (_event, url, _code, _text, isMainFrame, processId, routingId) => {
      if (isMainFrame) entry.document = { url, processId, routingId, done: false }
    })
    // An error page replaced the document.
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

  /**
   * The failure policy of an agent page (`agent_library.serving.failures`), for one failed load attempt: load the page
   * one more time. A second
   * failure in {@link PAGE_FAILURE_WINDOW_MS} loads the shared shell with the notice. The window keeps it until the
   * page link of the slug changes or the app starts again.
   */
  private pageFailed(slug: string, entry: WidgetWindow, attempt: number, reason: string): void {
    // A signal of an older load, or a second signal of the same load, does not count.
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

  private close(slug: string): void {
    const entry = this.windows.get(slug)
    this.windows.delete(slug)
    if (entry !== undefined && !entry.window.isDestroyed()) entry.window.destroy()
  }

  /**
   * Make an open window match its window data. Only a field that changed acts, so a frame that repeats the data does not
   * move the window. A drag in progress keeps its place: a drag on the bar, and a move of the operator with a drag area
   * of the page that `moved` events show. Thus a position of an agent during the drag does not end the mark of the move,
   * and the drop of the operator wins (agent_write_drops_operator_drag). A mark with no `moved` does not hold a frame.
   */
  private apply(slug: string, entry: WidgetWindow, next: WidgetWindowData): void {
    const prev = this.data.get(slug) ?? next
    this.data.set(slug, next)
    const { window } = entry
    if (window.isDestroyed()) return
    if (prev.layer !== next.layer) this.setLayer(window, next.layer)
    if (prev.locked !== next.locked) window.setMovable(!next.locked)
    // The bar sends only a change. The title comes from the frame of the Host, and a reinstall can change it.
    entry.bar.setState({ layer: next.layer, title: this.titleOf(slug) })
    if (prev.resizable !== next.resizable) window.setResizable(next.resizable)
    const sized = prev.width !== next.width || prev.height !== next.height
    if (sized) {
      const size = windowSize(next)
      window.setSize(size.width, size.height)
    }
    const moved = prev.position?.x !== next.position?.x || prev.position?.y !== next.position?.y
    const chipMoved = prev.chipPosition?.x !== next.chipPosition?.x || prev.chipPosition?.y !== next.chipPosition?.y
    if ((moved || sized) && !this.bars.dragging(slug) && !(entry.nativeMove && entry.nativeMoving)) {
      const place = this.placeOf(next, entry.row)
      const [x = 0, y = 0] = window.getPosition()
      if (place.x !== x || place.y !== y) this.moveTo(entry, place)
    }
    if (prev.minimised !== next.minimised || prev.layer !== next.layer || ((moved || chipMoved) && next.minimised)) {
      this.present(slug, entry)
    }
  }

  /**
   * The layer of a window (`window_manager.move`). `top`: above each app window, and on all Spaces. `normal`: app windows
   * can cover it, and it stays on its one Space. Each call keeps the Dock icon away (`skipTransformProcessType`).
   */
  private setLayer(window: BrowserWindow, layer: WidgetLayer): void {
    window.setAlwaysOnTop(layer === 'top')
    window.setVisibleOnAllWorkspaces(layer === 'top', { skipTransformProcessType: true })
  }

  /** Keep one operator choice of `slug`, and send it to the Host. */
  private choose(slug: string, choice: WindowChoice): void {
    this.pending.set(slug, { ...this.pending.get(slug), ...choice })
    this.flush(slug)
  }

  /**
   * Send the choices of `slug` that wait, one send at a time. A send waits for a ready Host whose stream lists the slug.
   * A send that the Host refuses drops its choices, and the window takes the data of the Host again. A send that does not
   * reach the Host keeps its choices until a Host takes them. They go again after {@link CHOICE_RETRY_MS}, at once when
   * another Host is ready, or at the next frame of the slug.
   */
  private flush(slug: string): void {
    const pending = this.pending.get(slug)
    const target = this.target
    if (pending === undefined || target === undefined || this.stopped || this.sending.has(slug) || !this.listed.has(slug)) return
    this.sending.add(slug)
    // A reset goes alone and first: the route refuses it with a position, and a later choice goes after it.
    const sent: WindowChoice = pending.reset === true ? { reset: true } : pending
    void this.send(target, slug, sent).then((outcome) => {
      this.sending.delete(slug)
      if (outcome === 'later') {
        // retry_lost_across_host_swap: a send to a Host that is gone goes to the next Host at once. A `hello` of that
        // Host found this send in progress, so its own flush did nothing. `flush` reads the current Host.
        if (this.target !== target) this.flush(slug)
        else setTimeout(() => { this.flush(slug) }, CHOICE_RETRY_MS)
        return
      }
      const rest = settleWindowChoice(this.pending.get(slug), sent)
      if (rest === undefined) this.pending.delete(slug)
      else this.pending.set(slug, rest)
      if (outcome === 'refused') this.rematch(slug)
      this.flush(slug)
    })
  }

  /**
   * One send of the choices of `slug` to `POST /api/widget-windows/<slug>`.
   * @returns `stored` when the Host stored them, `refused` when the Host refused them for their values, and `later`
   *   when the send did not reach the Host or the Host could not take it now.
   */
  private async send(target: WidgetHostTarget, slug: string, choice: WindowChoice): Promise<'stored' | 'refused' | 'later'> {
    try {
      const response = await fetch(new URL(`/api/widget-windows/${slug}`, target.url), {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: target.cookie },
        body: JSON.stringify(choice.reset === true ? { reset: true } : choiceBody(choice)),
        signal: AbortSignal.timeout(CHOICE_TIMEOUT_MS),
      })
      type Answer = { ok?: unknown; error?: { code?: unknown; message?: unknown } } | undefined
      const answer = await response.json().catch(() => undefined) as Answer
      if (response.ok && answer?.ok === true) return 'stored'
      const code = answer?.error?.code
      if (code === 'not-resizable' || code === 'bad-request') {
        console.warn(`berberine-windows: the Host refused a window choice of ${slug}: ${code}: ${JSON.stringify(answer?.error?.message)}`)
        return 'refused'
      }
      console.warn(`berberine-windows: POST /api/widget-windows/${slug} answered ${String(response.status)} ${JSON.stringify(code)}; the choice waits`)
      return 'later'
    } catch (error) {
      if (this.target === target) console.warn(`berberine-windows: POST /api/widget-windows/${slug} failed; the choice waits`, error)
      return 'later'
    }
  }

  /** After a refused send, the window takes the data of the Host, with the choices that still wait. */
  private rematch(slug: string): void {
    const host = this.host.get(slug)
    const entry = this.windows.get(slug)
    if (host === undefined || entry === undefined) return
    this.apply(slug, entry, shownData(host, this.pending.get(slug)))
  }

  /** The window data of a slug. A slug with no data gets the data of a new widget. */
  private dataOf(slug: string): WidgetWindowData {
    let data = this.data.get(slug)
    if (data === undefined) {
      data = newWindowData()
      this.data.set(slug, data)
    }
    return data
  }

  /**
   * The place of a window on the current displays (`window_manager.move`). The window is the height of the header higher
   * than the page of its window data, so the place takes the size of the window.
   */
  private placeOf(data: WidgetWindowData, row: number): ScreenPoint {
    const window = { ...data, ...windowSize(data) }
    return placeWindow(window, row, screen.getPrimaryDisplay().workArea, screen.getAllDisplays().map(display => display.bounds))
  }

  /** The title of the widget of `slug` for its header: the title in the last frame of the Host, else the slug. */
  private titleOf(slug: string): string {
    return this.chipTexts.get(slug)?.title ?? slug
  }

  /** The place of a chip on the current displays (`window_manager.pill`). */
  private chipPlaceOf(chipPosition: ScreenPoint | undefined, fallback: ScreenPoint): ScreenPoint {
    return placeChip(
      chipPosition, fallback, screen.getAllDisplays().map(display => display.bounds),
      { width: WIDGET_CHIP_MIN_WIDTH, height: WIDGET_CHIP_HEIGHT },
    )
  }

  /** Move a window from code. The `moved` event of this move is not a move by the operator. */
  private moveTo(entry: WidgetWindow, point: ScreenPoint): void {
    if (entry.window.isDestroyed()) return
    entry.nativeMove = false
    entry.window.setPosition(point.x, point.y)
  }

  /**
   * At each change of the displays, a window that touches no display moves to the default position. The move is not an
   * operator choice, so the stored position stays (`window_manager.move`). A move of macOS at the change is not one
   * either: the check clears the mark of a move by the operator first (native_move_flag_stays_on).
   */
  private watchDisplays(): void {
    if (this.watchingDisplays) return
    this.watchingDisplays = true
    screen.on('display-removed', () => { this.displaysChanged() })
    screen.on('display-metrics-changed', () => { this.displaysChanged() })
  }

  /** The check of {@link watchDisplays} at one change of the displays. The smoke check `DSH_SMOKE_WM` calls it too. */
  private displaysChanged(): void {
    for (const entry of this.windows.values()) entry.nativeMove = false
    for (const [slug, entry] of this.windows) {
      const data = this.data.get(slug)
      if (data === undefined || entry.window.isDestroyed()) continue
      const [x = 0, y = 0] = entry.window.getPosition()
      const place = this.placeOf({ ...data, position: { x, y } }, entry.row)
      if (place.x !== x || place.y !== y) this.moveTo(entry, place)
      if (data.minimised && entry.shown && !this.bars.chipDragging(slug)) this.present(slug, entry)
    }
  }

  /**
   * Show on All Desktops in the more menu of the header, and a click on its all-desktops mark (`window_manager.header`):
   * the layer `top` or `normal`. A layer change does not move the window, so a locked window stays in place. The change
   * is an operator choice. The header has no lock control: the panel sets the lock.
   */
  private toggleLayer(slug: string): void {
    const entry = this.windows.get(slug)
    const data = this.data.get(slug)
    if (entry === undefined || data === undefined || entry.window.isDestroyed()) return
    data.layer = data.layer === 'top' ? 'normal' : 'top'
    this.setLayer(entry.window, data.layer)
    this.choose(slug, { layer: data.layer })
    entry.bar.setState({ layer: data.layer, title: this.titleOf(slug) })
  }

  /**
   * Reset Position in the more menu of the header (`window_manager.header`), as Reset position in the panel: the stored
   * place of the window and of the chip goes, and the window moves to the default position at once. A drop of a drag
   * that waits for the Host goes with it. The Host gets `reset`, and it deletes the place and its operator choice.
   */
  private resetChosen(slug: string): void {
    const entry = this.windows.get(slug)
    const data = this.data.get(slug)
    if (entry === undefined || data === undefined || entry.window.isDestroyed()) return
    data.position = undefined
    data.chipPosition = undefined
    const { position: _position, chipPosition: _chip, ...rest } = this.pending.get(slug) ?? {}
    this.pending.set(slug, { ...rest, reset: true })
    const place = this.placeOf(data, entry.row)
    const [x = 0, y = 0] = entry.window.getPosition()
    if (place.x !== x || place.y !== y) this.moveTo(entry, place)
    if (data.minimised) this.present(slug, entry)
    this.flush(slug)
  }

  /**
   * Close in the more menu of the header, and a double click of its window button (`window_manager.header`): the window
   * hides at once, and the Host gets `shown` false
   * as an operator choice. This is the Hide of the panel (`main_widget.window_state`), so the window stays hidden through
   * a Host start and a Turn off and Turn on, until Show in the panel.
   */
  private closeChosen(slug: string): void {
    const entry = this.windows.get(slug)
    if (entry === undefined || entry.window.isDestroyed()) return
    this.show(slug, entry, false)
    this.choose(slug, { shown: false })
  }

  /**
   * The shortcut Minimise all (`window_manager.shortcuts.minimise`): Minimise of the header for each shown window that
   * is not minimised. A hidden window stays hidden and does not get the minimised state. Each window gets the minimised
   * state as an operator choice through {@link minimiseChosen}, the path of the window button and of Minimise in the
   * more menu of the header.
   */
  minimiseAll(): void {
    for (const [slug, entry] of this.windows) {
      if (!entry.shown || entry.window.isDestroyed() || this.data.get(slug)?.minimised === true) continue
      this.minimiseChosen(slug, true)
    }
  }

  /**
   * The shortcut Bring all to front (`window_manager.shortcuts.front`): each shown window that is not minimised comes in
   * front of the windows of the other apps. The app in front keeps the focus, and each window stays on its desktop. A
   * window whose page did not load yet is not visible, and it shows when its load ends, as before. It writes no window
   * data.
   */
  bringAllToFront(): void {
    for (const [slug, entry] of this.windows) {
      const { window } = entry
      if (!entry.shown || window.isDestroyed() || !window.isVisible() || this.data.get(slug)?.minimised === true) continue
      // showInactive orders a visible window to the front of its level with no activation of the app.
      window.showInactive()
    }
  }

  /**
   * Minimise in the more menu of the header, a click of its window button, a double click on its drag area, the shortcut
   * Minimise all, and a click on the chip (`window_manager.header`, `window_manager.shortcuts.minimise`,
   * `window_manager.pill`). Minimise hides the window and shows its chip. A click on the chip closes the chip and shows
   * the window again: its size and place did not change while it was a chip. The Host gets `minimised` as an operator
   * choice, so the chip stays through a Host start, a Turn off and Turn on, and an agent reinstall.
   * @param minimised - true for Minimise, false for a click on the chip.
   */
  private minimiseChosen(slug: string, minimised: boolean): void {
    const entry = this.windows.get(slug)
    const data = this.data.get(slug)
    if (entry === undefined || data === undefined || entry.window.isDestroyed() || data.minimised === minimised) return
    data.minimised = minimised
    this.present(slug, entry)
    this.choose(slug, { minimised })
  }

  /**
   * A drag on the drag area of the header. At its end, the position that the window has is an operator choice: macOS can
   * put the window at another place than the one asked (stored_position_not_window_position). A drag that did not move the
   * window stores nothing (handle_click_stores_position). The header starts a drag only on a window that is not locked
   * (`movable`). A lock that comes during the drag, from an agent or the panel, does not stop it, so the drop of the
   * operator is stored (agent_write_drops_operator_drag).
   */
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

  /** The end of a drag on the chip (`window_manager.pill`): the place of the chip is an operator choice. */
  private chipDragged(slug: string, point: ScreenPoint): void {
    const data = this.data.get(slug)
    if (data === undefined) return
    if (data.chipPosition?.x === point.x && data.chipPosition.y === point.y) return
    data.chipPosition = point
    this.choose(slug, { chipPosition: point })
  }

  /**
   * The end of a move by the operator with a drag area of the page: its position is an operator choice. The mark of the
   * move ends here, so one `will-move` gives one choice. A later move with no `will-move`, such as a `window.moveTo` of
   * the page, is not an operator choice (page_move_becomes_operator_choice). On macOS, `moved` comes for each step of
   * one drag, so the mark can not end at the first `moved`.
   */
  private nativeMoved(slug: string, entry: WidgetWindow): void {
    const data = this.data.get(slug)
    if (!entry.nativeMove || data === undefined || entry.window.isDestroyed()) return
    entry.nativeMove = false
    const [x = 0, y = 0] = entry.window.getPosition()
    if (data.position?.x === x && data.position.y === y) return
    data.position = { x, y }
    this.choose(slug, { position: data.position })
  }

  /** The end of a resize by the operator at the window edges (`window_manager.move`): the size is an operator choice. */
  private resized(slug: string, entry: WidgetWindow): void {
    const data = this.data.get(slug)
    if (data === undefined || !data.resizable || entry.window.isDestroyed()) return
    const [windowWidth, windowHeight] = entry.window.getSize()
    if (windowWidth === undefined || windowHeight === undefined) return
    // The size in the window data is the size of the page, under the header (`window_manager.header`).
    const { width, height } = pageSize({ width: windowWidth, height: windowHeight })
    if (width === data.width && height === data.height) return
    data.width = width
    data.height = height
    this.choose(slug, { size: { width, height } })
  }
}

/**
 * The window data that a window shows: the data of the Host, with each choice that waits over it. A Reset Position that
 * waits hides the stored place of the Host, unless a later drag gave a new place.
 * @param host - the window data of the last frame.
 * @param pending - the choices that the Host does not have yet.
 */
function shownData(host: WidgetWindowData, pending: WindowChoice | undefined): WidgetWindowData {
  const shown = withPending(host, pending)
  if (pending?.reset !== true) return shown
  return { ...shown, position: pending.position, chipPosition: pending.chipPosition }
}

/**
 * The choices that still wait after one send ended, with Reset Position (`window_manager.header`). A sent reset goes,
 * and a reset that came during a send of other choices stays.
 * @param pending - the choices that wait now.
 * @param sent - the choices of the send.
 */
function settleWindowChoice(pending: WindowChoice | undefined, sent: WindowChoice): WindowChoice | undefined {
  if (pending === undefined) return undefined
  if (sent.reset === true) {
    const { reset: _reset, ...rest } = pending
    return Object.keys(rest).length === 0 ? undefined : rest
  }
  const rest = settleChoice(pending, sent)
  return pending.reset === true ? { ...rest, reset: true } : rest
}
