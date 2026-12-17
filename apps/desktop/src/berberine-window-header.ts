/**
 * berberine window header: the sizes of the header and of its menu, and the size of a widget window and of
 * its page (`window_manager.header` in `docs/specs/window-manager.md`). These
 * are pure values and functions with no Electron, so a test loads them with no fake. `berberine-window-bar.ts` draws
 * the header with them, and `berberine-windows.ts` sizes each window with them.
 * @module berberine-window-header
 */
import type { ScreenRect } from './berberine-window-place.ts'

/** The height of the header in points (`window_manager.provisional`). The page starts under it. */
export const WIDGET_HEADER_HEIGHT = 28
/** The space between the header and the menu under it, in points. */
export const WIDGET_MENU_GAP = 2
/** The space between the menu and the right edge of the window, in points. */
export const WIDGET_MENU_INSET = 4
/** The width of the more menu in points. */
export const WIDGET_MENU_WIDTH = 184
/** The space between the border of the more menu and its items, in points. */
export const MENU_PADDING = 4
/** The height of one item of the more menu, in points. */
export const MENU_ITEM_HEIGHT = 26
/** A separator line of 1 point with 4 points above and below it. */
export const MENU_SEPARATOR_HEIGHT = 9
/** The height of the more menu in points: three items, two separators, the padding, and the border. */
export const WIDGET_MENU_HEIGHT = 2 * MENU_PADDING + 3 * MENU_ITEM_HEIGHT + 2 * MENU_SEPARATOR_HEIGHT + 2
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
