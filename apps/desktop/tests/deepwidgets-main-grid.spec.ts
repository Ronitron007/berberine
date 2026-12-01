/** The tile grid of the Widgets tab (main_widget.widgets): columns, the filter, failed cards, and Show all / Hide all. */
import { describe, expect, it } from 'vitest'
import {
  hideAllSlugs,
  matchesQuery,
  partitionWidgets,
  showAllSlugs,
  showsFilter,
  tileLayout,
} from '../../../deepwidgets/shell/src/main-widget/grid.ts'

const row = (slug: string, kind: string, window?: 'shown' | 'hidden') => ({
  slug,
  status: { kind },
  ...(window === undefined ? {} : { window }),
})

describe('the tile grid (main_widget.widgets)', () => {
  it('gives the first tile the full row up to three, two columns through six, and a compact grid from seven', () => {
    expect(tileLayout(1)).toEqual({ columns: 2, lead: true, compact: false })
    expect(tileLayout(3)).toEqual({ columns: 2, lead: true, compact: false })
    expect(tileLayout(4)).toEqual({ columns: 2, lead: false, compact: false })
    expect(tileLayout(6)).toEqual({ columns: 2, lead: false, compact: false })
    expect(tileLayout(7)).toEqual({ columns: 3, lead: false, compact: true })
    expect(tileLayout(16)).toEqual({ columns: 3, lead: false, compact: true })
  })

  it('shows the filter only above ten widgets', () => {
    expect(showsFilter(10)).toBe(false)
    expect(showsFilter(11)).toBe(true)
    expect(matchesQuery({ slug: 'pomodoro', title: 'Pomodoro' }, ' POMO ')).toBe(true)
    expect(matchesQuery({ slug: 'sample' }, 'pomo')).toBe(false)
    expect(matchesQuery({ slug: 'sample', title: 'Sample' }, '   ')).toBe(true)
  })

  it('pins failed and safe-mode widgets before the tiles and keeps the order of each group', () => {
    const widgets = [row('a', 'live'), row('b', 'failed'), row('c', 'safe-mode'), row('d', 'turned-off'), row('e', 'live')]
    const split = partitionWidgets(widgets)
    expect(split.pinned.map((widget) => widget.slug)).toEqual(['b', 'c'])
    expect(split.tiles.map((widget) => widget.slug)).toEqual(['a', 'd', 'e'])
  })

  it('shows every hidden window and hides every shown window, and skips a widget with no window', () => {
    const widgets = [row('shown', 'live', 'shown'), row('hidden', 'live', 'hidden'), row('off', 'turned-off'), row('failed', 'failed', 'hidden')]
    expect(showAllSlugs(widgets)).toEqual(['hidden', 'failed'])
    expect(hideAllSlugs(widgets)).toEqual(['shown'])
  })
})
