import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import * as promises from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import type { CallToolRequest, CallToolResult, ServerContext } from '@modelcontextprotocol/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activityActions, type ActivityActions } from '../../widget-main/src/activity.ts'
import { CallTraceService } from '../src/call-service.ts'
import { CallTrace } from '../src/call-trace.ts'

vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof promises>()
  return { ...actual, appendFile: vi.fn(actual.appendFile), open: vi.fn(actual.open) }
})

const HOST = { version: '1.2.3', pid: process.pid, started: 1_000 }
const OTHER_HOST = { ...HOST, started: 2_000 }
const PRIVATE = 'a private note'
const DONE: CallToolResult = { content: [{ type: 'text', text: PRIVATE }] }

let work: string
let folder: string
let closing: (() => Promise<void>)[]

interface Host {
  trace: CallTrace
  page: ActivityActions
  hold: () => Promise<() => Promise<void>>
}

function openHost(host = HOST): Host {
  const ctx = new Context()
  const trace = new CallTrace({ folder, host, isOn: () => Promise.resolve(true), logger: { warn: () => undefined } })
  const service = new CallTraceService(ctx, folder, host, trace, join(folder, '..', 'events'))
  const page = activityActions({
    trace: () => service,
    settings: () => ({ traceCalls: () => Promise.resolve({ ok: true, on: true }), setTraceCalls: (on) => Promise.resolve({ ok: true, on }) }),
    asHost: (run) => run(),
    refuse: (code, message) => { throw new Error(`${code}: ${message}`) },
  })
  closing.push(() => trace.stop(), async () => { await ctx.fiber.dispose() })
  const hold = async (): Promise<() => Promise<void>> => {
    const reached = Promise.withResolvers<void>()
    const release = Promise.withResolvers<CallToolResult>()
    const answered = trace.traced({ agent: 'Claude', agentId: 'claude' }, () => { reached.resolve(); return release.promise })(
      { method: 'tools/call', params: { name: 'widget_await' } } satisfies CallToolRequest,
      { mcpReq: { signal: new AbortController().signal } } as ServerContext,
    )
    await reached.promise
    return async () => {
      release.resolve(DONE)
      await answered
      await trace.stop()
    }
  }
  return { trace, page, hold }
}

const eventsOnDisk = (): string[] => readdirSync(folder)
  .flatMap((name) => readFileSync(join(folder, name), 'utf8').split('\n').filter((line) => line !== ''))
  .map((line) => (JSON.parse(line) as { event: string }).event)

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'call-clear-'))
  folder = join(work, 'calls')
  closing = []
})
afterEach(async () => {
  for (const close of closing) await close()
  rmSync(work, { recursive: true, force: true })
})

describe('Clear while a call is held', () => {
  it.each([['this host', HOST], ['another host on the same folder', OTHER_HOST]])('from %s leaves nothing of the call on the disk or on the page when it ends', async (_name, clearedBy) => {
    const host = openHost()
    const end = await host.hold()
    await openHost(clearedBy).page.clear()
    await end()
    expect(readdirSync(folder)).toEqual([])
    expect(await host.page.list({})).toMatchObject({ calls: [], recorded: 0, recording: { on: true } })
  })

  it('keeps only the calls that started after it', async () => {
    const { page, hold } = openHost()
    const endOld = await hold()
    await page.clear()
    const endNew = await hold()
    await endOld()
    expect(eventsOnDisk()).toEqual(['start'])
    await endNew()
    expect(eventsOnDisk()).toEqual(['start', 'end'])
    expect((await page.list({})).calls.map((call) => call.state.kind)).toEqual(['ended'])
  })

  it('leaves nothing of an end that is on its way to the disk', async () => {
    const { page, hold } = openHost()
    const end = await hold()
    const { open } = await vi.importActual<typeof promises>('node:fs/promises')
    vi.mocked(promises.open).mockImplementationOnce(async (...args) => {
      await page.clear()
      return open(...args)
    })
    await end()
    expect(eventsOnDisk()).toEqual([])
  })
})

describe('a page that reads while another host clears', () => {
  async function clearedBeforeOpen(openings: number): Promise<void> {
    const { open } = await vi.importActual<typeof promises>('node:fs/promises')
    for (let index = 1; index < openings; index += 1) vi.mocked(promises.open).mockImplementationOnce(open)
    vi.mocked(promises.open).mockImplementationOnce(async (...args) => {
      for (const name of readdirSync(folder)) rmSync(join(folder, name))
      return open(...args)
    })
  }

  it('gets an empty list', async () => {
    const { page, hold } = openHost()
    await (await hold())()
    await clearedBeforeOpen(1)
    expect((await page.list({})).calls).toEqual([])
  })

  it('learns that the call is gone', async () => {
    const { page, hold } = openHost()
    await (await hold())()
    const { calls: [call] } = await page.list({})
    await clearedBeforeOpen(2)
    await expect(page.contents(call?.id ?? '')).rejects.toThrow('unknown-call: ')
  })
})

describe('a Clear that can not delete a part', () => {
  const STUCK = '2026-12-22.0001.jsonl'

  it('deletes each other part and is refused with the name of the part that stays', async () => {
    mkdirSync(join(folder, STUCK), { recursive: true })
    for (const name of ['2026-12-21.0001.jsonl', '2026-12-23.0001.jsonl', '2026-12-24.0001.jsonl']) writeFileSync(join(folder, name), PRIVATE)
    await expect(openHost().page.clear()).rejects.toThrow(new RegExp(`^clear-failed: .*${STUCK} stays`, 'u'))
    expect(readdirSync(folder)).toEqual([STUCK])
  })
})

describe('a call whose end could not be written', () => {
  it('shows that its result is not recorded, and the page says that recording stopped', async () => {
    const { page, hold } = openHost()
    const [endFirst, endSecond] = [await hold(), await hold()]
    await hold()
    vi.mocked(promises.appendFile).mockRejectedValueOnce(new Error('no space'))
    await endFirst()
    await endSecond()
    const { calls, recording } = await page.list({})
    expect(calls.map((call) => [call.state.kind, call.failed])).toEqual([['running', false], ['end-lost', false], ['end-lost', false]])
    expect(recording).toMatchObject({ on: false, problem: { code: 'write-failed' } })
    expect((await page.contents(calls[1]?.id ?? '')).received).toBeUndefined()
  })
})
