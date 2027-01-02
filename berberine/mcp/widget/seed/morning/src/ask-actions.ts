import type { SlotActions, SlotState, WidgetScope } from 'berberine:widget'
import { z } from 'zod'
import { find, finishOther, known, pass, putBack, recall } from './cards'
import { question, painting, screenOf, lineOf, refuseDeadEnds, type Question } from './questions'
import { action, today, triedOf, type Day, type Move, type Now, type Scope, type Talk } from './state'
import { cardOf, drawingsOf } from './tabs'

const PAGE = 'Only for the user, from the page:'
type Draw = (w: Scope, name: string, screen: string) => Promise<number>
type Does = NonNullable<Question['answers'][number]['does']>

type DrawAction = Extract<SlotActions[number], { name: 'draw' | 'edit' }>

export function drawWith(controls: readonly { name: string }[]): Draw {
  const control = controls.find((one): one is DrawAction => one.name === 'draw')
  if (control === undefined) throw new Error('The slot has no draw action.')
  return async (w, name, screen) => {
    const scope: WidgetScope<SlotState> = {
      get state() { return w.state },
      update: (change) => w.update((state) => ({ ...state, ...change(state) })),
      signal: w.signal,
      attention: () => { w.attention() },
    }
    return (await control.handler({ name, screen }, scope)).rev
  }
}

function carryOut(now: Now, { do: what, id }: Does): Move {
  if (what === 'done') return finishOther(now.core, now.day, id)
  return what === 'back' ? putBack(now, id) : pass(now, id, what === 'drop' ? 'drop' : 'later')
}

function answered(now: Now, asked: Question | undefined, pick: number): Move {
  const chosen = asked?.answers[pick]
  if (asked === undefined || chosen === undefined) throw new Error('That question is gone.')
  const title = asked.about === undefined ? undefined : recall(now.core, asked.about)?.title
  const line: Talk = {
    at: Date.now(),
    day: now.day,
    by: 'user',
    text: `${asked.question} ${chosen.label}`,
    about: asked.about ?? `day:${now.day}`,
    answer: true,
    ...(title === undefined ? {} : { title }),
    ...(chosen.when === 'now' ? {} : { owed: { line: lineOf(chosen), when: chosen.when, ask: asked } }),
  }
  const core = chosen.does === undefined ? now.core : carryOut(now, chosen.does).core ?? now.core
  return { core, talk: [...now.talk, line].slice(-200), said: chosen.does === undefined ? '' : `${chosen.then}.`, closes: [asked.name], answered: line.at }
}

function replied(now: Now, { name, text, asked, card }: { name: string, text: string, asked: Question | undefined, card: string | undefined }): Move {
  const title = card === undefined ? undefined : recall(now.core, card)?.title
  const line: Talk = {
    at: Date.now(),
    day: now.day,
    by: 'user',
    text,
    about: card ?? `day:${now.day}`,
    answer: true,
    owed: { line: `An answer to what you wrote${title === undefined ? '' : ` on “${title}”`}, later today`, when: 'today', ...(asked === undefined ? {} : { ask: asked }) },
    ...(title === undefined ? {} : { title }),
  }
  return { talk: [...now.talk, line].slice(-200), said: '', closes: [name], answered: line.at }
}

export function askActions(day: Day, draw: Draw) {
  const read = (w: Scope) => day.prepare(w.state, today())
  const show = async (w: Scope, name: string, screen: string) => {
    await day.edit(w, (state) => state)
    return draw(w, name, screen)
  }
  const put = async (w: Scope, asked: Question) => {
    const rev = await show(w, asked.name, screenOf(asked))
    await day.edit(w, (state) => ({ ...state, asks: { ...state.asks, [asked.name]: asked } }))
    return { rev }
  }
  return [
    action({
      name: 'ask', kind: 'mutation', args: question, description: 'For agents: ask the user something. Each answer says what it changes and when, or it is refused.',
      handler: (args, w) => {
        const { core } = read(w)
        for (const { does } of args.answers) if (does !== undefined) (does.do === 'back' ? known : find)(core, does.id)
        return put(w, args)
      },
    }),
    action({
      name: 'answer', kind: 'mutation', description: `${PAGE} answer a question that ask put up. It leaves, and what the answer said happens or is owed.`,
      args: z.object({ name: z.string(), pick: z.number().int().min(0).max(2) }),
      handler: ({ name, pick }, w) => {
        const asked = read(w).asks[name]
        return day.move(w, (now) => answered(now, asked, pick))
      },
    }),
    action({
      name: 'reply', kind: 'mutation', description: `${PAGE} an answer in the own words of the user, when no button says it. The question leaves, and a later plan has to answer.`,
      args: z.object({ name: z.string(), text: z.string().trim().min(1).max(2000) }),
      handler: ({ name, text }, w) => {
        const state = read(w)
        const drawing = drawingsOf(state).find((one) => one.name === name)
        if (drawing === undefined) throw new Error('That question is gone.')
        return day.move(w, (now) => replied(now, { name, text, asked: state.asks[name], card: cardOf(state, now.core, drawing) }))
      },
    }),
    action({
      name: 'unanswer', kind: 'mutation', args: z.object({ at: z.number() }), description: `${PAGE} take back an answer that is not carried out yet. The question returns.`,
      handler: async ({ at }, w) => {
        const asked = read(w).talk.find((line) => line.at === at)?.owed?.ask
        if (asked === undefined) throw new Error('That one is already carried out.')
        await day.edit(w, (state) => ({ ...state, prev: null, said: '', talk: state.talk.filter((line) => line.at !== at) }))
        return put(w, asked)
      },
    }),
    action({
      name: 'paint', kind: 'mutation', args: painting,
      description: 'For agents: try one new idea on the user, working, in this window. Read moves in get first: what the user kept and what the user pushed away. One at a time.',
      handler: async ({ screen, ...idea }, w) => {
        const { painted, moves } = read(w)
        if (painted !== null) throw new Error(`The user is still trying “${painted.name}”. One new idea at a time.`)
        if (new Set(idea.seen).size < 2) throw new Error('Name two different days that show it.')
        const refused = moves.find((one) => one.kept === false && one.name.toLowerCase() === idea.name.toLowerCase())
        if (refused !== undefined) throw new Error(`The user pushed “${refused.name}” away. Try something that differs in kind.`)
        refuseDeadEnds(idea.name, screen)
        const rev = await show(w, idea.name, screen)
        await day.edit(w, (state, now) => ({ ...state, prev: null, painted: { ...idea, day: now } }))
        return { rev }
      },
    }),
    action({
      name: 'judge', kind: 'mutation', args: z.object({ name: z.string(), kept: z.boolean() }), description: `${PAGE} keep the new idea, or push it away.`,
      handler: async ({ name, kept }, w) => {
        const { painted, moves } = read(w)
        if (painted?.name !== name) throw new Error('That idea is gone.')
        const moved = await day.move(w, () => ({ said: kept ? 'Kept. It gets a place of its own.' : 'Gone. It won’t come back this way.', closes: kept ? [] : [name] }))
        await day.edit(w, (state) => ({
          ...state,
          painted: null,
          moves: [...moves, triedOf(painted, kept)].slice(-60),
          prev: state.prev === null ? null : { ...state.prev, painted, moves },
        }))
        return moved
      },
    }),
  ] as const
}
