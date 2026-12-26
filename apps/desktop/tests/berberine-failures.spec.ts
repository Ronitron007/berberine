import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { causeOf, FailureLog, updateFailure } from '../src/berberine-failures.ts'
import type { Failure } from '../src/berberine-failures.ts'

const START = Date.parse('2026-12-26T09:00:00.000Z')
const HOUR = 60 * 60 * 1000
const SECRET = 'Divorce of Ann'
const script: Failure = { place: 'page', failure: 'script', cause: 'TypeError', part: 'widget', widget: 'divorce' }
let folder: string
let now: number
let warn: ReturnType<typeof vi.fn<(text: string) => void>>

const logOf = (version = '0.3.17'): FailureLog => new FailureLog({ run: { version, packaged: true }, folder: () => folder, warn, now: () => now })
const lines = (): Record<string, unknown>[] => existsSync(join(folder, 'failures.jsonl'))
  ? readFileSync(join(folder, 'failures.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Record<string, unknown>) : []

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'failures-'))
  now = START
  warn = vi.fn<(text: string) => void>()
})
afterEach(() => { rmSync(folder, { recursive: true, force: true }) })

describe('the failure log (failures.record)', () => {
  it('has each failure on the disk when record ends, also one from before the open', () => {
    const log = logOf()
    log.record(script)
    expect(lines()).toEqual([])
    log.open()
    expect(lines()).toEqual([{ time: '2026-12-26T09:00:00.000Z', version: '0.3.17', packaged: true, ...script }])
    log.record({ place: 'host', failure: 'exit', cause: 'SIGKILL', after: 'stopped' })
    expect(lines()).toHaveLength(2)
  })

  it('gives one line in an hour for a page that fails each second, and each failure of the Host', () => {
    const log = logOf()
    log.open()
    for (let second = 0; second < 90 * 60; second += 1, now += 1000) log.record(script)
    expect(lines()).toHaveLength(2)
    for (let count = 0; count < 3; count += 1) log.record({ place: 'host', failure: 'exit', cause: 'other', after: 'restart' })
    expect(lines()).toHaveLength(5)
  })

  it('writes a fatal error from before the open, but makes no folder that would stop the migration', () => {
    logOf().recordFatal(new TypeError(SECRET), 'main')
    expect(lines()).toMatchObject([{ place: 'app', failure: 'error', cause: 'TypeError' }])
    const missing = join(folder, 'home')
    new FailureLog({ run: { version: '0.3.17', packaged: true }, folder: () => join(missing, 'berberine'), warn }).recordFatal(new TypeError(SECRET), 'main')
    expect(existsSync(missing)).toBe(false)
  })

  it('stops at 200 failures in one start', () => {
    const log = logOf()
    log.open()
    for (let count = 0; count < 300; count += 1) log.record({ place: 'host', failure: 'exit', cause: 'other', after: 'restart' })
    expect(lines()).toHaveLength(200)
  })

  it('never throws when it cannot write, and warns', () => {
    const file = join(folder, 'file')
    writeFileSync(file, '')
    const log = new FailureLog({ run: { version: '0.3.17', packaged: true }, folder: () => file, warn })
    expect(() => { log.open(); log.record(script) }).not.toThrow()
    expect(warn).toHaveBeenCalled()
  })
})

describe('a run that ended with no quit', () => {
  it('is recorded at the next start with its own version and start time', () => {
    logOf('0.3.17').open()
    now += 5 * HOUR
    logOf('0.3.18').open()
    expect(lines()).toEqual([{ time: '2026-12-26T09:00:00.000Z', version: '0.3.17', packaged: true, place: 'app', failure: 'ended', cause: 'other' }])
  })

  it('is not recorded after a quit, or after the fatal dialog', () => {
    const quit = logOf()
    quit.open()
    quit.runEnded()
    const fatal = logOf()
    fatal.open()
    fatal.recordFatal(new TypeError(SECRET), 'main')
    logOf().open()
    expect(lines().map(({ failure }) => failure)).toEqual(['error'])
  })

  it('does not stop the start when its mark is damaged', () => {
    writeFileSync(join(folder, 'running.json'), '{"time":')
    logOf().open()
    expect(lines()).toEqual([])
  })
})

describe('the fatal dialog', () => {
  it('gives no second line for a Host or a page that is recorded already', () => {
    logOf().recordFatal(Object.assign(new Error(SECRET), { hostPid: 7 }), 'main')
    logOf().recordFatal(new Error(SECRET), 'renderer')
    const host = logOf()
    host.recordFatal(new Error(SECRET), 'host')
    host.recordFatal(new Error(SECRET), 'main')
    expect(lines()).toEqual([])
    logOf().recordFatal(Object.assign(new Error(SECRET), { code: 'ENOSPC' }), 'main')
    expect(lines()).toMatchObject([{ place: 'app', failure: 'error', cause: 'ENOSPC' }])
  })
})

describe('what a failure says', () => {
  it('has the class or the code of an error, and no sentence of it', () => {
    expect([Object.assign(new Error(SECRET), { code: SECRET, name: SECRET }), SECRET, undefined].map(causeOf)).toEqual(['other', 'other', 'other'])
    expect(causeOf(new RangeError(SECRET))).toBe('RangeError')
  })

  it('names the step of an update that failed, and is silent when a check failed', () => {
    expect(updateFailure({ phase: 'error', failedOperation: 'download', downloadFailure: 'space', technicalDetails: SECRET })).toEqual({ place: 'update', failure: 'download', cause: 'ENOSPC' })
    expect(updateFailure({ phase: 'error', failedOperation: 'install', message: SECRET })).toEqual({ place: 'update', failure: 'install', cause: 'other' })
    expect(updateFailure({ phase: 'error', failedOperation: 'check' })).toBeUndefined()
    expect(updateFailure({ phase: 'ready' })).toBeUndefined()
  })
})
