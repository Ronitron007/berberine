/**
 * berberine switcher list: the order of the last focus, the list, the selection, and the place of the widget switcher
 * (`switcher.list`, `switcher.flow`, `switcher.window`, and `switcher.provisional` in `docs/specs/switcher.md`). Pure
 * values and functions with no Electron, as `berberine-dock-place.ts` is for the dock. `berberine-switcher.ts` uses them.
 * @module berberine-switcher-list
 */
import type { DockLook } from './berberine-dock-protocol.ts'
import type { SwitcherItem } from './berberine-switcher-protocol.ts'
import type { ScreenRect } from './berberine-window-place.ts'

/** The slug of the main widget. It has no floating window, so it is never in the list (`switcher.list`). */
const MAIN_SLUG = 'main'

/** The size of a tile, in points (`switcher.provisional`). */
export const SWITCHER_TILE = 72
/** The gap between two tiles, in points. */
export const SWITCHER_GAP = 12
/** The padding of the switcher, in points. */
export const SWITCHER_PADDING = 16
/** The height of the caption under the tiles: the title and the chip value of the selection. */
export const SWITCHER_CAPTION = 40
/** The most tiles in one row. More items go into more rows. */
export const SWITCHER_ROW = 8

/** One direction of a key: 1 for the next key, -1 for the back key. */
export type SwitcherStep = 1 | -1

/**
 * The order of the last focus (`switcher.list`), in memory only. A widget with a focus since the start of Electron main
 * comes first, the latest first. Then come the widgets with no focus, in the order in which their windows opened.
 */
export class FocusOrder {
  private tick = 0
  private readonly focusAt = new Map<string, number>()
  private readonly openAt = new Map<string, number>()

  /** The window of `slug` opened. */
  opened(slug: string): void {
    this.openAt.set(slug, ++this.tick)
  }

  /** The window of `slug` got the focus: its `focus` event. */
  focused(slug: string): void {
    this.focusAt.set(slug, ++this.tick)
  }

  /**
   * The items in the order of the switcher. The slug breaks a tie.
   * @param items - the items in any order.
   */
  sort<T extends { readonly slug: string }>(items: readonly T[]): T[] {
    return [...items].sort((a, b) => {
      const focusA = this.focusAt.get(a.slug) ?? -1
      const focusB = this.focusAt.get(b.slug) ?? -1
      if (focusA !== focusB) return focusB - focusA
      const openA = this.openAt.get(a.slug) ?? Number.MAX_SAFE_INTEGER
      const openB = this.openAt.get(b.slug) ?? Number.MAX_SAFE_INTEGER
      return openA - openB || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)
    })
  }
}

/** One widget window as the switcher sees it. */
export interface SwitcherWidget {
  readonly slug: string
  readonly title: string
  readonly value: string
  readonly look: DockLook | undefined
  /** The shown state of the window (`main_widget.window_state`). A hidden widget is not in the list. */
  readonly shown: boolean
  /** True while the window is in the dock (`dock.window.items`). */
  readonly minimised: boolean
}

/**
 * The items of the switcher (`switcher.list`): one for each widget window that is open on screen or in the dock, in the
 * order of the last focus. A hidden widget and `main` are not in the list. A widget that is off has no window.
 * @param widgets - the widget windows of Electron main, in any order.
 * @param order - the order of the last focus.
 */
export function switcherList(widgets: readonly SwitcherWidget[], order: FocusOrder): SwitcherItem[] {
  const listed = widgets.filter(widget => widget.shown && widget.slug !== MAIN_SLUG)
  return order.sort(listed).map(({ slug, title, value, look, minimised }) => ({ slug, title, value, look, docked: minimised }))
}

/**
 * The selection when the switcher opens (`switcher.flow`): the next key selects the second item, and the back key the
 * last item. With one item, the selection is on that item.
 * @param count - the count of items, at least 1.
 * @param step - the key that opened the switcher.
 */
export function openSelection(count: number, step: SwitcherStep): number {
  return stepSelection(0, count, step)
}

/**
 * The selection after one move (`switcher.flow`). At the end of the list, the selection goes to the other end.
 * @param selected - the index of the selection.
 * @param count - the count of items, at least 1.
 * @param step - 1 to the next item, -1 to the item before.
 */
export function stepSelection(selected: number, count: number, step: SwitcherStep): number {
  if (count <= 1) return 0
  return ((selected + step) % count + count) % count
}

/**
 * The bounds of the switcher (`switcher.window`, `switcher.provisional`): the tiles in rows of at most
 * {@link SWITCHER_ROW}, with the caption under them, in the middle of the work area. A switcher larger than the work area
 * takes its size, and its page scrolls.
 * @param area - the work area of the display that has the pointer.
 * @param count - the count of items.
 */
export function switcherLayout(area: ScreenRect, count: number): ScreenRect {
  const items = Math.max(1, count)
  const columns = Math.min(items, SWITCHER_ROW)
  const rows = Math.ceil(items / SWITCHER_ROW)
  const width = Math.min(area.width, 2 * SWITCHER_PADDING + columns * SWITCHER_TILE + (columns - 1) * SWITCHER_GAP)
  const height = Math.min(area.height, 2 * SWITCHER_PADDING + rows * SWITCHER_TILE + (rows - 1) * SWITCHER_GAP + SWITCHER_CAPTION)
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height }
}
