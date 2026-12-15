/**
 * The host part of `tools/widgets-main.mjs` for the record of the setup wizard (spec `first_run`, part
 * `first_run.wizard.first_start`, unit first_run.wizard).
 * - With no record, the query `firstRun` gives no record and no problem.
 * - `finishFirstRun` of `skipped` writes `$DSH_HOME/berberine/first-run.json` with the status, the step, and the time.
 *   A second `skipped` keeps that record (a wizard that the operator opens again changes the record only at Done).
 * - `finishFirstRun` of `done` writes `done` over the record, and `firstRun` gives it.
 * - A step or a status outside the lists gives invalid-args. A record that does not parse gives its problem in
 *   `firstRun`, and `done` writes a good record over it.
 * - The page cannot write files: the setup page gets the record only through these actions of main.
 * This module is not a check by itself: `tools/widgets-main.mjs` calls it with the helpers of its host.
 * @module tools/widgets-main-first-run
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * @param {{ route: (slug: string, action: string, args?: object) => Promise<{ status: number, body: any }>,
 *   check: (name: string, ok: boolean, detail?: string) => void, home: string }} host
 */
export async function firstRunPart({ route, check, home }) {
  const file = join(home, 'berberine', 'first-run.json')
  const read = async () => (await route('main', 'firstRun')).body
  const finish = async (status, step) => (await route('main', 'finishFirstRun', { status, step })).body
  const onDisk = () => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined
  rmSync(file, { force: true })

  const none = await read()
  check('first_run.wizard.first_start: firstRun gives no record with no file',
    none?.ok === true && none.result?.record === undefined && none.result?.problem === undefined, JSON.stringify(none))

  const before = Date.now()
  const skipped = await finish('skipped', 'connect')
  const first = onDisk()
  check('first_run.wizard.first_start: finishFirstRun of skipped writes the record with the status, the step, and the time',
    skipped?.result?.ok === true && skipped.result.written === true && first?.status === 'skipped' && first.step === 'connect' && first.at >= before,
    JSON.stringify({ skipped, first }))

  const again = await finish('skipped', 'welcome')
  check('first_run.wizard.reopen: a second skipped keeps the record',
    again?.result?.ok === true && again.result.written === false && JSON.stringify(onDisk()) === JSON.stringify(first), JSON.stringify({ again, disk: onDisk() }))

  const done = await finish('done', 'done')
  const after = await read()
  check('first_run.wizard.first_start: finishFirstRun of done writes done over the record, and firstRun gives it',
    done?.result?.written === true && onDisk()?.status === 'done' && onDisk().step === 'done' && after?.result?.record?.status === 'done',
    JSON.stringify({ done, after }))

  const badStep = await route('main', 'finishFirstRun', { status: 'skipped', step: 'later' })
  const badStatus = await route('main', 'finishFirstRun', { status: 'maybe', step: 'pick' })
  check('first_run.wizard.first_start: a step or a status outside the lists gives invalid-args',
    badStep.status === 422 && badStep.body?.error?.code === 'invalid-args' && badStatus.status === 422 && badStatus.body?.error?.code === 'invalid-args',
    JSON.stringify({ badStep, badStatus }))

  writeFileSync(file, '{ not json')
  const broken = await read()
  const skipBroken = await finish('skipped', 'pick')
  const kept = readFileSync(file, 'utf8')
  const fixed = await finish('done', 'done')
  check('first_run.wizard.first_start: a record that does not parse gives its problem, skipped keeps it, and done writes a good record',
    typeof broken?.result?.problem === 'string' && broken.result.record === undefined && skipBroken?.result?.written === false && kept === '{ not json'
      && fixed?.result?.written === true && onDisk()?.status === 'done',
    JSON.stringify({ broken, skipBroken, fixed }))
  rmSync(file, { force: true })
}
