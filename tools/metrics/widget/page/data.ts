import { z } from 'zod'

const number = z.object({ count: z.number(), value: z.number().optional(), highest: z.number().optional() })
const numbers = z.record(z.string(), number)
const why = z.array(z.object({ name: z.string(), count: z.number() }))
const person = z.object({ install: z.string(), lastUse: z.number().nullable(), minutes: z.number(), widgets: z.number(), daysInUse: z.number(), calls: z.number(), failedCalls: z.number(), failedBuilds: z.number(), failures: z.number(), version: z.string(), agents: z.array(z.string()) })
const everyoneReport = z.object({
  people: z.object({ total: z.number(), today: z.number(), week: z.number(), before: z.number(), back: z.number(), days: z.array(z.object({ from: z.number(), inUse: z.number() })) }),
  each: z.array(person),
  numbers,
  failedCalls: number.extend({ why }).nullable(),
  failures: z.object({ count: z.number(), starts: z.number(), ended: z.number(), why }).nullable(),
})
const sourceOf = <Report extends z.ZodType>(report: Report) => z.object({ report: report.nullable(), at: z.string(), problem: z.string(), running: z.boolean(), everyMs: z.number() })

export const everyoneSource = sourceOf(everyoneReport)
export const macSource = sourceOf(z.object({ numbers }))

export type EveryoneReport = z.infer<typeof everyoneReport>
export type Person = z.infer<typeof person>
export type NumberValue = z.infer<typeof number>
export type Numbers = z.infer<typeof numbers>
export interface SourceState { at: string, problem: string, running: boolean, everyMs: number }

export type Kind = 'time' | 'share' | 'number' | 'total'

const round = (value: number): string => Number.isInteger(value) ? String(value) : value.toFixed(1)
const time = (ms: number): string => ms < 90_000 ? `${round(Math.round(ms / 100) / 10)} s` : `${round(Math.round(ms / 6_000) / 10)} min`

export function valueOf(number: NumberValue | undefined, kind: Kind): string {
  if (number?.value === undefined || (number.count === 0 && kind !== 'total')) return '–'
  if (kind === 'time') return time(number.value)
  if (kind === 'share') return `${String(Math.round(number.value * 100))}%`
  return round(number.value)
}

export function sampleOf(number: NumberValue | undefined, kind: Kind): string {
  if (number === undefined || number.count === 0 || kind === 'total') return ''
  return `${kind === 'share' ? 'of' : 'from'} ${String(number.count)}`
}

const MISSED_READS = 3
export const isLate = ({ at, everyMs }: SourceState, now: number): boolean => at !== '' && now - Date.parse(at) > MISSED_READS * everyMs
