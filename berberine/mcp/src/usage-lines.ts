import { createHmac, randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { CallHead } from './call-index.ts'
import { FAILURE_CAUSES, KNOWN_AGENTS, OTHER, QUIET_TOOLS, RESULT_CODES, SHIPPED_WIDGETS, SINGLE_TOOLS, usageLine } from './usage-line.ts'
import type { UsageLine } from './usage-line.ts'

const HOUR_MS = 60 * 60 * 1000
const OPEN_CALL_MS = 24 * HOUR_MS
const CODE_LENGTH = 16

const openCall = z.object({
  time: z.string(), version: z.string(), tool: z.string(), type: z.string().optional(), widget: z.string().optional(), agent: z.string(), run: z.string(), inputBytes: z.number(),
})
export const openCallsSchema = z.record(z.string(), openCall)
export type OpenCalls = z.output<typeof openCallsSchema>

const eventRecord = z.object({
  time: z.iso.datetime(), version: z.string(), event: z.string(), by: z.string(), widget: z.string().optional(), agent: z.string().optional(), agentId: z.string().optional(),
  how: z.string().optional(), result: z.string().optional(), isNew: z.boolean().optional(), did: z.string().optional(), on: z.boolean().optional(),
  place: z.string().optional(), failure: z.string().optional(), cause: z.string().optional(), part: z.string().optional(), after: z.string().optional(),
})

const startupRecord = z.object({ start: z.iso.datetime(), version: z.string(), packaged: z.literal(true), firstShownMs: z.number().nullable(), allShownMs: z.number().nullable() })

const packagedRecord = z.looseObject({ packaged: z.literal(true) })

const known = (names: readonly string[], name: string): string => names.includes(name) ? name : OTHER

export class UsageNames {
  constructor(private readonly key: string) {}

  widget(slug: string): string { return (SHIPPED_WIDGETS as readonly string[]).includes(slug) ? slug : `w-${this.code('widget', slug)}` }

  run(agentId: string): string { return `r-${this.code('agent', agentId)}` }

  private code(kind: string, name: string): string {
    return createHmac('sha256', this.key).update(`${kind}:${name}`).digest('hex').slice(0, CODE_LENGTH)
  }
}

function permitted(line: Record<string, unknown>): UsageLine | undefined {
  const checked = usageLine.safeParse({ id: randomUUID(), ...line })
  return checked.success ? checked.data : undefined
}

export function eventUsageLine(record: unknown, names: UsageNames): UsageLine | undefined {
  const read = eventRecord.safeParse(record)
  if (!read.success) return undefined
  const { widget, agent, agentId, result, cause, ...plain } = read.data
  return permitted({
    ...plain,
    kind: 'event',
    ...(widget !== undefined && { widget: names.widget(widget) }),
    ...(agent !== undefined && { agent: known(KNOWN_AGENTS, agent) }),
    ...(agentId !== undefined && { run: names.run(agentId) }),
    ...(result !== undefined && { result: known(RESULT_CODES, result) }),
    ...(cause !== undefined && { cause: known(FAILURE_CAUSES, cause) }),
  })
}

export function startupUsageLine(record: unknown, macos: number): UsageLine | undefined {
  const read = startupRecord.safeParse(record)
  if (!read.success) return undefined
  const { start, version, firstShownMs, allShownMs } = read.data
  return permitted({ kind: 'start', time: start, version, firstShownMs, allShownMs, macos })
}

export function failureUsageLine(record: unknown, names: UsageNames): UsageLine | undefined {
  const read = packagedRecord.safeParse(record)
  return read.success ? eventUsageLine({ ...read.data, event: 'failed', by: 'app' }, names) : undefined
}

export class UsageCalls {
  private readonly counts = new Map<string, UsageLine & { kind: 'count' }>()

  constructor(private readonly names: UsageNames, readonly open: OpenCalls) {}

  add(head: CallHead): UsageLine | undefined {
    return head.event === 'start' ? this.start(head) : this.end(head)
  }

  dropOlder(now: number): void {
    for (const [id, { time }] of Object.entries(this.open)) if (Date.parse(time) < now - OPEN_CALL_MS) Reflect.deleteProperty(this.open, id)
  }

  private start({ id, time, version, tool, type, widget, agent, agentId, numbers }: CallHead & { event: 'start' }): UsageLine | undefined {
    const agentName = known(KNOWN_AGENTS, agent)
    if ((QUIET_TOOLS as readonly string[]).includes(tool)) return this.count(time, version, tool, agentName)
    this.open[id] = {
      time, version, tool: known(SINGLE_TOOLS, tool), agent: agentName, run: this.names.run(agentId), inputBytes: numbers.inputBytes,
      ...(type !== undefined && { type }), ...(widget !== undefined && { widget: this.names.widget(widget) }),
    }
    return undefined
  }

  private end({ id, result, widget, numbers }: CallHead & { event: 'end' }): UsageLine | undefined {
    const start = this.open[id]
    if (start === undefined) return undefined
    Reflect.deleteProperty(this.open, id)
    return permitted({ kind: 'call', ...(widget !== undefined && { widget: this.names.widget(widget) }), ...start, result: known(RESULT_CODES, result), ...numbers })
  }

  private count(time: string, version: string, tool: string, agent: string): UsageLine | undefined {
    const hour = new Date(Math.floor(Date.parse(time) / HOUR_MS) * HOUR_MS).toISOString()
    const group = JSON.stringify([hour, version, tool, agent])
    const counted = this.counts.get(group)
    if (counted !== undefined) {
      counted.count += 1
      return undefined
    }
    const line = permitted({ kind: 'count', time: hour, version, tool, agent, count: 1 })
    if (line?.kind !== 'count') return undefined
    this.counts.set(group, line)
    return line
  }
}
