import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { WidgetChange } from '@berberine/widgets'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EventLog, type Doer, type EventLogOptions } from '../src/event-log.ts'
import { listenWindowUse } from '../src/window-use.ts'

const AGENT: Doer = { by: 'agent', agent: 'Check Agent', agentId: 'check-agent-1' }
const NOON = Date.parse('2026-12-23T12:00:00Z')
const MINUTE_MS = 60 * 1000

let folder: string
let logs: EventLog[]
let warnings: string[]
let time: number
let isOn: boolean

beforeEach(() => {
  folder = join(mkdtempSync(join(tmpdir(), 'event-log-')), 'events')
  logs = []
  warnings = []
  time = NOON
  isOn = true
})

afterEach(async () => {
  for (const log of logs) await log.stop()
  rmSync(join(folder, '..'), { recursive: true, force: true })
})

function open(options: Partial<EventLogOptions> = {}): EventLog {
  const log = new EventLog({ folder, version: '1.2.3', isOn: () => Promise.resolve(isOn), logger: { warn: (message) => { warnings.push(String(message)) } }, now: () => time, ...options })
  logs.push(log)
  return log
}

async function linesOf(log: EventLog): Promise<Record<string, unknown>[]> {
  await log.stop()
  return readdirSync(folder).filter((name) => name.endsWith('.jsonl')).sort().flatMap((name) => readFileSync(join(folder, name), 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line) as Record<string, unknown>))
}

const call = (change: Partial<WidgetChange> = {}): WidgetChange => ({ seq: 1, at: time, slug: 'notes', kind: 'call', by: 'check-agent-1', action: 'add', outcome: 'ok', rev: 2, ...change })
const agentOf = (id: string): string | undefined => id === 'check-agent-1' ? 'Check Agent' : id === 'other-1' ? 'Other' : undefined

describe('one line', () => {
  it('has the time, the version, the widget, and the doer', async () => {
    const log = open()
    log.record({ event: 'changed', widget: 'notes', how: 'install', result: 'ok', isNew: true }, AGENT)
    log.record({ event: 'removed', widget: 'notes' }, { by: 'user' })
    const head = { time: '2026-12-23T12:00:00.000Z', version: '1.2.3', widget: 'notes' }
    expect(await linesOf(log)).toEqual([
      { ...head, event: 'changed', by: 'agent', agent: 'Check Agent', agentId: 'check-agent-1', how: 'install', result: 'ok', isNew: true },
      { ...head, event: 'removed', by: 'user' },
    ])
    expect(statSync(folder).mode & 0o777).toBe(0o700)
  })

  it('has no widget when a refused install has no slug yet', async () => {
    const log = open()
    log.record({ event: 'changed', how: 'install', result: 'gate-failed' }, AGENT)
    expect((await linesOf(log))[0]).not.toHaveProperty('widget')
  })

  it('comes for each part of a window change', async () => {
    const log = open()
    log.recordWindow({ slug: 'notes', did: ['open', 'layer'], by: 'agent', agent: 'Check Agent', agentId: 'check-agent-1' })
    log.recordWindow({ slug: 'notes', did: ['minimise'] })
    expect((await linesOf(log)).map(({ did, by, agent }) => [did, by, agent])).toEqual([['open', 'agent', 'Check Agent'], ['layer', 'agent', 'Check Agent'], ['minimise', 'user', undefined]])
  })
})

describe('acted', () => {
  it('has at most one line for each widget, agent, and minute, and no action name', async () => {
    const log = open()
    for (const change of [{}, {}, { slug: 'clock' }, { by: 'other-1' }]) log.recordCall(call(change), agentOf)
    time += MINUTE_MS
    log.recordCall(call(), agentOf)
    const lines = await linesOf(log)
    expect(lines.map(({ widget, agent, event }) => [event, widget, agent])).toEqual([['acted', 'notes', 'Check Agent'], ['acted', 'clock', 'Check Agent'], ['acted', 'notes', 'Other'], ['acted', 'notes', 'Check Agent']])
    expect(JSON.stringify(lines)).not.toContain('add')
  })

  it('leaves out a call of a page, a failed call, and a state write', async () => {
    const log = open()
    for (const change of [{ by: 'page' }, { outcome: 'handler-error' as const }, { kind: 'state' as const }]) log.recordCall(call(change), agentOf)
    expect(await linesOf(log)).toEqual([])
  })
})

describe('shown and used', () => {
  it('have the app and the user as the doer, with at most one use for each widget and minute', async () => {
    const log = open()
    const main = new EventEmitter()
    const stop = listenWindowUse(main, (use) => { log.recordUse(use) })
    const send = (message: object): void => { main.emit('message', { type: 'berberine-window-use', ...message }) }
    for (const did of ['shown', 'used', 'used', 'shown']) send({ slug: 'notes', did })
    send({ slug: 'clock', did: 'used' })
    time += MINUTE_MS
    send({ slug: 'notes', did: 'used' })
    stop()
    send({ slug: 'late', did: 'shown' })
    expect((await linesOf(log)).map(({ event, widget, by }) => [event, widget, by])).toEqual([
      ['shown', 'notes', 'app'], ['used', 'notes', 'user'], ['shown', 'notes', 'app'], ['used', 'clock', 'user'], ['used', 'notes', 'user'],
    ])
  })

  it('come only from a message of the right shape, and keep no other field', async () => {
    const log = open()
    const main = new EventEmitter()
    listenWindowUse(main, (use) => { log.recordUse(use) })
    for (const message of [null, 'text', { type: 'shutdown' }, { type: 'berberine-window-use', slug: 'notes', did: 'typed' }, { type: 'berberine-window-use', did: 'used' }]) main.emit('message', message)
    main.emit('message', { type: 'berberine-window-use', slug: 'notes', did: 'used', key: 'secret' })
    const lines = await linesOf(log)
    expect(lines).toHaveLength(1)
    expect(JSON.stringify(lines)).not.toContain('secret')
  })
})

describe('the files', () => {
  it('get no line while the switch is off', async () => {
    const log = open()
    isOn = false
    log.record({ event: 'removed', widget: 'notes' }, AGENT)
    expect(await linesOf(log)).toEqual([])
  })

  it('stay for 400 days', async () => {
    mkdirSync(folder)
    const [kept, old] = ['2025-11-18.0001.jsonl', '2025-11-17.0001.jsonl']
    for (const name of [kept!, old!]) writeFileSync(join(folder, name), '{}\n')
    await open().stop()
    expect(readdirSync(folder)).toEqual([kept])
  })

  it('that can not be written give one warning and no error', async () => {
    writeFileSync(folder, 'a file is in the way')
    const log = open()
    for (const widget of ['notes', 'clock']) log.record({ event: 'removed', widget }, AGENT)
    await log.stop()
    expect(warnings).toEqual([expect.stringContaining('the record of the widget events')])
    expect(existsSync(join(folder, '2026-12-23.0001.jsonl'))).toBe(false)
  })
})
