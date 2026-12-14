/**
 * The record of the first run (`first_run.wizard.first_start` of `docs/specs/first-run.md`): the file
 * `$DSH_HOME/berberine/first-run.json`. The setup page reads it with the query `firstRun` of main, and writes it with
 * the mutation `finishFirstRun`, because the page can not write files. The main widget is the only writer of the record.
 * @module
 */
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'

/** The name of the record in `$DSH_HOME/berberine/`. */
export const FIRST_RUN_RECORD = 'first-run.json'

/** The steps of the wizard (`first_run.wizard.steps`), in their order. */
export const FIRST_RUN_STEPS = ['welcome', 'pick', 'connect', 'try', 'done'] as const

/** How the wizard ended: the step Done showed, or the operator skipped the wizard or closed its window. */
export const FIRST_RUN_STATUSES = ['done', 'skipped'] as const

const recordSchema = z.object({ status: z.enum(FIRST_RUN_STATUSES), step: z.enum(FIRST_RUN_STEPS), at: z.number() })

/** The record: the status, the last step that showed, and the time of the write in ms since the epoch. */
export type FirstRunRecord = z.infer<typeof recordSchema>

/** The args of `finishFirstRun`. */
export const firstRunInput = recordSchema.omit({ at: true })

/** The answer of the query `firstRun`. No record means a first start. `problem` tells why a record does not parse. */
export interface FirstRunAnswer {
  record?: FirstRunRecord
  problem?: string
}

/**
 * Why `finishFirstRun` changed nothing: `first-run-write-failed`, the file system refused the write of the record.
 */
export type FirstRunRefusal = 'first-run-write-failed'

const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** Read the record. A missing record gives no record. A record that can not be read or parsed gives its problem. */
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

/** Write the record in one rename, so a reader sees the old record or the new one. */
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

/**
 * The actions of the record. `file` gives the path of the record, and `refuse` refuses `finishFirstRun` with its code.
 * `finish` writes `done` at each end. It writes `skipped` only when no record exists, so a wizard that the operator
 * opens again changes the record only when it reaches Done (`first_run.wizard.reopen`).
 */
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
