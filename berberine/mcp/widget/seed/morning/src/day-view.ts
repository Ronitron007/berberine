import { estimate, labelOf, lapse, order, type Core, type Guess } from './order'
import { energyOf, PORTS, type State } from './state'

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

export function readDay(state: State, day: string) {
  const { core, reviews } = state
  const doneOn = (one: string) => core.log.filter((entry) => entry.day === one && entry.kind === 'done')
  const days = [...core.log.filter((entry) => entry.kind === 'done').map((entry) => entry.day), ...Object.keys(reviews)]
  const past = [...new Set(days)].filter((one) => one < day).sort().reverse().slice(0, 7)
  const cards = order(core, day, energyOf(state))
  return {
    ...state,
    core: { ...core, guesses: core.guesses.map((guess) => outcome(core, guess)) },
    lapses: lapse(core) ?? null,
    beside: answersBeside(state, new Set(cards.map((card) => card.id))),
    prev: undefined,
    talk: state.talk.filter((line) => line.gone !== true),
    today: day,
    done: doneOn(day),
    days: past.map((one) => ({ day: one, review: reviews[one] ?? '', done: doneOn(one) })),
    here: state.here?.day === day ? state.here.at : null,
    canUndo: state.prev !== null,
    ports: PORTS,
    agenda: state.agenda.day === day ? state.agenda.items : [],
    order: cards.map((card) => ({ ...card, label: labelOf(core, card.area), minutes: estimate(core, card) })),
  }
}
