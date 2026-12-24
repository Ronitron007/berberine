import type { Port, SlotState, WidgetAction, WidgetContext, WidgetScope } from 'berberine:widget'
import { stopLapsed } from './cards'
import { empty, type Core } from './order'
import type { Agenda, Brief } from './schemas'

export const SLUG = 'morning'
const DAY_START_MS = 4 * 3_600_000
const START_ENERGY = 3

export const PORTS: Port[] = [
  { id: 'energy', kind: 'number', label: 'Energy', min: 1, max: 5, step: 1, start: START_ENERGY, hint: '1 is empty: short things rise. 5 is full: long things rise' },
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
}

export type State = SlotState & {
  artDay: string
  agenda: { day: string, items: Agenda }
  core: Core
  prev: { core: Core, talk: Talk[] } | null
  said: string
  here: Touch | null
  firstTouches: Touch[]
  talk: Talk[]
  reviews: Record<string, string>
  feeds: Record<string, Brief>
}
export type Scope = WidgetScope<State>

export interface Now { core: Core, talk: Talk[], day: string, energy: number }
export interface Move { core?: Core, talk?: Talk[], said: string }

export const action = <const N extends string, A, R>(one: WidgetAction<State, A, R> & { name: N }) => one

export function dateOf(at: number): string {
  const date = new Date(at)
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
export const today = () => dateOf(Date.now() - DAY_START_MS)
export const energyOf = (state: State) => Number(state.values.energy ?? START_ENERGY)

export function createDay({ slot }: { slot: Pick<WidgetContext['slot'], 'start'> }) {
  const freshSlot = (day: string) => ({
    ...slot.start(PORTS, { first: { name: 'Energy', text: 'root = Card([Fader("energy", "How much is in the tank?")])' } }),
    artDay: day,
  })

  function prepare(state: State, day: string): State {
    if (state.artDay === day) return state
    const next = freshSlot(day)
    next.slots.main.rev = state.slots.main.rev + 1
    next.valuesRev = state.valuesRev + 1
    next.values = { ...next.values, ...state.values, energy: START_ENERGY }
    return { ...state, ...next, said: '' }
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
      const now = { core: stopLapsed(state.core, day), talk: state.talk, day, energy: energyOf(state) }
      const { core = now.core, talk = now.talk, said } = change(now)
      return { ...state, core, talk, said, prev: { core: state.core, talk: state.talk } }
    })
    return { said }
  }

  const start = today()
  const initial: State = {
    ...freshSlot(start),
    agenda: { day: start, items: [] },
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
