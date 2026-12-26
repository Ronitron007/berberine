import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import * as promises from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CallToolRequest, CallToolResult, ServerContext } from '@modelcontextprotocol/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EndRecord, StartRecord } from '../src/call-record.ts'
import { CallTrace, type CallTraceOptions } from '../src/call-trace.ts'

vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof promises>()
  return { ...actual, appendFile: vi.fn(actual.appendFile), rm: vi.fn(actual.rm) }
})

const CALLER = { agent: 'Check Agent', agentId: 'check-agent-1' }
const HOST = { version: '1.2.3', pid: 42, started: 1_000 }
const DAY_MS = 24 * 60 * 60 * 1000
const MIB = 1024 * 1024
const NOON = Date.parse('2026-12-23T12:00:00Z')

let folder: string
let traces: CallTrace[]
let warnings: string[]

beforeEach(() => {
  folder = join(mkdtempSync(join(tmpdir(), 'call-trace-')), 'calls')
  traces = []
  warnings = []
})

afterEach(async () => {
  for (const trace of traces) await trace.stop()
  rmSync(join(folder, '..'), { recursive: true, force: true })
})

function open(options: Partial<CallTraceOptions> = {}): CallTrace {
  const trace = new CallTrace({
    folder, host: HOST, isOn: () => Promise.resolve(true), logger: { warn: (message) => { warnings.push(String(message)) } }, now: () => NOON, ...options,
  })
  traces.push(trace)
  return trace
}

const context = (signal = new AbortController().signal): ServerContext => ({ mcpReq: { signal } }) as ServerContext
const request = (name: string, input?: Record<string, unknown>): CallToolRequest => ({ method: 'tools/call', params: { name, ...(input !== undefined && { arguments: input }) } })
const answer = (body: Record<string, unknown>, isError = false): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(body) }], structuredContent: body, ...(isError && { isError }) })
const linesOf = (file = '2026-12-23.0001.jsonl'): (StartRecord | EndRecord)[] =>
  readFileSync(join(folder, file), 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line) as StartRecord | EndRecord)
const startOf = (file?: string): StartRecord => linesOf(file).find((line) => line.event === 'start')!
const endOf = (file?: string): EndRecord => linesOf(file).find((line) => line.event === 'end')!

async function call(trace: CallTrace, input: Record<string, unknown> | undefined, reply: CallToolResult, signal?: AbortSignal): Promise<void> {
  await trace.traced(CALLER, () => Promise.resolve(reply))(request('widget_call', input), context(signal))
  await trace.stop()
}

describe('the lines of one call', () => {
  it('has the type of the action, and no type for another tool', async () => {
    const typeOf = (widget: string, action: string): 'fetch' | undefined => widget === 'sample' && action === 'list' ? 'fetch' : undefined
    await call(open({ typeOf }), { slug: 'sample', action: 'list' }, answer({}))
    expect(startOf()).toMatchObject({ type: 'fetch' })
  })

  it('has the start with the input and the end with the answer, with numbers apart from contents', async () => {
    const input = { slug: 'sample', action: 'add', args: { by: 1 } }
    await call(open(), input, answer({ rev: 2 }))
    const [start, end] = linesOf()
    expect(start).toEqual({
      id: expect.any(String), event: 'start', time: '2026-12-23T12:00:00.000Z', ...CALLER, tool: 'widget_call', widget: 'sample', action: 'add', version: '1.2.3', host: { pid: 42, started: 1_000 },
      numbers: { inputBytes: JSON.stringify(input).length }, contents: { input: { text: JSON.stringify(input), bytes: JSON.stringify(input).length } },
    })
    expect(end).toEqual({
      id: start?.id, event: 'end', result: 'ok', numbers: { durationMs: expect.any(Number), answerBytes: 9 }, contents: { answer: [{ type: 'text', text: '{"rev":2}', bytes: 9 }] },
    })
  })

  it('names the widget of the answer when the input names none', async () => {
    await call(open(), { dir: '/widget' }, answer({ slug: 'made' }))
    expect(startOf().widget).toBeUndefined()
    expect(endOf().widget).toBe('made')
  })

  it.each([
    ['the code of a refused call', answer({ error: { code: 'invalid-args' } }, true), 'invalid-args'],
    ['the code of an answer that is not marked as an error', answer({ error: { code: 'stale-cursor' } }), 'stale-cursor'],
    ['internal-error for an error with no code', { content: [{ type: 'text', text: 'broken' }], isError: true } satisfies CallToolResult, 'internal-error'],
  ])('gives %s', async (_name, reply, result) => {
    await call(open(), {}, reply)
    expect(endOf().result).toBe(result)
  })

  it('has the error of a call that throws, and the call still throws', async () => {
    const trace = open()
    const unknown = Object.assign(new Error('Tool ghost not found'), { code: -32602 })
    await expect(trace.traced(CALLER, () => Promise.reject(unknown))(request('ghost'), context())).rejects.toBe(unknown)
    await trace.stop()
    expect(startOf().tool).toBe('ghost')
    expect(endOf()).toMatchObject({ result: '-32602', contents: { answer: [{ text: 'Tool ghost not found' }] } })
  })

  it('says that the agent cancelled the call', async () => {
    await call(open(), {}, answer({ status: 'timeout' }), AbortSignal.abort())
    expect(endOf().result).toBe('cancelled')
  })

  it('puts each line in the file of the day of its write', async () => {
    let time = Date.parse('2026-12-23T23:59:59.999Z')
    const trace = open({ now: () => time })
    await trace.traced(CALLER, () => { time += 10; return Promise.resolve(answer({})) })(request('widget_await'), context())
    await trace.stop()
    const [start] = linesOf('2026-12-23.0001.jsonl')
    expect(linesOf('2026-12-23.0001.jsonl')).toHaveLength(1)
    expect(linesOf('2026-12-24.0001.jsonl')).toEqual([expect.objectContaining({ event: 'end', id: start?.id })])
  })
})

describe('the contents', () => {
  it('cuts a long text at a whole character and gives its real size', async () => {
    const text = `a${'😀'.repeat(20_000)}`
    await call(open(), undefined, { content: [{ type: 'text', text }] })
    const [item] = endOf().contents.answer
    expect(item).toMatchObject({ bytes: 80_001, cut: true })
    expect(item).toHaveProperty('text', `a${'😀'.repeat(16_383)}`)
    expect(endOf().numbers.answerBytes).toBe(80_001)
  })

  it('keeps a text of exactly 64 KiB whole', async () => {
    const text = 'x'.repeat(64 * 1024)
    await call(open(), undefined, { content: [{ type: 'text', text }] })
    expect(endOf().contents.answer).toEqual([{ type: 'text', text, bytes: 64 * 1024 }])
  })

  it('keeps only the width, height, and size of an image', async () => {
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from('0000032000000258', 'hex'), Buffer.alloc(5_000, 7)])
    await call(open(), {}, { content: [{ type: 'image', mimeType: 'image/png', data: png.toString('base64') }] })
    expect(endOf().contents.answer).toEqual([{ type: 'image', mimeType: 'image/png', width: 800, height: 600, bytes: png.length }])
    expect(endOf().numbers.answerBytes).toBe(png.length)
  })

  it('has no data of an image inside a text', async () => {
    const data = Buffer.alloc(3_000, 9).toString('base64')
    const input = { args: { src: `data:image/png;base64,${data}`, after: 'kept' } }
    await call(open(), input, answer({}))
    expect(startOf().contents.input).toEqual({ text: '{"args":{"src":"data:image/png;3000 bytes","after":"kept"}}', bytes: JSON.stringify(input).length })
  })
})

describe('a write', () => {
  it('has the start on the disk before the tool runs', async () => {
    const trace = open()
    const seen = await trace.traced(CALLER, () => Promise.resolve(answer({ lines: linesOf().length })))(request('widget_call'), context())
    expect(seen.structuredContent).toEqual({ lines: 1 })
  })

  it('of the end does not hold the answer back', async () => {
    const disk = Promise.withResolvers<void>()
    vi.mocked(promises.appendFile).mockReturnValueOnce(disk.promise)
    const trace = open()
    const reply = trace.traced(CALLER, () => Promise.resolve(answer({})))(request('widget_call'), context())
    expect(await Promise.race([reply.then(() => 'answered'), new Promise((resolve) => { setTimeout(resolve, 1_000, 'held') })])).toBe('answered')
    disk.resolve()
  })

  it('that fails gives one warning, turns the trace off, and fails no call', async () => {
    const trace = open()
    await call(trace, {}, answer({}))
    rmSync(folder, { recursive: true })
    const traced = trace.traced(CALLER, () => Promise.resolve(answer({ rev: 1 })))
    expect(await traced(request('widget_call'), context())).toEqual(answer({ rev: 1 }))
    mkdirSync(folder)
    expect(await traced(request('widget_call'), context())).toEqual(answer({ rev: 1 }))
    await trace.stop()
    expect(readdirSync(folder)).toEqual([])
    expect(warnings).toHaveLength(1)
  })

  it('of the end that fails gives one warning too', async () => {
    vi.mocked(promises.appendFile).mockRejectedValueOnce(new Error('no space'))
    const trace = open()
    await call(trace, {}, answer({}))
    await call(trace, {}, answer({}))
    expect(linesOf().map((line) => line.event)).toEqual(['start'])
    expect(warnings).toHaveLength(1)
  })

  it('to a folder that can not be made fails no call', async () => {
    writeFileSync(folder, 'a file')
    const trace = open()
    expect(await trace.traced(CALLER, () => Promise.resolve(answer({})))(request('widget_call'), context())).toEqual(answer({}))
    await trace.stop()
    expect(warnings).toHaveLength(1)
  })

  it('makes a folder and a file that only the user can read', async () => {
    await call(open(), {}, answer({}))
    expect(statSync(folder).mode & 0o777).toBe(0o700)
    expect(statSync(join(folder, '2026-12-23.0001.jsonl')).mode & 0o777).toBe(0o600)
  })

  it('starts on a new line after a line that a full disk cut', async () => {
    mkdirSync(folder)
    writeFileSync(join(folder, '2026-12-23.0001.jsonl'), '{"id":"cut","ev')
    await call(open(), {}, answer({}))
    const [cut, ...whole] = readFileSync(join(folder, '2026-12-23.0001.jsonl'), 'utf8').trimEnd().split('\n')
    expect(cut).toBe('{"id":"cut","ev')
    expect(whole.map((text) => (JSON.parse(text) as StartRecord).event)).toEqual(['start', 'end'])
  })

  it('of an end starts on a new line after a cut line too', async () => {
    const trace = open()
    await trace.traced(CALLER, () => { appendFileSync(join(folder, '2026-12-23.0001.jsonl'), '{"cut'); return Promise.resolve(answer({})) })(request('widget_call'), context())
    await trace.stop()
    const texts = readFileSync(join(folder, '2026-12-23.0001.jsonl'), 'utf8').trimEnd().split('\n')
    expect(texts[1]).toBe('{"cut')
    expect(JSON.parse(texts[2] ?? '')).toMatchObject({ event: 'end', result: 'ok' })
  })

  it('takes the rights of other users from a folder and files that exist', async () => {
    mkdirSync(folder)
    chmodSync(folder, 0o755)
    for (const name of ['2026-12-22.0001.jsonl', '2026-12-23.0001.jsonl']) {
      writeFileSync(join(folder, name), '')
      chmodSync(join(folder, name), 0o644)
    }
    await call(open(), {}, answer({}))
    expect([folder, join(folder, '2026-12-22.0001.jsonl'), join(folder, '2026-12-23.0001.jsonl')].map((path) => statSync(path).mode & 0o777)).toEqual([0o700, 0o600, 0o600])
  })

  it.each(['folder', 'file'])('does not follow a link in the place of the %s', async (place) => {
    const target = join(folder, '..', 'target')
    if (place === 'folder') {
      mkdirSync(target)
      symlinkSync(target, folder)
    } else {
      mkdirSync(folder)
      writeFileSync(target, '')
      symlinkSync(target, join(folder, '2026-12-23.0001.jsonl'))
    }
    chmodSync(target, 0o755)
    await call(open(), {}, answer({}))
    expect(statSync(target).mode & 0o777).toBe(0o755)
    expect(place === 'folder' ? readdirSync(target) : readFileSync(target, 'utf8')).toHaveLength(0)
    expect(warnings).toHaveLength(1)
  })

  it('does not follow a link that comes after the start', async () => {
    const trace = open()
    const target = join(folder, '..', 'target')
    writeFileSync(target, '')
    symlinkSync(target, join(folder, '2026-12-23.0001.jsonl'))
    await call(trace, {}, answer({}))
    expect(readFileSync(target, 'utf8')).toBe('')
    expect(warnings).toHaveLength(1)
  })

  it('of two hosts goes to shared parts with no broken line and no lost line', async () => {
    const limits = { partBytes: 100_000, folderBytes: 10 * MIB, keepDays: 7 }
    const hosts = [open({ limits }), open({ limits })]
    await Promise.all(Array.from({ length: 200 }, (_, index) => hosts[index % 2]!.traced(CALLER, () => Promise.resolve(answer({ index, text: 'y'.repeat(5_000) })))(request('widget_call', { index }), context())))
    for (const host of hosts) await host.stop()
    const parts = readdirSync(folder).sort()
    const lines = parts.flatMap((name) => linesOf(name))
    const starts = lines.filter((line) => line.event === 'start').map((line) => line.id)
    const ends = lines.filter((line) => line.event === 'end').map((line) => line.id)
    expect(parts.length).toBeGreaterThan(5)
    expect(new Set(starts).size).toBe(200)
    expect(ends.sort()).toEqual(starts.sort())
  })
})

describe('the setting', () => {
  it('writes nothing for a call that starts while the trace is off', async () => {
    await call(open({ isOn: () => Promise.resolve(false) }), {}, answer({}))
    expect(readdirSync(folder)).toEqual([])
  })

  it('leaves the contents out of an answer that comes after the trace is off', async () => {
    let on = true
    const trace = open({ isOn: () => Promise.resolve(on) })
    await trace.traced(CALLER, () => { on = false; return Promise.resolve(answer({ secret: 1 })) })(request('widget_await'), context())
    await trace.stop()
    expect(endOf()).toMatchObject({ result: 'ok', numbers: { answerBytes: 12 } })
    expect(endOf()).not.toHaveProperty('contents')
  })
})

describe('the parts', () => {
  const day = (ago: number, part = 1): string => `${new Date(NOON - ago * DAY_MS).toISOString().slice(0, 10)}.${String(part).padStart(4, '0')}.jsonl`
  const put = (name: string, bytes: number): void => {
    writeFileSync(join(folder, name), '')
    truncateSync(join(folder, name), bytes)
  }
  const names = (): string[] => readdirSync(folder).sort()
  beforeEach(() => { mkdirSync(folder, { mode: 0o700 }) })

  it('go after 7 days, and a file of another name stays', async () => {
    for (const ago of [0, 7, 8, 30]) put(day(ago), 1)
    writeFileSync(join(folder, 'notes.txt'), 'mine')
    await open().stop()
    expect(names()).toEqual([day(7), day(0), 'notes.txt'])
  })

  it('go after 7 days on a host that gets no call', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      let time = NOON
      put(day(7), 1)
      const trace = open({ now: () => time })
      await trace.traced(CALLER, () => Promise.resolve(answer({})))(request('widget_call'), context())
      await vi.waitFor(() => { expect(linesOf()).toHaveLength(2) })
      expect(names()).toEqual([day(7), day(0)])
      time += DAY_MS
      vi.advanceTimersByTime(60 * 60 * 1000)
      await vi.waitFor(() => { expect(names()).toEqual([day(0)]) })
    } finally {
      vi.useRealTimers()
    }
  })

  it('have at most 10 MiB, and the next line starts the next part', async () => {
    put(day(0, 1), 10 * MIB)
    put(day(0, 2), 10 * MIB - 10)
    await call(open(), {}, answer({}))
    expect(names()).toEqual([day(0, 1), day(0, 2), day(0, 3)])
    expect(linesOf(day(0, 3)).map((line) => line.event)).toEqual(['start', 'end'])
    expect(statSync(join(folder, day(0, 2))).size).toBe(10 * MIB - 10)
  })

  it('go from the oldest when the folder has more than 100 MiB', async () => {
    put(day(2), 60 * MIB)
    put(day(1), 60 * MIB)
    put(day(0), 40 * MIB)
    await open().stop()
    expect(names()).toEqual([day(1), day(0)])
  })

  it('of a busy day go from the oldest, and the newest calls stay', async () => {
    const trace = open({ limits: { partBytes: 2_000, folderBytes: 6_000, keepDays: 7 } })
    for (let index = 0; index < 60; index += 1) await call(trace, { index }, answer({ index }))
    const parts = names()
    const lines = parts.flatMap((name) => linesOf(name))
    expect(parts[0]).not.toBe(day(0, 1))
    expect(lines.slice(-2)).toMatchObject([{ event: 'start', contents: { input: { text: '{"index":59}' } } }, { event: 'end' }])
    expect(parts.reduce((sum, name) => sum + statSync(join(folder, name)).size, 0)).toBeLessThanOrEqual(6_000)
    expect(lines.length).toBeGreaterThan(8)
  })

  it('do not go while they are open, also when one is over the limit', async () => {
    put(day(1), 100)
    const trace = open({ limits: { partBytes: 10 * MIB, folderBytes: 50, keepDays: 7 } })
    await call(trace, {}, answer({}))
    expect(names()).toEqual([day(0)])
    expect(linesOf().map((line) => line.event)).toEqual(['start', 'end'])
  })

  it('that can not go turn the trace off with one warning', async () => {
    put(day(8), 1)
    vi.mocked(promises.rm).mockRejectedValueOnce(new Error('not allowed'))
    await open().stop()
    expect(warnings).toHaveLength(1)
  })
})
