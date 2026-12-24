import { afterEach, describe, expect, it, vi } from 'vitest'
import { planActions } from '../widget/seed/morning/src/plan-actions.ts'
import { createDay, dateOf, today, type State } from '../widget/seed/morning/src/state.ts'
import { named, scopeOf } from './widget-scope.ts'

const day = createDay({
  slot: {
    start: (ports) => ({
      values: Object.fromEntries(ports.map((port) => [port.id, port.start])),
      valuesRev: 0,
      slots: { main: { drawings: [], open: '', rev: 1, seen: { rev: 0, errors: [] } } },
    }),
  },
})
const yesterday: State = { ...day.initial, artDay: '2020-01-01', valuesRev: 4, values: { energy: 5, night: 26 } }

describe('Morning: a new day', () => {
  it('keeps the sunset of the user and resets only the energy', async () => {
    const w = scopeOf(yesterday)
    await day.edit(w, (state) => state)
    expect(w.state).toMatchObject({ artDay: today(), valuesRev: 5, values: { energy: 3, night: 26 } })
  })
})

describe('Morning: publish', () => {
  const { args, handler } = named(planActions(day), 'publish')
  const plan = (on: string) => ({ day: on, agenda: [{ time: '9:00', title: 'Call' }], ideas: [] })
  afterEach(() => { vi.useRealTimers() })

  it('refuses the plan of another day, names the right day, and keeps the state', async () => {
    const w = scopeOf(day.initial)
    await expect(handler(plan('2020-01-01'), w)).rejects.toThrow(`day: "${today()}"`)
    expect(w.state).toBe(day.initial)
  })

  it('takes the day before until 4 AM, and the new day after that', async () => {
    vi.useFakeTimers({ now: new Date(2026, 4, 5, 2) })
    const w = scopeOf(day.initial)
    await expect(handler(plan(dateOf(Date.now())), w)).rejects.toThrow('day: "2026-05-04"')
    await handler(plan('2026-05-04'), w)
    expect(w.state.agenda).toMatchObject({ day: '2026-05-04', items: [{ title: 'Call' }] })
    vi.setSystemTime(new Date(2026, 4, 5, 4))
    await expect(handler(plan('2026-05-05'), w)).resolves.toEqual({ day: '2026-05-05' })
  })

  it('describes the day with its 4 AM turn', () => {
    expect(args.shape.day.description).toContain('4 AM')
  })
})
