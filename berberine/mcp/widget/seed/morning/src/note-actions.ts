import { z } from 'zod'
import { find, note } from './cards'
import { order, type Idea } from './order'
import { promise } from './questions'
import { id, message } from './schemas'
import { action, type Day, type Move, type Now } from './state'
import { looseNote, speak } from './talk'

const PAGE = 'Only for the user, from the page:'
const spoken = message.extend({ owes: promise.optional().describe('only from a button that an agent drew: what the user gets for pressing it, which a later plan has to carry out') })

function plant({ core, talk, day }: Now, at: number): Move {
  const loose = looseNote(talk, at)
  const card: Idea = { id: `own-${String(at)}`, title: loose.text.slice(0, 120), step: loose.text.length > 120 ? loose.text : '', minutes: 30 }
  const rest = order(core, day).map((idea) => idea.id).filter((one) => one !== core.running?.id)
  const first = core.running === null ? 1 : 0
  const arranged = { day, ids: [...rest.slice(0, first), card.id, ...rest.slice(first)] }
  return {
    core: note({ ...core, ideas: [card, ...core.ideas], arranged }, day, 'own', card),
    said: 'On your ruler. Pull its lower edge to set how long.',
    talk: talk.filter((line) => line !== loose),
  }
}

export function noteActions(day: Day) {
  return [
    action({
      name: 'comment', kind: 'mutation', args: spoken, description: `${PAGE} write a loose note, or a line on a card or day. Agents answer with say.`,
      handler: (args, w) => speak(day, w, 'user', args),
    }),
    action({
      name: 'plant', kind: 'mutation', args: z.object({ at: z.number() }), description: `${PAGE} turn a loose note into a card on the ruler, after the first one.`,
      handler: ({ at }, w) => day.move(w, (now) => plant(now, at)),
    }),
    action({
      name: 'attach', kind: 'mutation', args: z.object({ at: z.number(), about: id }), description: `${PAGE} drop a loose note onto a card, where it becomes a comment. Agents use handled.`,
      handler: ({ at, about }, w) => day.move(w, ({ core, talk }) => {
        const { title } = find(core, about)
        const loose = looseNote(talk, at)
        return { said: `Now a comment on “${title}”.`, talk: talk.map((line) => (line === loose ? { ...line, about, title } : line)) }
      }),
    }),
    action({
      name: 'letgo', kind: 'mutation', args: z.object({ at: z.number() }), description: `${PAGE} remove a loose note. Agents use handled, which keeps the words.`,
      handler: ({ at }, w) => day.move(w, ({ talk }) => {
        const loose = looseNote(talk, at)
        const { owed: _forgiven, ...rest } = loose
        return { said: 'Let go.', talk: talk.map((line) => (line === loose ? { ...rest, gone: true } : line)) }
      }),
    }),
  ] as const
}
