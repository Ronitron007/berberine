import { z } from 'zod'

const booked = z.object({ time: z.string(), title: z.string(), from: z.number().optional(), to: z.number().optional() })
const idea = z.object({
  id: z.string(),
  title: z.string(),
  step: z.string(),
  minutes: z.number(),
  after: z.number().optional(),
  label: z.string(),
  open: z.object({ name: z.string(), url: z.string() }).nullish(),
  from: z.object({ name: z.string(), url: z.string().optional() }).optional(),
})
const finished = z.object({ at: z.number(), id: z.string(), title: z.string(), minutes: z.number().optional(), planned: z.number().optional() })
const line = z.object({
  at: z.number(),
  day: z.string(),
  by: z.string().transform((by) => (by === 'morning' ? 'morning' : 'user')),
  text: z.string(),
  about: z.string().optional(),
  title: z.string().optional(),
  until: z.string().optional(),
  answer: z.boolean().optional(),
})
const touch = z.object({ day: z.string(), at: z.number() })
const answer = z.object({ id: z.string(), title: z.string(), text: z.string(), at: z.number() })
const pastDay = z.object({ day: z.string(), review: z.string(), done: z.array(finished) })
const seen = z.object({ text: z.string(), proof: z.string(), wrong: z.boolean().optional() })
const owed = z.object({ at: z.number(), line: z.string(), canChange: z.boolean() })

export const dayData = z.object({
  today: z.string(),
  planDay: z.string(),
  inside: z.record(z.string(), z.string()),
  owed: z.array(owed),
  painted: z.object({ name: z.string(), what: z.string() }).nullable(),
  recap: z.object({ items: z.array(seen) }).nullable(),
  hours: z.array(z.number()),
  lapses: z.number().nullable(),
  said: z.string(),
  canUndo: z.boolean(),
  here: z.number().nullable(),
  firstTouches: z.array(touch),
  order: z.array(idea),
  beside: z.array(answer),
  agenda: z.array(booked),
  talk: z.array(line),
  done: z.array(finished),
  days: z.array(pastDay),
  reviews: z.record(z.string(), z.string()),
  values: z.object({ night: z.number().default(23) }).loose(),
  core: z.object({
    running: touch.omit({ day: true }).extend({ id: z.string() }).nullable(),
    areas: z.array(z.object({ id: z.string(), label: z.string() })),
    guess: z.object({ day: z.string(), id: z.string(), because: z.string() }).nullable(),
    lessons: z.array(z.string()),
  }),
})

export type DayData = z.infer<typeof dayData>
export type Idea = z.infer<typeof idea>
export type Booked = z.infer<typeof booked>
export type Finished = z.infer<typeof finished>
export type Line = z.infer<typeof line>
export type Touch = z.infer<typeof touch>
export type PastDay = z.infer<typeof pastDay>
export type Answer = z.infer<typeof answer>
export type Run = (action: string, args?: Record<string, unknown>) => Promise<boolean>
