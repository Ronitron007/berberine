import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

interface EyeRow {
  status: { kind: string }
  turnedOff?: boolean
  windowData?: { minimised?: boolean }
}

interface Grid {
  eyeAction: (widget: EyeRow) => 'open' | 'minimise' | undefined
  eyeLabel: (widget: EyeRow, name: string) => string
  eyePressed: (widget: EyeRow) => boolean
  matchesQuery: (widget: { slug: string; title?: string }, query: string) => boolean
  isCardStatus: (kind: string) => boolean
  showsFilter: (count: number) => boolean
}

const gridFile = fileURLToPath(new URL('../../../berberine/shell/src/main-widget/grid.ts', import.meta.url))
const grid = await import(gridFile) as Grid
const { eyeAction, eyeLabel, eyePressed, isCardStatus, matchesQuery, showsFilter } = grid

const row = (slug: string, kind: string, minimised?: boolean, turnedOff?: true) => ({
  slug,
  status: { kind },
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

  it('gives the eye of a window on screen, a minimised window, and a widget with no window its action', () => {
    expect(eyeAction(row('a', 'live', false))).toBe('minimise')
    expect(eyeAction(row('b', 'live', true))).toBe('open')
    expect(eyeAction(row('c', 'turned-off'))).toBeUndefined()
    expect(eyeAction(row('d', 'safe-mode', true, true))).toBeUndefined()
    expect(eyeAction(row('e', 'failed'))).toBeUndefined()
  })

  it('presses the eye only while the window is open on screen', () => {
    expect(eyePressed(row('a', 'live', false))).toBe(true)
    expect(eyePressed(row('b', 'live', true))).toBe(false)
    expect(eyePressed(row('c', 'turned-off'))).toBe(false)
    expect(eyePressed(row('d', 'safe-mode', false, true))).toBe(false)
  })

  it('names the action of the eye in its label: Minimise or Open', () => {
    expect(eyeLabel(row('a', 'live', false), 'Sample')).toBe('Minimise Sample')
    expect(eyeLabel(row('b', 'live', true), 'Sample')).toBe('Open Sample')
    expect(eyeLabel(row('c', 'turned-off'), 'Sample')).toBe('Sample has no window')
  })
})
