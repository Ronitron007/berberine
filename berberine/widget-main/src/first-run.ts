import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'

export const FIRST_RUN_RECORD = 'first-run.json'

export const FIRST_RUN_STEPS = ['welcome', 'pick', 'connect', 'try', 'widgets', 'ask', 'done'] as const

export const FIRST_RUN_STATUSES = ['done', 'skipped'] as const

const recordSchema = z.object({ status: z.enum(FIRST_RUN_STATUSES), step: z.enum(FIRST_RUN_STEPS), at: z.number() })

export type FirstRunRecord = z.infer<typeof recordSchema>

export const firstRunInput = recordSchema.omit({ at: true })

export interface FirstRunAnswer {
  record?: FirstRunRecord
  problem?: string
}

export type FirstRunRefusal = 'first-run-write-failed'

const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)

export async function readFirstRun(file: string): Promise<FirstRunAnswer & { exists: boolean }> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { exists: false }
    return { exists: true, problem: `${file} can not be read: ${errorText(error)}` }
  }
  try {
    return { exists: true, record: recordSchema.parse(JSON.parse(text)) }
  } catch (error) {
    return { exists: true, problem: `${file} does not parse: ${errorText(error)}` }
  }
}

async function writeFirstRun(file: string, record: FirstRunRecord): Promise<string | undefined> {
  const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(temp, `${JSON.stringify(record, null, 2)}\n`)
    await rename(temp, file)
    return undefined
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined) // ignore-error: the answer already names the failed write
    return `${file} was not written: ${errorText(error)}`
  }
}

export function firstRunActions(file: () => string, refuse: (code: FirstRunRefusal, message: string) => never) {
  async function read(): Promise<FirstRunAnswer> {
    const { exists: _exists, ...answer } = await readFirstRun(file())
    return answer
  }

  async function finish(status: FirstRunRecord['status'], step: FirstRunRecord['step']): Promise<{ written: boolean, record?: FirstRunRecord }> {
    const path = file()
    if (status === 'skipped') {
      const now = await readFirstRun(path)
      if (now.exists) return { written: false, ...(now.record === undefined ? {} : { record: now.record }) }
    }
    const record: FirstRunRecord = { status, step, at: Date.now() }
    const failed = await writeFirstRun(path, record)
    return failed === undefined ? { written: true, record } : refuse('first-run-write-failed', failed)
  }

  return { read, finish }
}
