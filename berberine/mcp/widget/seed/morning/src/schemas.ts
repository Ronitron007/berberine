import { z } from 'zod'
import { address } from './links'

export const id = z.string().min(1).max(60)
export const minutes = z.number().int().min(1).max(480)
export const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const ids = z.array(id).max(200)

const idea = z.object({
  id: id.describe('a finished or dropped id does not come back, so a thing that repeats needs a new id each day, such as walk-2026-05-04'),
  area: z.string().max(40).optional().describe('the id of one of the priorities of the user'),
  title: z.string().trim().min(1).max(120),
  step: z.string().max(240).describe('the first small thing to do, and why today when there is a date'),
  minutes: minutes.describe('an honest first guess. Morning corrects it from how long the user really takes'),
  after: z.number().optional().describe('epoch ms. Only when it cannot be earlier, such as after dinner: the ruler puts it there, behind the rest'),
  open: z.object({ name: z.string().trim().min(1).max(30).describe('the button says "Open" and this name, such as Calendar'), url: address }).nullable()
    .describe('the place where the user does it: the page, or the chat. null only when there is nothing to open, such as a call or this window; then the step says who or what'),
  from: z.object({ name: z.string().trim().min(1).max(60), url: address.optional() }).optional().describe('where the card came from, such as the name of a chat in Sync, with its link when you have one'),
})

const agenda = z.array(z.object({
  time: z.string().max(30),
  title: z.string().max(160),
  from: z.number().optional().describe('epoch ms, so ideas are placed around it'),
  to: z.number().optional(),
})).max(40)
export type Agenda = z.infer<typeof agenda>

export const plan = z.object({
  day: dayKey.describe('today, as get gives it in today. A day runs from 4 AM to 4 AM, so at 2 AM it is still the day before. Another day is refused'),
  agenda,
  ideas: z.array(idea).max(12).default([]),
  guess: z.object({ id, because: z.string().trim().min(1).max(160) }).optional()
    .describe('your best guess at what the user would put first today, and why, in one line. The card shows it after the words "My guess, because"'),
  kept: z.array(z.number()).max(200).default([]).describe('the at of each line in owed that this plan carries out'),
})
export type Plan = z.infer<typeof plan>

export const areaList = z.array(z.object({ id: z.string().min(1).max(40), label: z.string().min(1).max(60) })).max(8)
  .describe('the priorities in the words of the user, highest first')

export const message = z.object({
  text: z.string().trim().min(1).max(2000),
  about: id.optional().describe('an idea id, or day:YYYY-MM-DD'),
})

export const brief = z.object({
  title: z.string(),
  summary: z.string(),
  waiting: z.boolean(),
  updatedAt: z.number(),
  items: z.array(z.object({ title: z.string(), summary: z.string(), next: z.string(), waiting: z.boolean() })).optional(),
})
export type Brief = z.infer<typeof brief>
