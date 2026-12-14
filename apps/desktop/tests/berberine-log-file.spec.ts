import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BerberineLogFile, copyConsole, LOG_FILE_LIMITS, logFileStamp, type LogFileLimits } from '../src/berberine-log-file.ts'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    try { chmodSync(root, 0o700) } catch { /* gone */ }
    rmSync(root, { recursive: true, force: true })
  }
})

function scratch(): string {
  const root = mkdtempSync(join(tmpdir(), 'berberine-log-'))
  roots.push(root)
  return join(root, 'logs')
}

const START = new Date('2026-12-14T10:37:18.123Z')
const NOW = START.getTime()
const DAY = 24 * 60 * 60 * 1000

function make(limits: Partial<LogFileLimits> = {}): { log: BerberineLogFile, warnings: string[] } {
  const warnings: string[] = []
  const log = new BerberineLogFile({ ...LOG_FILE_LIMITS, ...limits }, () => NOW, (text) => { warnings.push(text) })
  return { log, warnings }
}

function lines(path: string): string[] {
  return readFileSync(path, 'utf8').split('\n').filter(line => line !== '')
}

describe('startup_telemetry.log_file', () => {
  it('names the file by the start time and the pid, and writes the time, the source, and each line', () => {
    const dir = scratch()
    const { log } = make()
    log.open(dir, START, 4242)
    log.line('main', 'one\ntwo\n')
    log.line('host', '10:37:20 [I] widgets ready')
    log.line('host-err', 'oops')
    expect(log.file).toBe(join(dir, 'berberine-20261214T103718Z-4242.log'))
    expect(logFileStamp(START)).toBe('20261214T103718Z')
    expect(lines(log.file!)).toEqual([
      '2026-12-14T10:37:18.123Z main one',
      '2026-12-14T10:37:18.123Z main two',
      '2026-12-14T10:37:18.123Z host 10:37:20 [I] widgets ready',
      '2026-12-14T10:37:18.123Z host-err oops',
    ])
    expect(statSync(log.file!).mode & 0o777).toBe(0o600)
    expect(statSync(dir).mode & 0o777).toBe(0o700)
  })

  it('keeps the lines before the open in memory and writes them first, and counts the lines over the buffer', () => {
    const dir = scratch()
    const { log } = make({ bufferBytes: 120 })
    log.line('main', 'early one')
    log.line('main', 'early two')
    log.line('main', 'x'.repeat(100))
    log.open(dir, START, 1)
    log.line('main', 'after')
    const text = lines(log.file!)
    expect(text.map(line => line.slice(25))).toEqual([
      'main early one',
      'main early two',
      'main berberine-log: 1 lines before the open of the log file were dropped',
      'main after',
    ])
  })

  it('size cap: moves the full file to its .1 name, and replaces an older .1 file', () => {
    const dir = scratch()
    const { log } = make({ fileBytes: 200 })
    log.open(dir, START, 7)
    const one = (n: number): string => `line ${String(n).padStart(3, '0')} ${'y'.repeat(30)}`
    for (let n = 0; n < 12; n += 1) log.line('main', one(n))
    const current = join(dir, 'berberine-20261214T103718Z-7.log')
    const previous = join(dir, 'berberine-20261214T103718Z-7.1.log')
    expect(statSync(current).size).toBeLessThanOrEqual(200)
    expect(statSync(previous).size).toBeLessThanOrEqual(200)
    expect(lines(current).at(-1)).toContain(one(11))
    expect(lines(previous).at(0)).not.toContain(one(0))
    expect(readdirSync(dir).sort()).toEqual(['berberine-20261214T103718Z-7.1.log', 'berberine-20261214T103718Z-7.log'])
  })

  it('cuts a line longer than the line cap', () => {
    const dir = scratch()
    const { log } = make({ lineBytes: 10 })
    log.open(dir, START, 1)
    log.line('host', 'abcdefghijklmnop')
    expect(lines(log.file!)[0]).toBe('2026-12-14T10:37:18.123Z host abcdefghij … (line cut at 10 bytes)')
  })

  it('age cap: deletes a log file older than 14 days, and keeps other files', () => {
    const dir = scratch()
    mkdirSync(dir, { recursive: true })
    const old = join(dir, 'berberine-20261129T000000Z-1.log')
    const young = join(dir, 'berberine-20261213T000000Z-2.log')
    const other = join(dir, 'notes.log')
    for (const path of [old, young, other]) writeFileSync(path, 'x\n')
    utimesSync(old, (NOW - 15 * DAY) / 1000, (NOW - 15 * DAY) / 1000)
    utimesSync(young, (NOW - 13 * DAY) / 1000, (NOW - 13 * DAY) / 1000)
    utimesSync(other, (NOW - 30 * DAY) / 1000, (NOW - 30 * DAY) / 1000)
    make().log.open(dir, START, 3)
    expect(readdirSync(dir).sort()).toEqual(['berberine-20261213T000000Z-2.log', 'berberine-20261214T103718Z-3.log', 'notes.log'])
  })

  it('total cap: deletes the oldest files until the folder is under the cap, and never the current start', () => {
    const dir = scratch()
    mkdirSync(dir, { recursive: true })
    const names = ['berberine-20261210T000000Z-1.log', 'berberine-20261211T000000Z-2.1.log', 'berberine-20261212T000000Z-3.log']
    names.forEach((name, n) => {
      const path = join(dir, name)
      writeFileSync(path, 'z'.repeat(100))
      utimesSync(path, (NOW - (5 - n) * DAY) / 1000, (NOW - (5 - n) * DAY) / 1000)
    })
    const current = join(dir, 'berberine-20261214T103718Z-9.log')
    writeFileSync(current, 'c'.repeat(500))
    utimesSync(current, (NOW - 10 * DAY) / 1000, (NOW - 10 * DAY) / 1000)
    make({ totalBytes: 150 }).log.open(dir, START, 9)
    expect(readdirSync(dir).sort()).toEqual(['berberine-20261212T000000Z-3.log', 'berberine-20261214T103718Z-9.log'])
  })

  it('turns the file off after a failed write, with one warning, and the app goes on', () => {
    const dir = scratch()
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    chmodSync(dir, 0o500)
    const { log, warnings } = make()
    log.open(dir, START, 5)
    log.line('main', 'lost')
    log.line('main', 'lost too')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^berberine-log: the log file is off for this start/u)
    expect(readdirSync(dir)).toEqual([])
  })

  it('turns the file off at a failed write after the open, with one warning, and a later line does not throw', () => {
    const dir = scratch()
    const { log, warnings } = make({ fileBytes: 120 })
    log.open(dir, START, 8)
    log.line('main', 'first line that fits in the file')
    // The size cap moves the file, and a folder that does not take writes fails that move.
    chmodSync(dir, 0o500)
    expect(() => { log.line('main', 'x'.repeat(100)) }).not.toThrow()
    expect(() => { log.line('main', 'later') }).not.toThrow()
    chmodSync(dir, 0o700)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^berberine-log: the log file is off for this start/u)
    expect(lines(join(dir, 'berberine-20261214T103718Z-8.log')).map(line => line.slice(25))).toEqual(['main first line that fits in the file'])
  })

  it('drops each line after the first drop before the open, so the kept lines have no gap', () => {
    const dir = scratch()
    const { log } = make({ bufferBytes: 80 })
    log.line('main', 'kept')
    log.line('main', 'y'.repeat(60))
    log.line('main', 'short')
    log.open(dir, START, 2)
    expect(lines(log.file!).map(line => line.slice(25))).toEqual(['main kept', 'main berberine-log: 2 lines before the open of the log file were dropped'])
  })

  it('cuts a long line on a character border', () => {
    const dir = scratch()
    const { log } = make({ lineBytes: 5 })
    log.open(dir, START, 1)
    log.line('host', 'abcdé')
    expect(lines(log.file!)[0]).toBe('2026-12-14T10:37:18.123Z host abcd … (line cut at 5 bytes)')
  })

  it('copies each console line of Electron main to the file, and keeps a spy on the console method', () => {
    const dir = scratch()
    const { log } = make()
    log.open(dir, START, 6)
    const stop = copyConsole(log)
    const spy = vi.spyOn(console, 'warn')
    try {
      console.warn('berberine: %s failed', 'x', { code: 1 })
      console.info('second')
    } finally {
      stop()
    }
    console.info('after the stop')
    expect(spy).toHaveBeenCalledWith('berberine: %s failed', 'x', { code: 1 })
    spy.mockRestore()
    expect(lines(log.file!)).toEqual(['2026-12-14T10:37:18.123Z main berberine: x failed { code: 1 }', '2026-12-14T10:37:18.123Z main second'])
  })
})
