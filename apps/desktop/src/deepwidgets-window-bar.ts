/**
 * deepWidgets window bar: the pill at the top-right corner of each widget window (`window_manager.bar`,
 * `window_manager.pill`, and `window_manager.move` in `docs/specs/window-manager.md`). The pill is a WebContentsView over
 * the page, with its own renderer, its own preload, and its own IPC channel to Electron main. The page of an agent can
 * not hide, change, or click it. At rest the window shows only its page. Electron main shows the pill while the mouse is
 * over the window. It reads the mouse with `screen.getCursorScreenPoint()`, never from a page. The pill has a grip and a
 * more button. A drag on the grip moves the window from Electron main: the pill sends only the start and the end of the
 * drag, and Electron main follows the mouse while the drag lasts. The more button opens a menu under the pill, inside
 * the window: Keep on top, Lock position, Minimise, and Close. The view grows to hold the menu, and shrinks to the pill
 * when the menu closes. A window too small for that menu gets the same items as a native menu, which macOS draws
 * outside the window (small_window_menu_clips_close).
 *
 * A minimised window hides, and its chip shows in its place: a small pill window with the title and one live value
 * (`window_manager.pill`). The chip is a separate window, because a hidden window hides its views. Its static page has
 * the bar preload and the bar channel, and no page of an agent can reach it. A press on the chip and its release frame
 * one press: Electron main moves the chip with the mouse while the press lasts, as a drag on the grip moves the window.
 * A press with no move is a click, and the window opens again.
 * @module deepwidgets-window-bar
 */
import { fileURLToPath } from 'node:url'
import { BrowserWindow, ipcMain, Menu, screen, WebContentsView, type IpcMainEvent } from 'electron'
import {
  parseBarCommand, parseChipCommand, WIDGET_BAR_IPC, type WidgetBarMessage, type WidgetBarState, type WidgetChipCommand,
  type WidgetChipMessage, type WidgetLayer,
} from './deepwidgets-window-bar-protocol.ts'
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
/** The height of the more menu in points: four items, one separator, the padding, and the border. */
export const WIDGET_MENU_HEIGHT = 2 * MENU_PADDING + 4 * MENU_ITEM_HEIGHT + MENU_SEPARATOR_HEIGHT + 2
/** The hover check reads the mouse 10 times each second while a widget window shows (`window_manager.provisional`). */
export const HOVER_POLL_MS = 100
/** A drag follows the mouse about 60 times each second. */
export const DRAG_POLL_MS = 16
/** The height of a chip in points. */
export const WIDGET_CHIP_HEIGHT = 28
/** The smallest width of a chip in points. */
export const WIDGET_CHIP_MIN_WIDTH = 64
/** The largest width of a chip in points. A longer text ends with an ellipsis. */
export const WIDGET_CHIP_MAX_WIDTH = 240
/** A press on the chip that moves the mouse by at most this many points in each direction is a click. */
export const CHIP_CLICK_SLOP = 3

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
<button type="button" role="menuitem" data-bar="minimise">${CHECK}<span>Minimise</span></button>
<button type="button" role="menuitem" data-bar="close">${CHECK}<span>Close</span></button>
</div></div></body></html>`
/** The URL of the bar page. */
export const WIDGET_BAR_URL = `data:text/html;charset=utf-8,${encodeURIComponent(BAR_PAGE)}`

/**
 * The page of a chip: static markup with no script, as the bar page. The bar preload puts the title and the value in it.
 * `enablePreferredSizeMode` reports the intrinsic width of the chip to Electron main (`preferred-size-changed`), and
 * Electron main sets the window bounds from {@link WIDGET_CHIP_MIN_WIDTH} to {@link WIDGET_CHIP_MAX_WIDTH}. Only a text
 * wider than {@link WIDGET_CHIP_MAX_WIDTH} cuts with an ellipsis. The colors are those of the pill.
 */
const CHIP_PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
:root{--pop:rgb(255,255,255);--fg:rgb(15,17,21);--muted:rgb(102,106,114);--line:rgba(0,0,0,.12)}
html,body{margin:0;width:max-content;height:${String(WIDGET_CHIP_HEIGHT)}px;overflow:hidden;background:transparent;user-select:none;-webkit-user-select:none;color:var(--fg);font:12px/16px -apple-system,BlinkMacSystemFont,system-ui,sans-serif}
[data-bar=chip]{box-sizing:border-box;width:max-content;min-width:${String(WIDGET_CHIP_MIN_WIDTH)}px;max-width:${String(WIDGET_CHIP_MAX_WIDTH)}px;height:${String(WIDGET_CHIP_HEIGHT)}px;display:flex;align-items:center;justify-content:center;gap:8px;padding:0 12px;background:var(--pop);border:1px solid var(--line);border-radius:999px;cursor:pointer;white-space:nowrap;overflow:hidden}
[data-bar=chip-title],[data-bar=chip-value]{min-width:0;overflow:hidden;text-overflow:ellipsis}
[data-bar=chip-title]{color:var(--muted)}
[data-bar=chip-value]{flex:none;max-width:60%;font-weight:600;font-variant-numeric:tabular-nums}
[data-bar=chip-value]:empty{display:none}
</style></head><body><div data-deepwidgets-chip data-bar="chip" role="button" title="Click to open. Drag to move."><span data-bar="chip-title"></span><span data-bar="chip-value"></span></div></body></html>`
/** The URL of the chip page. */
export const WIDGET_CHIP_URL = `data:text/html;charset=utf-8,${encodeURIComponent(CHIP_PAGE)}`

/**
 * Clamp a measured chip width to the allowed range.
 * @param width - the preferred width that Chromium measured for the chip page, in points.
 * @returns a whole number of points from {@link WIDGET_CHIP_MIN_WIDTH} to {@link WIDGET_CHIP_MAX_WIDTH}.
 */
export function chipWidth(width: number): number {
  if (!Number.isFinite(width)) return WIDGET_CHIP_MIN_WIDTH
  return Math.min(WIDGET_CHIP_MAX_WIDTH, Math.max(WIDGET_CHIP_MIN_WIDTH, Math.ceil(width)))
}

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
  /** The operator chose Minimise in the more menu of `slug`: the window becomes a chip. */
  minimise(slug: string): void
  /** The operator clicked the chip of `slug`: the window opens again at its last size and place. */
  restore(slug: string): void
  /** False while the window of `slug` is locked: a drag on its grip does not move it. */
  movable(slug: string): boolean
  /**
   * A drag of the operator puts the window of `slug` at `point`. `done` is true at the end of the drag. `start` is the
   * position of the window when the drag started, so the owner can tell a drag with no move (`window_manager.move`).
   */
  drag(slug: string, point: ScreenPoint, done: boolean, start: ScreenPoint): void
  /** A drag on the chip of `slug` ended at `point` (`window_manager.pill`). */
  dragChip(slug: string, point: ScreenPoint): void
}

/** The bar of one widget window. */
export interface WidgetBar {
  /** The view over the page. */
  readonly view: WebContentsView
  /** Show the layer and the lock of the window in the menu. */
  setState(state: WidgetBarState): void
  /**
   * Show the chip of the window with this text, layer, and place, or close it with undefined. A chip that shows moves
   * only when `position` changes outside a drag.
   */
  setChip(chip: WidgetChipState | undefined): void
}

/** The text, the layer, and the place of a chip. */
export interface WidgetChipState extends WidgetChipMessage {
  readonly layer: WidgetLayer
  readonly position: ScreenPoint
}

/** One press on a chip. */
interface ChipPress {
  /** The mouse point minus the chip position at the press. */
  readonly grab: ScreenPoint
  /** The chip position at the press. */
  readonly start: ScreenPoint
  readonly timer: ReturnType<typeof setInterval>
}

/** The chip of a minimised window. */
interface ChipEntry {
  readonly window: BrowserWindow
  state: WidgetChipState
  press: ChipPress | undefined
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
  /** The chip while the window is minimised. */
  chip: ChipEntry | undefined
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
  /** The bars by the id of their webContents: with {@link chips}, the only senders that the IPC channel accepts. */
  private readonly bars = new Map<number, BarEntry>()
  /** The entries of the chips by the id of the webContents of the chip. A chip sends only its press and release. */
  private readonly chips = new Map<number, BarEntry>()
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
    const entry: BarEntry = { slug, window, view, state, menu: false, popup: undefined, drag: undefined, chip: undefined }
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
      this.closeChip(entry)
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
      setChip: (next) => { this.setChip(entry, next) },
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

  /**
   * True while a press on the chip of `slug` lasts.
   * @param slug - the slug of the window.
   * @returns true while the chip is pressed.
   */
  chipDragging(slug: string): boolean {
    for (const entry of this.bars.values()) if (entry.slug === slug && entry.chip?.press !== undefined) return true
    return false
  }

  /** Stop the hover check and each drag, and close each chip, on app quit. */
  stop(): void {
    clearInterval(this.hover)
    this.hover = undefined
    for (const entry of this.bars.values()) {
      this.endDrag(entry, false)
      this.closeChip(entry)
    }
  }

  private listen(): void {
    if (this.listening) return
    this.listening = true
    ipcMain.on(WIDGET_BAR_IPC.command, this.receive)
  }

  /**
   * Accept a message only from the main frame of a bar view or of a chip. A widget page has no preload, so it can not
   * send. A chip sends only its press and release, and a bar view never sends them.
   */
  private readonly receive = (event: IpcMainEvent, value: unknown): void => {
    const chipEntry = this.chips.get(event.sender.id)
    const entry = this.bars.get(event.sender.id) ?? chipEntry
    if (entry === undefined || event.senderFrame !== event.sender.mainFrame) {
      console.warn('deepwidgets-window-bar: dropped a bar message from a sender that is not a bar')
      return
    }
    if (chipEntry !== undefined) {
      const press = parseChipCommand(value)
      if (press === undefined) console.warn(`deepwidgets-window-bar: dropped an unknown chip message of ${entry.slug}`)
      else this.chipPress(entry, press)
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
    else if (command === 'minimise') this.owner.minimise(entry.slug)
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
      { label: 'Minimise', click: () => { this.owner.minimise(slug) } },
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
  /** Show, change, or close the chip of one window. */
  private setChip(entry: BarEntry, next: WidgetChipState | undefined): void {
    if (next === undefined || entry.window.isDestroyed()) {
      this.closeChip(entry)
      return
    }
    const chip = entry.chip
    if (chip === undefined || chip.window.isDestroyed()) {
      this.openChip(entry, next)
      return
    }
    const prev = chip.state
    chip.state = next
    if (prev.layer !== next.layer) setChipLayer(chip.window, next.layer)
    if (chip.press === undefined && (prev.position.x !== next.position.x || prev.position.y !== next.position.y)) {
      chip.window.setPosition(next.position.x, next.position.y)
    }
    if (prev.title === next.title && prev.value === next.value) return
    sendChip(chip)
  }

  /**
   * Open the chip of one window at `state.position`. It shows with no focus when its page loads. A first click
   * on it takes effect at once, also when another app is in front.
   */
  private openChip(entry: BarEntry, state: WidgetChipState): void {
    const window = new BrowserWindow({
      x: state.position.x,
      y: state.position.y,
      width: WIDGET_CHIP_MIN_WIDTH,
      height: WIDGET_CHIP_HEIGHT,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      acceptFirstMouse: true,
      alwaysOnTop: state.layer === 'top',
      show: false,
      title: `deepWidgets ${entry.slug} chip`,
      webPreferences: {
        preload: this.preload,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        enablePreferredSizeMode: true,
      },
    })
    const chip: ChipEntry = { window, state, press: undefined }
    entry.chip = chip
    const contents = window.webContents
    this.chips.set(contents.id, entry)
    setChipLayer(window, state.layer)
    window.once('closed', () => {
      clearInterval(chip.press?.timer)
      this.chips.delete(contents.id)
      if (entry.chip === chip) entry.chip = undefined
    })
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('preferred-size-changed', (_event, size) => {
      if (window.isDestroyed() || entry.chip !== chip) return
      const [cx = 0, cy = 0] = window.getPosition()
      window.setBounds({ x: cx, y: cy, width: chipWidth(size.width), height: WIDGET_CHIP_HEIGHT })
    })
    contents.on('did-finish-load', () => { sendChip(chip) })
    void contents.loadURL(WIDGET_CHIP_URL).then(() => {
      if (!window.isDestroyed() && entry.chip === chip) window.showInactive()
    }, (error: unknown) => {
      console.warn(`deepwidgets-window-bar: the chip of ${entry.slug} did not load`, error)
    })
  }

  /** Close the chip of one window, and end its press. */
  private closeChip(entry: BarEntry): void {
    const chip = entry.chip
    if (chip === undefined) return
    entry.chip = undefined
    clearInterval(chip.press?.timer)
    chip.press = undefined
    if (!chip.window.isDestroyed()) chip.window.destroy()
  }

  /**
   * A press on the chip or its release. While the press lasts, the chip follows the mouse. At the release, a move of at
   * most {@link CHIP_CLICK_SLOP} points is a click: the chip goes back to its place, and the window opens again. Else
   * the chip stays at its new place. The window keeps its own place.
   */
  private chipPress(entry: BarEntry, command: WidgetChipCommand): void {
    const chip = entry.chip
    if (chip === undefined || chip.window.isDestroyed()) return
    if (command === 'chip-press') {
      if (chip.press !== undefined) return
      const cursor = this.cursorPoint()
      const [x = 0, y = 0] = chip.window.getPosition()
      const timer = setInterval(() => { this.followChip(chip) }, DRAG_POLL_MS)
      chip.press = { grab: { x: cursor.x - x, y: cursor.y - y }, start: { x, y }, timer }
      return
    }
    const press = chip.press
    if (press === undefined) return
    clearInterval(press.timer)
    const point = this.followChip(chip)
    chip.press = undefined
    if (Math.abs(point.x - press.start.x) > CHIP_CLICK_SLOP || Math.abs(point.y - press.start.y) > CHIP_CLICK_SLOP) {
      const [x = point.x, y = point.y] = chip.window.getPosition()
      if (x === press.start.x && y === press.start.y) return
      chip.state = { ...chip.state, position: { x, y } }
      this.owner.dragChip(entry.slug, { x, y })
      return
    }
    chip.window.setPosition(press.start.x, press.start.y)
    this.owner.restore(entry.slug)
  }

  /** Move the chip to the mouse point minus the grab offset, and give that point. */
  private followChip(chip: ChipEntry): ScreenPoint {
    const press = chip.press
    if (press === undefined) return { x: 0, y: 0 }
    const cursor = this.cursorPoint()
    const point = { x: Math.round(cursor.x - press.grab.x), y: Math.round(cursor.y - press.grab.y) }
    if (!chip.window.isDestroyed()) chip.window.setPosition(point.x, point.y)
    return point
  }
}

/** The layer of a chip, as the layer of its window (`window_manager.move`). */
function setChipLayer(window: BrowserWindow, layer: WidgetLayer): void {
  window.setAlwaysOnTop(layer === 'top')
  window.setVisibleOnAllWorkspaces(layer === 'top', { skipTransformProcessType: true })
}

/** Send the text of a chip to its page. */
function sendChip(chip: ChipEntry): void {
  const contents = chip.window.webContents
  const message: WidgetChipMessage = { title: chip.state.title, value: chip.state.value }
  if (!contents.isDestroyed()) contents.send(WIDGET_BAR_IPC.chip, message)
}
