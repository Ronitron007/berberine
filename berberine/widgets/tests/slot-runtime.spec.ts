import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { SLOT_CATALOG_ENV } from '../src/composable/index.ts'
import type { FlatState } from '../src/composable/index.ts'
import { CUSTOM, LAB, LAB_PORTS, LAB_REV, OPEN_TEXT, slotRuntime, START, TTL_MS } from './slot-harness.ts'

vi.mock('node:worker_threads', async original => ({
  ...await original<typeof import('node:worker_threads')>(),
  Worker: class { unref(): void {} on(): void {} postMessage(): void {} terminate(): void {} },
}))

const host = slotRuntime()
const { call, answer, data, record, storageRev, refused } = host
const hashOf = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const synth = async (): Promise<void> => {
  await host.boot()
  await host.widget('synth', { extra: CUSTOM })
}

describe('S4: a refused draw throws, so the state and the storage rev stay as they were', () => {
  it.each([
    ['text that is not complete', 'root = Card([Knob("cutoff")', /not complete/],
    ['an unknown component', 'root = Card([Toggle("arrows")])', /unknown-component/],
    ['an unknown port', 'root = Card([Knob("nope")])', /there is no port "nope"/],
    ['a port in a variable', 'root = Card([Knob($p)])\n$p = "cutoff"', /not an expression or a variable/],
    ['an unknown action', 'root = Card([TextContent("x")])\nq = Query("nope", {})', /names no action/],
  ])('refuses %s', async (_name, screen, error) => {
    await synth()
    await call('synth', 'draw', { name: 'A', screen: 'root = Card([Knob("cutoff")])' })
    await refused('synth', 'draw', { name: 'B', screen }, error)
    expect((await data('synth')).slots.main?.drawings.map((drawing) => drawing.name)).toEqual(['A'])
  })
})

describe('S4: the diagnostics of the parser, not its errors alone', () => {
  it('refuses a fallback root, incomplete text, an unresolved name, and an edit of ???, and keeps the slot, its drawing, and the storage rev', async () => {
    await synth()
    await call('synth', 'draw', { name: 'A', screen: 'root = Card([a])\na = Knob("cutoff")' })
    await call('synth', 'set', { values: { cutoff: 0.9 } })
    const kept = (await data('synth')).slots.main
    await refused('synth', 'draw', { name: 'A', screen: 'box = Card([])' }, /no root statement/)
    await refused('synth', 'draw', { name: 'A', screen: 'root = Card([TextContent("hi")' }, /not complete/)
    await refused('synth', 'draw', { name: 'A', screen: 'root = Card([missing])' }, /missing/)
    await refused('synth', 'edit', { change: '???' }, /no statement/)
    expect((await data('synth')).slots.main).toEqual(kept)
    expect(kept?.drawings[0]).toMatchObject({ text: 'root = Card([a])\na = Knob("cutoff")', before: START })
  })
})

describe('S4: Query names a query and Mutation names a mutation, of the live actions of the widget', () => {
  const text = (tool: string): string => `root = Card([TextContent("x")])\nq = ${tool}`
  it('refuses Query("reset"), Mutation("guide"), and Query("customMutation"), and takes Query("get") and Query("customQuery")', async () => {
    await synth()
    await refused('synth', 'draw', { name: 'A', screen: text('Query("reset", {})') }, /Query\("reset"\) names a mutation/)
    await refused('synth', 'draw', { name: 'A', screen: text('Mutation("guide", {})') }, /Mutation\("guide"\) names a query/)
    await refused('synth', 'draw', { name: 'A', screen: text('Query("customMutation", {})') }, /names a mutation/)
    expect(await answer('synth', 'draw', { name: 'A', screen: text('Query("get", {})') })).toEqual({ rev: 2, validated: true })
    expect(await answer('synth', 'draw', { name: 'B', screen: text('Query("customQuery", {})') })).toEqual({ rev: 3, validated: true })
  })

  it.each([true, false])('rechecks saved queries on restart and recovers when the query returns (catalog %s)', async (available) => {
    const extra = [...CUSTOM]
    const mutation = vi.fn(() => 'changed')
    await host.boot()
    await host.widget('synth', { extra })
    const screen = text('Query("customQuery", {})')
    await call('synth', 'draw', { name: 'A', screen })
    const saved = structuredClone(record('synth')?.data)
    if (!available) vi.stubEnv(SLOT_CATALOG_ENV, host.files.missing)
    extra[1] = { name: 'customQuery', kind: 'mutation', handler: mutation }
    await host.restart()
    await host.live('synth')
    const error = expect.stringMatching(available ? /names a mutation/ : /slot-catalog-unavailable/)
    expect((await data('synth')).slots.main?.drawings[0]).toMatchObject({ text: screen, validated: false, validationErrors: [error] })
    expect(mutation).not.toHaveBeenCalled()
    await call('synth', 'measured', { readings: {} })
    expect(record('synth')?.data).toMatchObject({ slots: (saved as { slots: object }).slots })
    extra.splice(0, extra.length, ...CUSTOM)
    await host.restart()
    await host.live('synth')
    expect((await data('synth')).slots.main?.drawings[0]).toMatchObject({ text: screen, validated: true, validationErrors: [] })
  })

  it('refuses an edit whose merged program brings in Query("reset")', async () => {
    await synth()
    await call('synth', 'draw', { name: 'A', screen: 'root = Card([a])\na = TextContent("x")' })
    await refused('synth', 'edit', { change: 'a = TextContent(q.values)\nq = Query("reset", {})' }, /names a mutation/)
  })

  it('reads a stored legacy drawing with Query("reset") as validated false, with the kind error', async () => {
    const old: FlatState = {
      values: START, open: 'Old', slotRev: 4, seen: { rev: 4, errors: [] },
      drawings: [{ name: 'Old', text: 'root = Card([TextContent("Ready")])\nq = Query("reset", {})', before: START }],
    }
    await host.boot({ state: { synth: { rev: 9, data: old } } })
    await host.widget('synth', { extra: CUSTOM })
    expect((await data('synth')).slots.main?.drawings[0]).toMatchObject({ name: 'Old', validated: false, validationErrors: [expect.stringMatching(/Query\("reset"\) names a mutation/)] })
  })
})

describe('S4: edit checks the merged program', () => {
  it('takes a fragment that is valid only after the merge, and refuses one that breaks the merged program', async () => {
    await synth()
    await call('synth', 'draw', { name: 'A', screen: 'root = Card([a])\na = Knob("cutoff")' })
    await call('synth', 'set', { values: { drive: 7 } })
    expect(await answer('synth', 'edit', { change: 'a = Knob("drive", "Drive")' })).toEqual({ rev: 3, validated: true })
    const drawing = (await data('synth')).slots.main?.drawings[0]
    expect(drawing).toEqual({ name: 'A', text: 'root = Card([a])\na = Knob("drive", "Drive")', before: START, rev: 3, validated: true, validationErrors: [] })
    await refused('synth', 'edit', { change: 'root = Card([a, b])' }, /b/)
    await refused('synth', 'edit', { change: 'a = Knob("nope")' }, /there is no port "nope"/)
  })
})

describe('a stale edit: rev of the last draw of the agent', () => {
  it('refuses an edit with rev 5 after a draw of the same name made rev 6, and keeps the drawing', async () => {
    await synth()
    await call('synth', 'draw', { name: 'A', screen: 'root = Card([a])\na = Knob("cutoff")' })
    await call('synth', 'draw', { name: 'B', screen: 'root = Card([Knob("drive")])' })
    await call('synth', 'draw', { name: 'C', screen: 'root = Card([OnOff("arrows")])' })
    await call('synth', 'open', { name: 'A' })
    expect((await data('synth')).slots.main).toMatchObject({ open: 'A', rev: 5 })
    await call('synth', 'draw', { name: 'A', screen: 'root = Card([a])\na = Fader("cutoff")' })
    await refused('synth', 'edit', { change: 'a = Knob("drive")', rev: 5 }, /rev 5[\s\S]*rev 6/)
    expect((await data('synth')).slots.main?.drawings.find((drawing) => drawing.name === 'A')?.text).toBe('root = Card([a])\na = Fader("cutoff")')
    expect(await answer('synth', 'edit', { change: 'a = Knob("drive")', rev: 6 })).toEqual({ rev: 7, validated: true })
  })
})

describe('a drawing that is there stays until someone takes it out', () => {
  it('refuses a seventh drawing with the names of the six, and takes it after a drop', async () => {
    await synth()
    const screen = 'root = Card([Knob("cutoff")])'
    const names = ['A', 'B', 'C', 'D', 'E', 'F']
    for (const name of names) await call('synth', 'draw', { name, screen })
    await refused('synth', 'draw', { name: 'G', screen }, /slot is full.*"A", "B", "C", "D", "E", "F".*Ask the user/)
    await call('synth', 'draw', { name: 'A', screen })
    await call('synth', 'drop', { name: 'B' })
    await call('synth', 'draw', { name: 'G', screen })
    expect((await data('synth')).slots.main?.drawings.map((drawing) => drawing.name)).toEqual(['A', 'C', 'D', 'E', 'F', 'G'])
  })
})

describe('an edit after the user opened another drawing', () => {
  const opened = async (): Promise<number> => {
    await synth()
    await call('synth', 'draw', { name: 'A', screen: 'root = Card([a])\na = Knob("cutoff")' })
    const { rev } = await answer<{ rev: number }>('synth', 'draw', { name: 'B', screen: 'root = Card([a])\na = Knob("cutoff")' })
    await call('synth', 'open', { name: 'A' })
    return rev
  }
  const texts = async (): Promise<string[] | undefined> => (await data('synth')).slots.main?.drawings.map((drawing) => drawing.text.includes('drive') ? 'changed' : 'same')

  it('changes the drawing of the name, and opens it; with no name, it says how to go on', async () => {
    const rev = await opened()
    await refused('synth', 'edit', { change: 'a = Knob("drive")', rev }, /after rev 3.*"A" open.*the same rev and with name.*"B" has rev 3/)
    await call('synth', 'edit', { change: 'a = Knob("drive")', name: 'B', rev })
    expect(await texts()).toEqual(['same', 'changed'])
    expect((await data('synth')).slots.main?.open).toBe('B')
  })

  it('changes the drawing of the name, and refuses one that changed after the rev', async () => {
    const rev = await opened()
    await call('synth', 'edit', { change: 'a = Fader("cutoff")', name: 'B' })
    await refused('synth', 'edit', { change: 'a = Knob("drive")', name: 'B', rev }, /"B" changed after rev 3, at rev 5/)
    await refused('synth', 'edit', { change: 'a = Knob("drive")', rev }, /after rev 3.*rev 5.*Call get/)
    await call('synth', 'edit', { change: 'a = Knob("drive")', name: 'A', rev })
    expect(await texts()).toEqual(['changed', 'same'])
  })
})

describe('S2: the slot id', () => {
  it('uses main with no slot and with slot main, and refuses another id with the list of ids', async () => {
    await synth()
    expect(await answer('synth', 'draw', { name: 'A', screen: 'root = Card([Knob("cutoff")])' })).toEqual({ rev: 2, validated: true })
    expect(await answer('synth', 'draw', { name: 'B', screen: 'root = Card([Knob("drive")])', slot: 'main' })).toEqual({ rev: 3, validated: true })
    await refused('synth', 'draw', { name: 'C', screen: 'root = Card([Knob("cutoff")])', slot: 'other' }, /"other"[\s\S]*\["main"\]/)
    await expect(call('synth', 'open', { name: 'A', slot: 'other' })).rejects.toThrow(/\["main"\]/)
    const state = await data('synth')
    expect(Object.keys(state.slots)).toEqual(['main'])
    expect(state.slots.main?.drawings.map((drawing) => drawing.name)).toEqual(['A', 'B'])
  })
})

describe('valuesRev: one more for each write of the values, with the whole committed values', () => {
  it('raises valuesRev by one for each set and reset, in the same commit, and answers the whole clamped values', async () => {
    await synth()
    expect((await data('synth')).valuesRev).toBe(0)
    const rev = storageRev('synth')
    expect(await answer('synth', 'set', { values: { cutoff: 7 } })).toEqual({ values: { ...START, cutoff: 1 }, valuesRev: 1 })
    expect(storageRev('synth')).toBe(rev + 1)
    expect(await answer('synth', 'set', { values: { drive: -3, mode: 'hard' } })).toEqual({ values: { ...START, cutoff: 1, drive: 0, mode: 'hard' }, valuesRev: 2 })
    const state = await data('synth')
    expect({ values: state.values, valuesRev: state.valuesRev }).toEqual({ values: { ...START, cutoff: 1, drive: 0, mode: 'hard' }, valuesRev: 2 })
    expect(await answer('synth', 'reset')).toEqual({ values: START, valuesRev: 3 })
    expect(storageRev('synth')).toBe(rev + 3)
  })

  it('keeps valuesRev for draw, edit, open, drop, seen, and measured', async () => {
    await synth()
    await call('synth', 'set', { values: { cutoff: 0.2 } })
    await call('synth', 'draw', { name: 'A', screen: 'root = Card([a])\na = Knob("cutoff")' })
    await call('synth', 'edit', { change: 'a = Knob("drive")' })
    await call('synth', 'draw', { name: 'B', screen: 'root = Card([Knob("drive")])' })
    await call('synth', 'open', { name: 'A' })
    await call('synth', 'drop', { name: 'B' })
    await call('synth', 'seen', { rev: (await data('synth')).slots.main?.rev, errors: [] })
    await call('synth', 'measured', { readings: { level: 'high' } })
    expect((await data('synth')).valuesRev).toBe(1)
  })

  it('refuses a set of an unknown port or a wrong value', async () => {
    await synth()
    await refused('synth', 'set', { values: { nope: 1 } }, /there is no port "nope"/)
    await refused('synth', 'set', { values: { mode: 'loud' } }, /mode takes one of soft, hard/)
  })
})

describe('listen_loop.shown: the slot has no look action', () => {
  it('refuses look as an unknown action, and get gives the slot and what the page saw', async () => {
    await synth()
    await expect(call('synth', 'look', {})).rejects.toMatchObject({ code: 'unknown-action' })
    expect((await data('synth')).slots.main?.seen).toEqual({ rev: 0, errors: [] })
  })
})

describe('S7b: seen stores what the page found for the rev of the slot', () => {
  it('keeps seen after a draw with no page, ignores an old rev, and stores the errors of the current rev', async () => {
    await synth()
    const { rev } = await answer<{ rev: number }>('synth', 'draw', { name: 'A', screen: 'root = Card([Knob("cutoff")])' })
    expect((await data('synth')).slots.main).toMatchObject({ open: 'A', rev, seen: { rev: 0, errors: [] } })
    await call('synth', 'seen', { rev: rev - 1, errors: ['old'] })
    expect((await data('synth')).slots.main?.seen).toEqual({ rev: 0, errors: [] })
    await call('synth', 'seen', { rev, errors: ['Knob: a render error'] })
    expect((await data('synth')).slots.main?.seen).toEqual({ rev, errors: ['Knob: a render error'] })
  })

  it('gives validated false and the errors for a stored legacy drawing that fails the check', async () => {
    const old: FlatState = { values: START, open: 'Old', slotRev: 2, seen: { rev: 2, errors: [] }, drawings: [{ name: 'Old', text: 'root = Card([Knob("gone")])', before: START }] }
    await host.boot({ state: { synth: { rev: 3, data: old } } })
    await host.widget('synth')
    const main = (await data('synth')).slots.main
    expect(main).toMatchObject({ open: 'Old', rev: 2 })
    expect(main?.drawings[0]).toMatchObject({ validated: false, validationErrors: [expect.stringMatching(/there is no port "gone"/)] })
  })
})

describe('S10: reads normalize flat state, and the stored record does not change', () => {
  it('shows slots.main and OnOff on the first get, with no write', async () => {
    await host.lab()
    const before = JSON.stringify(record('lab'))
    const state = await data('lab')
    expect(state.valuesRev).toBe(0)
    expect(state.values).toEqual(LAB.values)
    expect(state.readings).toEqual(LAB.readings)
    expect(state.slots.main).toMatchObject({ open: LAB.open, rev: 13 })
    expect(state.slots.main?.drawings.map((drawing) => drawing.validated)).toEqual([true, true])
    expect(state.slots.main?.drawings[1]?.text).toBe(OPEN_TEXT)
    expect(state.slots.main?.seen.rev).toBe(13)
    expect(storageRev('lab')).toBe(LAB_REV)
    expect(JSON.stringify(record('lab'))).toBe(before)
    expect(record('lab')?.data).toEqual(LAB)
  })
})

describe('S10: the first mutation stores the nested state in one write', () => {
  it('stores nested at the first set, keeps it through a restart, and keeps the live write marks of both kinds', async () => {
    const now = Date.now()
    const replayed = { args: { values: { speed: 0.5 } }, result: { speed: 0.5 } }
    const [saved, lost, expired] = ['saved', 'lost', 'expired'].map((requestId) => hashOf(['agent', requestId])) as [string, string, string]
    const mark = (args: unknown, at: number, rev: number): { hash: string, at: number, rev: number } => ({ hash: hashOf(['lab', 'set', args]), at, rev })
    await host.boot({
      state: { lab: { rev: LAB_REV, data: structuredClone(LAB), requests: {
        [saved]: mark(replayed.args, now - 1_000, 78), [lost]: mark({ values: { twin: 0.2 } }, now - 1_000, 77), [expired]: mark({ values: { dust: 0.1 } }, now - 2 * TTL_MS, 70),
      } } },
      requests: { [saved]: { hash: hashOf(['lab', 'set', replayed.args]), at: now - 1_000, outcome: { ok: true, result: replayed.result, rev: 78 } } },
    })
    await host.widget('lab', { ports: LAB_PORTS })
    expect(Object.keys(record('lab')?.requests ?? {}).sort()).toEqual([saved, lost].sort())
    expect(record('lab')?.data).toEqual(LAB)
    const rev = storageRev('lab')
    expect(await answer('lab', 'set', { values: { gravity: 2 } })).toMatchObject({ values: { ...LAB.values, gravity: 2 }, valuesRev: 1 })
    expect(storageRev('lab')).toBe(rev + 1)
    const nested = record('lab')
    expect(nested?.data).toMatchObject({ valuesRev: 1, slots: { main: { open: LAB.open, rev: 13 } } })
    expect(nested?.data).not.toHaveProperty('drawings')
    expect(Object.keys(nested?.requests ?? {}).sort()).toEqual([saved, lost].sort())

    await host.restart()
    await host.live('lab')
    await data('lab')
    expect(storageRev('lab')).toBe(rev + 1)
    expect(JSON.stringify(record('lab'))).toBe(JSON.stringify(nested))
    expect(await call('lab', 'set', replayed.args, 'saved')).toEqual({ result: replayed.result, rev: 78, replayed: true })
    expect(await call('lab', 'set', { values: { twin: 0.2 } }, 'lost')).toEqual({ result: null, rev: 77, replayed: true, resultLost: true })
    expect(storageRev('lab')).toBe(rev + 1)
  })

  it.each([
    ['seen, from a page that was already open', 'seen', { rev: 13, errors: [] }, LAB.readings],
    ['measured', 'measured', { readings: { outcome: 'orbit', shape: 'circle', year: '1' } }, { outcome: 'orbit', shape: 'circle', year: '1' }],
  ])('stores nested at the first %s, with each drawing, before, value, and reading of the old state', async (_name, action, args, readings) => {
    await host.lab()
    await call('lab', action, args)
    expect(storageRev('lab')).toBe(LAB_REV + 1)
    const stored = record('lab')?.data as Record<string, unknown>
    expect(Object.keys(stored).sort()).toEqual(['readings', 'slots', 'values', 'valuesRev'])
    expect(stored).toEqual({
      values: LAB.values,
      valuesRev: 0,
      readings,
      slots: { main: {
        drawings: LAB.drawings.map((drawing, index) => ({ name: drawing.name, text: index === 1 ? OPEN_TEXT : drawing.text, before: drawing.before, checkedAgainst: expect.any(String), validated: true, validationErrors: [] })),
        open: LAB.open, rev: 13, seen: { rev: 13, errors: [] },
      } },
    })
  })
})

describe('the slot catalog is missing or made for another lang-core', () => {
  it('refuses draw and edit with slot-catalog-unavailable, and the other actions still work on nested state', async () => {
    vi.stubEnv(SLOT_CATALOG_ENV, host.files.missing)
    await synth()
    await refused('synth', 'draw', { name: 'A', screen: 'root = Card([Knob("cutoff")])' }, /^slot-catalog-unavailable: .*none\.json/)
    await refused('synth', 'edit', { change: 'a = Knob("cutoff")' }, /^slot-catalog-unavailable/)
    expect(await answer('synth', 'set', { values: { cutoff: 0.1 } })).toEqual({ values: { ...START, cutoff: 0.1 }, valuesRev: 1 })
    expect(await answer('synth', 'reset')).toEqual({ values: START, valuesRev: 2 })
    expect((await data('synth')).slots.main).toMatchObject({ open: '', rev: 1 })
    await call('synth', 'seen', { rev: 1, errors: [] })
    await call('synth', 'measured', { readings: { level: 'low' } })
    expect((await data('synth')).readings).toEqual({ level: 'low' })
  })

  it('refuses a draw on flat state for a catalog of lang-core 1.0.0, with both versions, and leaves the flat state', async () => {
    vi.stubEnv(SLOT_CATALOG_ENV, host.files.stale)
    await host.lab()
    await refused('lab', 'draw', { name: 'A', screen: 'root = Card([Fader("speed")])' }, /^slot-catalog-unavailable: .*1\.0\.0.*1\.0\.1/)
    expect(record('lab')).toEqual({ rev: LAB_REV, data: LAB })
  })
})

describe('the slot catalog is missing at the first read of flat state', () => {
  it('refuses get, measured, and seen with no write; after the catalog is back, the drawings read valid and the first write migrates once', async () => {
    vi.stubEnv(SLOT_CATALOG_ENV, host.files.missing)
    await host.lab()
    const before = JSON.stringify(record('lab'))
    await refused('lab', 'get', {}, /^slot-catalog-unavailable/)
    await refused('lab', 'measured', { readings: { outcome: 'orbit' } }, /^slot-catalog-unavailable/)
    await refused('lab', 'seen', { rev: 13, errors: [] }, /^slot-catalog-unavailable/)
    expect(JSON.stringify(record('lab'))).toBe(before)

    vi.stubEnv(SLOT_CATALOG_ENV, host.files.catalog)
    await host.restart()
    await host.live('lab')
    expect((await data('lab')).slots.main?.drawings.map((drawing) => drawing.validated)).toEqual([true, true])
    expect(JSON.stringify(record('lab'))).toBe(before)
    await call('lab', 'seen', { rev: 13, errors: [] })
    expect(storageRev('lab')).toBe(LAB_REV + 1)
    expect(record('lab')?.data).toMatchObject({ slots: { main: { drawings: [{ validated: true }, { validated: true, text: OPEN_TEXT }] } } })
  })
})

it('can open and drop a first drawing at the name limit', async () => {
  await host.boot()
  const first = { name: 'A'.repeat(40), text: 'root = Card([])' }
  await host.widget('synth', { first })
  await call('synth', 'draw', { name: 'B', screen: first.text })
  await call('synth', 'open', { name: first.name })
  expect((await data('synth')).slots.main?.open).toBe(first.name)
  await call('synth', 'drop', { name: first.name })
  expect((await data('synth')).slots.main?.open).toBe('B')
})
