import { fileURLToPath } from 'node:url'
import { ipcMain, Menu, screen, WebContentsView, type BrowserWindow, type IpcMainEvent, type WebContents } from 'electron'
import { watcherState, type WatchersBySlug } from './berberine-watchers.ts'
import { LAYER_MARK, parseBarCommand, WIDGET_BAR_IPC, type WidgetBarMessage, type WidgetBarState } from './berberine-window-bar-protocol.ts'
import {
  barBounds, MENU_ITEM_HEIGHT, MENU_PADDING, MENU_SEPARATOR_HEIGHT, menuFits, WIDGET_HEADER_HEIGHT, WIDGET_MENU_GAP,
  WIDGET_MENU_HEIGHT, WIDGET_MENU_INSET, WIDGET_MENU_WIDTH,
} from './berberine-window-header.ts'
import { LOCK_MARK_TOOLTIP, LOCK_SHAPE } from './berberine-window-lock.ts'
import type { WidgetSide } from './berberine-window-back-protocol.ts'
import type { ScreenPoint, ScreenRect } from './berberine-window-place.ts'
import { HeaderTip, headerPoint, PIN_OFF_SHAPE, PIN_SHAPE, TIP_LABEL, TIP_SHEET, tipBounds } from './berberine-window-tips.ts'
import { barSkinSheet } from './berberine-skin.ts'

type WindowTitle = Pick<WidgetBarState, 'layer' | 'title'>

const HEADER_PADDING = 4
const CONTROL_SIZE = 20
const MARK_WIDTH = 16
const TITLE_GAP = 4
export const HEADER_DRAG_SLOP = 3
export const HOVER_POLL_MS = 100
export const DRAG_POLL_MS = 16

export const CLOSE_TOOLTIP = 'Click to close. Turn it on again in the panel.'
export const WINDOW_BUTTON_TOOLTIP = 'Click to minimise.'
export const DONE_TOOLTIP = 'Click to go back to the widget.'
export const MORE_TOOLTIP = 'Click for the window menu.'

const barPreload = (): string => fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))

function lucide(body: string, size: number, className = ''): string {
  const name = className === '' ? '' : ` class="${className}"`
  return `<svg${name} viewBox="0 0 24 24" width="${String(size)}" height="${String(size)}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}
const CROSS = lucide('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', 14)
const MINUS = lucide('<path d="M5 12h14"/>', 14)
const ELLIPSIS = lucide('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>', 14)
const LOCK = lucide(LOCK_SHAPE, 12)
const PINS = `${lucide(PIN_SHAPE, 12, 'pin')}${lucide(PIN_OFF_SHAPE, 12, 'pin-off')}`
const CHECK = lucide('<path d="M20 6 9 17l-5-5"/>', 14, 'check')

const BAR_PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
${barSkinSheet()}
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;user-select:none;-webkit-user-select:none;color:var(--fg);font:13px/18px -apple-system,BlinkMacSystemFont,system-ui,sans-serif}
[data-bar=header]{position:fixed;top:0;left:0;right:0;box-sizing:border-box;height:${String(WIDGET_HEADER_HEIGHT)}px;display:grid;grid-template-columns:minmax(max-content,1fr) minmax(0,max-content) minmax(max-content,1fr);column-gap:${String(TITLE_GAP)}px;align-items:center;padding:0 ${String(HEADER_PADDING)}px;background:var(--surface);color:var(--secondary);cursor:default}
[data-bar=start],[data-bar=end]{display:flex;align-items:center}
[data-bar=end]{justify-content:flex-end}
[data-bar=caption]{display:flex;align-items:center;min-width:0}
[data-bar=presence]{display:none;flex:none;align-items:center;gap:4px;padding-left:6px;height:24px;font-size:11px}
[data-watching=true] [data-bar=presence]{display:flex}
[data-bar=presence]::before{content:"";flex:none;width:6px;height:6px;background:var(--success);border-radius:50%}
[data-bar=harness]{max-width:40vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media (width < 240px){[data-bar=harness]{display:none}}
@media (width < 130px){
  [data-bar=header]{padding:0 1px;column-gap:1px}
  [data-watching=true] [data-bar=presence]{padding-left:2px}
  [data-bar=header] button[data-bar]:not([data-bar=done]){width:13px}
}
@media (prefers-reduced-motion:no-preference){
  [data-watching=true] [data-bar=presence]::before{animation:settle 600ms ease-out}
  @keyframes settle{from{transform:scale(1.45);opacity:.6}to{transform:scale(1);opacity:1}}
}
[data-bar=title]{min-width:0;height:${String(WIDGET_HEADER_HEIGHT)}px;line-height:${String(WIDGET_HEADER_HEIGHT)}px;text-align:center;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--secondary);pointer-events:none}
[data-bar=close],[data-bar=window-button],[data-bar=more],[data-bar=layer-mark],[data-bar=lock-mark]{all:unset;flex:none;box-sizing:border-box;height:${String(CONTROL_SIZE)}px;border-radius:5px;display:flex;align-items:center;justify-content:center;color:var(--secondary)}
[data-bar=close],[data-bar=window-button]{width:${String(CONTROL_SIZE)}px;display:none}
[data-hover=true] [data-bar=close],[data-hover=true] [data-bar=window-button]{display:flex}
[data-bar=more]{width:${String(CONTROL_SIZE)}px;visibility:hidden}
[data-hover=true] [data-bar=more],[data-menu=true] [data-bar=more]{visibility:visible}
[data-bar=layer-mark],[data-bar=lock-mark]{width:${String(MARK_WIDTH)}px}
[data-layer=normal] .pin,[data-layer=top] .pin-off,[data-bar=lock-mark]{display:none}
[data-locked=true] [data-bar=lock-mark],[data-bar=lock-mark][data-ghost]{display:flex}
[data-locked=false] [data-bar=lock-mark][data-ghost]{opacity:0}
[data-bar=close]:hover,[data-bar=window-button]:hover,[data-bar=more]:hover,[data-bar=layer-mark]:hover,[data-bar=lock-mark]:not([data-ghost]):hover,[data-menu=true] [data-bar=more]{background:var(--hover);color:var(--fg)}
[data-bar=done]{all:unset;display:none;box-sizing:border-box;height:${String(CONTROL_SIZE)}px;padding:0 6px;border-radius:5px;line-height:${String(CONTROL_SIZE)}px;font-size:12px;font-weight:500;color:var(--fg)}
[data-bar=done]:hover{background:var(--hover)}
[data-back=true] [data-bar=done]{display:block}
[data-back=true] [data-bar=end]>:not([data-bar=done]){display:none}
[data-focused=false] [data-bar=header] button{color:color-mix(in srgb,var(--muted) 55%,var(--surface))}
[data-bar=menu]{display:none;position:fixed;top:${String(WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP)}px;right:${String(WIDGET_MENU_INSET)}px;box-sizing:border-box;width:${String(WIDGET_MENU_WIDTH)}px;height:${String(WIDGET_MENU_HEIGHT)}px;padding:${String(MENU_PADDING)}px;background:var(--pop);border:1px solid color-mix(in srgb,var(--fg) 14%,transparent);border-radius:8px}
[data-menu=true] [data-bar=menu]{display:block}
[role^=menuitem]{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:6px;width:100%;height:${String(MENU_ITEM_HEIGHT)}px;padding:0 8px 0 6px;border-radius:5px;cursor:default;white-space:nowrap}
[role^=menuitem]:hover{background:var(--hover)}
.check{flex:none;visibility:hidden}
[aria-checked=true] .check{visibility:visible}
hr{border:0;border-top:1px solid var(--line);margin:${String((MENU_SEPARATOR_HEIGHT - 1) / 2)}px 2px}
${TIP_SHEET}
</style></head><body><div data-berberine-bar data-layer="top" data-locked="false" data-menu="false" data-hover="false" data-focused="false" data-back="false" hidden>
<div data-bar="header">
<span data-bar="start"><button type="button" data-bar="close" data-tip="${CLOSE_TOOLTIP}" aria-label="Close">${CROSS}</button><button type="button" data-bar="window-button" data-tip="${WINDOW_BUTTON_TOOLTIP}" aria-label="Minimise">${MINUS}</button></span>
<span data-bar="caption"><span data-bar="title"></span><span data-bar="presence" role="status"><span data-bar="harness"></span></span></span>
<span data-bar="end"><button type="button" data-bar="lock-mark" data-tip="${LOCK_MARK_TOOLTIP}" aria-label="Unlock the position">${LOCK}</button><button type="button" data-bar="layer-mark" data-tip="${LAYER_MARK.top.tip}" aria-label="${LAYER_MARK.top.label}" aria-description="${LAYER_MARK.top.tip}">${PINS}</button><button type="button" data-bar="more" data-tip="${MORE_TOOLTIP}" aria-label="More" aria-haspopup="menu" aria-expanded="false">${ELLIPSIS}</button><button type="button" data-bar="done" data-tip="${DONE_TOOLTIP}">Done</button></span>
</div>
<div data-bar="menu" role="menu">
<button type="button" role="menuitem" data-bar="settings" title="Turn the widget over to its settings and memories.">${CHECK}<span>Settings</span></button>
<hr>
<button type="button" role="menuitemcheckbox" data-bar="layer" aria-checked="true" title="Show the window on all desktops, above the other windows, or only on this desktop.">${CHECK}<span>Show on All Desktops</span></button>
<hr>
<button type="button" role="menuitem" data-bar="reset" title="Move the window back to its first place.">${CHECK}<span>Reset Position</span></button>
<hr>
<button type="button" role="menuitem" data-bar="minimise" title="Put the window in the dock.">${CHECK}<span>Minimise</span></button>
</div>
${TIP_LABEL}</div></body></html>`
export const WIDGET_BAR_URL = `data:text/html;charset=utf-8,${encodeURIComponent(BAR_PAGE)}`

export interface WidgetBarOwner {
  toggleLayer(slug: string): void
  unlock(slug: string): void
  reset(slug: string): void
  minimise(slug: string): void
  close(slug: string): void
  settings(slug: string): void
  done(slug: string): void
  movable(slug: string): boolean
  drag(slug: string, point: ScreenPoint, done: boolean, start: ScreenPoint): void
}

export interface WidgetBar {
  readonly view: WebContentsView | undefined
  load(): void
  unload(): void
  setState(state: WindowTitle): void
  setSide(side: WidgetSide): void
  closeMenuAtPress(contents: WebContents): void
}

interface BarDrag {
  readonly grab: ScreenPoint
  readonly start: ScreenPoint
  readonly press: ScreenPoint
  moved: boolean
  readonly timer: ReturnType<typeof setInterval>
}

interface BarHeader {
  readonly view: WebContentsView
  readonly contents: WebContents
  readonly id: number
  readonly tip: HeaderTip
}

interface BarEntry {
  readonly slug: string
  readonly window: BrowserWindow
  header: BarHeader | undefined
  state: WindowTitle
  locked: boolean
  menu: boolean
  hover: boolean
  focused: boolean
  side: WidgetSide
  popup: Menu | undefined
  drag: BarDrag | undefined
  presses: number
  movedPress: number | undefined
}

function contains(rect: ScreenRect, point: ScreenPoint): boolean {
  return point.x >= rect.x && point.x < rect.x + rect.width && point.y >= rect.y && point.y < rect.y + rect.height
}

export class WidgetWindowBars {
  private watchers: WatchersBySlug = {}

  setWatchers(next: WatchersBySlug): void {
    const previous = this.watchers
    this.watchers = next
    for (const entry of this.bars) {
      const before = watcherState(previous[entry.slug])
      const after = watcherState(next[entry.slug])
      if (before.watcherTip === after.watcherTip && before.watcherLabel === after.watcherLabel) continue
      entry.header?.tip.refresh('presence')
      this.send(entry)
    }
  }

  cursorPoint: () => ScreenPoint = () => screen.getCursorScreenPoint()
  private readonly bars = new Set<BarEntry>()
  private hover: ReturnType<typeof setInterval> | undefined
  private listening = false

  constructor(private readonly owner: WidgetBarOwner, private readonly preload: string = barPreload()) {}

  attach(slug: string, window: BrowserWindow, page: WebContents, state: WindowTitle): WidgetBar {
    this.listen()
    const entry: BarEntry = {
      slug, window, header: undefined, state, locked: !this.owner.movable(slug), menu: false, hover: false, focused: window.isFocused(), side: 'front',
      popup: undefined, drag: undefined, presses: 0, movedPress: undefined,
    }
    this.bars.add(entry)
    window.on('resize', () => {
      if (window.isDestroyed()) return
      if (entry.menu && !menuFits(window.getContentBounds())) this.setMenu(entry, false)
      this.fit(entry)
    })
    window.on('focus', () => { this.setFocused(entry, true) })
    window.on('blur', () => { this.setFocused(entry, false) })
    window.on('hide', () => {
      this.endDrag(entry, false)
      entry.header?.tip.hide()
    })
    window.once('closed', () => {
      this.unload(entry)
      this.bars.delete(entry)
    })
    const closeMenuAtPress = (contents: WebContents): void => {
      contents.on('input-event', (_event, input) => {
        if (input.type === 'mouseDown') this.setMenu(entry, false)
      })
    }
    closeMenuAtPress(page)
    return {
      closeMenuAtPress,
      setSide: (side) => {
        if (entry.side === side) return
        entry.side = side
        entry.header?.tip.hide()
        if (!window.isDestroyed()) entry.popup?.closePopup(window)
        this.endDrag(entry, true)
        this.setMenu(entry, false)
        this.send(entry)
      },
      get view() { return entry.header?.view },
      load: () => { this.load(entry) },
      unload: () => { this.unload(entry) },
      setState: (next) => {
        const prev = entry.state
        if (prev.layer === next.layer && prev.title === next.title && entry.locked !== this.owner.movable(slug)) return
        entry.state = next
        if (prev.layer !== next.layer) entry.header?.tip.refresh('layer-mark')
        this.send(entry)
      },
    }
  }

  private load(entry: BarEntry): void {
    const { slug, window } = entry
    if (entry.header !== undefined || window.isDestroyed()) return
    const view = new WebContentsView({ webPreferences: {
      preload: this.preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, focusOnNavigation: false,
    } })
    const contents = view.webContents
    const header: BarHeader = { view, contents, id: contents.id, tip: new HeaderTip(contents, () => { this.fit(entry) }) }
    entry.header = header
    view.setBackgroundColor('#00000000')
    window.contentView.addChildView(view)
    this.fit(entry)
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('did-finish-load', () => { if (entry.header === header) this.send(entry) })
    contents.on('render-process-gone', (_event, details) => {
      if (entry.header !== header) return
      this.endDrag(entry, true)
      this.setMenu(entry, false)
      header.tip.hide()
      console.warn(`berberine-window-bar: the renderer of the header of ${slug} ended (${details.reason}); the header loads again`)
      if (!window.isDestroyed()) void contents.loadURL(WIDGET_BAR_URL).catch(() => undefined)
    })
    void contents.loadURL(WIDGET_BAR_URL).catch((error: unknown) => {
      if (entry.header === header) console.warn(`berberine-window-bar: the header of ${slug} did not load`, error)
    })
  }

  private unload(entry: BarEntry): void {
    this.endDrag(entry, false)
    const { header, window } = entry
    if (header === undefined) return
    header.tip.hide()
    entry.header = undefined
    entry.menu = false
    entry.hover = false
    if (!window.isDestroyed()) window.contentView.removeChildView(header.view)
    if (!header.contents.isDestroyed()) header.contents.close({ waitForBeforeUnload: false })
  }

  watch(): void {
    this.hover ??= setInterval(() => { this.tick() }, HOVER_POLL_MS)
  }

  dragging(slug: string): boolean {
    for (const entry of this.bars) if (entry.slug === slug && entry.drag !== undefined) return true
    return false
  }

  stop(): void {
    clearInterval(this.hover)
    this.hover = undefined
    for (const entry of this.bars) {
      this.endDrag(entry, false)
      entry.header?.tip.hide()
    }
  }

  private listen(): void {
    if (this.listening) return
    this.listening = true
    ipcMain.on(WIDGET_BAR_IPC.command, this.receive)
  }

  private readonly receive = (event: IpcMainEvent, value: unknown): void => {
    const entry = [...this.bars].find(item => item.header?.id === event.sender.id)
    if (entry?.header === undefined || event.senderFrame !== event.sender.mainFrame) {
      console.warn('berberine-window-bar: dropped a bar message from a sender that is not a bar')
      return
    }
    const command = parseBarCommand(value)
    if (command === undefined) {
      console.warn(`berberine-window-bar: dropped an unknown bar message of ${entry.slug}`)
      return
    }
    entry.header.tip.hide()
    if (command === 'more') {
      if (entry.side === 'back') return
      if (entry.menu || entry.window.isDestroyed() || menuFits(entry.window.getContentBounds())) this.setMenu(entry, !entry.menu)
      else this.popupMenu(entry)
      return
    }
    if (command === 'drag-end') {
      this.endDrag(entry, true)
      return
    }
    this.setMenu(entry, false)
    if (command === 'layer') this.owner.toggleLayer(entry.slug)
    else if (command === 'unlock') { this.owner.unlock(entry.slug); this.send(entry) }
    else if (command === 'reset') this.owner.reset(entry.slug)
    else if (command === 'minimise') this.owner.minimise(entry.slug)
    else if (command === 'close') this.owner.close(entry.slug)
    else if (command === 'settings') this.owner.settings(entry.slug)
    else if (command === 'done') this.owner.done(entry.slug)
    else if (command === 'drag-start') this.startDrag(entry)
    else if (command === 'header-double-click' && (entry.movedPress === undefined || entry.movedPress < entry.presses - 1)) {
      this.owner.minimise(entry.slug)
    }
  }

  private popupMenu(entry: BarEntry): void {
    const { slug, window, state } = entry
    const menu = Menu.buildFromTemplate([
      { label: 'Settings', click: () => { this.owner.settings(slug) } },
      { type: 'separator' },
      { label: 'Show on All Desktops', type: 'checkbox', checked: state.layer === 'top', click: () => { this.owner.toggleLayer(slug) } },
      { type: 'separator' },
      { label: 'Reset Position', click: () => { this.owner.reset(slug) } },
      { type: 'separator' },
      { label: 'Minimise', click: () => { this.owner.minimise(slug) } },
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

  private fit(entry: BarEntry): void {
    const { header } = entry
    if (header === undefined || entry.window.isDestroyed()) return
    const content = entry.window.getContentBounds()
    header.view.setBounds(entry.menu ? barBounds(content, true) : tipBounds(content, header.tip.bottom))
  }

  private setMenu(entry: BarEntry, open: boolean): void {
    if (entry.menu === open) return
    if (open) entry.header?.tip.hide()
    entry.menu = open
    this.fit(entry)
    this.send(entry)
  }

  private setHover(entry: BarEntry, hover: boolean): void {
    if (entry.hover === hover) return
    entry.hover = hover
    this.send(entry)
  }

  private setFocused(entry: BarEntry, focused: boolean): void {
    if (entry.focused === focused) return
    entry.focused = focused
    this.send(entry)
  }

  private send(entry: BarEntry): void {
    const contents = entry.header?.contents
    entry.locked = !this.owner.movable(entry.slug)
    const message: WidgetBarMessage = { ...entry.state, ...watcherState(this.watchers[entry.slug]), locked: entry.locked, menu: entry.menu, hover: entry.hover, focused: entry.focused, back: entry.side === 'back' }
    if (contents?.isDestroyed() === false) contents.send(WIDGET_BAR_IPC.state, message)
  }

  private tick(): void {
    const point = this.cursorPoint()
    let shown = false
    for (const entry of this.bars) shown = this.check(entry, point) || shown
    if (!shown) {
      clearInterval(this.hover)
      this.hover = undefined
    }
  }

  private check(entry: BarEntry, point: ScreenPoint): boolean {
    const { window } = entry
    if (window.isDestroyed()) return false
    const visible = window.isVisible()
    const over = entry.drag !== undefined || (visible && contains(window.getBounds(), point))
    if (!over) this.setMenu(entry, false)
    this.setHover(entry, over || (visible && entry.popup !== undefined))
    const calm = over && !entry.menu && entry.drag === undefined && entry.popup === undefined
    entry.header?.tip.track(calm ? headerPoint(window.getContentBounds(), point) : undefined)
    return visible
  }

  private startDrag(entry: BarEntry): void {
    entry.presses += 1
    if (entry.drag !== undefined || entry.window.isDestroyed() || !this.owner.movable(entry.slug)) return
    const cursor = this.cursorPoint()
    const [x = 0, y = 0] = entry.window.getPosition()
    const timer = setInterval(() => { this.follow(entry, false) }, DRAG_POLL_MS)
    entry.drag = { grab: { x: cursor.x - x, y: cursor.y - y }, start: { x, y }, press: cursor, moved: false, timer }
  }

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

  private endDrag(entry: BarEntry, move: boolean): void {
    const drag = entry.drag
    if (drag === undefined) return
    clearInterval(drag.timer)
    if (move) this.follow(entry, true)
    entry.drag = undefined
  }
}
