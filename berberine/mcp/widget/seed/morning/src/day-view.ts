import { estimate, labelOf, lapse, order, type Core, type Guess } from './order'
import { PORTS, type State } from './state'
import { cardOf, drawingsOf } from './tabs'

const HOURS_BACK_MS = 14 * 24 * 3_600_000

function pushedAway(core: Core, id: string) {
  return core.log.findLast((entry) => entry.id === id && (entry.kind === 'later' || entry.kind === 'drop'))
}

function outcome(core: Core, guess: Guess): Guess {
  const left = core.log.findLast((entry) => entry.day === guess.day && entry.id === guess.id && (entry.kind === 'later' || entry.kind === 'drop'))
  if (guess.right !== true || left === undefined) return guess
  return { ...guess, right: false, instead: left.kind === 'later' ? 'started, then moved to tomorrow' : 'started, then dropped' }
}

function answersBeside({ core, talk }: State, shown: Set<string>) {
  const abouts = [...new Set(talk.flatMap((line) => line.about ?? []))]
  return abouts.flatMap((id) => {
    const pushed = pushedAway(core, id)
    const last = talk.findLast((line) => line.about === id && line.by === 'morning')
    if (pushed === undefined || last === undefined || shown.has(id)) return []
    if (last.gone === true || last.quiet === true || last.at <= pushed.at) return []
    const wasLeft = talk.some((line) => line.about === id && line.quiet === true)
    return wasLeft && last.urgent !== true ? [] : [{ id, title: pushed.title, text: last.text, at: last.at }]
  })
}

function usedHours({ talk, core, firstTouches }: State): number[] {
  const from = Date.now() - HOURS_BACK_MS
  const hours = Array.from({ length: 24 }, () => 0)
  for (const { at } of [...talk.filter((line) => line.by !== 'morning'), ...core.log, ...firstTouches]) {
    const hour = new Date(at).getHours()
    if (at > from) hours[hour] = (hours[hour] ?? 0) + 1
  }
  return hours
}

function insideCards(state: State, shown: Set<string>): Record<string, string> {
  return Object.fromEntries(drawingsOf(state).flatMap((drawing) => {
    const card = cardOf(state, state.core, drawing)
    return card !== undefined && shown.has(card) ? [[drawing.name, card]] : []
  }))
}

export function readDay(state: State, day: string) {
  const { core, reviews } = state
  const doneOn = (one: string) => core.log.filter((entry) => entry.day === one && entry.kind === 'done')
  const days = [...core.log.filter((entry) => entry.kind === 'done').map((entry) => entry.day), ...Object.keys(reviews)]
  const past = [...new Set(days)].filter((one) => one < day).sort().reverse().slice(0, 7)
  const cards = order(core, day)
  const shown = new Set(cards.map((card) => card.id))
  return {
    ...state,
    core: { ...core, guesses: core.guesses.map((guess) => outcome(core, guess)) },
    lapses: lapse(core) ?? null,
    beside: answersBeside(state, shown),
    prev: undefined,
    talk: state.talk.filter((line) => line.gone !== true).map(({ owed: _owed, ...line }) => line),
    owed: state.talk.flatMap(({ at, day: on, owed }) => (owed === undefined ? [] : [{ at, day: on, line: owed.line, when: owed.when, canChange: owed.ask !== undefined }])),
    inside: insideCards(state, shown),
    recap: state.recap?.day === day ? state.recap : null,
    hours: usedHours(state),
    today: day,
    planDay: state.agenda.day,
    done: doneOn(day),
    days: past.map((one) => ({ day: one, review: reviews[one] ?? '', done: doneOn(one) })),
    here: state.here?.day === day ? state.here.at : null,
    canUndo: state.prev !== null,
    ports: PORTS,
    agenda: state.agenda.day === day ? state.agenda.items : [],
    order: cards.map((card) => ({ ...card, label: labelOf(core, card.area), minutes: estimate(core, card) })),
  }
}
