import { z } from 'zod'
import { find } from './cards'
import { action, lastOf, settle, type Day, type State, type Talk } from './state'
import type { Idea } from './order'
import { areaList, dayKey, id, message, plan, type Plan } from './schemas'
import { looseNote, speak } from './talk'

function keepPromises(talk: Talk[], day: string, kept: number[]): Talk[] {
  const due = talk.filter(({ at, day: on, owed }) => owed !== undefined && (owed.when === 'today' || on < day) && !kept.includes(at))
  if (due.length === 0) return talk.map(({ owed, ...line }) => (owed === undefined || kept.includes(line.at) ? line : { ...line, owed }))
  throw new Error(`The user was promised ${due.map(({ at, owed }) => `“${owed?.line ?? ''}” (at ${String(at)})`).join(' and ')}. Carry it out in this plan, and give its at in kept.`)
}

function planned(state: State, { day, agenda, ideas: sent, guess, kept: carried }: Plan, now: string): State {
  if (day !== now) throw new Error(`Nothing changed: this plan is for ${day}, but today is ${now}. A day runs from 4 AM to 4 AM. Publish the plan of today with day: "${now}".`)
  const { core } = state
  const talk = keepPromises(state.talk, day, carried)
  const over = new Set(core.log.filter((entry) => (entry.kind === 'drop' || entry.kind === 'done') && entry.reopened !== true).map((entry) => entry.id))
  const mine = core.ideas.filter((idea) => idea.id.startsWith('own-') || idea.id === core.running?.id)
  const kept = (idea: Idea): Idea => {
    const old = core.ideas.find((one) => one.id === idea.id)
    return {
      ...idea,
      ...(old?.byHand === true ? { minutes: old.minutes, byHand: true } : {}),
      ...(old?.words === true ? { title: old.title, step: old.step, words: true } : {}),
    }
  }
  const ideas = [...mine, ...sent.filter((idea) => !over.has(idea.id) && !mine.some((own) => own.id === idea.id)).map(kept)]
  const first = ideas.find((idea) => idea.id === guess?.id)
  const next = {
    ...state,
    talk,
    agenda: { day, items: agenda },
    prev: null,
    said: '',
    core: { ...core, ideas, guess: guess === undefined || first === undefined ? null : { day, ...guess, title: first.title } },
  }
  return settle(next, core).state
}

export function planActions(day: Day) {
  return [
    action({
      name: 'publish', kind: 'mutation', args: plan,
      description: 'For the planning agent: replace the ideas, appointments and guess of today. The own cards and words of the user stay. Call guide once before the first plan.',
      handler: (args, w) => day.edit(w, (state, now) => planned(state, args, now)),
    }),
    action({
      name: 'areas', kind: 'mutation', args: z.object({ areas: areaList }),
      description: 'Replace the list of the priorities of the user. Ask for them when the list is empty. After that, change it only when the user says so; rank only reorders it.',
      handler: ({ areas }, w) => day.move(w, ({ core }) => ({
        core: { ...core, areas: areas.map((area, index) => ({ ...area, score: areas.length - index })) },
        said: 'Your priorities are updated.',
      })),
    }),
    action({
      name: 'say', kind: 'mutation', description: 'For agents: answer the user on a card, or leave a note about the day.',
      args: message.extend({ urgent: z.boolean().optional().describe('only for a new fact that matters today, such as a mail or a changed time: the dock asks for the eye of the user') })
        .describe('When the user has pushed that card away, your words show on the right with a button that puts it back: only the user presses it. Without about, talk about the day'),
      handler: (args, w) => speak(day, w, 'morning', args),
    }),
    action({
      name: 'handled', kind: 'mutation', description: 'For agents: file a loose note you have dealt with, on its card, on a later day, or in the margin of its day.',
      args: z.object({
        at: z.number(),
        about: id.optional().describe('the card it became or belongs to'),
        until: dayKey.optional().describe('the day it is for: it shows again then'),
      }).describe('With neither about nor until, the note goes to the margin of the day of the note'),
      handler: ({ at, about, until }, w) => day.edit(w, (state) => {
        const loose = looseNote(state.talk, at)
        const place = about === undefined ? { about: `day:${loose.day}` } : { about, title: find(state.core, about).title }
        const filed = { ...loose, ...(until === undefined ? place : { until }) }
        return { ...state, prev: null, talk: state.talk.map((line) => (line === loose ? filed : line)) }
      }),
    }),
    action({
      name: 'review', kind: 'mutation', description: 'For the agent at the end of the day: write how that day went, for the user to read the next day.',
      args: z.object({
        day: dayKey,
        text: z.string().trim().min(1).max(700),
        top: z.object({ title: z.string().trim().min(1).max(120), done: z.boolean().describe('it got done that same day, by proof, ticked or not') }).describe('the card that was on top for most of that day'),
      }).describe('how a day went, said to the user: what worked, what did not, what you will change'),
      handler: (args, w) => day.edit(w, (state) => ({
        ...state,
        reviews: lastOf({ ...state.reviews, [args.day]: args.text }, 30),
        tops: lastOf({ ...state.tops, [args.day]: args.top }, 30),
      })),
    }),
    action({
      name: 'recap', kind: 'mutation', description: 'For the agent, on its last visit before the sunset hour: what you think the user did today, each with its proof. The user strikes out what is wrong.',
      args: z.object({
        items: z.array(z.object({ text: z.string().trim().min(1).max(120), proof: z.string().trim().min(1).max(120).describe('how you know, such as: the mail left at 4:12 PM') })).max(10),
      }),
      handler: ({ items }, w) => day.edit(w, (state, now) => {
        const wrong = state.recap?.day === now ? state.recap.items.filter((one) => one.wrong === true).map((one) => one.text) : []
        return { ...state, recap: { day: now, items: items.map((one) => (wrong.includes(one.text) ? { ...one, wrong: true } : one)) } }
      }),
    }),
    action({
      name: 'learn', kind: 'mutation', description: 'Replace the list of lessons about how the user picks. The user can strike any of them out.',
      args: z.object({ lessons: z.array(z.string().trim().min(1).max(160)).max(8) }).describe('the whole list of what you have learned about how the user picks, in plain words that they can check. Replaces the old list'),
      handler: ({ lessons }, w) => day.edit(w, (state) => ({ ...state, prev: null, core: { ...state.core, lessons: lessons.filter((lesson) => !state.core.wrong.includes(lesson)) } })),
    }),
  ] as const
}
