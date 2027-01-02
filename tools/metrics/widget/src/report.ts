import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'

const SCRIPT = join(homedir(), 'berberine-widgets', 'numbers', 'metrics', 'report.mjs')
const RUN_LIMIT_MS = 120_000
const MAX_ANSWER_BYTES = 32 * 1024 * 1024

const number = z.object({ count: z.number(), value: z.number().optional(), highest: z.number().optional() })
const numbers = z.record(z.string(), number)
const failedCalls = number.extend({ codes: z.record(z.string(), z.number()) })
const failures = number.extend({ starts: z.number(), ended: z.number(), kinds: z.record(z.string(), z.object({ count: z.number(), versions: z.array(z.string()) })) })

const people = z.object({ total: z.number(), today: z.number(), week: z.number(), before: z.number(), back: z.number(), days: z.array(z.object({ from: z.number(), inUse: z.number() })) })
const person = z.object({ install: z.string(), lastUse: z.number().nullable(), minutes: z.number(), widgets: z.number(), daysInUse: z.number(), calls: z.number(), failedCalls: z.number(), failedBuilds: z.number(), failures: z.number(), version: z.string(), agents: z.array(z.string()) })

const everyone = z.object({
  people,
  each: z.array(person),
  numbers: numbers.and(z.object({ 'right.failed_calls': failedCalls.optional(), 'right.failures': failures.optional() })),
}).transform(({ people, each, numbers: all }) => {
  const { 'right.failed_calls': calls, 'right.failures': stops, ...plain } = all
  return {
    people,
    each,
    numbers: numbers.parse(plain),
    failedCalls: calls === undefined ? null : { ...number.parse(calls), why: topOf(calls.codes) },
    failures: stops === undefined ? null : { count: stops.value ?? 0, starts: stops.starts, ended: stops.ended, why: topOf(Object.fromEntries(Object.entries(stops.kinds).map(([kind, { count }]) => [kind, count]))) },
  }
})
const mac = z.object({ numbers }).transform(({ numbers: all }) => ({ numbers: numbers.parse(all) }))

export type Everyone = z.infer<typeof everyone>
export type Mac = z.infer<typeof mac>

const topOf = (counts: Record<string, number>): { name: string, count: number }[] => Object.entries(counts).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 5)

export class ReportError extends Error {
  constructor(readonly code: string, message: string) { super(message) }
}

const refusal = z.object({ error: z.object({ code: z.string(), message: z.string() }) })

function runReport(args: string[]): Promise<unknown> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [SCRIPT, '--json', ...args], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_NO_WARNINGS: '1' }, timeout: RUN_LIMIT_MS, maxBuffer: MAX_ANSWER_BYTES }, (error, stdout) => {
      try {
        const answer: unknown = JSON.parse(stdout)
        const refused = refusal.safeParse(answer)
        if (refused.success) reject(new ReportError(refused.data.error.code, refused.data.error.message))
        else resolve(answer)
      } catch {
        reject(new ReportError('failed', error?.message ?? 'the report gave no answer'))
      }
    })
  })
}

export const readEveryone = async (): Promise<Everyone> => everyone.parse(await runReport(['--all']))
export const readMac = async (): Promise<Mac> => mac.parse(await runReport([]))
