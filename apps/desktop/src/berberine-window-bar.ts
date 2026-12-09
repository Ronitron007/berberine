/**
 * berberine window bar: the header on top of each widget window (`window_manager.bar`, `window_manager.header`, and
 * `window_manager.move` in `docs/specs/window-manager.md`). The header is a WebContentsView over the top strip of the
 * window, with its own renderer, its own preload, and its own IPC channel to Electron main. The page of an agent is a
 * separate view under it (`berberine-windows.ts`), so the page can not hide, change, or click the header, and the
 * header never covers the page. At rest the header shows the title of the widget, and a pin mark and an all-desktops
 * mark while the lock and the layer `top` are on. Electron main shows the window button and the more button while the
 * mouse is over the window. It reads the mouse with `screen.getCursorScreenPoint()`, never from a page. A drag on the
 * drag area of the header moves the window from Electron main: the header sends only the start and the end of the drag,
 * and Electron main follows the mouse while the drag lasts. A double click on the drag area minimises the window. The
 * window button minimises the window on a single click and closes it on a double click: Electron main holds the click
 * wait of {@link WINDOW_BUTTON_WAIT_MS} with the click rule {@link windowButtonStep}. The more button, a right click, and
 * a Control-click open the menu under the header, inside the window: Lock Position, Show on All Desktops, Reset
 * Position, Minimise, and Close. The view grows down to hold the menu, and shrinks to the header when the menu closes.
 * A window too small for that menu gets the same items as a native menu, which macOS draws outside the window
 * (small_window_menu_clips_close).
 *
 * A minimised window hides, and its chip shows in its place: a small pill window with the title and one live value
 * (`window_manager.pill`). The chip is a separate window, because a hidden window hides its views. Its static page has
 * the bar preload and the bar channel, and no page of an agent can reach it. A press on the chip and its release frame
 * one press: Electron main moves the chip with the mouse while the press lasts, as a drag on the header moves the
 * window. A press with no move is a click, and the window opens again.
 * @module berberine-window-bar
 */
import { fileURLToPath } from 'node:url'
import { BrowserWindow, ipcMain, Menu, screen, WebContentsView, type IpcMainEvent, type WebContents } from 'electron'
import {
  parseBarCommand, parseChipCommand, WIDGET_BAR_IPC, type WidgetBarMessage, type WidgetBarState, type WidgetChipCommand,
  type WidgetChipMessage, type WidgetLayer,
} from './berberine-window-bar-protocol.ts'
import type { ScreenPoint, ScreenRect } from './berberine-window-place.ts'

/** The height of the header in points (`window_manager.provisional`). The page starts under it. */
export const WIDGET_HEADER_HEIGHT = 28
/** The wait of a first click on the window button for a second click, in ms (`window_manager.provisional`). */
export const WINDOW_BUTTON_WAIT_MS = 300
/** The space between the header and the left edge and the right edge of the window, in points. */
const HEADER_PADDING = 4
/** The size of the window button and of the more button, in points. */
const CONTROL_SIZE = 20
/** The width of the pin mark and of the all-desktops mark, in points. */
const MARK_WIDTH = 16
/** The space between the title and the controls at its sides, in points. */
const TITLE_GAP = 4
/**
 * A press on the drag area moves the window only after the mouse moves more than this many points in one direction
 * from the press point. Thus a click, or a double click with a small jitter, does not move the window.
 */
export const HEADER_DRAG_SLOP = 3
/** The space between the header and the menu under it, in points. */
export const WIDGET_MENU_GAP = 2
/** The space between the menu and the right edge of the window, in points. */
export const WIDGET_MENU_INSET = 4
/** The width of the more menu in points. */
export const WIDGET_MENU_WIDTH = 184
const MENU_PADDING = 4
const MENU_ITEM_HEIGHT = 26
/** A separator line of 1 point with 4 points above and below it. */
const MENU_SEPARATOR_HEIGHT = 9
/** The height of the more menu in points: five items, two separators, the padding, and the border. */
export const WIDGET_MENU_HEIGHT = 2 * MENU_PADDING + 5 * MENU_ITEM_HEIGHT + 2 * MENU_SEPARATOR_HEIGHT + 2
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

/** The tooltip of the window button (`window_manager.header`). */
export const WINDOW_BUTTON_TOOLTIP = 'Click to minimise. Double-click to close.'
/** The tooltip of the all-desktops mark. */
const LAYER_MARK_TOOLTIP = 'Shows on all desktops. Click to show it only on this desktop.'
/** The tooltip of the pin mark. */
const LOCK_MARK_TOOLTIP = 'Locked. Click to unlock.'

/** The bar preload, next to the main bundle. The path comes at the first use, so a page test can load this module. */
const barPreload = (): string => fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))

/**
 * One Lucide shape as inline SVG (`window_manager.provisional`): `minus`, `ellipsis`, `pin`, `layers`, and `check`
 * of lucide 0.575.0, with the stroke of the current text colour.
 */
function lucide(body: string, size: number, className = ''): string {
  const name = className === '' ? '' : ` class="${className}"`
  return `<svg${name} viewBox="0 0 24 24" width="${String(size)}" height="${String(size)}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}
const MINUS = lucide('<path d="M5 12h14"/>', 14)
const ELLIPSIS = lucide('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>', 14)
const PIN = lucide('<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>', 12)
const LAYERS = lucide('<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/>', 12)
const CHECK = lucide('<path d="M20 6 9 17l-5-5"/>', 14, 'check')

/**
 * The page of the header: static markup with no script. Its CSP allows no script, so only the isolated world of the
 * bar preload acts on it. The preload puts the title in it, and sets `data-layer`, `data-locked`, `data-menu`,
 * `data-hover`, and `data-focused` on the bar. The sheet shows the marks, the controls on hover, the check marks, and
 * the menu. The header is a grid of three columns: the window button, the title, and the marks with the more button.
 * The title takes the space that the other two columns leave, stays in the middle of the window while the space allows,
 * and ends with an ellipsis when it is cut. At rest the window button takes no space. The more button keeps its place
 * at rest, so the marks do not move when the controls show. A mark that the operator clicked off keeps its place, with
 * no ink, until the mouse leaves the header (`data-ghost`, set by the preload): no other control moves under the mouse,
 * and a second click there does nothing. The header has the colour of the page surface, `--card` of
 * `berberine/shell/page.css` (white), with no divider. The title has the secondary text colour, and the controls and
 * the marks are grey while another window has the focus (`window_manager.header`). The widget page sets no dark theme
 * (`data-ds-dark-theme`), so the header uses the light values also when macOS is dark, as the page does. The menu has
 * the popover surface and the hairline border of the widget page (`--popover` and `--border`).
 */
const BAR_PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
:root{--surface:rgb(255,255,255);--pop:rgb(255,255,255);--fg:rgb(15,17,21);--secondary:rgb(97,102,107);--muted:rgb(129,133,140);--line:rgba(0,0,0,.1);--hover:rgba(38,49,72,.06)}
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;user-select:none;-webkit-user-select:none;color:var(--fg);font:13px/18px -apple-system,BlinkMacSystemFont,system-ui,sans-serif}
[data-bar=header]{position:fixed;top:0;left:0;right:0;box-sizing:border-box;height:${String(WIDGET_HEADER_HEIGHT)}px;display:grid;grid-template-columns:minmax(max-content,1fr) minmax(0,max-content) minmax(max-content,1fr);column-gap:${String(TITLE_GAP)}px;align-items:center;padding:0 ${String(HEADER_PADDING)}px;background:var(--surface);color:var(--secondary);cursor:default}
[data-bar=start],[data-bar=end]{display:flex;align-items:center}
[data-bar=end]{justify-content:flex-end}
[data-bar=title]{min-width:0;height:${String(WIDGET_HEADER_HEIGHT)}px;line-height:${String(WIDGET_HEADER_HEIGHT)}px;text-align:center;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--secondary);pointer-events:none}
[data-bar=window-button],[data-bar=more],[data-bar=layer-mark],[data-bar=lock-mark]{all:unset;flex:none;box-sizing:border-box;height:${String(CONTROL_SIZE)}px;border-radius:5px;display:flex;align-items:center;justify-content:center;color:var(--secondary)}
[data-bar=window-button]{width:${String(CONTROL_SIZE)}px;display:none}
[data-hover=true] [data-bar=window-button]{display:flex}
[data-bar=more]{width:${String(CONTROL_SIZE)}px;visibility:hidden}
[data-hover=true] [data-bar=more],[data-menu=true] [data-bar=more]{visibility:visible}
[data-bar=layer-mark],[data-bar=lock-mark]{width:${String(MARK_WIDTH)}px;display:none}
[data-layer=top] [data-bar=layer-mark],[data-locked=true] [data-bar=lock-mark],[data-bar=layer-mark][data-ghost],[data-bar=lock-mark][data-ghost]{display:flex}
[data-layer=normal] [data-bar=layer-mark][data-ghost],[data-locked=false] [data-bar=lock-mark][data-ghost]{opacity:0}
[data-bar=window-button]:hover,[data-bar=more]:hover,[data-bar=layer-mark]:not([data-ghost]):hover,[data-bar=lock-mark]:not([data-ghost]):hover,[data-menu=true] [data-bar=more]{background:var(--hover);color:var(--fg)}
[data-focused=false] [data-bar=header] button{color:var(--muted)}
[data-bar=menu]{display:none;position:fixed;top:${String(WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP)}px;right:${String(WIDGET_MENU_INSET)}px;box-sizing:border-box;width:${String(WIDGET_MENU_WIDTH)}px;height:${String(WIDGET_MENU_HEIGHT)}px;padding:${String(MENU_PADDING)}px;background:var(--pop);border:1px solid var(--line);border-radius:8px}
[data-menu=true] [data-bar=menu]{display:block}
[role^=menuitem]{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:6px;width:100%;height:${String(MENU_ITEM_HEIGHT)}px;padding:0 8px 0 6px;border-radius:5px;cursor:default;white-space:nowrap}
[role^=menuitem]:hover{background:var(--hover)}
.check{flex:none;visibility:hidden}
[aria-checked=true] .check{visibility:visible}
hr{border:0;border-top:1px solid var(--line);margin:${String((MENU_SEPARATOR_HEIGHT - 1) / 2)}px 2px}
</style></head><body><div data-berberine-bar data-layer="top" data-locked="false" data-menu="false" data-hover="false" data-focused="false">
<div data-bar="header">
<span data-bar="start"><button type="button" data-bar="window-button" title="${WINDOW_BUTTON_TOOLTIP}" aria-label="Minimise">${MINUS}</button></span>
<span data-bar="title"></span>
<span data-bar="end"><button type="button" data-bar="layer-mark" title="${LAYER_MARK_TOOLTIP}" aria-label="Show only on this desktop">${LAYERS}</button><button type="button" data-bar="lock-mark" title="${LOCK_MARK_TOOLTIP}" aria-label="Unlock">${PIN}</button><button type="button" data-bar="more" title="Click for the window menu." aria-label="More" aria-haspopup="menu" aria-expanded="false">${ELLIPSIS}</button></span>
</div>
<div data-bar="menu" role="menu">
<button type="button" role="menuitemcheckbox" data-bar="lock" aria-checked="false" title="Lock or unlock the place of the window.">${CHECK}<span>Lock Position</span></button>
<button type="button" role="menuitemcheckbox" data-bar="layer" aria-checked="true" title="Show the window on all desktops, above the other windows, or only on this desktop.">${CHECK}<span>Show on All Desktops</span></button>
<hr>
<button type="button" role="menuitem" data-bar="reset" title="Move the window back to its first place.">${CHECK}<span>Reset Position</span></button>
<hr>
<button type="button" role="menuitem" data-bar="minimise" title="Make the window a chip.">${CHECK}<span>Minimise</span></button>
<button type="button" role="menuitem" data-bar="close" title="Hide the window. Show it again in the panel.">${CHECK}<span>Close</span></button>
</div></div></body></html>`
/** The URL of the header page. */
export const WIDGET_BAR_URL = `data:text/html;charset=utf-8,${encodeURIComponent(BAR_PAGE)}`

/**
 * The page of a chip: static markup with no script, as the header page. The bar preload puts the title and the value in
 * it. `enablePreferredSizeMode` reports the intrinsic width of the chip to Electron main (`preferred-size-changed`), and
 * Electron main sets the window bounds from {@link WIDGET_CHIP_MIN_WIDTH} to {@link WIDGET_CHIP_MAX_WIDTH}. Only a text
 * wider than {@link WIDGET_CHIP_MAX_WIDTH} cuts with an ellipsis. The colors are the popover surface and the hairline
 * border of the widget page, as the menu of the header.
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
</style></head><body><div data-berberine-chip data-bar="chip" role="button" title="Click to open. Drag to move."><span data-bar="chip-title"></span><span data-bar="chip-value"></span></div></body></html>`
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

/** The size of the content of a window or of a page, in points. */
export interface ContentSize {
  readonly width: number
  readonly height: number
}

/**
 * The size of a widget window for the size of its page (`window_manager.header`): the size in the window data is the
 * size of the page, and the window is {@link WIDGET_HEADER_HEIGHT} points higher.
 * @param page - the size of the page, from the window data.
 */
export function windowSize(page: ContentSize): ContentSize {
  return { width: page.width, height: page.height + WIDGET_HEADER_HEIGHT }
}

/**
 * The size of the page of a widget window: the content of the window under the header.
 * @param content - the size of the content of the window.
 */
export function pageSize(content: ContentSize): ContentSize {
  return { width: content.width, height: Math.max(0, content.height - WIDGET_HEADER_HEIGHT) }
}

/**
 * The bounds of the page view in the content of its window: under the header, so the header never covers the page.
 * @param content - the size of the content of the window.
 */
export function pageBounds(content: ContentSize): ScreenRect {
  return { x: 0, y: WIDGET_HEADER_HEIGHT, ...pageSize(content) }
}

/**
 * The bounds of the header view in the content of its window. At rest the view is the header at the top of the window.
 * The open menu grows it down to hold the menu under the header, inside the window.
 * @param content - the size of the content of the window.
 * @param menu - true while the more menu is open.
 */
export function barBounds(content: ContentSize, menu: boolean): ScreenRect {
  const header = Math.min(WIDGET_HEADER_HEIGHT, content.height)
  if (!menu) return { x: 0, y: 0, width: content.width, height: header }
  const height = Math.max(header, Math.min(WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP + WIDGET_MENU_HEIGHT, content.height))
  return { x: 0, y: 0, width: content.width, height }
}

/**
 * True when the menu in the window fits in the content of the window, under the header. Else the more button and the
 * right click open the native menu, so each item stays whole and usable.
 * @param content - the size of the content of the window.
 */
export function menuFits(content: ContentSize): boolean {
  return content.width >= WIDGET_MENU_WIDTH + 2 * WIDGET_MENU_INSET
    && content.height >= WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP + WIDGET_MENU_HEIGHT + WIDGET_MENU_INSET
}

/** One event of the window button: a click, or the end of the wait of a first click. */
export type WindowButtonEvent = { readonly kind: 'click'; readonly at: number } | { readonly kind: 'wait-end' }

/** What the window button does at one event. */
export interface WindowButtonStep {
  /** The end of the wait of a first click, in ms, or undefined when no click waits. */
  readonly waitEnds: number | undefined
  /** The command of the owner, or undefined for none. */
  readonly action: 'minimise' | 'close' | undefined
}

/**
 * The click rule of the window button (`window_manager.header`). A first click waits {@link WINDOW_BUTTON_WAIT_MS}. A
 * second click in that time closes the window, as a double click. When the wait ends with no second click, the first
 * click minimises the window. The rule does not use the double-click interval of macOS: that interval can be 1.1 s,
 * and it would hold back each single click (`window_manager.checked`).
 * @param waitEnds - the end of the wait of a first click, or undefined when no click waits.
 * @param event - a click with its time in ms, or the end of the wait.
 * @returns the next wait and the command.
 */
export function windowButtonStep(waitEnds: number | undefined, event: WindowButtonEvent): WindowButtonStep {
  if (event.kind === 'wait-end') return { waitEnds: undefined, action: waitEnds === undefined ? undefined : 'minimise' }
  if (waitEnds === undefined) return { waitEnds: event.at + WINDOW_BUTTON_WAIT_MS, action: undefined }
  // A click after the end of a wait whose timer did not run yet: the first click minimises, as at the end of the wait.
  return { waitEnds: undefined, action: event.at < waitEnds ? 'close' : 'minimise' }
}

/** What the bar asks of the owner of the window data. */
export interface WidgetBarOwner {
  /** The operator chose Show on All Desktops or Lock Position in the menu of `slug`, or clicked a mark. */
  toggle(slug: string, control: 'layer' | 'lock'): void
  /** The operator chose Reset Position in the menu of `slug`: the window goes to the default position. */
  reset(slug: string): void
  /** The operator chose Close, or double-clicked the window button of `slug`: the window hides, as with a Hide. */
  close(slug: string): void
  /** The operator chose Minimise, clicked the window button, or double-clicked the header of `slug`: a chip. */
  minimise(slug: string): void
  /** The operator clicked the chip of `slug`: the window opens again at its last size and place. */
  restore(slug: string): void
  /** False while the window of `slug` is locked: a drag on its header does not move it. */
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
  /** The header view over the top of the window. */
  readonly view: WebContentsView
  /** Show the layer, the lock, and the title of the window in the header and in the menu. */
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

/** One drag on the header: a press on its drag area, from the press to the release. */
interface BarDrag {
  /** The mouse point minus the window position at the start. */
  readonly grab: ScreenPoint
  /** The window position at the start. */
  readonly start: ScreenPoint
  /** The mouse point at the press. */
  readonly press: ScreenPoint
  /** True after the mouse moved more than {@link HEADER_DRAG_SLOP} points: from then on, the window follows it. */
  moved: boolean
  readonly timer: ReturnType<typeof setInterval>
}

/** The wait of a first click on the window button. */
interface ButtonWait {
  readonly ends: number
  readonly timer: ReturnType<typeof setTimeout>
}

/** One bar and its window. */
interface BarEntry {
  readonly slug: string
  readonly window: BrowserWindow
  readonly view: WebContentsView
  state: WidgetBarState
  /** True while the more menu in the window is open. */
  menu: boolean
  /** True while the mouse is over the window: the header shows its controls. */
  hover: boolean
  /** True while the window has the focus: else the controls and the marks are grey. */
  focused: boolean
  /** The native menu of a small window while it is open. The smoke check `DSH_SMOKE_WM` reads its items. */
  popup: Menu | undefined
  drag: BarDrag | undefined
  /** The count of the presses on the drag area of the header. */
  presses: number
  /** The count of the last press on the drag area that moved the window, or undefined when none moved. */
  movedPress: number | undefined
  /** The wait of a first click on the window button. */
  button: ButtonWait | undefined
  /** The end of the gesture whose double click on the window button closed the window, or undefined. */
  closedUntil: number | undefined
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

/** The bars of all widget windows, the hover check, the menus, the window buttons, and the drags. */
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
  constructor(private readonly owner: WidgetBarOwner, private readonly preload: string = barPreload()) {}

  /**
   * Add the header to one widget window, over the top of the window and over the page view. The header ends with its
   * window.
   * @param slug - the slug of the window.
   * @param window - the widget window.
   * @param page - the webContents of the page view: a press on the page closes the menu.
   * @param state - the layer, the lock, and the title of the window.
   */
  attach(slug: string, window: BrowserWindow, page: WebContents, state: WidgetBarState): WidgetBar {
    this.listen()
    const view = new WebContentsView({ webPreferences: {
      preload: this.preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true,
    } })
    const contents = view.webContents
    const entry: BarEntry = {
      slug, window, view, state, menu: false, hover: false, focused: window.isFocused(), popup: undefined, drag: undefined,
      presses: 0, movedPress: undefined, button: undefined, closedUntil: undefined, chip: undefined,
    }
    this.bars.set(contents.id, entry)
    view.setBackgroundColor('#00000000')
    window.contentView.addChildView(view)
    this.fit(entry)
    window.on('resize', () => {
      if (window.isDestroyed()) return
      // A window that becomes too small for the open menu closes it. The next click opens the native menu.
      if (entry.menu && !menuFits(window.getContentBounds())) this.setMenu(entry, false)
      this.fit(entry)
    })
    window.on('focus', () => { this.setFocused(entry, true) })
    window.on('blur', () => { this.setFocused(entry, false) })
    // A window that hides, as at a Close, a Hide of the panel, or a Minimise, ends the drag and the click wait. Thus a
    // first click before the hide does not minimise the window later.
    window.on('hide', () => {
      this.endDrag(entry, false)
      this.endButton(entry)
    })
    window.once('closed', () => {
      this.endDrag(entry, false)
      this.endButton(entry)
      this.closeChip(entry)
      this.bars.delete(contents.id)
      if (!contents.isDestroyed()) contents.close({ waitForBeforeUnload: false })
    })
    // A press on the page is a press outside the menu: the menu closes, and the press still reaches the page.
    page.on('input-event', (_event, input) => {
      if (input.type === 'mouseDown') this.setMenu(entry, false)
    })
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('did-finish-load', () => { this.send(entry) })
    contents.on('render-process-gone', (_event, details) => {
      this.endDrag(entry, true)
      this.endButton(entry)
      this.setMenu(entry, false)
      console.warn(`berberine-window-bar: the renderer of the header of ${slug} ended (${details.reason}); the header loads again`)
      if (!window.isDestroyed()) void contents.loadURL(WIDGET_BAR_URL).catch(() => undefined)
    })
    void contents.loadURL(WIDGET_BAR_URL).catch((error: unknown) => {
      console.warn(`berberine-window-bar: the header of ${slug} did not load`, error)
    })
    return {
      view,
      setState: (next) => {
        const prev = entry.state
        if (prev.layer === next.layer && prev.locked === next.locked && prev.title === next.title) return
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
   * True while a drag on the header of the window of `slug` lasts.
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

  /** Stop the hover check, each drag, and each click wait, and close each chip, on app quit. */
  stop(): void {
    clearInterval(this.hover)
    this.hover = undefined
    for (const entry of this.bars.values()) {
      this.endDrag(entry, false)
      this.endButton(entry)
      this.closeChip(entry)
    }
  }

  private listen(): void {
    if (this.listening) return
    this.listening = true
    ipcMain.on(WIDGET_BAR_IPC.command, this.receive)
  }

  /**
   * Accept a message only from the main frame of a header view or of a chip. A widget page has no preload, so it can
   * not send. A chip sends only its press and release, and a header view never sends them.
   */
  private readonly receive = (event: IpcMainEvent, value: unknown): void => {
    const chipEntry = this.chips.get(event.sender.id)
    const entry = this.bars.get(event.sender.id) ?? chipEntry
    if (entry === undefined || event.senderFrame !== event.sender.mainFrame) {
      console.warn('berberine-window-bar: dropped a bar message from a sender that is not a bar')
      return
    }
    if (chipEntry !== undefined) {
      const press = parseChipCommand(value)
      if (press === undefined) console.warn(`berberine-window-bar: dropped an unknown chip message of ${entry.slug}`)
      else this.chipPress(entry, press)
      return
    }
    const command = parseBarCommand(value)
    if (command === undefined) {
      console.warn(`berberine-window-bar: dropped an unknown bar message of ${entry.slug}`)
      return
    }
    // Each other command ends the click wait of the window button: a first click and then a drag, a choice, or another
    // control does only that other thing. The release of a press, which comes between the two clicks of a double click,
    // does not end it.
    if (command !== 'window-button' && command !== 'drag-end') this.endButton(entry)
    if (command === 'more') {
      if (entry.menu || entry.window.isDestroyed() || menuFits(entry.window.getContentBounds())) this.setMenu(entry, !entry.menu)
      else this.popupMenu(entry)
      return
    }
    if (command === 'drag-end') {
      this.endDrag(entry, true)
      return
    }
    // Each other command closes the menu: a choice, a dismiss, a click of a control, or a drag on the header.
    this.setMenu(entry, false)
    if (command === 'layer' || command === 'lock') this.owner.toggle(entry.slug, command)
    else if (command === 'reset') this.owner.reset(entry.slug)
    else if (command === 'minimise') this.owner.minimise(entry.slug)
    else if (command === 'close') this.owner.close(entry.slug)
    else if (command === 'window-button') this.buttonClick(entry)
    else if (command === 'drag-start') this.startDrag(entry)
    // A double click on the drag area minimises, unless one of its two presses moved the window.
    else if (command === 'header-double-click' && (entry.movedPress === undefined || entry.movedPress < entry.presses - 1)) {
      this.owner.minimise(entry.slug)
    }
  }

  /**
   * One click of the window button. A click while the window is hidden, or a further click of the gesture whose double
   * click closed the window, starts no wait. Such a click can come from the queue of the header after the Close, and
   * its wait would minimise the hidden window, so the next Show would bring back a chip. A click less than
   * {@link WINDOW_BUTTON_WAIT_MS} after the last click of that gesture is part of it.
   */
  private buttonClick(entry: BarEntry): void {
    const at = Date.now()
    const closing = entry.closedUntil !== undefined && at < entry.closedUntil
    entry.closedUntil = closing ? at + WINDOW_BUTTON_WAIT_MS : undefined
    if (closing || entry.window.isDestroyed() || !entry.window.isVisible()) return
    this.buttonStep(entry, windowButtonStep(entry.button?.ends, { kind: 'click', at }))
  }

  /**
   * Take one step of the click rule of the window button: keep or end the wait of a first click, and run its command.
   * The wait ends with a timer, so a single click minimises the window {@link WINDOW_BUTTON_WAIT_MS} after the click.
   */
  private buttonStep(entry: BarEntry, step: WindowButtonStep): void {
    clearTimeout(entry.button?.timer)
    entry.button = undefined
    if (step.waitEnds !== undefined) {
      const timer = setTimeout(() => {
        this.buttonStep(entry, windowButtonStep(entry.button?.ends, { kind: 'wait-end' }))
      }, Math.max(0, step.waitEnds - Date.now()))
      entry.button = { ends: step.waitEnds, timer }
    }
    if (step.action === 'minimise') this.owner.minimise(entry.slug)
    else if (step.action === 'close') {
      entry.closedUntil = Date.now() + WINDOW_BUTTON_WAIT_MS
      this.owner.close(entry.slug)
    }
  }

  /** End the wait of a first click with no command: another command came, the window hid or closed, or the header page ended. */
  private endButton(entry: BarEntry): void {
    clearTimeout(entry.button?.timer)
    entry.button = undefined
  }

  /**
   * Open the items of the more menu as a native menu under the more button, for a window too small for the menu in the
   * window. macOS draws a native menu outside the window, and it closes the menu on a choice, a click outside, and
   * Escape. The check marks come from the state of the window when the menu opens.
   */
  private popupMenu(entry: BarEntry): void {
    const { slug, window, state } = entry
    const menu = Menu.buildFromTemplate([
      { label: 'Lock Position', type: 'checkbox', checked: state.locked, click: () => { this.owner.toggle(slug, 'lock') } },
      { label: 'Show on All Desktops', type: 'checkbox', checked: state.layer === 'top', click: () => { this.owner.toggle(slug, 'layer') } },
      { type: 'separator' },
      { label: 'Reset Position', click: () => { this.owner.reset(slug) } },
      { type: 'separator' },
      { label: 'Minimise', click: () => { this.owner.minimise(slug) } },
      { label: 'Close', click: () => { this.owner.close(slug) } },
    ])
    const content = window.getContentBounds()
    entry.popup = menu
    menu.popup({
      window,
      x: Math.max(0, content.width - HEADER_PADDING - CONTROL_SIZE),
      y: Math.min(WIDGET_HEADER_HEIGHT, content.height),
      callback: () => { if (entry.popup === menu) entry.popup = undefined },
    })
  }

  /** Put the view at the header, or at the header and the menu, in the content of its window. */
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

  /** Show or hide the controls of one header. */
  private setHover(entry: BarEntry, hover: boolean): void {
    if (entry.hover === hover) return
    entry.hover = hover
    this.send(entry)
  }

  /** Make the controls and the marks of one header grey, or not. */
  private setFocused(entry: BarEntry, focused: boolean): void {
    if (entry.focused === focused) return
    entry.focused = focused
    this.send(entry)
  }

  private send(entry: BarEntry): void {
    const contents = entry.view.webContents
    const message: WidgetBarMessage = { ...entry.state, menu: entry.menu, hover: entry.hover, focused: entry.focused }
    if (!contents.isDestroyed()) contents.send(WIDGET_BAR_IPC.state, message)
  }

  /** The hover check of each bar. It stops when no widget window shows. */
  private tick(): void {
    const point = this.cursorPoint()
    let shown = false
    for (const entry of this.bars.values()) shown = this.check(entry, point) || shown
    if (!shown) {
      clearInterval(this.hover)
      this.hover = undefined
    }
  }

  /**
   * The hover check of one bar. The header shows its controls while its window shows with the mouse over it, while the
   * native menu is open, and while a drag lasts. The menu in the window closes when the mouse leaves the window.
   * @param point - the mouse point in screen points.
   * @returns true when the window shows.
   */
  private check(entry: BarEntry, point: ScreenPoint): boolean {
    const { window } = entry
    if (window.isDestroyed()) return false
    const visible = window.isVisible()
    const over = entry.drag !== undefined || (visible && contains(window.getBounds(), point))
    if (!over) this.setMenu(entry, false)
    this.setHover(entry, over || (visible && entry.popup !== undefined))
    return visible
  }

  /**
   * A press on the drag area of the header: count it, and start a drag, unless the window is locked. The window does not
   * move until the mouse moves more than {@link HEADER_DRAG_SLOP} points from the press point.
   */
  private startDrag(entry: BarEntry): void {
    entry.presses += 1
    if (entry.drag !== undefined || entry.window.isDestroyed() || !this.owner.movable(entry.slug)) return
    const cursor = this.cursorPoint()
    const [x = 0, y = 0] = entry.window.getPosition()
    const timer = setInterval(() => { this.follow(entry, false) }, DRAG_POLL_MS)
    entry.drag = { grab: { x: cursor.x - x, y: cursor.y - y }, start: { x, y }, press: cursor, moved: false, timer }
  }

  /**
   * Move the window to the mouse point minus the grab offset, once the mouse moved past the slop. A drag that never
   * moved the window gives the owner nothing, so it stores no position.
   */
  private follow(entry: BarEntry, done: boolean): void {
    const drag = entry.drag
    if (drag === undefined || entry.window.isDestroyed()) return
    const cursor = this.cursorPoint()
    if (!drag.moved) {
      if (Math.abs(cursor.x - drag.press.x) <= HEADER_DRAG_SLOP && Math.abs(cursor.y - drag.press.y) <= HEADER_DRAG_SLOP) return
      drag.moved = true
      entry.movedPress = entry.presses
    }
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
      title: `berberine ${entry.slug} chip`,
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
      console.warn(`berberine-window-bar: the chip of ${entry.slug} did not load`, error)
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
