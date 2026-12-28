import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'

export const asideSchema = z.object({
  table: z.string(),
  key: z.string(),
  text: z.string(),
  bytes: z.base64().optional(),
  reason: z.string(),
  at: z.number(),
  released: z.number().optional(),
}).strict()

export type AsideRecord = z.infer<typeof asideSchema>
export type AsideTable = Pick<KvTable<string, AsideRecord>, 'entries' | 'deleteMany' | 'put'>

const waitingOf = (aside: AsideTable, table: string, key: string): [string, AsideRecord][] =>
  [...aside.entries()].filter(([, record]) => record.table === table && record.key === key && record.released === undefined)

export const asideOf = (aside: AsideTable, table: string, key: string): AsideRecord | undefined => waitingOf(aside, table, key)[0]?.[1]

export async function releaseAside(aside: AsideTable, table: string, key: string, at: number): Promise<boolean> {
  const waiting = waitingOf(aside, table, key)
  for (const [id, record] of waiting) await aside.put(id, { ...record, released: at })
  return waiting.length > 0
}

export async function dropOldRequests(aside: AsideTable, before: number): Promise<void> {
  const old = [...aside.entries()].filter(([, record]) => record.table === 'requests' && record.at < before).map(([key]) => key)
  if (old.length > 0) await aside.deleteMany(old)
}

export const heldReason = (record: AsideRecord): string => `its saved data cannot be read, so it does not run; the data is kept (${record.reason})`
