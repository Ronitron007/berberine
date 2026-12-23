// listen_loop.shown: a slot draw or edit through widget_call waits for the page, and answers at once when no page can.
// Run: corepack pnpm exec vitest run --root berberine/mcp tests/shown.test.ts
import { describe, expect, it } from 'vitest'
import { hasSlot, shownAnswer, slotSeen, type ShownDeps } from '../src/shown.ts'

type Change = { slug: string, kind: string, action?: string }

/** A host with one slot widget, `w`, at rev 2 with nothing seen. `seeLater` makes the page report `rev` after `ms`. */
function host(options: { minimised?: boolean, hasWindows?: boolean, waitMs?: number } = {}) {
  let state: unknown = { values: {}, valuesRev: 0, slots: { main: { drawings: [], open: 'A', rev: 2, seen: { rev: 0, errors: [] } } } }
  const listeners = new Set<(change: Change) => void>()
  const deps: ShownDeps = {
    state: () => state,
    minimised: () => options.minimised ?? false,
    hasWindows: options.hasWindows ?? true,
    listen: (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    stop: new AbortController().signal,
    waitMs: options.waitMs ?? 1000,
  }
  const see = (rev: number, errors: string[]): void => {
    state = { ...(state as object), slots: { main: { drawings: [], open: 'A', rev: 2, seen: { rev, errors } } } }
    for (const fn of [...listeners]) fn({ slug: 'w', kind: 'state', action: 'seen' })
  }
  return { deps, see, listeners, setState: (next: unknown) => { state = next } }
}

const signal = new AbortController().signal

describe('listen_loop.shown', () => {
  it('waits for the seen of the new rev and gives the errors of the page', async () => {
    const h = host()
    const answer = shownAnswer(h.deps, 'w', {}, { rev: 2, validated: true }, signal)
    setTimeout(() => { h.see(1, ['old']) }, 10)
    setTimeout(() => { h.see(2, ['Knob: a render error']) }, 30)
    expect(await answer).toEqual({ rev: 2, validated: true, shown: true, errors: ['Knob: a render error'] })
    expect(h.listeners.size).toBe(0)
  })

  it('answers at once when the page already saw the rev', async () => {
    const h = host()
    h.see(2, [])
    expect(await shownAnswer(h.deps, 'w', { slot: 'main' }, { rev: 2, validated: true }, signal)).toEqual({ rev: 2, validated: true, shown: true, errors: [] })
  })

  it('answers at once for a minimised window and for a host with no windows', async () => {
    const started = Date.now()
    expect(await shownAnswer(host({ minimised: true }).deps, 'w', {}, { rev: 2, validated: true }, signal)).toEqual({ rev: 2, validated: true, shown: false, why: 'minimised', nextStep: expect.stringMatching(/window_set with minimised false.*in the dock/) })
    expect(await shownAnswer(host({ hasWindows: false }).deps, 'w', {}, { rev: 2, validated: true }, signal)).toEqual({ rev: 2, validated: true, shown: false, why: 'no window', nextStep: expect.stringContaining('in the chat') })
    expect(Date.now() - started).toBeLessThan(200)
  })

  it('gives "not shown yet" when the page does not report in time', async () => {
    const h = host({ waitMs: 50 })
    const started = Date.now()
    expect(await shownAnswer(h.deps, 'w', {}, { rev: 2, validated: true }, signal)).toEqual({ rev: 2, validated: true, shown: false, why: 'not shown yet', nextStep: expect.stringContaining('widget_screenshot') })
    expect(Date.now() - started).toBeGreaterThanOrEqual(45)
    expect(h.listeners.size).toBe(0)
  })

  it('gives back the answer of a widget that is not a slot widget, or an answer with no rev', async () => {
    const h = host()
    h.setState({ count: 1 })
    expect(await shownAnswer(h.deps, 'w', {}, { rev: 2 }, signal)).toEqual({ rev: 2 })
    expect(await shownAnswer(host().deps, 'w', {}, 'drawn', signal)).toBe('drawn')
  })

  it('stops at once when a newer rev supersedes the wait', async () => {
    const h = host({ waitMs: 2000 })
    const started = Date.now()
    const answer = shownAnswer(h.deps, 'w', {}, { rev: 2, validated: true }, signal)
    setTimeout(() => { h.see(3, []) }, 15)
    expect(await answer).toEqual({ rev: 2, validated: true, shown: false, why: 'not shown yet', nextStep: expect.stringContaining('widget_screenshot') })
    expect(Date.now() - started).toBeLessThan(300)
    expect(h.listeners.size).toBe(0)
  })

  it('stops cleanly when the widget is removed mid-wait instead of throwing', async () => {
    const h = host({ waitMs: 2000 })
    let gone = false
    const deps: ShownDeps = {
      ...h.deps,
      state: (slug) => {
        if (gone) throw new Error(`unknown widget ${slug}`)
        return h.deps.state(slug)
      },
    }
    const started = Date.now()
    const answer = shownAnswer(deps, 'w', {}, { rev: 2, validated: true }, signal)
    setTimeout(() => {
      gone = true
      for (const fn of [...h.listeners]) fn({ slug: 'w', kind: 'removed' })
    }, 15)
    expect(await answer).toEqual({ rev: 2, validated: true, shown: false, why: 'not shown yet', nextStep: expect.stringContaining('widget_screenshot') })
    expect(Date.now() - started).toBeLessThan(300)
    expect(h.listeners.size).toBe(0)
  })
})

describe('slotSeen and hasSlot', () => {
  it('read slot state, and nothing from other state', () => {
    const state = { slots: { main: { rev: 3, seen: { rev: 3, errors: ['e', 4] } } } }
    expect(slotSeen(state, 'main')).toEqual({ rev: 3, errors: ['e'] })
    expect(slotSeen(state, 'other')).toBeUndefined()
    expect(slotSeen({ count: 1 }, 'main')).toBeUndefined()
    expect(hasSlot(state)).toBe(true)
    expect(hasSlot({ count: 1 })).toBe(false)
    expect(hasSlot(null)).toBe(false)
  })
})
