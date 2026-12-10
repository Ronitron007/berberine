/**
 * The layout rules of the Widgets tab (main_widget.widgets): the columns by count, the filter, the cards of failed
 * widgets, the eye of a tile, and Show all and Hide all.
 */
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** The rules of `berberine/shell/src/main-widget/grid.ts` that this spec calls. */
interface Grid {
  eyeAction: (widget: { status: { kind: string }; turnedOff?: boolean; window?: string }) => 'show' | 'hide' | undefined
  hideAllSlugs: (widgets: readonly { slug: string; window?: string }[]) => string[]
  matchesQuery: (widget: { slug: string; title?: string }, query: string) => boolean
  partitionWidgets: <T extends { status: { kind: string } }>(widgets: readonly T[]) => { cards: T[]; tiles: T[] }
  showAllSlugs: (widgets: readonly { slug: string; window?: string }[]) => string[]
  showsFilter: (count: number) => boolean
  tileFace: (widget: { status: { kind: string }; turnedOff?: boolean; window?: string }) => 'shown' | 'hidden' | 'off'
  tileLayout: (count: number) => { columns: number; lead: boolean; compact: boolean }
}

// The shell is a client project, so the host type check does not see its files. The spec loads the rules at run time.
const gridFile = fileURLToPath(new URL('../../../berberine/shell/src/main-widget/grid.ts', import.meta.url))
const grid = await import(gridFile) as Grid
const { eyeAction, hideAllSlugs, matchesQuery, partitionWidgets, showAllSlugs, showsFilter, tileFace, tileLayout } = grid

const row = (slug: string, kind: string, window?: 'shown' | 'hidden', turnedOff?: true) => ({
  slug,
  status: { kind },
  ...(window === undefined ? {} : { window }),
  ...(turnedOff === undefined ? {} : { turnedOff }),
})

describe('the tile grid (main_widget.widgets)', () => {
  it('gives the first tile the row up to three tiles, two columns up to six, and three compact columns from seven', () => {
    expect(tileLayout(1)).toEqual({ columns: 2, lead: true, compact: false })
    expect(tileLayout(3)).toEqual({ columns: 2, lead: true, compact: false })
    expect(tileLayout(4)).toEqual({ columns: 2, lead: false, compact: false })
    expect(tileLayout(5)).toEqual({ columns: 2, lead: false, compact: false })
    expect(tileLayout(6)).toEqual({ columns: 2, lead: false, compact: false })
    expect(tileLayout(7)).toEqual({ columns: 3, lead: false, compact: true })
    expect(tileLayout(8)).toEqual({ columns: 3, lead: false, compact: true })
    expect(tileLayout(16)).toEqual({ columns: 3, lead: false, compact: true })
  })

  it('shows the filter only above ten widgets, and the filter matches the title or the slug', () => {
    expect(showsFilter(10)).toBe(false)
    expect(showsFilter(11)).toBe(true)
    expect(matchesQuery({ slug: 'pomodoro', title: 'Pomodoro' }, ' POMO ')).toBe(true)
    expect(matchesQuery({ slug: 'timer', title: 'Pomodoro' }, 'pomo')).toBe(true)
    expect(matchesQuery({ slug: 'sample' }, 'pomo')).toBe(false)
    expect(matchesQuery({ slug: 'sample', title: 'Sample' }, '   ')).toBe(true)
  })

  it('puts failed widgets and widgets of safe mode in cards, and keeps the order of each group', () => {
    const widgets = [row('a', 'live'), row('b', 'failed'), row('c', 'safe-mode'), row('d', 'turned-off'), row('e', 'live')]
    const split = partitionWidgets(widgets)
    expect(split.cards.map(widget => widget.slug)).toEqual(['b', 'c'])
    expect(split.tiles.map(widget => widget.slug)).toEqual(['a', 'd', 'e'])
  })

  it('gives the eye of a tile that is off no action, and shows or hides the window of each other tile', () => {
    expect(eyeAction(row('a', 'live', 'shown'))).toBe('hide')
    expect(eyeAction(row('b', 'live', 'hidden'))).toBe('show')
    expect(eyeAction(row('c', 'turned-off'))).toBeUndefined()
    expect(eyeAction(row('d', 'safe-mode', 'hidden', true))).toBeUndefined()
    expect(tileFace(row('a', 'live', 'shown'))).toBe('shown')
    expect(tileFace(row('b', 'live', 'hidden'))).toBe('hidden')
    expect(tileFace(row('c', 'turned-off'))).toBe('off')
  })

  it('shows each hidden window and hides each shown window, and skips a widget with no window', () => {
    const widgets = [row('shown', 'live', 'shown'), row('hidden', 'live', 'hidden'), row('off', 'turned-off'), row('failed', 'failed', 'hidden')]
    expect(showAllSlugs(widgets)).toEqual(['hidden', 'failed'])
    expect(hideAllSlugs(widgets)).toEqual(['shown'])
  })
})
