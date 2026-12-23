import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import * as promises from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CallToolRequest, CallToolResult, ServerContext } from '@modelcontextprotocol/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EndRecord, StartRecord } from '../src/call-record.ts'
import { CallTrace, type CallTraceOptions } from '../src/call-trace.ts'

vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof promises>()
  return { ...actual, appendFile: vi.fn(actual.appendFile) }
})

const CALLER = { agent: 'Check Agent', agentId: 'check-agent-1' }
const HOST = { version: '1.2.3', pid: 42, started: 1_000 }
const DAY_MS = 24 * 60 * 60 * 1000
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
const linesOf = (file = '2026-12-23.jsonl'): (StartRecord | EndRecord)[] =>
  readFileSync(join(folder, file), 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line) as StartRecord | EndRecord)
const startOf = (file?: string): StartRecord => linesOf(file).find((line) => line.event === 'start')!
const endOf = (file?: string): EndRecord => linesOf(file).find((line) => line.event === 'end')!

async function call(trace: CallTrace, input: Record<string, unknown> | undefined, reply: CallToolResult, signal?: AbortSignal): Promise<void> {
  await trace.traced(CALLER, () => Promise.resolve(reply))(request('widget_call', input), context(signal))
  await trace.stop()
}

describe('the lines of one call', () => {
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

  it('keeps both lines in the file of the day of the start', async () => {
    let time = Date.parse('2026-12-23T23:59:59.999Z')
    const trace = open({ now: () => time })
    await trace.traced(CALLER, () => { time += 10; return Promise.resolve(answer({})) })(request('widget_await'), context())
    await call(trace, {}, answer({}))
    expect(linesOf('2026-12-23.jsonl').map((line) => line.event)).toEqual(['start', 'end'])
    expect(linesOf('2026-12-24.jsonl').map((line) => line.event)).toEqual(['start', 'end'])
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
    expect(statSync(join(folder, '2026-12-23.jsonl')).mode & 0o777).toBe(0o600)
  })

  it('of two hosts goes to one file with no broken line', async () => {
    const hosts = [open(), open()]
    await Promise.all(Array.from({ length: 200 }, (_, index) => hosts[index % 2]!.traced(CALLER, () => Promise.resolve(answer({ index, text: 'y'.repeat(5_000) })))(request('widget_call', { index }), context())))
    for (const host of hosts) await host.stop()
    const unended = new Set<string>()
    for (const line of linesOf()) {
      if (line.event === 'start') unended.add(line.id)
      else expect(unended.delete(line.id)).toBe(true)
    }
    expect(linesOf()).toHaveLength(400)
    expect(unended.size).toBe(0)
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

describe('the old files', () => {
  const day = (ago: number): string => `${new Date(NOON - ago * DAY_MS).toISOString().slice(0, 10)}.jsonl`
  const put = (ago: number, bytes: number): void => { writeFileSync(join(folder, day(ago)), 'z'.repeat(bytes)) }
  beforeEach(() => { mkdirSync(folder, { mode: 0o700 }) })

  it('go after 7 days, and a file of another name stays', async () => {
    for (const ago of [0, 7, 8, 30]) put(ago, 1)
    writeFileSync(join(folder, 'notes.txt'), 'mine')
    await open().stop()
    expect(readdirSync(folder).sort()).toEqual([day(7), day(0), 'notes.txt'])
  })

  it('go from the oldest when the folder is over its limit', async () => {
    for (const ago of [3, 2, 1]) put(ago, 400)
    await open({ folderLimitBytes: 900 }).stop()
    expect(readdirSync(folder).sort()).toEqual([day(2), day(1)])
  })

  it('go after a call too', async () => {
    put(1, 100)
    const trace = open({ folderLimitBytes: 700 })
    await call(trace, {}, answer({ text: 'w'.repeat(500) }))
    expect(existsSync(join(folder, day(1)))).toBe(false)
  })

  it('that can not go turn the trace off with one warning', async () => {
    put(8, 1)
    chmodSync(folder, 0o500)
    try {
      await open().stop()
      expect(warnings).toHaveLength(1)
    } finally {
      chmodSync(folder, 0o700)
    }
  })
})
