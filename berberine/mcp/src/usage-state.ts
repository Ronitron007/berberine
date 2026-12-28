import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { isMissing } from './call-files.ts'
import { linePlaceSchema } from './line-tail.ts'
import { openCallsSchema } from './usage-lines.ts'

const progress = z.object({
  places: z.object({ starts: linePlaceSchema.optional(), failures: linePlaceSchema.optional(), events: linePlaceSchema.optional(), calls: linePlaceSchema.optional() }),
  open: openCallsSchema,
})
const madeBatch = z.object({ install: z.string(), lines: z.array(z.unknown()) })

const install = z.object({
  id: z.uuid(),
  key: z.string().regex(/^[0-9a-f]{64}$/u),
  progress,
  outbox: z.object({ batch: madeBatch, next: progress }).optional(),
  last: z.object({ at: z.number(), batch: madeBatch }).optional(),
})

const usageState = z.object({
  on: z.boolean(),
  since: z.number().optional(),
  noticedAt: z.number().optional(),
  isNoticeRead: z.boolean(),
  install: install.optional(),
  deletes: z.array(z.uuid()),
})

export type UsageProgress = z.output<typeof progress>
export type UsageInstall = z.output<typeof install>
export type UsageOutbox = NonNullable<UsageInstall['outbox']>
export type SentBatch = NonNullable<UsageInstall['last']>
export type UsageState = z.output<typeof usageState>

const FIRST_STATE: UsageState = { on: true, isNoticeRead: false, deletes: [] }

export async function readUsageState(file: string): Promise<{ state: UsageState } | { problem: string }> {
  try {
    return { state: usageState.parse(JSON.parse(await readFile(file, 'utf8'))) }
  } catch (error) {
    if (isMissing(error)) return { state: FIRST_STATE }
    return { problem: `berberine sends nothing, because it can not read ${file}. Remove the file to start again.` }
  }
}
