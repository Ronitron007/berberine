/**
 * berberine window bar: the header on top of each widget window (`window_manager.bar`, `window_manager.header`, and
 * `window_manager.move` in `docs/specs/window-manager.md`). The header is a WebContentsView over the top strip of the
 * window, with its own renderer, its own preload, and its own IPC channel to Electron main. The page of an agent is a
 * separate view under it (`berberine-windows.ts`), so the page can not hide, change, or click the header, and the
 * header never covers the page. At rest the header shows the title, a lock mark while the window is locked, and an
 * all-desktops mark while the layer is `top`. A click on the lock mark unlocks the window. The header has no lock
 * control: the panel locks a window, and a drag on its header does not move it. Electron main shows the window button
 * and the more button while the mouse is over the window. It reads the mouse with `screen.getCursorScreenPoint()`,
 * never from a page. A drag on the drag area of the header moves the window from Electron main: the header sends only
 * the start and the end of the drag, and Electron main follows the mouse while the drag lasts. A double click on the
 * drag area minimises the window. The window button minimises the window on a single click and closes it on a double
 * click: Electron main holds the click wait of {@link WINDOW_BUTTON_WAIT_MS} with the click rule
 * {@link windowButtonStep}. The more button, a right click, and a Control-click open the menu under the header, inside
 * the window: Show on All Desktops, Reset Position, Minimise, and Close. The view grows down to hold the menu, and
 * shrinks to the header when the menu closes. A window too small for that menu gets the same items as a native menu,
 * which macOS draws outside the window (small_window_menu_clips_close). The hover check also gives the mouse point on
 * the header to the tooltip label of `berberine-window-tips.ts`, so the label shows with no focus.
 *
 * A minimised window hides, and its item shows in the dock (`berberine-dock.ts`, `dock.window`). The dock has its own
 * window and channel. Its hover check reads the mouse through {@link WidgetWindowBars.cursorPoint}, the hover hook.
 * @module berberine-window-bar
 */
import { fileURLToPath } from 'node:url'
import { ipcMain, Menu, screen, WebContentsView, type BrowserWindow, type IpcMainEvent, type WebContents } from 'electron'
import { parseBarCommand, WIDGET_BAR_IPC, type WidgetBarMessage, type WidgetBarState } from './berberine-window-bar-protocol.ts'
import {
  barBounds, MENU_ITEM_HEIGHT, MENU_PADDING, MENU_SEPARATOR_HEIGHT, menuFits, WIDGET_HEADER_HEIGHT, WIDGET_MENU_GAP,
  WIDGET_MENU_HEIGHT, WIDGET_MENU_INSET, WIDGET_MENU_WIDTH, WINDOW_BUTTON_WAIT_MS, windowButtonStep, type WindowButtonStep,
} from './berberine-window-header.ts'
import { LOCK_MARK_TOOLTIP, LOCK_SHAPE } from './berberine-window-lock.ts'
import type { ScreenPoint, ScreenRect } from './berberine-window-place.ts'
import { HeaderTip, headerPoint, PIN_SHAPE, TIP_LABEL, TIP_SHEET, tipBounds } from './berberine-window-tips.ts'
import { barSkinSheet } from './berberine-skin.ts'

/** The space between the header and the left edge and the right edge of the window, in points. */
const HEADER_PADDING = 4
/** The size of the window button and of the more button, in points. */
const CONTROL_SIZE = 20
/** The width of the lock mark and of the all-desktops mark, in points. */
const MARK_WIDTH = 16
/** The space between the title and the controls at its sides, in points. */
const TITLE_GAP = 4
/**
 * A press on the drag area moves the window only after the mouse moves more than this many points in one direction
 * from the press point. Thus a click, or a double click with a small jitter, does not move the window.
 */
export const HEADER_DRAG_SLOP = 3
/** The hover check reads the mouse 10 times each second while a widget window shows (`window_manager.provisional`). */
export const HOVER_POLL_MS = 100
/** A drag follows the mouse about 60 times each second. */
export const DRAG_POLL_MS = 16

/** The tooltip of the window button (`window_manager.header`). */
export const WINDOW_BUTTON_TOOLTIP = 'Click to minimise. Double-click to close.'
/** The tooltip of the all-desktops mark. */
export const LAYER_MARK_TOOLTIP = 'Shows on all desktops. Click to show it only on this desktop.'
/** The tooltip of the more button. */
export const MORE_TOOLTIP = 'Click for the window menu.'

/** The bar preload, next to the main bundle. The path comes at the first use, so a page test can load this module. */
const barPreload = (): string => fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))

/**
 * One Lucide shape as inline SVG (`window_manager.provisional`): `minus`, `ellipsis`, `lock`, `pin`, and `check`
 * of lucide 0.575.0, with the stroke of the current text colour.
 */
function lucide(body: string, size: number, className = ''): string {
  const name = className === '' ? '' : ` class="${className}"`
  return `<svg${name} viewBox="0 0 24 24" width="${String(size)}" height="${String(size)}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}
const MINUS = lucide('<path d="M5 12h14"/>', 14)
const ELLIPSIS = lucide('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>', 14)
const LOCK = lucide(LOCK_SHAPE, 12)
const PIN = lucide(PIN_SHAPE, 12)
const CHECK = lucide('<path d="M20 6 9 17l-5-5"/>', 14, 'check')

/**
 * The page of the header: static markup with no script. Its CSP allows no script, so only the isolated world of the
 * bar preload acts on it. The preload puts the title in it, and sets `data-layer`, `data-locked`, `data-menu`,
 * `data-hover`, and `data-focused` on the bar. The sheet shows the marks, the controls on hover, the check mark, and the
 * menu. The header is a grid of three columns: the window button, the title, and the marks with the more button.
 * The title takes the space that the other two columns leave, stays in the middle of the window while the space allows,
 * and ends with an ellipsis when it is cut. At rest the window button takes no space. The more button keeps its place
 * at rest, so the marks do not move when the controls show. After the operator clicks a mark off, the mark keeps its
 * place, with no ink, until the mouse leaves the header (`data-ghost`, set by the preload): a second click there does
 * nothing, so a double click on the mark does not minimise the window. The header has the card colour of the skin, the
 * `--card` of the widget page, with no divider. The title has the secondary text colour, and the controls and the mark
 * are grey while another window has the focus (`window_manager.header`): a mix of the muted text and the card, because
 * the secondary text and the muted text of a skin can have the same value. The menu has the popover
 * colour and the hairline border of the skin. The sheet holds no colour value: Electron main writes a light block and a
 * dark block from the skin source (`berberine-skin.ts`, `skins.surfaces`), and the dark block applies under
 * `prefers-color-scheme: dark`, as on the widget page. Each control and mark
 * of the header has its tooltip in `data-tip`, not in `title`: Electron main shows it as the label of
 * `berberine-window-tips.ts`, also when the window has no focus.
 */
const BAR_PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
${barSkinSheet()}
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
[data-layer=top] [data-bar=layer-mark],[data-bar=layer-mark][data-ghost]{display:flex}
[data-locked=true] [data-bar=lock-mark],[data-bar=lock-mark][data-ghost]{display:flex}
[data-layer=normal] [data-bar=layer-mark][data-ghost],[data-locked=false] [data-bar=lock-mark][data-ghost]{opacity:0}
[data-bar=window-button]:hover,[data-bar=more]:hover,[data-bar=layer-mark]:not([data-ghost]):hover,[data-bar=lock-mark]:not([data-ghost]):hover,[data-menu=true] [data-bar=more]{background:var(--hover);color:var(--fg)}
[data-focused=false] [data-bar=header] button{color:color-mix(in srgb,var(--muted) 55%,var(--surface))}
[data-bar=menu]{display:none;position:fixed;top:${String(WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP)}px;right:${String(WIDGET_MENU_INSET)}px;box-sizing:border-box;width:${String(WIDGET_MENU_WIDTH)}px;height:${String(WIDGET_MENU_HEIGHT)}px;padding:${String(MENU_PADDING)}px;background:var(--pop);border:1px solid var(--line);border-radius:8px}
[data-menu=true] [data-bar=menu]{display:block}
[role^=menuitem]{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:6px;width:100%;height:${String(MENU_ITEM_HEIGHT)}px;padding:0 8px 0 6px;border-radius:5px;cursor:default;white-space:nowrap}
[role^=menuitem]:hover{background:var(--hover)}
.check{flex:none;visibility:hidden}
[aria-checked=true] .check{visibility:visible}
hr{border:0;border-top:1px solid var(--line);margin:${String((MENU_SEPARATOR_HEIGHT - 1) / 2)}px 2px}
${TIP_SHEET}
</style></head><body><div data-berberine-bar data-layer="top" data-locked="false" data-menu="false" data-hover="false" data-focused="false">
<div data-bar="header">
<span data-bar="start"><button type="button" data-bar="window-button" data-tip="${WINDOW_BUTTON_TOOLTIP}" aria-label="Minimise">${MINUS}</button></span>
<span data-bar="title"></span>
<span data-bar="end"><button type="button" data-bar="lock-mark" data-tip="${LOCK_MARK_TOOLTIP}" aria-label="Unlock the position">${LOCK}</button><button type="button" data-bar="layer-mark" data-tip="${LAYER_MARK_TOOLTIP}" aria-label="Show only on this desktop">${PIN}</button><button type="button" data-bar="more" data-tip="${MORE_TOOLTIP}" aria-label="More" aria-haspopup="menu" aria-expanded="false">${ELLIPSIS}</button></span>
</div>
<div data-bar="menu" role="menu">
<button type="button" role="menuitemcheckbox" data-bar="layer" aria-checked="true" title="Show the window on all desktops, above the other windows, or only on this desktop.">${CHECK}<span>Show on All Desktops</span></button>
<hr>
<button type="button" role="menuitem" data-bar="reset" title="Move the window back to its first place.">${CHECK}<span>Reset Position</span></button>
<hr>
<button type="button" role="menuitem" data-bar="minimise" title="Put the window in the dock.">${CHECK}<span>Minimise</span></button>
<button type="button" role="menuitem" data-bar="close" title="Hide the window. Show it again in the panel.">${CHECK}<span>Close</span></button>
</div>
${TIP_LABEL}</div></body></html>`
/** The URL of the header page. */
export const WIDGET_BAR_URL = `data:text/html;charset=utf-8,${encodeURIComponent(BAR_PAGE)}`

/** What the bar asks of the owner of the window data. */
export interface WidgetBarOwner {
  /** The operator chose Show on All Desktops in the menu of `slug`, or clicked its all-desktops mark. */
  toggleLayer(slug: string): void
  /** The operator clicked the lock mark of `slug`: the window unlocks, as with the lock control of the panel. */
  unlock(slug: string): void
  /** The operator chose Reset Position in the menu of `slug`: the window goes to the default position. */
  reset(slug: string): void
  /** The operator chose Close, or double-clicked the window button of `slug`: the window hides, as with a Hide. */
  close(slug: string): void
  /** The operator chose Minimise, clicked the window button, or double-clicked the header of `slug`: an item in the dock. */
  minimise(slug: string): void
  /** False while the window of `slug` is locked: a drag on its header does not move it. */
  movable(slug: string): boolean
  /**
   * A drag of the operator puts the window of `slug` at `point`. `done` is true at the end of the drag. `start` is the
   * position of the window when the drag started, so the owner can tell a drag with no move (`window_manager.move`).
   */
  drag(slug: string, point: ScreenPoint, done: boolean, start: ScreenPoint): void
}

/** The bar of one widget window. */
export interface WidgetBar {
  /** The header view over the top of the window. */
  readonly view: WebContentsView
  /** Show the layer and the title of the window in the header and in the menu. */
  setState(state: WidgetBarState): void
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
  /** The lock of the last state message: true while {@link WidgetBarOwner.movable} is false. */
  locked: boolean
  /** True while the more menu in the window is open. */
  menu: boolean
  /** True while the mouse is over the window: the header shows its controls. */
  hover: boolean
  /** True while the window has the focus: else the controls and the mark are grey. */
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
  /** The tooltip label of the header. */
  readonly tip: HeaderTip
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
  /** The bars by the id of their webContents: the only senders that the IPC channel accepts. */
  private readonly bars = new Map<number, BarEntry>()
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
   * @param state - the layer and the title of the window.
   */
  attach(slug: string, window: BrowserWindow, page: WebContents, state: WidgetBarState): WidgetBar {
    this.listen()
    const view = new WebContentsView({ webPreferences: {
      preload: this.preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true,
    } })
    const contents = view.webContents
    const entry: BarEntry = {
      slug, window, view, state, locked: !this.owner.movable(slug), menu: false, hover: false, focused: window.isFocused(),
      popup: undefined, drag: undefined, presses: 0, movedPress: undefined, button: undefined, closedUntil: undefined,
      tip: new HeaderTip(contents, () => { this.fit(entry) }),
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
    // A window that hides, as at a Close, a Hide of the panel, or a Minimise, ends the drag, the click wait, and the
    // label. Thus a first click before the hide does not minimise the window later.
    window.on('hide', () => {
      this.endDrag(entry, false)
      this.endButton(entry)
      entry.tip.hide()
    })
    window.once('closed', () => {
      this.endDrag(entry, false)
      this.endButton(entry)
      entry.tip.hide()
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
      entry.tip.hide()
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
        if (prev.layer === next.layer && prev.title === next.title && entry.locked !== this.owner.movable(slug)) return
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
   * True while a drag on the header of the window of `slug` lasts.
   * @param slug - the slug of the window.
   */
  dragging(slug: string): boolean {
    for (const entry of this.bars.values()) if (entry.slug === slug && entry.drag !== undefined) return true
    return false
  }

  /** Stop the hover check, each drag, each click wait, and each label, on app quit. */
  stop(): void {
    clearInterval(this.hover)
    this.hover = undefined
    for (const entry of this.bars.values()) {
      this.endDrag(entry, false)
      this.endButton(entry)
      entry.tip.hide()
    }
  }

  private listen(): void {
    if (this.listening) return
    this.listening = true
    ipcMain.on(WIDGET_BAR_IPC.command, this.receive)
  }

  /** Accept a message only from the main frame of a header view. A widget page has no preload, so it can not send. */
  private readonly receive = (event: IpcMainEvent, value: unknown): void => {
    const entry = this.bars.get(event.sender.id)
    if (entry === undefined || event.senderFrame !== event.sender.mainFrame) {
      console.warn('berberine-window-bar: dropped a bar message from a sender that is not a bar')
      return
    }
    const command = parseBarCommand(value)
    if (command === undefined) {
      console.warn(`berberine-window-bar: dropped an unknown bar message of ${entry.slug}`)
      return
    }
    // Each other command ends the click wait of the window button: a first click and then a drag, a choice, or another
    // control does only that other thing. The release of a press, which comes between the two clicks of a double click,
    // does not end it. Each command is a click or a press of the operator: the label hides.
    if (command !== 'window-button' && command !== 'drag-end') this.endButton(entry)
    entry.tip.hide()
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
    if (command === 'layer') this.owner.toggleLayer(entry.slug)
    else if (command === 'unlock') { this.owner.unlock(entry.slug); this.send(entry) }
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
   * its wait would minimise the hidden window, so the next Show would bring back a dock item. A click less than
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
   * Escape. The check mark comes from the state of the window when the menu opens.
   */
  private popupMenu(entry: BarEntry): void {
    const { slug, window, state } = entry
    const menu = Menu.buildFromTemplate([
      { label: 'Show on All Desktops', type: 'checkbox', checked: state.layer === 'top', click: () => { this.owner.toggleLayer(slug) } },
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

  /** Put the view at the header, at the header and the menu, or at the header and its label, in its window. */
  private fit(entry: BarEntry): void {
    if (entry.window.isDestroyed()) return
    const content = entry.window.getContentBounds()
    entry.view.setBounds(entry.menu ? barBounds(content, true) : tipBounds(content, entry.tip.bottom))
  }

  /** Open or close the more menu of one bar. The view grows before the menu shows, and shrinks when it closes. */
  private setMenu(entry: BarEntry, open: boolean): void {
    if (entry.menu === open) return
    if (open) entry.tip.hide()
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

  /** Make the controls and the mark of one header grey, or not. */
  private setFocused(entry: BarEntry, focused: boolean): void {
    if (entry.focused === focused) return
    entry.focused = focused
    this.send(entry)
  }

  private send(entry: BarEntry): void {
    const contents = entry.view.webContents
    entry.locked = !this.owner.movable(entry.slug)
    const message: WidgetBarMessage = { ...entry.state, locked: entry.locked, menu: entry.menu, hover: entry.hover, focused: entry.focused }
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
   * native menu is open, and while a drag lasts. The menu in the window closes when the mouse leaves the window. The
   * label gets the point while the mouse is on the header with no menu and no drag.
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
    const calm = over && !entry.menu && entry.drag === undefined && entry.popup === undefined
    entry.tip.track(calm ? headerPoint(window.getContentBounds(), point) : undefined)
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
}
