import type { Port, SlotState, WidgetAction, WidgetContext, WidgetScope } from 'berberine:widget'
import { stopLapsed } from './cards'
import { empty, type Core } from './order'
import type { Owed, Painted, Question, Tried } from './questions'
import type { Agenda, Brief } from './schemas'
import { bringBack, drawingsOf, putAway, tabsOfGone, type Tab } from './tabs'

export const SLUG = 'morning'
const DAY_START_MS = 4 * 3_600_000
const DAY_MS = 24 * 3_600_000

export const PORTS: Port[] = [
  { id: 'night', kind: 'number', label: 'Sunset hour', min: 21, max: 28, step: 0.5, start: 23, hint: 'when the day of the user ends, in hours from midnight: 23 is 11 PM and 26 is 2 AM. The sun sets then, and later things move to tomorrow' },
]

export interface Touch { day: string, at: number }
export interface Talk {
  at: number
  day: string
  by: 'user' | 'morning'
  text: string
  about?: string
  title?: string
  gone?: boolean
  until?: string
  quiet?: boolean
  urgent?: boolean
  answer?: boolean
  owed?: Owed
}
export interface Seen { text: string, proof: string, wrong?: boolean }
export interface Top { title: string, done: boolean }

interface Before { core: Core, talk: Talk[], closed?: Tab[], answered?: number, painted?: Painted, moves?: Tried[] }

interface Lately {
  asks: Record<string, Question>
  recap: { day: string, items: Seen[] } | null
  tops: Record<string, Top>
  painted: Painted | null
  moves: Tried[]
}

type Always = SlotState & {
  agenda: { day: string, items: Agenda }
  core: Core
  prev: Before | null
  said: string
  here: Touch | null
  firstTouches: Touch[]
  talk: Talk[]
  reviews: Record<string, string>
  feeds: Record<string, Brief>
}
export type State = Always & Lately
export type Stored = Always & Partial<Lately> & { artDay?: string }
export type Scope = WidgetScope<State>

export interface Now { core: Core, talk: Talk[], day: string }
export interface Move { core?: Core, talk?: Talk[], said: string, closes?: string[], answered?: number }

export const action = <const N extends string, A, R>(one: WidgetAction<State, A, R> & { name: N }) => one

export function dateOf(at: number): string {
  const date = new Date(at)
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
export const today = () => dateOf(Date.now() - DAY_START_MS)
export const lastOf = <T>(all: Record<string, T>, count: number) => Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-count))
export const triedOf = ({ name, what, because, next }: Painted, kept: boolean | null): Tried => ({ at: Date.now(), name, what, because, next, kept })

const nothingLately = (): Lately => ({ asks: {}, recap: null, tops: {}, painted: null, moves: [] })

function retire(state: State, day: string): State {
  const { painted } = state
  if (painted === null || new Date(day).getTime() - new Date(painted.day).getTime() <= DAY_MS) return state
  return { ...putAway(state, [painted.name]).state, painted: null, moves: [...state.moves, triedOf(painted, null)].slice(-60) }
}

export function settle(state: State, before: Core, closes: string[] = []): { state: State, tabs: Tab[] } {
  return putAway(state, [...closes, ...tabsOfGone(state, before, state.core)])
}

export function takeBack(state: State): State {
  if (state.prev === null) throw new Error('Nothing to undo.')
  const { core, talk, closed = [], answered, painted = state.painted, moves = state.moves } = state.prev
  const later = state.talk.filter((line) => line.at !== answered && !talk.some((old) => old.at === line.at))
  return { ...bringBack(state, closed), core, talk: [...talk, ...later].sort((a, b) => a.at - b.at), painted, moves, prev: null, said: 'Undone.' }
}

export function createDay({ slot }: { slot: Pick<WidgetContext['slot'], 'start'> }) {
  function withoutEnergy(stored: Stored): Stored {
    const { artDay, ...kept } = stored
    if (artDay === undefined) return kept
    const fresh = slot.start(PORTS)
    const { main } = fresh.slots
    const { night } = stored.values
    return {
      ...kept,
      values: { ...fresh.values, ...(night === undefined ? {} : { night }) },
      valuesRev: stored.valuesRev + 1,
      slots: main === undefined ? fresh.slots : { main: { ...main, rev: (stored.slots.main?.rev ?? 0) + 1 } },
    }
  }

  function prepare(stored: Stored, day: string): State {
    const state: State = { ...nothingLately(), ...withoutEnergy(stored) }
    const drawn = drawingsOf(state).map((drawing) => drawing.name)
    const asks = Object.fromEntries(Object.entries(state.asks).filter(([name]) => drawn.includes(name)))
    return retire({ ...state, asks }, day)
  }

  async function edit(w: Scope, change: (state: State, day: string) => State): Promise<{ day: string }> {
    const day = today()
    await w.update((state) => change(prepare(state, day), day))
    return { day }
  }

  async function move(w: Scope, change: (now: Now) => Move): Promise<{ said: string }> {
    const { said } = await w.update((stored) => {
      const day = today()
      const state = prepare(stored, day)
      const now = { core: stopLapsed(state.core, day), talk: state.talk, day }
      const { core = now.core, talk = now.talk, said, closes, answered } = change(now)
      const settled = settle({ ...state, core, talk, said }, state.core, closes)
      return { ...settled.state, prev: { core: state.core, talk: state.talk, closed: settled.tabs, ...(answered === undefined ? {} : { answered }) } }
    })
    return { said }
  }

  const initial: State = {
    ...slot.start(PORTS),
    ...nothingLately(),
    agenda: { day: today(), items: [] },
    core: empty(),
    prev: null,
    said: '',
    here: null,
    firstTouches: [],
    talk: [],
    reviews: {},
    feeds: {},
  }
  return { initial, prepare, edit, move }
}
export type Day = ReturnType<typeof createDay>
