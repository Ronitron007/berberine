/**
 * deepWidgets window bar: the pill at the top-right corner of each widget window (`window_manager.bar`,
 * `window_manager.pill`, and `window_manager.move` in `docs/specs/window-manager.md`). The pill is a WebContentsView over
 * the page, with its own renderer, its own preload, and its own IPC channel to Electron main. The page of an agent can
 * not hide, change, or click it. At rest the window shows only its page. Electron main shows the pill while the mouse is
 * over the window. It reads the mouse with `screen.getCursorScreenPoint()`, never from a page. The pill has a grip and a
 * more button. A drag on the grip moves the window from Electron main: the pill sends only the start and the end of the
 * drag, and Electron main follows the mouse while the drag lasts. The more button opens a menu under the pill, inside
 * the window: Keep on top, Lock position, and Close. The view grows to hold the menu, and shrinks to the pill when the
 * menu closes. A window too small for that menu gets the same items as a native menu, which macOS draws outside the
 * window (small_window_menu_clips_close).
 * @module deepwidgets-window-bar
 */
import { fileURLToPath } from 'node:url'
import { ipcMain, Menu, screen, WebContentsView, type BrowserWindow, type IpcMainEvent } from 'electron'
import { parseBarCommand, WIDGET_BAR_IPC, type WidgetBarMessage, type WidgetBarState } from './deepwidgets-window-bar-protocol.ts'
import type { ScreenPoint, ScreenRect } from './deepwidgets-window-place.ts'

/** The height of the pill in points (`window_manager.provisional`). */
export const WIDGET_BAR_HEIGHT = 24
/** The width of the pill in points: the grip and the more button. */
export const WIDGET_PILL_WIDTH = 52
/** The space between the pill and the top edge and the right edge of the window, in points. */
export const WIDGET_PILL_INSET = 6
/** The space between the pill and the menu under it, in points. */
export const WIDGET_MENU_GAP = 4
/** The width of the more menu in points. A window that is narrower than the menu clips it at its left edge. */
export const WIDGET_MENU_WIDTH = 168
const MENU_PADDING = 4
const MENU_ITEM_HEIGHT = 26
/** A separator line of 1 point with 4 points above and below it. */
const MENU_SEPARATOR_HEIGHT = 9
/** The height of the more menu in points: three items, one separator, the padding, and the border. */
export const WIDGET_MENU_HEIGHT = 2 * MENU_PADDING + 3 * MENU_ITEM_HEIGHT + MENU_SEPARATOR_HEIGHT + 2
/** The hover check reads the mouse 10 times each second while a widget window shows (`window_manager.provisional`). */
export const HOVER_POLL_MS = 100
/** A drag follows the mouse about 60 times each second. */
export const DRAG_POLL_MS = 16

/** The bar preload, next to the main bundle. */
const BAR_PRELOAD = fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))

const GRIP = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">'
  + [6, 10].flatMap(x => [4, 8, 12].map(y => `<circle cx="${String(x)}" cy="${String(y)}" r="1.25"/>`)).join('') + '</svg>'
const MORE = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">'
  + [3, 8, 13].map(x => `<circle cx="${String(x)}" cy="8" r="1.4"/>`).join('') + '</svg>'
const CHECK = '<svg class="check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'

/**
 * The page of the bar: static markup with no script. Its CSP allows no script, so only the isolated world of the bar
 * preload acts on it. The preload sets `data-layer`, `data-locked`, and `data-menu` on the bar, and the sheet shows the
 * check marks and the menu. The pill and the menu sit at the top-right corner of the view, and the view keeps its
 * top-right corner when it grows for the menu, so the pill does not move. The colors are the popover surface and the
 * hairline border of the widget page (`--popover` and `--border` of `deepwidgets/shell/page.css`). The widget page sets
 * no dark theme (`data-ds-dark-theme`), so the pill uses the light values also when macOS is dark, as the page does.
 */
const BAR_PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
:root{--pop:rgb(255,255,255);--fg:rgb(15,17,21);--muted:rgb(129,133,140);--line:rgba(0,0,0,.1);--hover:rgba(38,49,72,.06)}
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;user-select:none;-webkit-user-select:none;color:var(--fg);font:13px/18px -apple-system,BlinkMacSystemFont,system-ui,sans-serif}
[data-bar=pill]{position:fixed;top:0;right:0;box-sizing:border-box;width:${String(WIDGET_PILL_WIDTH)}px;height:${String(WIDGET_BAR_HEIGHT)}px;display:flex;align-items:center;justify-content:space-between;padding:0 2px;background:var(--pop);border:1px solid var(--line);border-radius:999px;fill:currentColor}
[data-bar=grip],[data-bar=more]{all:unset;width:22px;height:20px;border-radius:999px;display:flex;align-items:center;justify-content:center;color:var(--muted)}
[data-bar=grip]{cursor:grab}
[data-bar=grip]:active{cursor:grabbing}
[data-locked=true] [data-bar=grip]{cursor:default;opacity:.35}
[data-bar=grip]:hover,[data-bar=more]:hover,[data-menu=true] [data-bar=more]{background:var(--hover);color:var(--fg)}
[data-bar=menu]{display:none;position:fixed;top:${String(WIDGET_BAR_HEIGHT + WIDGET_MENU_GAP)}px;right:0;box-sizing:border-box;width:${String(WIDGET_MENU_WIDTH)}px;height:${String(WIDGET_MENU_HEIGHT)}px;padding:${String(MENU_PADDING)}px;background:var(--pop);border:1px solid var(--line);border-radius:8px}
[data-menu=true] [data-bar=menu]{display:block}
[role^=menuitem]{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:6px;width:100%;height:${String(MENU_ITEM_HEIGHT)}px;padding:0 8px 0 6px;border-radius:5px;cursor:default;white-space:nowrap}
[role^=menuitem]:hover{background:var(--hover)}
.check{flex:none;width:14px;height:14px;visibility:hidden}
[aria-checked=true] .check{visibility:visible}
hr{border:0;border-top:1px solid var(--line);margin:${String((MENU_SEPARATOR_HEIGHT - 1) / 2)}px 2px}
</style></head><body><div data-deepwidgets-bar data-layer="top" data-locked="false" data-menu="false">
<div data-bar="pill">
<div data-bar="grip" title="Drag to move">${GRIP}</div>
<button type="button" data-bar="more" title="More" aria-label="More" aria-haspopup="menu" aria-expanded="false">${MORE}</button>
</div>
<div data-bar="menu" role="menu">
<button type="button" role="menuitemcheckbox" data-bar="layer" aria-checked="true">${CHECK}<span>Keep on top</span></button>
<button type="button" role="menuitemcheckbox" data-bar="lock" aria-checked="false">${CHECK}<span>Lock position</span></button>
<hr>
<button type="button" role="menuitem" data-bar="close">${CHECK}<span>Close</span></button>
</div></div></body></html>`
/** The URL of the bar page. */
export const WIDGET_BAR_URL = `data:text/html;charset=utf-8,${encodeURIComponent(BAR_PAGE)}`

/**
 * The bounds of the bar view in the content of its window. At rest the view is the pill at the top-right corner. With
 * the menu open, the view grows to the left and down to hold the menu, and keeps its top-right corner.
 * @param content - the size of the content of the window.
 * @param menu - true while the more menu is open.
 */
export function barBounds(content: { readonly width: number; readonly height: number }, menu: boolean): ScreenRect {
  const right = content.width - WIDGET_PILL_INSET
  const x = Math.max(0, right - (menu ? WIDGET_MENU_WIDTH : WIDGET_PILL_WIDTH))
  const height = menu ? WIDGET_BAR_HEIGHT + WIDGET_MENU_GAP + WIDGET_MENU_HEIGHT : WIDGET_BAR_HEIGHT
  const room = content.height - WIDGET_PILL_INSET
  return { x, y: WIDGET_PILL_INSET, width: right - x, height: Math.max(WIDGET_BAR_HEIGHT, Math.min(height, room)) }
}

/**
 * True when the menu in the window fits in the content of the window, under the pill. Else the more button opens the
 * native menu, so each item stays whole and usable.
 * @param content - the size of the content of the window.
 */
export function menuFits(content: { readonly width: number; readonly height: number }): boolean {
  return content.width >= WIDGET_PILL_INSET + WIDGET_MENU_WIDTH
    && content.height >= WIDGET_PILL_INSET + WIDGET_BAR_HEIGHT + WIDGET_MENU_GAP + WIDGET_MENU_HEIGHT
}

/** What the bar asks of the owner of the window data. */
export interface WidgetBarOwner {
  /** The operator chose Keep on top or Lock position in the more menu of `slug`. */
  toggle(slug: string, control: 'layer' | 'lock'): void
  /** The operator chose Close in the more menu of `slug`: the window hides, as with the Hide of the panel. */
  close(slug: string): void
  /** False while the window of `slug` is locked: a drag on its grip does not move it. */
  movable(slug: string): boolean
  /**
   * A drag of the operator puts the window of `slug` at `point`. `done` is true at the end of the drag. `start` is the
   * position of the window when the drag started, so the owner can tell a drag with no move (`window_manager.move`).
   */
  drag(slug: string, point: ScreenPoint, done: boolean, start: ScreenPoint): void
}

/** The bar of one widget window. */
export interface WidgetBar {
  /** The view over the page. */
  readonly view: WebContentsView
  /** Show the layer and the lock of the window in the menu. */
  setState(state: WidgetBarState): void
}

/** One drag on a grip. */
interface BarDrag {
  /** The mouse point minus the window position at the start. */
  readonly grab: ScreenPoint
  /** The window position at the start. */
  readonly start: ScreenPoint
  readonly timer: ReturnType<typeof setInterval>
}

/** One bar and its window. */
interface BarEntry {
  readonly slug: string
  readonly window: BrowserWindow
  readonly view: WebContentsView
  state: WidgetBarState
  /** True while the more menu in the window is open. */
  menu: boolean
  /** The native menu of a small window while it is open. The smoke check `DSH_SMOKE_WM` reads its items. */
  popup: Menu | undefined
  drag: BarDrag | undefined
}

/**
 * True when the point is in the rectangle.
 * @param rect - the bounds of a window.
 * @param point - a screen point.
 */
function contains(rect: ScreenRect, point: ScreenPoint): boolean {
  return point.x >= rect.x && point.x < rect.x + rect.width && point.y >= rect.y && point.y < rect.y + rect.height
}

/** The bars of all widget windows, the hover check, the menus, and the drags. */
export class WidgetWindowBars {
  /**
   * Where the mouse is, in screen points. The smoke check `DSH_SMOKE_WM` replaces this function (the hover hook) to put
   * the mouse point in a window without a move of the real mouse.
   */
  cursorPoint: () => ScreenPoint = () => screen.getCursorScreenPoint()
  /** The bars by the id of their webContents: the only senders that the IPC channel accepts. */
  private readonly bars = new Map<number, BarEntry>()
  private hover: ReturnType<typeof setInterval> | undefined
  private listening = false

  /**
   * @param owner - the owner of the window data.
   * @param preload - the bar preload.
   */
  constructor(private readonly owner: WidgetBarOwner, private readonly preload: string = BAR_PRELOAD) {}

  /**
   * Add the bar to one widget window. The bar starts hidden, and it ends with its window.
   * @param slug - the slug of the window.
   * @param window - the widget window.
   * @param state - the layer and the lock of the window.
   */
  attach(slug: string, window: BrowserWindow, state: WidgetBarState): WidgetBar {
    this.listen()
    const view = new WebContentsView({ webPreferences: {
      preload: this.preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true,
    } })
    const contents = view.webContents
    const entry: BarEntry = { slug, window, view, state, menu: false, popup: undefined, drag: undefined }
    this.bars.set(contents.id, entry)
    view.setBackgroundColor('#00000000')
    view.setVisible(false)
    window.contentView.addChildView(view)
    this.fit(entry)
    window.on('resize', () => {
      // A window that becomes too small for the open menu closes it. The next click opens the native menu.
      if (entry.menu && !window.isDestroyed() && !menuFits(window.getContentBounds())) this.setMenu(entry, false)
      else this.fit(entry)
    })
    window.once('closed', () => {
      this.endDrag(entry, false)
      this.bars.delete(contents.id)
      if (!contents.isDestroyed()) contents.close({ waitForBeforeUnload: false })
    })
    // A press on the page is a press outside the menu: the menu closes, and the press still reaches the page.
    window.webContents.on('input-event', (_event, input) => {
      if (input.type === 'mouseDown') this.setMenu(entry, false)
    })
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('did-finish-load', () => { this.send(entry) })
    contents.on('render-process-gone', (_event, details) => {
      this.endDrag(entry, true)
      this.setMenu(entry, false)
      console.warn(`deepwidgets-window-bar: the renderer of the bar of ${slug} ended (${details.reason}); the bar loads again`)
      if (!window.isDestroyed()) void contents.loadURL(WIDGET_BAR_URL).catch(() => undefined)
    })
    void contents.loadURL(WIDGET_BAR_URL).catch((error: unknown) => {
      console.warn(`deepwidgets-window-bar: the bar of ${slug} did not load`, error)
    })
    return {
      view,
      setState: (next) => {
        entry.state = next
        this.send(entry)
      },
    }
  }

  /** Start the hover check. A widget window calls this when it shows. The check stops when no widget window shows. */
  watch(): void {
    this.hover ??= setInterval(() => { this.tick() }, HOVER_POLL_MS)
  }

  /**
   * True while a drag on the grip of the window of `slug` lasts.
   * @param slug - the slug of the window.
   */
  dragging(slug: string): boolean {
    for (const entry of this.bars.values()) if (entry.slug === slug && entry.drag !== undefined) return true
    return false
  }

  /** Stop the hover check and each drag, on app quit. */
  stop(): void {
    clearInterval(this.hover)
    this.hover = undefined
    for (const entry of this.bars.values()) this.endDrag(entry, false)
  }

  private listen(): void {
    if (this.listening) return
    this.listening = true
    ipcMain.on(WIDGET_BAR_IPC.command, this.receive)
  }

  /** Accept a message only from the main frame of a bar view. A widget page has no preload, so it can not send. */
  private readonly receive = (event: IpcMainEvent, value: unknown): void => {
    const entry = this.bars.get(event.sender.id)
    if (entry === undefined || event.senderFrame !== event.sender.mainFrame) {
      console.warn('deepwidgets-window-bar: dropped a bar message from a sender that is not a bar')
      return
    }
    const command = parseBarCommand(value)
    if (command === undefined) {
      console.warn(`deepwidgets-window-bar: dropped an unknown bar message of ${entry.slug}`)
      return
    }
    if (command === 'more') {
      if (entry.menu || entry.window.isDestroyed() || menuFits(entry.window.getContentBounds())) this.setMenu(entry, !entry.menu)
      else this.popupMenu(entry)
      return
    }
    if (command === 'drag-end') {
      this.endDrag(entry, true)
      return
    }
    // Each other command closes the menu: a choice, a dismiss, or a drag on the grip.
    this.setMenu(entry, false)
    if (command === 'layer' || command === 'lock') this.owner.toggle(entry.slug, command)
    else if (command === 'close') this.owner.close(entry.slug)
    else if (command === 'drag-start') this.startDrag(entry)
  }

  /**
   * Open the items of the more menu as a native menu under the pill, for a window too small for the menu in the window.
   * macOS draws a native menu outside the window, and it closes the menu on a choice, a click outside, and Escape. The
   * check marks come from the state of the window when the menu opens.
   */
  private popupMenu(entry: BarEntry): void {
    const { slug, window, state } = entry
    const menu = Menu.buildFromTemplate([
      { label: 'Keep on top', type: 'checkbox', checked: state.layer === 'top', click: () => { this.owner.toggle(slug, 'layer') } },
      { label: 'Lock position', type: 'checkbox', checked: state.locked, click: () => { this.owner.toggle(slug, 'lock') } },
      { type: 'separator' },
      { label: 'Close', click: () => { this.owner.close(slug) } },
    ])
    const pill = barBounds(window.getContentBounds(), false)
    entry.popup = menu
    menu.popup({
      window,
      x: pill.x,
      y: pill.y + pill.height + WIDGET_MENU_GAP,
      callback: () => { if (entry.popup === menu) entry.popup = undefined },
    })
  }

  /** Put the view at the pill, or at the pill and the menu, in the content of its window. */
  private fit(entry: BarEntry): void {
    if (entry.window.isDestroyed()) return
    entry.view.setBounds(barBounds(entry.window.getContentBounds(), entry.menu))
  }

  /** Open or close the more menu of one bar. The view grows before the menu shows, and shrinks when it closes. */
  private setMenu(entry: BarEntry, open: boolean): void {
    if (entry.menu === open) return
    entry.menu = open
    this.fit(entry)
    this.send(entry)
  }

  private send(entry: BarEntry): void {
    const contents = entry.view.webContents
    const message: WidgetBarMessage = { ...entry.state, menu: entry.menu }
    if (!contents.isDestroyed()) contents.send(WIDGET_BAR_IPC.state, message)
  }

  /**
   * Show the bar of each shown window that has the mouse over it, and of each window in a drag. The menu of a window
   * closes when the mouse leaves the window.
   */
  private tick(): void {
    const point = this.cursorPoint()
    let shown = false
    for (const entry of this.bars.values()) {
      const { window, view } = entry
      if (window.isDestroyed()) continue
      const visible = window.isVisible()
      shown ||= visible
      const over = entry.drag !== undefined || (visible && contains(window.getBounds(), point))
      if (!over) this.setMenu(entry, false)
      if (view.getVisible() !== over) view.setVisible(over)
    }
    if (!shown) {
      clearInterval(this.hover)
      this.hover = undefined
    }
  }

  /** Start a drag on the grip, unless the window is locked. */
  private startDrag(entry: BarEntry): void {
    if (entry.drag !== undefined || entry.window.isDestroyed() || !this.owner.movable(entry.slug)) return
    const cursor = this.cursorPoint()
    const [x = 0, y = 0] = entry.window.getPosition()
    const timer = setInterval(() => { this.follow(entry, false) }, DRAG_POLL_MS)
    entry.drag = { grab: { x: cursor.x - x, y: cursor.y - y }, start: { x, y }, timer }
  }

  /** Move the window to the mouse point minus the grab offset. */
  private follow(entry: BarEntry, done: boolean): void {
    const drag = entry.drag
    if (drag === undefined || entry.window.isDestroyed()) return
    const cursor = this.cursorPoint()
    this.owner.drag(entry.slug, { x: Math.round(cursor.x - drag.grab.x), y: Math.round(cursor.y - drag.grab.y) }, done, drag.start)
  }

  /**
   * End the drag of one bar.
   * @param move - true: one last move to the mouse point, as at a release of the mouse button.
   */
  private endDrag(entry: BarEntry, move: boolean): void {
    const drag = entry.drag
    if (drag === undefined) return
    clearInterval(drag.timer)
    if (move) this.follow(entry, true)
    entry.drag = undefined
  }
}
