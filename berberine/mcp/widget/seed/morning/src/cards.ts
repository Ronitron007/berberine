import { estimate, lapse, type Core, type Idea, type LogEntry, type LogKind } from './order'

export function known(core: Core, id: string): Idea {
  const card = core.ideas.find((idea) => idea.id === id) ?? core.log.findLast((entry) => entry.id === id && entry.was !== undefined)?.was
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
