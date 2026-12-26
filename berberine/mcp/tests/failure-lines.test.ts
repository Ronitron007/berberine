import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FailureLog } from '../../../apps/desktop/src/berberine-failures.ts'
import type { AppFailure, Failure, FailurePart, HostFailure, PageFailure, UpdateFailure } from '../../../apps/desktop/src/berberine-failures.ts'
import { FAILURE_CAUSES } from '../src/usage-line.ts'
import { failureUsageLine, UsageNames } from '../src/usage-lines.ts'

const HOST: Record<HostFailure['failure'], true> = { error: true, stall: true, exit: true }
const AFTER: Record<HostFailure['after'], true> = { restart: true, 'safe-mode': true, stopped: true }
const PAGE: Record<PageFailure['failure'], true> = { gone: true, load: true, script: true }
const PART: Record<FailurePart, true> = { widget: true, header: true, panel: true, dock: true, switcher: true, setup: true, other: true }
const APP: Record<AppFailure['failure'], true> = { error: true, ended: true }
const UPDATE: Record<UpdateFailure['failure'], true> = { download: true, install: true }
const keys = <Key extends string>(record: Record<Key, true>): Key[] => Object.keys(record) as Key[]
const EVERY: Failure[] = [
  ...keys(HOST).flatMap((failure) => keys(AFTER).map((after): Failure => ({ place: 'host', failure, after, cause: 'TypeError', widget: 'divorce' }))),
  ...keys(PAGE).flatMap((failure) => keys(PART).map((part): Failure => ({ place: 'page', failure, part, cause: 'DivorceError', widget: 'divorce' }))),
  ...keys(APP).map((failure): Failure => ({ place: 'app', failure, cause: 'other' })),
  ...keys(UPDATE).map((failure): Failure => ({ place: 'update', failure, cause: 'ENOSPC' })),
]
const names = new UsageNames('key of one computer')
let folder: string

beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'failure-lines-')) })
afterEach(() => { rmSync(folder, { recursive: true, force: true }) })

describe('a failure that Electron main writes', () => {
  it('leaves the computer in each form, with a listed cause and a code of an own widget', () => {
    const log = new FailureLog({ run: { version: '0.3.17', packaged: true }, folder: () => folder, warn: vi.fn(), now: () => Date.parse('2026-12-26T09:00:00.000Z') })
    log.open()
    for (const failure of EVERY) log.record(failure)
    const sent = readFileSync(join(folder, 'failures.jsonl'), 'utf8').trim().split('\n').map((line) => failureUsageLine(JSON.parse(line), names))
    expect(sent).toEqual(EVERY.map((failure) => ({
      id: expect.any(String), time: '2026-12-26T09:00:00.000Z', version: '0.3.17', kind: 'event', event: 'failed', by: 'app', ...failure,
      cause: (FAILURE_CAUSES as readonly string[]).includes(failure.cause) ? failure.cause : 'other', ...(failure.widget !== undefined && { widget: names.widget('divorce') }),
    })))
    expect(JSON.stringify(sent)).not.toMatch(/divorce/iu)
  })
})
