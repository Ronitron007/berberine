import type { DockLook } from './berberine-dock-protocol.ts'
import type { SwitcherItem } from './berberine-switcher-protocol.ts'
import type { ScreenRect } from './berberine-window-place.ts'

const MAIN_SLUG = 'main'

export const SWITCHER_TILE = 72
export const SWITCHER_GAP = 12
export const SWITCHER_PADDING = 16
export const SWITCHER_CAPTION = 40
export const SWITCHER_ROW = 8

export type SwitcherStep = 1 | -1

export class FocusOrder {
  private tick = 0
  private readonly focusAt = new Map<string, number>()
  private readonly openAt = new Map<string, number>()

  opened(slug: string): void {
    this.openAt.set(slug, ++this.tick)
  }

  focused(slug: string): void {
    this.focusAt.set(slug, ++this.tick)
  }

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

export interface SwitcherWidget {
  readonly slug: string
  readonly title: string
  readonly value: string
  readonly look: DockLook | undefined
  readonly minimised: boolean
}

export function switcherList(widgets: readonly SwitcherWidget[], order: FocusOrder): SwitcherItem[] {
  const listed = widgets.filter(widget => widget.slug !== MAIN_SLUG)
  return order.sort(listed).map(({ slug, title, value, look, minimised }) => ({ slug, title, value, look, docked: minimised }))
}

export function openSelection(count: number, step: SwitcherStep): number {
  return stepSelection(0, count, step)
}

export function stepSelection(selected: number, count: number, step: SwitcherStep): number {
  if (count <= 1) return 0
  return ((selected + step) % count + count) % count
}

export function switcherLayout(area: ScreenRect, count: number): ScreenRect {
  const items = Math.max(1, count)
  const columns = Math.min(items, SWITCHER_ROW)
  const rows = Math.ceil(items / SWITCHER_ROW)
  const width = Math.min(area.width, 2 * SWITCHER_PADDING + columns * SWITCHER_TILE + (columns - 1) * SWITCHER_GAP)
  const height = Math.min(area.height, 2 * SWITCHER_PADDING + rows * SWITCHER_TILE + (rows - 1) * SWITCHER_GAP + SWITCHER_CAPTION)
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height }
}
