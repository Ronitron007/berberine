import { estimate, lapse, order, settleGuess, type Core, type Idea, type LogEntry, type LogKind } from './order'
import type { Move, Now } from './state'

export function recall(core: Core, id: string): Idea | undefined {
  const here = core.ideas.find((idea) => idea.id === id)
  const left = core.log.findLast((entry) => entry.id === id && (entry.was !== undefined || entry.kind === 'done' || entry.kind === 'drop'))
  if (here !== undefined || left === undefined) return here
  return left.was ?? { id, title: left.title, step: '', minutes: left.planned ?? 30, ...(left.area === undefined ? {} : { area: left.area }) }
}

export function known(core: Core, id: string): Idea {
  const card = recall(core, id)
  if (card === undefined) throw new Error('There is no such card.')
  return card
}

export function find(core: Core, id: string | undefined): Idea {
  const card = core.ideas.find((idea) => idea.id === id)
  if (card === undefined) throw new Error('That one is no longer on the list.')
  return card
}

export function note(core: Core, day: string, kind: LogKind, card: Idea, extra: Pick<LogEntry, 'minutes' | 'planned' | 'over' | 'was'> = {}): Core {
  const entry = { at: Date.now(), day, kind, id: card.id, title: card.title, ...(card.area === undefined ? {} : { area: card.area }), ...extra }
  return { ...core, log: [...core.log, entry].slice(-300) }
}

export const without = (core: Core, id: string): Core => ({ ...core, ideas: core.ideas.filter((idea) => idea.id !== id) })

const unstarted = (core: Core, id: string): Core => (core.running?.id === id ? { ...core, running: null } : core)

export function stopLapsed(core: Core, day: string): Core {
  const until = lapse(core)
  if (until === undefined || Date.now() < until) return core
  const card = find(core, core.running?.id)
  return note({ ...core, running: null }, day, 'stop', card, { planned: estimate(core, card) })
}

export function restore(core: Core, day: string, card: Idea, ids: string[]): Core {
  return {
    ...core,
    ideas: [card, ...core.ideas.filter((idea) => idea.id !== card.id)],
    arranged: { day, ids },
    hidden: { ...core.hidden, ids: core.hidden.ids.filter((id) => id !== card.id) },
    log: core.log.map((entry) => (entry.id === card.id && entry.kind === 'drop' ? { ...entry, reopened: true } : entry)),
  }
}

export function withFirst({ core, day }: Now, card: string): string[] {
  const rest = order(core, day).map((idea) => idea.id).filter((one) => one !== card && one !== core.running?.id)
  return [card, ...rest]
}

export function finishOther(core: Core, day: string, card: string): Move {
  const did = find(core, card)
  return { core: note(without(unstarted(core, did.id), did.id), day, 'done', did, { planned: estimate(core, did), was: did }), said: 'Done.' }
}

export function pass({ core: start, day }: Now, card: string, why: 'later' | 'drop'): Move {
  const idle = unstarted(start, card)
  const core = idle.guess?.id === card ? settleGuess(idle, day, false, why === 'later' ? 'not right now' : 'dropped for good') : idle
  const was = find(core, card)
  if (why === 'drop') return { core: note(without(core, was.id), day, 'drop', was, { was }), said: 'Off your list for good.' }
  const hidden = { day, ids: [...(core.hidden.day === day ? core.hidden.ids : []), was.id] }
  return { core: note({ ...core, hidden }, day, 'later', was), said: 'Moved to tomorrow.' }
}

export function putBack(now: Now, id: string, ids = withFirst(now, id)): Move {
  return { core: restore(now.core, now.day, known(now.core, id), ids), said: 'Back on your ruler.' }
}
