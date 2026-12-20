/**
 * berberine window tips: the tooltip view of the header of a widget window (`window_manager.header` in
 * `docs/specs/window-manager.md`, the items Tooltips and Tooltip view). The header draws each tooltip itself, as a small
 * label below its control, 500 ms after the pointer stops on the control. It does not use the HTML `title` attribute:
 * macOS did not show the native tooltip of the all-desktops mark, inferred because a widget window is often not the key
 * window of the active app. Electron main drives the label from its hover check, which reads the mouse with
 * `screen.getCursorScreenPoint()` and needs no focus. Thus the label shows also when the window has no focus. The header
 * page has no script: one `executeJavaScript` call finds the control under the point, places the label, and gives back
 * its rect. The header view then grows down to hold the label, as it does for the menu.
 * @module berberine-window-tips
 */
import type { WebContents } from 'electron'
import { barBounds, WIDGET_HEADER_HEIGHT, WIDGET_MENU_GAP, type ContentSize } from './berberine-window-header.ts'
import type { ScreenPoint, ScreenRect } from './berberine-window-place.ts'

/** The pointer stops on a control this long before its label shows, in ms (`window_manager.header`). */
export const TIP_DELAY_MS = 500
/** The least space between the label and the left edge or the right edge of the window, in points. */
const TIP_INSET = 4
/** The widest label in points: a longer text wraps, so the label stays near its control. */
const TIP_MAX_WIDTH = 240

/** The Lucide shape `pin` of lucide 0.575.0, as the body of an SVG of 24 by 24: the all-desktops mark. */
export const PIN_SHAPE = '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>'

/**
 * The sheet of the label: quiet small text on the plate of the header (the card colour, with the hairline border of
 * the menu), no arrow and no shadow, under the header. It reads only the skin values of the header page
 * (`berberine-skin.ts`), so it holds no colour value. A long text wraps at {@link TIP_MAX_WIDTH}, or at the width of a
 * smaller window. The label takes no pointer events. The `hidden` attribute hides it.
 */
export const TIP_SHEET = `[data-bar=tip]{position:fixed;top:${String(WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP)}px;left:${String(TIP_INSET)}px;box-sizing:border-box;width:max-content;max-width:min(${String(TIP_MAX_WIDTH)}px,calc(100vw - ${String(2 * TIP_INSET)}px));padding:2px 6px;background:var(--surface);border:1px solid var(--line);border-radius:5px;color:var(--secondary);font-size:11px;line-height:15px;white-space:normal;overflow-wrap:anywhere;pointer-events:none}`

/** The label element of the header page. One label shows at a time. */
export const TIP_LABEL = '<div data-bar="tip" role="tooltip" hidden></div>'

/** The rect of the control whose label shows, and the bottom of the label, in points of the header view. */
interface ShownTip {
  readonly control: ScreenRect
  readonly bottom: number
  /** The `data-bar` name of the control. */
  readonly bar: string | undefined
}

/**
 * The script that shows the label of the control at the point, or hides the label when no control with a tooltip shows
 * there. A control that shows no ink, as a mark that keeps its place after a click (`data-ghost`), has no label. The
 * label starts at the left edge of the control and moves left when it would leave the window: near the right edge it
 * aligns to the right.
 * @param point - the point in the header view.
 * @returns the source of the call, whose value is a {@link ShownTip} or null.
 */
function showScript(point: ScreenPoint): string {
  return `(() => {
  const tip = document.querySelector('[data-bar=tip]')
  if (tip === null) return null
  const control = [...document.querySelectorAll('[data-bar=header] [data-tip]')].find((item) => {
    const style = getComputedStyle(item)
    const box = item.getBoundingClientRect()
    return item.dataset.ghost === undefined && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0'
      && box.width > 0 && box.height > 0 && ${String(point.x)} >= box.left && ${String(point.x)} < box.right && ${String(point.y)} >= box.top && ${String(point.y)} < box.bottom
  })
  if (control === undefined) { tip.hidden = true; return null }
  tip.textContent = control.dataset.tip
  tip.hidden = false
  const box = control.getBoundingClientRect()
  const width = tip.getBoundingClientRect().width
  tip.style.left = Math.max(${String(TIP_INSET)}, Math.min(box.left, innerWidth - ${String(TIP_INSET)} - width)) + 'px'
  return { control: { x: box.left, y: box.top, width: box.width, height: box.height }, bottom: Math.ceil(tip.getBoundingClientRect().bottom), bar: control.dataset.bar }
})()`
}

/** The script that hides the label. */
const HIDE_SCRIPT = "(() => { const tip = document.querySelector('[data-bar=tip]'); if (tip !== null) tip.hidden = true; return null })()"

/**
 * The point in the header view, or undefined when the point is not on the header strip of the window.
 * @param content - the content bounds of the window, in screen points.
 * @param point - the mouse point in screen points.
 */
export function headerPoint(content: ScreenRect, point: ScreenPoint): ScreenPoint | undefined {
  const x = point.x - content.x
  const y = point.y - content.y
  return x >= 0 && x < content.width && y >= 0 && y < Math.min(WIDGET_HEADER_HEIGHT, content.height) ? { x, y } : undefined
}

/**
 * The bounds of the header view while a label shows: the header, grown down to the bottom of the label, inside the
 * window. With no label, the header only.
 * @param content - the size of the content of the window.
 * @param bottom - the bottom of the label in the view, or 0 for no label.
 */
export function tipBounds(content: ContentSize, bottom: number): ScreenRect {
  const header = barBounds(content, false)
  return bottom <= header.height ? header : { ...header, height: Math.min(content.height, bottom) }
}

/** True when the point is in the rect. */
function inside(rect: ScreenRect, point: ScreenPoint): boolean {
  return point.x >= rect.x && point.x < rect.x + rect.width && point.y >= rect.y && point.y < rect.y + rect.height
}

/**
 * The label of one header. The hover check gives it the point of the mouse in the header at each read. The label shows
 * {@link TIP_DELAY_MS} after the point stops on a control, stays while the point stays on that control, and hides when
 * the point leaves the control, when the operator clicks, and when the menu opens.
 */
export class HeaderTip {
  /** The bottom of the shown label in the header view, in points, or 0 while no label shows. */
  bottom = 0
  /** The last point of the mouse in the header, or undefined while the mouse is not on the header. */
  private point: ScreenPoint | undefined
  /** The control whose label shows. */
  private control: ScreenRect | undefined
  /** The `data-bar` name of that control. */
  private bar: string | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  /** True from a show call until the next hide call: the page can show a label. */
  private drawn = false
  /** The count of the hides: a show whose answer comes after a hide changes nothing. */
  private hides = 0

  /**
   * @param contents - the webContents of the header view.
   * @param resize - fits the header view to {@link bottom}.
   */
  constructor(private readonly contents: Pick<WebContents, 'executeJavaScript' | 'isDestroyed'>, private readonly resize: () => void) {}

  /**
   * One read of the hover check.
   * @param point - the mouse point in the header view, or undefined while the mouse is not on the header, or while the
   * menu is open or a drag lasts.
   */
  track(point: ScreenPoint | undefined): void {
    if (point === undefined) {
      this.point = undefined
      this.hide()
      return
    }
    if (this.point !== undefined && this.point.x === point.x && this.point.y === point.y) return
    this.point = point
    if (this.control !== undefined && inside(this.control, point)) return
    this.hide()
    this.timer = setTimeout(() => { void this.show(point) }, TIP_DELAY_MS)
  }

  /**
   * The text of a control changed: if its label shows, or a label is still being found, hide it and forget the point,
   * so the next read of the hover check shows the new text after the delay, or nothing when the control has gone. A
   * shown label of another control stays.
   * @param bar - the `data-bar` name of the control.
   */
  refresh(bar: string): void {
    if (this.bar !== bar && !(this.drawn && this.bar === undefined)) return
    this.point = undefined
    this.hide()
  }

  /** Hide the label and stop its wait: a click, a press, a choice, a hide of the window, or the end of the header. */
  hide(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.hides += 1
    this.control = undefined
    this.bar = undefined
    if (this.drawn) {
      this.drawn = false
      void this.run(HIDE_SCRIPT)
    }
    if (this.bottom === 0) return
    this.bottom = 0
    this.resize()
  }

  /** The point rested on the header for {@link TIP_DELAY_MS}: show the label of the control there, if any. */
  private async show(point: ScreenPoint): Promise<void> {
    this.timer = undefined
    const hides = this.hides
    this.drawn = true
    const shown = await this.run(showScript(point)) as ShownTip | null
    if (hides !== this.hides || shown === null) return
    this.control = shown.control
    this.bar = shown.bar
    this.bottom = shown.bottom
    this.resize()
  }

  /** Run one script on the header page. A header page that is gone or that loads again gives null. */
  private async run(code: string): Promise<unknown> {
    if (this.contents.isDestroyed()) return null
    // The renderer of the header ended or loads again: the next show draws the label again.
    return this.contents.executeJavaScript(code).catch(() => null) // ignore-error: a header page that is gone shows no label
  }
}
