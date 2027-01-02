import type { ScreenRect } from './berberine-window-place.ts'

export const WIDGET_HEADER_HEIGHT = 28
export const WIDGET_MENU_GAP = 2
export const WIDGET_MENU_INSET = 4
export const WIDGET_MENU_WIDTH = 184
export const MENU_PADDING = 4
export const MENU_ITEM_HEIGHT = 26
export const MENU_SEPARATOR_HEIGHT = 9
export const WIDGET_MENU_HEIGHT = 2 * MENU_PADDING + 4 * MENU_ITEM_HEIGHT + 3 * MENU_SEPARATOR_HEIGHT + 2
const BACK_MIN_WIDTH = 240
const BACK_MIN_HEIGHT = 120

export interface ContentSize {
  readonly width: number
  readonly height: number
}

export function windowSize(page: ContentSize): ContentSize {
  return { width: page.width, height: page.height + WIDGET_HEADER_HEIGHT }
}

export function pageSize(content: ContentSize): ContentSize {
  return { width: content.width, height: Math.max(0, content.height - WIDGET_HEADER_HEIGHT) }
}

export function pageBounds(content: ContentSize): ScreenRect {
  return { x: 0, y: WIDGET_HEADER_HEIGHT, ...pageSize(content) }
}

export function barBounds(content: ContentSize, menu: boolean): ScreenRect {
  const header = Math.min(WIDGET_HEADER_HEIGHT, content.height)
  if (!menu) return { x: 0, y: 0, width: content.width, height: header }
  const height = Math.max(header, Math.min(WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP + WIDGET_MENU_HEIGHT, content.height))
  return { x: 0, y: 0, width: content.width, height }
}

export function backFits(content: ContentSize): boolean {
  return content.width >= BACK_MIN_WIDTH && content.height >= WIDGET_HEADER_HEIGHT + BACK_MIN_HEIGHT
}

export function menuFits(content: ContentSize): boolean {
  return content.width >= WIDGET_MENU_WIDTH + 2 * WIDGET_MENU_INSET
    && content.height >= WIDGET_HEADER_HEIGHT + WIDGET_MENU_GAP + WIDGET_MENU_HEIGHT + WIDGET_MENU_INSET
}
