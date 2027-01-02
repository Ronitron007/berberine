import type { SlotState, WidgetScope } from '../../widgets/src/index.ts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askActions, drawWith } from '../widget/seed/morning/src/ask-actions.ts'
import { cardActions } from '../widget/seed/morning/src/card-actions.ts'
import { dayActions } from '../widget/seed/morning/src/day-actions.ts'
import { readDay } from '../widget/seed/morning/src/day-view.ts'
import { address } from '../widget/seed/morning/src/links.ts'
import { order } from '../widget/seed/morning/src/order.ts'
import { noteActions } from '../widget/seed/morning/src/note-actions.ts'
import { planActions } from '../widget/seed/morning/src/plan-actions.ts'
import { refuseDeadEnds } from '../widget/seed/morning/src/questions.ts'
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

const draw = drawWith([{ name: 'measured' }, {
  name: 'draw',
  handler: async (args: unknown, w: WidgetScope<SlotState>) => {
    const { name, screen: text } = args as { name: string, screen: string }
    const { main } = (await w.update((state) => {
      const old = state.slots.main
      const drawings = [...(old?.drawings ?? []).filter((one) => one.name !== name), { name, text, before: {}, validated: true, validationErrors: [] }]
      return { ...state, slots: { main: { drawings, open: name, rev: (old?.rev ?? 0) + 1, seen: { rev: 0, errors: [] } } } }
    })).slots
    return { rev: main?.rev ?? 0, validated: true }
  },
}])

const idea = (id: string, more: object = {}) => ({ id, title: `Do ${id}`, step: 'Begin', minutes: 30, open: null, ...more })
const plan = (on: string, more: object = {}) => ({ day: on, agenda: [{ time: '9:00', title: 'Call' }], ideas: [], kept: [], ...more })
const publish = named(planActions(day), 'publish')
const cards = cardActions(day)
const notes = noteActions(day)
const asks = askActions(day, draw)
const undo = named(dayActions(day), 'undo')
const drawn = (state: State) => state.slots.main?.drawings.map((one) => one.name)

async function planned(...ids: string[]) {
  const w = scopeOf(day.initial)
  await publish.handler(plan(today(), { ideas: ids.map((id) => idea(id)) }), w)
  return w
}

const question = (answer: object) => ({
  name: 'Letter',
  question: 'Did the letter go out?',
  about: 'letter',
  answers: [answer, { label: 'No', then: 'The letter stays first', when: 'tomorrow' as const }],
}) as Parameters<(typeof asks)[0]['handler']>[0]
const yes = { label: 'Yes', then: 'The letter is done', when: 'now', does: { do: 'done', id: 'letter' } }

afterEach(() => { vi.useRealTimers() })

describe('Morning: the saved data of the version before', () => {
  const { asks: _a, recap: _r, tops: _t, painted: _p, moves: _m, ...always } = day.initial
  const energy = { name: 'Energy', text: 'root = Card([Fader("energy", "How much is in the tank?")])', before: {}, validated: true, validationErrors: [] }
  const core = { ...day.initial.core, ideas: [{ id: 'letter', title: 'Letter', step: '', minutes: 20 }], areas: [{ id: 'home', label: 'Home', score: 1 }], lessons: ['Short things first'] }
  const talk = [{ at: 5, day: today(), by: 'user' as const, text: 'The tap drips' }]
  const old = {
    ...always,
    artDay: today(),
    values: { energy: 5, night: 26 },
    valuesRev: 4,
    slots: { main: { drawings: [energy], open: 'Energy', rev: 7, seen: { rev: 7, errors: [] } } },
    core,
    talk,
    reviews: { '2026-05-04': 'Went well' },
    prev: { core: day.initial.core, talk: [] },
  }

  it('keeps the cards, notes, reviews and sunset, and takes the energy away', () => {
    const state = day.prepare(old, today())
    expect(state).toMatchObject({ core, talk, reviews: old.reviews, values: { night: 26 }, asks: {}, recap: null, tops: {}, painted: null, moves: [] })
    expect(state.values).not.toHaveProperty('energy')
    expect(state).not.toHaveProperty('artDay')
    expect(state.slots.main).toMatchObject({ drawings: [], open: '', rev: 8 })
  })

  it('gives a day that the page can read, and can take back the last move', async () => {
    const state = day.prepare(old, today())
    expect(readDay(state, today())).toMatchObject({ owed: [], inside: {}, recap: null, canUndo: true, order: [{ id: 'letter' }] })
    const w = scopeOf(state)
    await undo.handler({}, w)
    expect(w.state).toMatchObject({ prev: null, core: { ideas: [] }, talk })
  })
})

describe('Morning: publish', () => {
  it('refuses the plan of another day, names the right day, and keeps the state', async () => {
    const w = scopeOf(day.initial)
    await expect(publish.handler(plan('2020-01-01'), w)).rejects.toThrow(`day: "${today()}"`)
    expect(w.state).toBe(day.initial)
  })

  it('takes the day before until 4 AM, and the new day after that', async () => {
    vi.useFakeTimers({ now: new Date(2026, 4, 5, 2) })
    const w = scopeOf(day.initial)
    await expect(publish.handler(plan(dateOf(Date.now())), w)).rejects.toThrow('day: "2026-05-04"')
    await publish.handler(plan('2026-05-04'), w)
    expect(w.state.agenda).toMatchObject({ day: '2026-05-04', items: [{ title: 'Call' }] })
    vi.setSystemTime(new Date(2026, 4, 5, 4))
    await expect(publish.handler(plan('2026-05-05'), w)).resolves.toEqual({ day: '2026-05-05' })
  })

  it('describes the day with its 4 AM turn', () => {
    expect(publish.args.shape.day.description).toContain('4 AM')
  })

  it('puts a card that waits for a later hour behind the rest', () => {
    const ideas = [{ ...idea('later'), after: Date.now() + 3_600_000 }, idea('now')]
    expect(order({ ...day.initial.core, ideas }, today()).map((one) => one.id)).toEqual(['now', 'later'])
  })
})

describe('Morning: a question', () => {
  it('stands in its card, does what the answer says, leaves with the card, and comes back with Undo', async () => {
    const w = await planned('letter', 'walk')
    await named(asks, 'ask').handler(question(yes), w)
    expect(readDay(w.state, today()).inside).toEqual({ Letter: 'letter' })
    await named(asks, 'answer').handler({ name: 'Letter', pick: 0 }, w)
    expect(w.state.core.ideas.map((one) => one.id)).toEqual(['walk'])
    expect(drawn(w.state)).toEqual([])
    await undo.handler({}, w)
    expect(w.state.core.ideas.map((one) => one.id)).toEqual(['letter', 'walk'])
    expect(w.state.talk).toEqual([])
    expect(w.state.asks).toHaveProperty('Letter')
    expect(drawn(w.state)).toEqual(['Letter'])
  })

  it('leaves when its card is finished by hand, and Undo brings both back', async () => {
    const w = await planned('letter')
    await named(asks, 'ask').handler(question(yes), w)
    await named(cards, 'finish').handler({ done: true, id: 'letter' }, w)
    expect(drawn(w.state)).toEqual([])
    await undo.handler({}, w)
    expect(drawn(w.state)).toEqual(['Letter'])
    expect(w.state.core.ideas).toHaveLength(1)
  })

  it('refuses a question about a card that is not there', async () => {
    const w = await planned('walk')
    expect(() => named(asks, 'ask').handler(question(yes), w)).toThrow('no longer on the list')
  })

  it('holds a promise until a plan carries it out', async () => {
    vi.useFakeTimers({ now: new Date(2026, 4, 5, 12) })
    const w = await planned('letter')
    await named(asks, 'ask').handler(question(yes), w)
    await named(asks, 'answer').handler({ name: 'Letter', pick: 1 }, w)
    const [owed] = readDay(w.state, today()).owed
    expect(owed).toMatchObject({ line: 'The letter stays first, from tomorrow', canChange: true })
    await publish.handler(plan('2026-05-05'), w)
    vi.setSystemTime(new Date(2026, 4, 6, 12))
    await expect(publish.handler(plan('2026-05-06'), w)).rejects.toThrow('give its at in kept')
    await publish.handler(plan('2026-05-06', { kept: [owed?.at] }), w)
    expect(readDay(w.state, today()).owed).toEqual([])
  })

  it('takes an own answer, owes a reply to it, and returns with Change', async () => {
    const w = await planned('letter')
    await named(asks, 'ask').handler(question(yes), w)
    await named(asks, 'reply').handler({ name: 'Letter', text: 'Half of it' }, w)
    const [owed] = readDay(w.state, today()).owed
    expect(owed?.line).toContain('An answer to what you wrote on “Do letter”')
    expect(drawn(w.state)).toEqual([])
    await named(asks, 'unanswer').handler({ at: owed?.at ?? 0 }, w)
    expect(w.state.talk).toEqual([])
    expect(drawn(w.state)).toEqual(['Letter'])
  })
})

describe('Morning: a new idea', () => {
  const idle = { name: 'Starter', screen: 'root = Card([])', what: 'Begin with half a sentence', because: 'You stop at blank pages', seen: ['2026-05-01', '2026-05-02'], changes: 'The line is there', leaves: 'One press', replaces: 'The empty box', next: [] }

  it('is remembered when the user pushes it away, and is refused after that', async () => {
    const w = scopeOf(day.initial)
    await named(asks, 'paint').handler(idle, w)
    await named(asks, 'judge').handler({ name: 'Starter', kept: false }, w)
    expect(w.state).toMatchObject({ painted: null, moves: [{ name: 'Starter', kept: false }] })
    expect(drawn(w.state)).toEqual([])
    await expect(named(asks, 'paint').handler(idle, w)).rejects.toThrow('pushed “Starter” away')
    await undo.handler({}, w)
    expect(w.state).toMatchObject({ painted: { name: 'Starter' }, moves: [] })
    expect(drawn(w.state)).toEqual(['Starter'])
  })

  it('leaves by itself after the next day', async () => {
    vi.useFakeTimers({ now: new Date(2026, 4, 5, 12) })
    const w = scopeOf(day.initial)
    await named(asks, 'paint').handler(idle, w)
    expect(day.prepare(w.state, '2026-05-06').painted).not.toBeNull()
    const gone = day.prepare(w.state, '2026-05-07')
    expect(gone).toMatchObject({ painted: null, moves: [{ name: 'Starter', kept: null }] })
    expect(drawn(gone)).toEqual([])
  })

  it('refuses a drawing that stays after its answer', () => {
    const screen = 'root = Card([b])\nyes = Mutation("comment", {text: "Yes"})\nb = Button("Yes", Action([@Run(yes)]))'
    expect(() => { refuseDeadEnds('Ask', screen) }).toThrow('would stay on the screen')
    expect(() => { refuseDeadEnds('Ask', screen.replace('@Run(yes)', '')) }).toThrow('Nothing runs yes')
  })
})

describe('Morning: a running card, a full ruler and agent writes', () => {
  it.each(['done', 'drop', 'tomorrow'] as const)('stops the running card when an answer says %s', async (act) => {
    const w = await planned('letter', 'walk')
    await named(cards, 'start').handler({ id: 'letter' }, w)
    await named(asks, 'ask').handler(question({ ...yes, does: { do: act, id: 'letter' } }), w)
    await named(asks, 'answer').handler({ name: 'Letter', pick: 0 }, w)
    expect(w.state.core.running).toBeNull()
    await named(cards, 'start').handler({ id: 'walk' }, w)
    expect(w.state.core.running).toMatchObject({ id: 'walk' })
  })

  it('keeps every card when a note goes on a full ruler', async () => {
    const ideas = Array.from({ length: 18 }, (_, index) => idea(`own-${String(index)}`))
    const w = scopeOf(day.prepare({ ...day.initial, core: { ...day.initial.core, ideas }, talk: [{ at: 5, day: today(), by: 'user', text: 'Fix the tap' }] }, today()))
    await named(notes, 'plant').handler({ at: 5 }, w)
    expect(w.state.core.ideas).toHaveLength(19)
    expect(named(cards, 'arrange').args.safeParse({ ids: w.state.core.ideas.map((one) => one.id) }).success).toBe(true)
  })

  it('does not let Undo take away what an agent wrote after the move', async () => {
    const w = await planned('letter', 'walk')
    await named(cards, 'arrange').handler({ ids: ['walk', 'letter'] }, w)
    await named(planActions(day), 'learn').handler({ lessons: ['Short things first'] }, w)
    await expect(undo.handler({}, w)).rejects.toThrow('Nothing to undo')
    expect(w.state.core.lessons).toEqual(['Short things first'])
  })

  it('owes nothing for a note that the user let go', async () => {
    const w = scopeOf(day.initial)
    await named(notes, 'comment').handler({ text: 'Send it', owes: { line: 'It goes out', when: 'today' } }, w)
    await named(notes, 'letgo').handler({ at: w.state.talk[0]?.at ?? 0 }, w)
    expect(readDay(w.state, today()).owed).toEqual([])
    await expect(publish.handler(plan(today()), w)).resolves.toEqual({ day: today() })
  })

  it('keeps a question that is asked before the old state is brought over', async () => {
    const w = scopeOf({ ...day.initial, artDay: today() } as State)
    const { about: _about, ...loose } = question({ label: 'Yes', then: 'It goes out', when: 'today' })
    await named(asks, 'ask').handler(loose, w)
    expect(drawn(w.state)).toEqual(['Letter'])
  })
})

describe('Morning: the evening', () => {
  it('keeps a struck line struck when the recap is written again', async () => {
    const w = scopeOf(day.initial)
    const recap = named(planActions(day), 'recap')
    const items = [{ text: 'Sent the letter', proof: 'The mail left at 4:12 PM' }]
    await recap.handler({ items }, w)
    await named(dayActions(day), 'strike').handler({ text: 'Sent the letter' }, w)
    await recap.handler({ items }, w)
    expect(w.state.recap?.items).toEqual([{ ...items[0], wrong: true }])
  })
})

describe('Morning: links', () => {
  it('opens only secure pages and chats', () => {
    for (const url of ['https://example.com/a', 'claude://claude.ai/epitaxy/local_ab-1']) expect(address.safeParse(url).success).toBe(true)
    for (const url of ['http://example.com', 'https://me:pw@example.com', 'https://localhost', 'file:///etc/passwd', 'claude://other', 'nonsense']) expect(address.safeParse(url).success).toBe(false)
  })
})
