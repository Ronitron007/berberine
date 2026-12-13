/**
 * The row rules of the Widgets tab (main_widget.widgets.list): the filter, the status that needs attention, and the eye
 * of a row (dock.eye.rules). The groups have their own spec, berberine/shell/tests/groups.spec.mjs.
 */
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** The fields of a row that the eye reads. */
interface EyeRow {
  status: { kind: string }
  turnedOff?: boolean
  window?: string
  windowData?: { minimised?: boolean }
}

/** The rules of `berberine/shell/src/main-widget/grid.ts` that this spec calls. */
interface Grid {
  eyeAction: (widget: EyeRow) => 'show' | 'hide' | undefined
  eyeLabel: (widget: EyeRow, name: string) => string
  eyePressed: (widget: EyeRow) => boolean
  matchesQuery: (widget: { slug: string; title?: string }, query: string) => boolean
  isCardStatus: (kind: string) => boolean
  showsFilter: (count: number) => boolean
}

// The shell is a client project, so the host type check does not see its files. The spec loads the rules at run time.
const gridFile = fileURLToPath(new URL('../../../berberine/shell/src/main-widget/grid.ts', import.meta.url))
const grid = await import(gridFile) as Grid
const { eyeAction, eyeLabel, eyePressed, isCardStatus, matchesQuery, showsFilter } = grid

const row = (slug: string, kind: string, window?: 'shown' | 'hidden', turnedOff?: true, minimised?: boolean) => ({
  slug,
  status: { kind },
  ...(window === undefined ? {} : { window }),
  ...(turnedOff === undefined ? {} : { turnedOff }),
  ...(minimised === undefined ? {} : { windowData: { minimised } }),
})

describe('the rows of the Widgets tab (main_widget.widgets.list)', () => {
  it('shows the filter only above ten widgets, and the filter matches the title or the slug', () => {
    expect(showsFilter(10)).toBe(false)
    expect(showsFilter(11)).toBe(true)
    expect(matchesQuery({ slug: 'pomodoro', title: 'Pomodoro' }, ' POMO ')).toBe(true)
    expect(matchesQuery({ slug: 'timer', title: 'Pomodoro' }, 'pomo')).toBe(true)
    expect(matchesQuery({ slug: 'sample' }, 'pomo')).toBe(false)
    expect(matchesQuery({ slug: 'sample', title: 'Sample' }, '   ')).toBe(true)
  })

  it('gives a failed widget and a widget of safe mode the status that needs attention', () => {
    expect(isCardStatus('failed')).toBe(true)
    expect(isCardStatus('safe-mode')).toBe(true)
    expect(isCardStatus('live')).toBe(false)
    expect(isCardStatus('turned-off')).toBe(false)
  })

  it('gives the eye of a widget that is off no action, and shows or hides the window of each other widget', () => {
    expect(eyeAction(row('a', 'live', 'shown'))).toBe('hide')
    expect(eyeAction(row('b', 'live', 'hidden'))).toBe('show')
    expect(eyeAction(row('c', 'turned-off'))).toBeUndefined()
    expect(eyeAction(row('d', 'safe-mode', 'hidden', true))).toBeUndefined()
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
})
