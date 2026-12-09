/**
 * The layout rules of the Widgets tab (main_widget.widgets): the columns by count, the filter, the cards of failed
 * widgets, the eye of a tile (dock.eye.rules), and Show all and Hide all.
 */
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** The rules of `berberine/shell/src/main-widget/grid.ts` that this spec calls. */
/** The fields of a row that the eye reads. */
interface EyeRow {
  status: { kind: string }
  turnedOff?: boolean
  window?: string
  windowData?: { minimised?: boolean }
}

interface Grid {
  eyeAction: (widget: EyeRow) => 'show' | 'hide' | undefined
  eyeLabel: (widget: EyeRow, name: string) => string
  eyePressed: (widget: EyeRow) => boolean
  hideAllSlugs: (widgets: readonly { slug: string, window?: string }[]) => string[]
  matchesQuery: (widget: { slug: string, title?: string }, query: string) => boolean
  partitionWidgets: <T extends { status: { kind: string } }>(widgets: readonly T[]) => { cards: T[], tiles: T[] }
  showAllSlugs: (widgets: readonly { slug: string, window?: string }[]) => string[]
  showsFilter: (count: number) => boolean
  tileFace: (widget: { status: { kind: string }, turnedOff?: boolean, window?: string }) => 'shown' | 'hidden' | 'off'
  tileLayout: (count: number) => { columns: number, lead: boolean, compact: boolean }
}

// The shell is a client project, so the host type check does not see its files. The spec loads the rules at run time.
const gridFile = fileURLToPath(new URL('../../../berberine/shell/src/main-widget/grid.ts', import.meta.url))
const grid = await import(gridFile) as Grid
const { eyeAction, eyeLabel, eyePressed, hideAllSlugs, matchesQuery } = grid
const { partitionWidgets, showAllSlugs, showsFilter, tileFace, tileLayout } = grid

const row = (slug: string, kind: string, window?: 'shown' | 'hidden', turnedOff?: true, minimised?: boolean) => ({
  slug,
  status: { kind },
  ...(window === undefined ? {} : { window }),
  ...(turnedOff === undefined ? {} : { turnedOff }),
  ...(minimised === undefined ? {} : { windowData: { minimised } }),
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
    expect(split.cards.map((widget) => widget.slug)).toEqual(['b', 'c'])
    expect(split.tiles.map((widget) => widget.slug)).toEqual(['a', 'd', 'e'])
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

  // dock.eye.rules: the eye hides a window that is open on screen, and shows a hidden or a minimised window.
  it('gives the eye of a shown, a hidden, a minimised, and an off widget its action', () => {
    expect(eyeAction(row('shown', 'live', 'shown'))).toBe('hide')
    expect(eyeAction(row('shown-not-minimised', 'live', 'shown', undefined, false))).toBe('hide')
    expect(eyeAction(row('hidden', 'live', 'hidden'))).toBe('show')
    expect(eyeAction(row('minimised', 'live', 'shown', undefined, true))).toBe('show')
    expect(eyeAction(row('hidden-minimised', 'live', 'hidden', undefined, true))).toBe('show')
    expect(eyeAction(row('off', 'turned-off'))).toBeUndefined()
    expect(eyeAction(row('off-minimised', 'safe-mode', 'shown', true, true))).toBeUndefined()
  })

  it('presses the eye only while the window is open on screen: shown and not minimised', () => {
    expect(eyePressed(row('shown', 'live', 'shown'))).toBe(true)
    expect(eyePressed(row('shown-not-minimised', 'live', 'shown', undefined, false))).toBe(true)
    expect(eyePressed(row('hidden', 'live', 'hidden'))).toBe(false)
    expect(eyePressed(row('minimised', 'live', 'shown', undefined, true))).toBe(false)
    expect(eyePressed(row('hidden-minimised', 'live', 'hidden', undefined, true))).toBe(false)
    expect(eyePressed(row('off', 'turned-off'))).toBe(false)
    expect(eyePressed(row('off-shown', 'safe-mode', 'shown', true))).toBe(false)
  })

  it('names the action of the eye in its label: Hide, Show, or Open', () => {
    expect(eyeLabel(row('shown', 'live', 'shown'), 'Sample')).toBe('Hide Sample')
    expect(eyeLabel(row('hidden', 'live', 'hidden'), 'Sample')).toBe('Show Sample')
    expect(eyeLabel(row('minimised', 'live', 'shown', undefined, true), 'Sample')).toBe('Open Sample')
    expect(eyeLabel(row('hidden-minimised', 'live', 'hidden', undefined, true), 'Sample')).toBe('Show Sample')
    expect(eyeLabel(row('off', 'turned-off'), 'Sample')).toBe('Sample has no window')
  })

  it('shows each hidden window and hides each shown window, and skips a widget with no window', () => {
    const widgets = [row('shown', 'live', 'shown'), row('hidden', 'live', 'hidden'), row('off', 'turned-off'), row('failed', 'failed', 'hidden'), row('minimised', 'live', 'shown', undefined, true)]
    // dock.eye.rules: Show all keeps its set, so it does not open a minimised window.
    expect(showAllSlugs(widgets)).toEqual(['hidden', 'failed'])
    expect(hideAllSlugs(widgets)).toEqual(['shown', 'minimised'])
  })
})
