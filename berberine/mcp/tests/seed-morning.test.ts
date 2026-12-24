import { describe, expect, it } from 'vitest'
import { createDay, today, type State } from '../widget/seed/morning/src/state.ts'
import { scopeOf } from './widget-scope.ts'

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
