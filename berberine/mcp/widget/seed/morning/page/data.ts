import { z } from 'zod'

const booked = z.object({ time: z.string(), title: z.string(), from: z.number().optional(), to: z.number().optional() })
const idea = z.object({ id: z.string(), title: z.string(), step: z.string(), minutes: z.number(), label: z.string() })
const finished = z.object({ at: z.number(), id: z.string(), title: z.string(), minutes: z.number().optional(), planned: z.number().optional() })
const line = z.object({ at: z.number(), day: z.string(), by: z.enum(['user', 'morning']), text: z.string(), about: z.string().optional(), title: z.string().optional(), until: z.string().optional() })
const touch = z.object({ day: z.string(), at: z.number() })
const answer = z.object({ id: z.string(), title: z.string(), text: z.string(), at: z.number() })
const pastDay = z.object({ day: z.string(), review: z.string(), done: z.array(finished) })
const feed = z.object({ summary: z.string(), waiting: z.boolean(), items: z.array(z.object({ next: z.string() })).optional() })

export const dayData = z.object({
  today: z.string(),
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
  feeds: z.record(z.string(), feed),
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
