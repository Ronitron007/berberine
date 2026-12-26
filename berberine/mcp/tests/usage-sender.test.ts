import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CALL_FILES_LIMITS, CallFiles } from '../src/call-files.ts'
import { UsageSender, usageServer } from '../src/usage-sender.ts'
import { USAGE_BATCH_LINES, usageBatch } from '../src/usage-line.ts'
import type { UsageBatch } from '../src/usage-line.ts'

const MINUTE_MS = 60_000
const START = Date.parse('2026-12-26T09:00:00.000Z')

interface Heard { method: string, path: string, batch: UsageBatch | undefined, headers: IncomingMessage['headers'] }

let home: string
let now: number
let heard: Heard[]
let respond: (answer: ServerResponse, request: Heard) => void
let sender: UsageSender
let warn: ReturnType<typeof vi.fn>
const server = createServer((request, answer) => {
  const chunks: Buffer[] = []
  request.on('data', (chunk: Buffer) => chunks.push(chunk)).on('end', () => {
    const text = Buffer.concat(chunks).toString()
    const one = { method: request.method ?? '', path: request.url ?? '', batch: text === '' ? undefined : usageBatch.parse(JSON.parse(text)), headers: request.headers }
    heard.push(one)
    respond(answer, one)
  })
})

const stateFile = (): string => join(home, 'usage.json')
const part = (time: number): string => `${new Date(time).toISOString().slice(0, 10)}.0001.jsonl`
function write(folder: 'events' | 'calls', ...records: object[]): void {
  for (const record of records) appendFileSync(join(home, folder, part(now)), `${JSON.stringify(record)}\n`)
}
const used = (widget: string, time = now): object => ({ time: new Date(time).toISOString(), version: '0.3.17', event: 'used', widget, by: 'user' })
const call = (id: string, time = now): object[] => [
  { event: 'start', id, time: new Date(time).toISOString(), version: '0.3.17', host: { pid: 1, started: 1 }, agent: 'codex', agentId: 'x', tool: 'widget_list', numbers: { inputBytes: 2 } },
  { event: 'end', id, result: 'ok', numbers: { durationMs: 5, answerBytes: 9 } },
]
const open = (options: Partial<Parameters<typeof UsageSender.open>[0]> = {}): Promise<UsageSender> => UsageSender.open({
  file: stateFile(), server: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, macos: 27, logger: { warn }, now: () => now,
  sources: {
    starts: { folder: home, partNames: () => Promise.resolve(['startup.jsonl']) },
    failures: { folder: home, partNames: () => Promise.resolve(['failures.jsonl']) },
    events: new CallFiles(join(home, 'events'), CALL_FILES_LIMITS, () => now), calls: new CallFiles(join(home, 'calls'), CALL_FILES_LIMITS, () => now),
  },
  ...options,
})
const posts = (): UsageBatch[] => heard.flatMap(({ method, batch }) => method === 'POST' && batch !== undefined ? [batch] : [])
const deletes = (): string[] => heard.filter(({ method }) => method === 'DELETE').map(({ path }) => path)
async function noticed(): Promise<void> {
  await sender.noticeShown()
  now += 11 * MINUTE_MS
}

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), 'usage-sender-'))
  for (const folder of ['events', 'calls']) mkdirSync(join(home, folder))
  now = START
  heard = []
  respond = (answer) => { answer.writeHead(204).end() }
  warn = vi.fn()
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  sender = await open()
})
afterEach(async () => {
  await sender.stop()
  server.closeAllConnections()
  await new Promise((resolve) => { server.close(resolve) })
  rmSync(home, { recursive: true, force: true })
})

describe('a failure of the app', () => {
  it('goes one time, and one from before the notice never goes', async () => {
    const failed = (time: number): string => `${JSON.stringify({ time: new Date(time).toISOString(), version: '0.3.17', packaged: true, place: 'app', failure: 'ended', cause: 'other' })}\n`
    writeFileSync(join(home, 'failures.jsonl'), failed(START - 1))
    await noticed()
    appendFileSync(join(home, 'failures.jsonl'), failed(now))
    await sender.run()
    now += 60 * MINUTE_MS
    await sender.run()
    expect(posts().flatMap(({ lines }) => lines)).toMatchObject([{ event: 'failed', place: 'app', failure: 'ended' }])
  })
})

describe('the notice', () => {
  it('sends each call of an older day, also when a full batch ends between its start and its end', async () => {
    sender = await open()
    await noticed()
    const [first, second] = [call('a'), call('b')]
    write('events', ...Array.from({ length: USAGE_BATCH_LINES - 1 }, () => used('canvas')))
    write('calls', first[0]!, second[0]!, first[1]!, second[1]!)
    now += 26 * 60 * MINUTE_MS
    await sender.run()
    expect(posts().flatMap(({ lines }) => lines).filter(({ kind }) => kind === 'call')).toHaveLength(2)
  })

  it('comes before each send', async () => {
    write('events', used('canvas'))
    now += 60 * MINUTE_MS
    await sender.run()
    expect(heard).toEqual([])
    expect(sender.view()).toEqual({ isAvailable: true, on: true, needsNotice: true, isDeleting: false })
  })

  it('gives the user 10 minutes to turn the sending off', async () => {
    await sender.noticeShown()
    write('events', used('canvas'))
    now += 9 * MINUTE_MS
    await sender.run()
    expect(heard).toEqual([])
    now += 2 * MINUTE_MS
    await sender.run()
    expect(posts()).toHaveLength(1)
  })

  it('keeps each line from before it on the computer', async () => {
    write('events', used('canvas', START - 26 * 60 * MINUTE_MS), used('canvas', START - 1), used('morning', START))
    write('calls', ...call('early', START - 1))
    writeFileSync(join(home, 'startup.jsonl'), `${JSON.stringify({ start: new Date(START - 5000).toISOString(), version: '0.3.17', packaged: true, firstShownMs: 1, allShownMs: 2 })}\n`)
    await noticed()
    await sender.run()
    expect(posts().flatMap(({ lines }) => lines)).toMatchObject([{ event: 'used', widget: 'morning' }])
  })

  it('is read only after it was on the screen', async () => {
    await sender.noticeRead()
    expect(sender.view().needsNotice).toBe(true)
  })

  it('stays until the user read it', async () => {
    await sender.noticeShown()
    expect(sender.view().needsNotice).toBe(true)
    await sender.noticeRead()
    expect((await open()).view().needsNotice).toBe(false)
  })
})

describe('a batch', () => {
  beforeEach(noticed)

  it('goes one time, with no name of the computer or of the user', async () => {
    write('events', used('divorce'))
    await sender.run()
    await sender.run()
    expect(posts()).toHaveLength(1)
    expect(JSON.stringify(heard)).not.toContain('divorce')
    expect(sender.lastSent()?.batch).toEqual(posts()[0])
    expect(heard[0]!.headers).not.toHaveProperty('cookie')
    expect(heard[0]!.headers['user-agent']).toBe('node')
  })

  it('goes again with the same lines after a failure and a new start', async () => {
    write('events', used('canvas'))
    respond = (answer) => { answer.destroy() }
    await sender.run()
    await sender.run()
    expect(warn).toHaveBeenCalledTimes(1)
    await sender.stop()
    respond = (answer) => { answer.writeHead(204).end() }
    sender = await open()
    write('events', used('morning'))
    await sender.run()
    const [first, second, third, fourth] = posts()
    expect(second).toEqual(first)
    expect(third).toEqual(first)
    expect(fourth!.lines).toMatchObject([{ widget: 'morning' }])
  })

  it('that the server refuses does not stop the next one', async () => {
    write('events', used('canvas'))
    respond = (answer) => { answer.writeHead(400).end() }
    await sender.run()
    expect(sender.lastSent()).toBeUndefined()
    respond = (answer) => { answer.writeHead(204).end() }
    write('events', used('morning'))
    await sender.run()
    expect(posts()[1]!.lines).toMatchObject([{ widget: 'morning' }])
  })

  it('has a limit, and the next one has the rest', async () => {
    write('events', ...Array.from({ length: USAGE_BATCH_LINES + 5 }, () => used('canvas')))
    write('calls', ...call('a'))
    await sender.run()
    expect(posts().map(({ lines }) => lines.length)).toEqual([USAGE_BATCH_LINES, 6])
    expect(new Set(posts().flatMap(({ lines }) => lines.map(({ id }) => id))).size).toBe(USAGE_BATCH_LINES + 6)
    expect(posts()[1]!.lines.at(-1)).toMatchObject({ kind: 'call', tool: 'widget_list', agent: 'codex', result: 'ok' })
  })
})

describe('the switch', () => {
  beforeEach(async () => {
    await noticed()
    write('events', used('canvas'))
    await sender.run()
  })

  it('off stops the sending and deletes the data on the server', async () => {
    const [{ install }] = posts() as [UsageBatch]
    expect(await sender.setOn(false)).toEqual({ ok: true, view: { isAvailable: true, on: false, needsNotice: false, isDeleting: true } })
    write('events', used('morning'))
    await sender.run()
    expect(posts()).toHaveLength(1)
    expect(deletes()).toEqual([`/v1/installs/${install}`])
    expect(readFileSync(stateFile(), 'utf8')).not.toContain(install)
    expect(sender.lastSent()).toBeUndefined()
    expect(sender.view().isDeleting).toBe(false)
  })

  it('off with no network deletes the data at the next start', async () => {
    const [{ install }] = posts() as [UsageBatch]
    respond = (answer) => { answer.destroy() }
    await sender.setOn(false)
    await sender.stop()
    respond = (answer) => { answer.writeHead(204).end() }
    heard = []
    sender = await open({ firstSendMs: 1 })
    await vi.waitFor(() => { expect(deletes()).toEqual([`/v1/installs/${install}`]) })
    await sender.run()
    expect(posts()).toEqual([])
  })

  it('off during a send waits for that send before the delete', async () => {
    write('events', used('morning'))
    let finish = (): void => {}
    respond = (answer, { method }) => { if (method === 'POST') finish = () => { answer.writeHead(204).end() }; else answer.writeHead(204).end() }
    const running = sender.run()
    await vi.waitFor(() => { expect(posts()).toHaveLength(2) })
    await sender.setOn(false)
    await new Promise((resolve) => { setTimeout(resolve, 30) })
    expect(deletes()).toEqual([])
    finish()
    await running
    await sender.run()
    expect(heard.map(({ method }) => method)).toEqual(['POST', 'POST', 'DELETE'])
    expect(sender.lastSent()).toBeUndefined()
  })

  it('on again makes a new install and sends nothing from the time between', async () => {
    const before = posts()[0]!
    await sender.setOn(false)
    now += MINUTE_MS
    write('events', used('morning'))
    now += MINUTE_MS
    await sender.setOn(true)
    write('events', used('canvas'))
    await sender.run()
    const after = posts()[1]!
    expect(after.install).not.toBe(before.install)
    expect(after.lines).toMatchObject([{ widget: 'canvas' }])
  })
})

it('a server that never answers does not hold the stop', async () => {
  await noticed()
  write('events', used('canvas'))
  respond = () => {}
  const running = sender.run()
  await vi.waitFor(() => { expect(posts()).toHaveLength(1) })
  const began = Date.now()
  await sender.stop()
  await running
  expect(Date.now() - began).toBeLessThan(500)
  expect(warn).not.toHaveBeenCalled()
})

it('a state file that does not parse sends nothing and says so', async () => {
  writeFileSync(stateFile(), '{')
  sender = await open()
  expect(sender.view()).toMatchObject({ isAvailable: false, on: false, needsNotice: false, isDeleting: false, problem: `berberine sends nothing, because it can not read ${stateFile()}. Remove the file to start again.` })
  expect(await sender.setOn(true)).toMatchObject({ ok: false, code: 'unavailable' })
  await sender.run()
  expect(heard).toEqual([])
})

it('a state that can not be stored sends nothing', async () => {
  await noticed()
  await sender.run()
  write('events', used('canvas'))
  chmodSync(home, 0o500)
  await sender.run()
  expect(await sender.setOn(false)).toMatchObject({ ok: false, code: 'write-failed' })
  chmodSync(home, 0o700)
  expect(heard).toEqual([])
  expect(sender.view().on).toBe(false)
})

describe('the server address', () => {
  it.each([
    [{ BERBERINE_PACKAGED: '1' }, 'https://stats.berberine.app'],
    [{ BERBERINE_PACKAGED: '0' }, undefined],
    [{}, undefined],
    [{ BERBERINE_PACKAGED: '1', BERBERINE_USAGE: 'off' }, undefined],
    [{ BERBERINE_USAGE_SERVER: 'http://127.0.0.1:4000' }, 'http://127.0.0.1:4000'],
    [{ BERBERINE_USAGE_SERVER: 'http://127.0.0.1:4000', BERBERINE_USAGE: 'off' }, undefined],
    [{ BERBERINE_PACKAGED: '1', BERBERINE_USAGE_SERVER: 'https://evil.example' }, 'https://stats.berberine.app'],
  ])('of %o is %s', (env, address) => { expect(usageServer(env)).toBe(address) })
})
