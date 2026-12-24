import type { WebContents } from 'electron'
import { barBounds, WIDGET_HEADER_HEIGHT, WIDGET_MENU_GAP, type ContentSize } from './berberine-window-header.ts'
import type { ScreenPoint, ScreenRect } from './berberine-window-place.ts'

export const TIP_DELAY_MS = 500
const TIP_INSET = 4
const TIP_MAX_WIDTH = 240

export const PIN_SHAPE = '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>'

export const PIN_OFF_SHAPE = '<path d="M12 17v5"/><path d="M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89"/><path d="m2 2 20 20"/><path d="M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11"/>'

export const TIP_SHEET = `[data-bar=tip]{position:fixed;top:${String(WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP)}px;left:${String(TIP_INSET)}px;box-sizing:border-box;width:max-content;max-width:min(${String(TIP_MAX_WIDTH)}px,calc(100vw - ${String(2 * TIP_INSET)}px));padding:2px 6px;background:var(--surface);border:1px solid var(--line);border-radius:5px;color:var(--secondary);font-size:11px;line-height:15px;white-space:normal;overflow-wrap:anywhere;pointer-events:none}`

export const TIP_LABEL = '<div data-bar="tip" role="tooltip" hidden></div>'

interface ShownTip {
  readonly control: ScreenRect
  readonly bottom: number
  readonly bar: string | undefined
}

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

const HIDE_SCRIPT = "(() => { const tip = document.querySelector('[data-bar=tip]'); if (tip !== null) tip.hidden = true; return null })()"

export function headerPoint(content: ScreenRect, point: ScreenPoint): ScreenPoint | undefined {
  const x = point.x - content.x
  const y = point.y - content.y
  return x >= 0 && x < content.width && y >= 0 && y < Math.min(WIDGET_HEADER_HEIGHT, content.height) ? { x, y } : undefined
}

export function tipBounds(content: ContentSize, bottom: number): ScreenRect {
  const header = barBounds(content, false)
  return bottom <= header.height ? header : { ...header, height: Math.min(content.height, bottom) }
}

function inside(rect: ScreenRect, point: ScreenPoint): boolean {
  return point.x >= rect.x && point.x < rect.x + rect.width && point.y >= rect.y && point.y < rect.y + rect.height
}

export class HeaderTip {
  bottom = 0
  private point: ScreenPoint | undefined
  private control: ScreenRect | undefined
  private bar: string | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private drawn = false
  private hides = 0

  constructor(private readonly contents: Pick<WebContents, 'executeJavaScript' | 'isDestroyed'>, private readonly resize: () => void) {}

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

  refresh(bar: string): void {
    if (this.bar !== bar && !(this.drawn && this.bar === undefined)) return
    this.point = undefined
    this.hide()
  }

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

  private async run(code: string): Promise<unknown> {
    if (this.contents.isDestroyed()) return null
    return this.contents.executeJavaScript(code).catch(() => null) // ignore-error: a header page that is gone shows no label
  }
}
