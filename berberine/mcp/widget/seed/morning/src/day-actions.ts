import { z } from 'zod'
import { readDay } from './day-view'
import { brief } from './schemas'
import { action, dateOf, today, type Day, type Touch } from './state'

const PAGE = 'Only for the user, from the page:'
export const SYNC = 'handoff'

function remember(touches: Touch[], touch: Touch): Touch[] {
  if (dateOf(touch.at) !== touch.day) return touches
  return [...touches.filter((one) => one.day !== touch.day), touch].sort((a, b) => a.at - b.at).slice(-60)
}

export function dayActions(day: Day) {
  return [
    action({
      name: 'get', kind: 'query',
      description: 'Read the whole day: the order of the user, talk, log, past days, reviews and priorities. Call it before anything else. When core.areas is empty, ask the user for their priorities, highest first, and call areas before you plan.',
      handler: (_args, w) => readDay(day.prepare(w.state, today()), today()),
    }),
    action({
      name: 'here', kind: 'mutation', description: 'From the page: notes the first moment that the user touched Morning today.',
      handler: (_args, w) => day.edit(w, (state, now) => {
        if (state.here?.day === now) return state
        const here = { day: now, at: Date.now() }
        return { ...state, here, firstTouches: remember(state.firstTouches, here) }
      }),
    }),
    action({
      name: 'rank', kind: 'mutation', description: `${PAGE} reorder the priorities.`,
      args: z.object({ ids: z.array(z.string()).min(1).max(8) }).describe('the ids of all priorities, highest first'),
      handler: ({ ids }, w) => day.move(w, ({ core }) => {
        const areas = [...new Set(ids)].flatMap((id) => core.areas.filter((area) => area.id === id))
        const [first] = areas
        if (first === undefined || areas.length !== core.areas.length) throw new Error('The list has changed. Try again.')
        const ranked = areas.map((area, index) => ({ ...area, score: areas.length - index }))
        return { core: { ...core, areas: ranked, arranged: { day: '', ids: [] } }, said: `“${first.label}” matters most.` }
      }),
    }),
    action({
      name: 'unlearn', kind: 'mutation', args: z.object({ lesson: z.string() }), description: `${PAGE} strike out a lesson so that it is not used again.`,
      handler: ({ lesson }, w) => day.move(w, ({ core }) => ({
        core: { ...core, lessons: core.lessons.filter((one) => one !== lesson), wrong: [...core.wrong, lesson].slice(-40) },
        said: 'Struck out. It won’t be used again.',
      })),
    }),
    action({
      name: 'undo', kind: 'mutation', description: `${PAGE} take back the last move.`,
      handler: (_args, w) => day.edit(w, (state) => {
        if (state.prev === null) throw new Error('Nothing to undo.')
        const { core, talk } = state.prev
        const later = state.talk.filter((line) => !talk.some((old) => old.at === line.at))
        return { ...state, core, talk: [...talk, ...later].sort((a, b) => a.at - b.at), prev: null, said: 'Undone.' }
      }),
    }),
    action({
      name: 'sync', kind: 'mutation', args: z.object({ value: brief }), description: 'Automatic: takes in the latest brief of the Sync widget. Never call it by hand.',
      handler: ({ value }, w) => day.edit(w, (state) => ({ ...state, feeds: { ...state.feeds, [SYNC]: value } })),
    }),
  ] as const
}
