import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RecordedCalls } from '../src/recorded-calls.ts'

const HOST = { version: '1.2.3', pid: process.pid, started: 1_000 }
const ENDED_HOST = { pid: 2 ** 22 + 1, started: 1_000 }
const PART = '2026-12-24.0001.jsonl'
const NEXT_PART = '2026-12-24.0002.jsonl'
const PRIVATE = 'a private note'

let work: string
let folder: string
let calls: RecordedCalls

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'recorded-calls-'))
  folder = join(work, 'calls')
  mkdirSync(folder)
  calls = new RecordedCalls(folder, HOST)
})
afterEach(() => {
  calls.stop()
  rmSync(work, { recursive: true, force: true })
})

interface Start { agent?: string, tool?: string, widget?: string, action?: string, host?: { pid: number, started: number }, text?: string }

function startLine(id: string, { agent = 'Claude', tool = 'widget_call', widget, action, host = { pid: HOST.pid, started: HOST.started }, text = '{}' }: Start = {}): string {
  return `${JSON.stringify({ id, event: 'start', time: '2026-12-24T10:00:00.000Z', agent, agentId: 'a', tool, widget, action, version: HOST.version, host, numbers: { inputBytes: text.length }, contents: { input: { text, bytes: text.length } } })}\n`
}

function endLine(id: string, result = 'ok', text = 'done'): string {
  return `${JSON.stringify({ id, event: 'end', result, numbers: { durationMs: 2, answerBytes: text.length }, contents: { answer: [{ type: 'text', text, bytes: text.length }] } })}\n`
}

const write = (part: string, ...lines: string[]): void => { appendFileSync(join(folder, part), lines.join('')) }
const ids = async (filter = {}): Promise<string[]> => (await calls.list(filter)).calls.map((call) => call.id)

describe('the list of the recorded calls', () => {
  it('is empty when no folder exists', async () => {
    rmSync(folder, { recursive: true })
    expect(await calls.list({})).toEqual({ calls: [], matching: 0, recorded: 0, agents: [], widgets: [] })
  })

  it('gives the newest call first, and no contents', async () => {
    write(PART, startLine('one', { widget: 'notes', action: 'write', text: JSON.stringify({ note: PRIVATE }) }), endLine('one', 'ok', PRIVATE), startLine('two'), endLine('two', 'timeout'))
    const list = await calls.list({})
    expect(list.calls).toEqual([
      { id: 'two', time: '2026-12-24T10:00:00.000Z', agent: 'Claude', tool: 'widget_call', state: { kind: 'ended', result: 'timeout', durationMs: 2 }, failed: true },
      { id: 'one', time: '2026-12-24T10:00:00.000Z', agent: 'Claude', tool: 'widget_call', widget: 'notes', action: 'write', state: { kind: 'ended', result: 'ok', durationMs: 2 }, failed: false },
    ])
    expect(JSON.stringify(list)).not.toContain(PRIVATE)
  })

  it('reads only what came after the last read, also a line that was half written', async () => {
    const line = endLine('one')
    write(PART, startLine('one'), line.slice(0, 40))
    expect((await calls.list({})).calls[0]?.state).toEqual({ kind: 'running' })
    write(PART, line.slice(40))
    write(NEXT_PART, startLine('two'))
    expect((await calls.list({})).calls.map((call) => [call.id, call.state.kind])).toEqual([['two', 'running'], ['one', 'ended']])
  })

  it('shows a call with no end as running in this host and as cut off after its host ended', async () => {
    write(PART, startLine('cut', { host: ENDED_HOST }), startLine('old-start', { host: { pid: HOST.pid, started: 5 } }), startLine('held'))
    expect((await calls.list({})).calls.map((call) => [call.id, call.state.kind, call.failed])).toEqual([['held', 'running', false], ['old-start', 'cut-off', true], ['cut', 'cut-off', true]])
  })

  it('skips an end with no start, a broken line, and a line of another shape', async () => {
    write(PART, endLine('orphan'), startLine('torn').replace(/\}\}\}\n$/u, '\n'), 'not json\n', '\n', '{"id":"x","event":"start"}\n', startLine('good'), endLine('good'))
    expect(await ids()).toEqual(['good'])
  })

  it('does not call a cancelled call a failure', async () => {
    write(PART, startLine('one'), endLine('one', 'cancelled'))
    expect((await calls.list({ failed: true })).matching).toBe(0)
  })

  it('filters the whole history, and keeps the names of each agent and widget', async () => {
    write(PART, startLine('old', { agent: 'Cursor', widget: 'board' }), endLine('old', 'invalid-args'))
    write(NEXT_PART, ...Array.from({ length: 250 }, (_, index) => startLine(`n${String(index)}`, { widget: 'notes' }) + endLine(`n${String(index)}`)))
    const all = await calls.list({})
    expect([all.calls.length, all.matching, all.recorded, all.agents, all.widgets]).toEqual([200, 251, 251, ['Claude', 'Cursor'], ['board', 'notes']])
    expect(await ids({ agent: 'Cursor' })).toEqual(['old'])
    expect(await ids({ widget: 'board' })).toEqual(['old'])
    expect(await ids({ failed: true })).toEqual(['old'])
    expect(await ids({ agent: 'Claude', failed: true })).toEqual([])
    expect((await calls.list({ agent: 'Cursor' })).agents).toEqual(['Claude', 'Cursor'])
  })

  it('drops the calls of a part that is gone', async () => {
    write(PART, startLine('old'), endLine('old'))
    write(NEXT_PART, startLine('new'), endLine('new'))
    expect(await ids()).toEqual(['new', 'old'])
    rmSync(join(folder, PART))
    expect(await ids()).toEqual(['new'])
    expect(await calls.contents('old')).toBeUndefined()
  })

  it('reads again after the index was forgotten', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      write(PART, startLine('one'), endLine('one'))
      expect(await ids()).toEqual(['one'])
      await vi.advanceTimersByTimeAsync(120_000)
      expect(await ids()).toEqual(['one'])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the contents of one call', () => {
  it('gives what was sent and what came back', async () => {
    write(PART, startLine('one', { text: JSON.stringify({ note: PRIVATE }) }), endLine('one', 'ok', 'saved'))
    expect(await calls.contents('one')).toMatchObject({ call: { id: 'one' }, version: '1.2.3', sent: { text: JSON.stringify({ note: PRIVATE }) }, received: [{ type: 'text', text: 'saved' }] })
  })

  it('gives no answer for a call that still runs or whose answer was not recorded', async () => {
    write(PART, startLine('held'), startLine('off'), `${JSON.stringify({ id: 'off', event: 'end', result: 'ok', numbers: { durationMs: 2, answerBytes: 4 } })}\n`)
    expect(await calls.contents('held')).not.toHaveProperty('received')
    expect((await calls.contents('off'))?.call.state.kind).toBe('ended')
    expect(await calls.contents('off')).not.toHaveProperty('received')
  })

  it('knows no call with another id', async () => {
    expect(await calls.contents('nothing')).toBeUndefined()
  })
})

describe('Clear', () => {
  it('deletes each part, keeps a file that is not a part, and reads the calls that come later', async () => {
    write(PART, startLine('one'))
    write(NEXT_PART, startLine('two'))
    writeFileSync(join(folder, 'notes.txt'), 'mine')
    expect(await ids()).toEqual(['two', 'one'])
    await calls.clear()
    expect(readdirSync(folder)).toEqual(['notes.txt'])
    expect((await calls.list({})).recorded).toBe(0)
    write(PART, startLine('three'))
    expect(await ids()).toEqual(['three'])
  })

  it('does not follow a link in the place of the folder', async () => {
    const elsewhere = join(work, 'elsewhere')
    mkdirSync(elsewhere)
    writeFileSync(join(elsewhere, PART), 'mine')
    rmSync(folder, { recursive: true })
    symlinkSync(elsewhere, folder)
    await calls.clear()
    expect(readdirSync(elsewhere)).toEqual([PART])
  })
})
