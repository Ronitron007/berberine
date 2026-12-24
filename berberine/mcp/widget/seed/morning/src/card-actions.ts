import { z } from 'zod'
import { find, known, note, restore, without } from './cards'
import { estimate, keepPace, lean, order, settleGuess, type Core } from './order'
import { id, ids, minutes } from './schemas'
import { action, type Day, type Move, type Now } from './state'

const PAGE = 'Only for the user, from the page:'

function withFirst({ core, day, energy }: Now, card: string): string[] {
  const rest = order(core, day, energy).map((idea) => idea.id).filter((one) => one !== card && one !== core.running?.id)
  return [card, ...rest]
}

function arrange({ core, day, energy }: Now, wanted: string[]): Move {
  const [top] = order(core, day, energy)
  const first = find(core, wanted[0])
  const sorted = { ...core, arranged: { day, ids: wanted } }
  if (core.running !== null || top === undefined || top.id === first.id) return { core: sorted, said: 'Moved.' }
  const leaned = lean(settleGuess(sorted, day, false, first.title), first.area, top.area)
  return { core: note(leaned.core, day, 'first', first, { over: top.title }), said: `Moved to the top.${leaned.said}` }
}

function finishOther(core: Core, day: string, card: string): Move {
  const did = find(core, card)
  return { core: note(without(core, did.id), day, 'done', did, { planned: estimate(core, did), was: did }), said: 'Done.' }
}

function finishRunning(core: Core, day: string, done: boolean): Move {
  if (core.running === null) throw new Error('Nothing is running.')
  const was = find(core, core.running.id)
  const took = Math.max(1, Math.round((Date.now() - core.running.at) / 60_000))
  const planned = estimate(core, was)
  const stopped = { ...core, running: null }
  if (!done) return { core: note(stopped, day, 'stop', was, { minutes: took, planned }), said: 'Paused. It stays on your ruler.' }
  return { core: note(without(keepPace(stopped, was, took), was.id), day, 'done', was, { minutes: took, planned, was }), said: `Done in ${String(took)} min.` }
}

function pass({ core: start, day }: Now, card: string, why: 'later' | 'drop'): Move {
  const core = start.guess?.id === card ? settleGuess(start, day, false, why === 'later' ? 'not right now' : 'dropped for good') : start
  const was = find(core, card)
  if (why === 'drop') return { core: note(without(core, was.id), day, 'drop', was, { was }), said: 'Off your list for good.' }
  const hidden = { day, ids: [...(core.hidden.day === day ? core.hidden.ids : []), was.id] }
  return { core: note({ ...core, hidden }, day, 'later', was), said: 'Moved to tomorrow.' }
}

export function cardActions(day: Day) {
  return [
    action({
      name: 'arrange', kind: 'mutation', description: `${PAGE} set the order of the cards today.`,
      args: z.object({ ids: ids.min(1) }).describe('the order for today, first to last'),
      handler: (args, w) => day.move(w, (now) => arrange(now, args.ids)),
    }),
    action({
      name: 'start', kind: 'mutation', description: `${PAGE} start a card and its clock.`,
      args: z.object({ id }),
      handler: (args, w) => day.move(w, ({ core, day: now }) => {
        if (core.running !== null) throw new Error('Finish or stop what you are on first.')
        const started = { ...core, running: { id: find(core, args.id).id, at: Date.now() } }
        return { core: args.id === core.guess?.id ? settleGuess(started, now, true) : started, said: '' }
      }),
    }),
    action({
      name: 'finish', kind: 'mutation', description: `${PAGE} finish or pause the running card, or mark another one as already done.`,
      args: z.object({ done: z.boolean(), id: id.optional().describe('for something that was done without a start here') }),
      handler: (args, w) => day.move(w, ({ core, day: now }) => (args.id !== undefined && args.id !== core.running?.id ? finishOther(core, now, args.id) : finishRunning(core, now, args.done))),
    }),
    action({
      name: 'reopen', kind: 'mutation', description: `${PAGE} open a finished card again, because it needs more work.`,
      args: z.object({ at: z.number(), ids: ids.optional().describe('the order with it back in its place') }),
      handler: (args, w) => day.move(w, (now) => {
        const entry = now.core.log.find((one) => one.at === args.at && one.kind === 'done')
        if (entry === undefined) throw new Error('That one is already open.')
        const card = entry.was ?? known(now.core, entry.id)
        const core = restore(now.core, now.day, card, args.ids ?? withFirst(now, card.id))
        const log = core.log.map((one) => (one.at === entry.at && one.kind === 'done' ? { ...one, kind: 'stop' as const, reopened: true } : one))
        return { core: { ...core, log }, said: 'Open again.' }
      }),
    }),
    action({
      name: 'pull', kind: 'mutation', description: `${PAGE} put a card that was pushed away back on the ruler.`,
      args: z.object({ id, ids: ids.optional() }),
      handler: (args, w) => day.move(w, (now) => ({ core: restore(now.core, now.day, known(now.core, args.id), args.ids ?? withFirst(now, args.id)), said: 'Back on your ruler.' })),
    }),
    action({
      name: 'leave', kind: 'mutation', description: `${PAGE} the user read your reply on a card that was pushed away, and the card stays away.`,
      args: z.object({ id }),
      handler: (args, w) => day.move(w, ({ talk }) => ({ said: 'Left where it was.', talk: talk.map((line) => (line.about === args.id && line.by === 'morning' ? { ...line, quiet: true } : line)) })),
    }),
    action({
      name: 'stretch', kind: 'mutation', description: `${PAGE} set how many minutes a card takes.`,
      args: z.object({ id, minutes }),
      handler: (args, w) => day.move(w, ({ core }) => {
        const card = find(core, args.id)
        return { core: { ...core, ideas: core.ideas.map((idea) => (idea === card ? { ...idea, minutes: args.minutes, byHand: true } : idea)) }, said: `${String(args.minutes)} min it is.` }
      }),
    }),
    action({
      name: 'pass', kind: 'mutation', description: `${PAGE} move a card to tomorrow, or drop it for good.`,
      args: z.object({ id, why: z.enum(['later', 'drop']) }),
      handler: (args, w) => day.move(w, (now) => pass(now, args.id, args.why)),
    }),
    action({
      name: 'rewrite', kind: 'mutation', description: `${PAGE} change the title or first step of a card. publish keeps these words.`,
      args: z.object({ id, title: z.string().trim().min(1).max(200).optional(), step: z.string().max(2000).optional() }),
      handler: (args, w) => day.move(w, ({ core }) => {
        const card = find(core, args.id)
        const changed = { ...card, title: args.title ?? card.title, step: args.step ?? card.step, words: true }
        return { core: { ...core, ideas: core.ideas.map((idea) => (idea === card ? changed : idea)) }, said: '' }
      }),
    }),
  ] as const
}
