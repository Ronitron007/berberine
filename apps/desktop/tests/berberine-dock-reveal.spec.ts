import { describe, expect, it } from 'vitest'
import { dockLayout, dockPointer, type DockPointer } from '../src/berberine-dock-place.ts'
import { DOCK_HIDDEN, newsPeek, peekReveal, revealView, stepReveal, type DockReveal, type DockTimes } from '../src/berberine-dock-reveal.ts'

const area = { x: 0, y: 25, width: 1512, height: 920 }
const HIDDEN = { inView: false, shown: false, wide: false }
const WIDE = { inView: true, shown: true, wide: true }
const NARROW = { inView: true, shown: true, wide: false }

type Step = [now: number, pointer: DockPointer, menu?: boolean]
const steps = (hides: boolean) => (from: DockReveal, each: readonly Step[]) =>
  each.reduce<DockReveal>((state, [now, pointer, menu = false]) => stepReveal(state, { now, pointer, menu, hides }), from)
const run = steps(true)
const stay = steps(false)
const opened = run(DOCK_HIDDEN, [[0, 'edge'], [200, 'edge']])

describe('where the pointer is', () => {
  const { bounds } = dockLayout(area, 3, false)
  const middle = bounds.y + bounds.height / 2

  it('has an edge strip of the last 2 points of the work area, as high as the dock', () => {
    expect(dockPointer(bounds, { x: 1511, y: middle })).toBe('edge')
    expect(dockPointer(bounds, { x: 1510, y: middle })).toBe('edge')
    expect(dockPointer(bounds, { x: 1509, y: middle })).toBe('gap')
    expect(dockPointer(bounds, { x: 1511, y: bounds.y - 1 })).toBe('away')
    expect(dockPointer(bounds, { x: 1511, y: bounds.y + bounds.height })).toBe('away')
    expect(dockPointer(bounds, { x: 1512, y: middle })).toBe('away')
  })

  it('tells the dock from the gap between the dock and the right edge', () => {
    expect(dockPointer(bounds, { x: bounds.x, y: middle })).toBe('dock')
    expect(dockPointer(bounds, { x: bounds.x + bounds.width - 1, y: middle })).toBe('dock')
    expect(dockPointer(bounds, { x: bounds.x + bounds.width, y: middle })).toBe('gap')
    expect(dockPointer(bounds, { x: bounds.x - 1, y: middle })).toBe('away')
  })
})

describe('how the dock opens', () => {
  it('opens wide only after the pointer stays in the edge strip for 200 ms', () => {
    expect(revealView(run(DOCK_HIDDEN, [[0, 'edge'], [199, 'edge']]))).toEqual(HIDDEN)
    expect(revealView(opened)).toEqual(WIDE)
  })

  it('starts the dwell again after the pointer leaves the strip', () => {
    expect(revealView(run(DOCK_HIDDEN, [[0, 'edge'], [100, 'dock'], [200, 'edge'], [399, 'edge']]))).toEqual(HIDDEN)
    expect(revealView(run(DOCK_HIDDEN, [[0, 'edge'], [100, 'away'], [200, 'edge'], [400, 'edge']]))).toEqual(WIDE)
  })

  it('stays hidden for a pointer at the place of the dock that is not in the strip', () => {
    expect(revealView(run(DOCK_HIDDEN, [[0, 'dock'], [5000, 'dock']]))).toEqual(HIDDEN)
  })
})

describe('how the dock hides', () => {
  it('stays open for 300 ms after the pointer leaves, slides out wide for 200 ms, and then hides', () => {
    expect(revealView(run(opened, [[1000, 'away'], [1299, 'away']]))).toEqual(WIDE)
    expect(revealView(run(opened, [[1000, 'away'], [1300, 'away']]))).toEqual({ inView: true, shown: false, wide: true })
    expect(revealView(run(opened, [[1000, 'away'], [1300, 'away'], [1499, 'away']])).inView).toBe(true)
    expect(revealView(run(opened, [[1000, 'away'], [1300, 'away'], [1500, 'away']]))).toEqual(HIDDEN)
  })

  it('stays open for a pointer that comes back in the leave time, and counts the leave time again', () => {
    expect(revealView(run(opened, [[1000, 'away'], [1200, 'dock'], [1400, 'away'], [1699, 'away']]))).toEqual(WIDE)
  })

  it('opens again for a pointer that comes back during the slide', () => {
    expect(revealView(run(opened, [[1000, 'away'], [1300, 'away'], [1400, 'dock']]))).toEqual(WIDE)
  })

  it('stays open for a pointer in the gap and in the edge strip', () => {
    expect(revealView(run(opened, [[1000, 'gap'], [9000, 'edge'], [20_000, 'gap']]))).toEqual(WIDE)
  })

  it('stays open while the menu of an item is open', () => {
    const menu = run(opened, [[1000, 'away', true], [60_000, 'away', true]])
    expect(revealView(menu)).toEqual(WIDE)
    expect(revealView(run(menu, [[60_100, 'away'], [60_400, 'away'], [60_600, 'away']]))).toEqual(HIDDEN)
  })
})

describe('a dock that does not hide', () => {
  const resting = stay(DOCK_HIDDEN, [[0, 'away']])

  it('is narrow and in view at rest, with no end', () => {
    expect(revealView(resting)).toEqual(NARROW)
    expect(stay(resting, [[3_600_000, 'away']])).toBe(resting)
  })

  it('is wide at once for a pointer on it, and not for a pointer in the gap or at the edge', () => {
    expect(revealView(stay(resting, [[100, 'dock']]))).toEqual(WIDE)
    expect(revealView(stay(resting, [[100, 'gap'], [5000, 'edge']]))).toEqual(NARROW)
  })

  it('is narrow again 300 ms after the pointer leaves it, also into the gap, and never out of view', () => {
    const wide = stay(resting, [[100, 'dock']])
    for (const left of ['away', 'gap', 'edge'] as const) {
      expect(revealView(stay(wide, [[1000, left], [1299, left]]))).toEqual(WIDE)
      expect(stay(wide, [[1000, left], [1300, left]])).toBe(resting)
    }
  })

  it('stays wide while the menu of an item is open', () => {
    expect(revealView(stay(resting, [[100, 'dock'], [200, 'away', true], [60_000, 'away', true]]))).toEqual(WIDE)
  })

  it('comes into view from each state of a dock that hides, and slides out narrow when it must hide again', () => {
    const closing = run(opened, [[1000, 'away'], [1300, 'away']])
    for (const state of [DOCK_HIDDEN, run(DOCK_HIDDEN, [[0, 'edge']]), peekReveal(DOCK_HIDDEN, 0, 1500), closing]) expect(stay(state, [[1350, 'away']])).toBe(resting)
    expect(revealView(run(resting, [[2000, 'away']]))).toEqual({ inView: true, shown: false, wide: false })
    expect(revealView(run(resting, [[2000, 'away'], [2200, 'away']]))).toEqual(HIDDEN)
  })
})

describe('a peek', () => {
  it('is narrow, and slides out narrow at its end', () => {
    const peek = peekReveal(DOCK_HIDDEN, 0, 1500)
    expect(revealView(run(peek, [[1499, 'away']]))).toEqual(NARROW)
    expect(revealView(run(peek, [[1500, 'away']]))).toEqual({ inView: true, shown: false, wide: false })
    expect(revealView(run(peek, [[1500, 'away'], [1700, 'away']]))).toEqual(HIDDEN)
  })

  it('becomes the wide dock when the pointer comes on it', () => {
    expect(revealView(run(peekReveal(DOCK_HIDDEN, 0, 1500), [[700, 'dock']]))).toEqual(WIDE)
  })

  it('gets longer by a second peek, and never shorter', () => {
    const attention = peekReveal(DOCK_HIDDEN, 0, 3000)
    expect(revealView(run(peekReveal(attention, 100, 1500), [[2999, 'away']]))).toEqual(NARROW)
    expect(revealView(run(peekReveal(peekReveal(DOCK_HIDDEN, 0, 1500), 1000, 1500), [[2499, 'away']]))).toEqual(NARROW)
  })

  it('does not make an open dock narrow, and keeps a dock in view that the pointer just left', () => {
    expect(revealView(peekReveal(opened, 1000, 3000))).toEqual(WIDE)
    expect(revealView(run(peekReveal(run(opened, [[1000, 'away']]), 1100, 3000), [[4099, 'away']]))).toEqual(WIDE)
  })

  it('brings the dock back during the slide, with the width that it has', () => {
    const wide = run(opened, [[1000, 'away'], [1300, 'away']])
    const narrow = run(peekReveal(DOCK_HIDDEN, 0, 1500), [[1500, 'away']])
    expect(revealView(peekReveal(wide, 1400, 1500))).toEqual(WIDE)
    expect(revealView(peekReveal(narrow, 1600, 1500))).toEqual(NARROW)
  })
})

describe('the news that gives a peek', () => {
  const NOW = 100_000
  const item = (minimisedAt?: number, attentionAt?: number): DockTimes => ({ slug: 'sample', minimisedAt, attentionAt })
  const none = new Set<string>()
  const docked = new Set(['sample'])

  it('gives 1.5 s for a fresh minimise and 3 s for a fresh attention', () => {
    expect(newsPeek([item(NOW - 10)], none, new Map(), NOW)).toBe(1500)
    expect(newsPeek([item(NOW - 60_000, NOW - 10)], docked, new Map(), NOW)).toBe(3000)
    expect(newsPeek([item(NOW - 10, NOW - 10)], none, new Map(), NOW)).toBe(3000)
  })

  it('gives none for a value older than 5 s and for an item with no time', () => {
    expect(newsPeek([item(NOW - 5001, NOW - 5001), { ...item(), slug: 'old' }], none, new Map(), NOW)).toBe(0)
    expect(newsPeek([item(NOW - 5000)], none, new Map(), NOW)).toBe(1500)
  })

  it('gives one peek for each value, also when the item goes and comes back with the same value', () => {
    const known = new Map<string, DockTimes>()
    expect(newsPeek([item(NOW, NOW)], none, known, NOW)).toBe(3000)
    expect(newsPeek([item(NOW, NOW)], docked, known, NOW + 10)).toBe(0)
    newsPeek([], docked, known, NOW + 20)
    expect(newsPeek([item(NOW, NOW)], none, known, NOW + 30)).toBe(0)
    expect(newsPeek([item(NOW + 40)], none, known, NOW + 40)).toBe(1500)
  })

  it('gives none when a widget in the dock gets a new minimisedAt', () => {
    const known = new Map<string, DockTimes>()
    newsPeek([item(NOW)], none, known, NOW)
    expect(newsPeek([item(NOW + 30)], docked, known, NOW + 40)).toBe(0)
  })
})
