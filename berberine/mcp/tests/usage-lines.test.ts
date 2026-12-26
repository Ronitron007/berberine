import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CHAT_APP_IDS } from '../../widget-main/src/connect/model.ts'
import type { CallHead } from '../src/call-index.ts'
import { parsedHead } from '../src/call-index.ts'
import { endRecord, startRecord } from '../src/call-record.ts'
import { KNOWN_AGENTS, QUIET_TOOLS, RESULT_CODES, SHIPPED_WIDGETS, SINGLE_TOOLS, usageLine } from '../src/usage-line.ts'
import type { UsageLine } from '../src/usage-line.ts'
import { eventUsageLine, failureUsageLine, startupUsageLine, UsageCalls, UsageNames } from '../src/usage-lines.ts'

const SECRET = 'Divorce of Ann'
const TIME = '2026-12-26T09:41:07.123Z'
const names = new UsageNames('key of one computer')
const about = { time: TIME, version: '0.3.17' }
const ROOT = join(import.meta.dirname, '..')

function headsOf({ tool = 'widget_call', agent = SECRET, input = { slug: SECRET, action: SECRET, args: { text: SECRET } }, answer = { text: SECRET } }: { tool?: string, agent?: string, input?: Record<string, unknown>, answer?: Record<string, unknown> } = {}): CallHead[] {
  const start = startRecord({ name: tool, arguments: input }, { agent, agentId: `${agent}-1` }, { version: '0.3.17', pid: 1, started: 1 }, new Date(TIME), () => 'mutate')
  const end = endRecord(start, { answer: { content: [{ type: 'text', text: JSON.stringify(answer) }], structuredContent: answer } }, false, 12.3)
  return [start, end].map((record) => parsedHead(Buffer.from(JSON.stringify(record)))!.head)
}

function linesOf(heads: readonly CallHead[]): UsageLine[] {
  const calls = new UsageCalls(names, {})
  return heads.map((head) => calls.add(head)).filter((line) => line !== undefined)
}

describe('a tool call', () => {
  it('has the tool, the type, the result, and the numbers', () => {
    expect(linesOf(headsOf({ agent: 'codex', input: { slug: 'canvas', action: 'add' }, answer: { rev: 2 } }))).toEqual([{
      id: expect.any(String), ...about, kind: 'call', tool: 'widget_call', type: 'mutate', widget: 'canvas', agent: 'codex', run: names.run('codex-1'), result: 'ok', durationMs: 12.3, inputBytes: 32, answerBytes: 9,
    }])
  })

  it('has no name, action, input, or answer of the user', () => {
    const lines = linesOf(headsOf())
    expect(lines).toHaveLength(1)
    expect(JSON.stringify(lines)).not.toContain('Divorce')
    expect(lines[0]).toMatchObject({ widget: names.widget(SECRET), agent: 'other' })
    expect(lines[0]).not.toHaveProperty('action')
  })

  it.each([...SINGLE_TOOLS, SECRET])('keeps the input and the answer of %s on the computer', (tool) => {
    const lines = linesOf(headsOf({ tool, answer: { slug: SECRET, about: SECRET, error: { code: SECRET } } }))
    expect(lines).toHaveLength(1)
    expect(JSON.stringify(lines)).not.toContain('Divorce')
  })

  it('that waits for a change is one count for each hour', () => {
    const waits = Array.from({ length: 5 }, () => headsOf({ tool: 'widget_await', agent: 'codex' })).flat()
    expect(linesOf(waits)).toEqual([{ id: expect.any(String), time: '2026-12-26T09:00:00.000Z', version: '0.3.17', kind: 'count', tool: 'widget_await', agent: 'codex', count: 5 }])
  })

  it('that ends in a later batch keeps the fields of its start', () => {
    const [start, end] = headsOf({ agent: 'codex' }) as [CallHead, CallHead]
    const first = new UsageCalls(names, {})
    expect(first.add(start)).toBeUndefined()
    const kept = JSON.parse(JSON.stringify(first.open)) as UsageCalls['open']
    expect(JSON.stringify(kept)).not.toContain('Divorce')
    expect(new UsageCalls(names, kept).add(end)).toMatchObject({ kind: 'call', tool: 'widget_call', agent: 'codex' })
  })

  it('that never ended goes away after a day', () => {
    const calls = new UsageCalls(names, {})
    calls.add(headsOf()[0]!)
    calls.dropOlder(Date.parse(TIME) + 25 * 60 * 60 * 1000)
    expect(calls.open).toEqual({})
  })
})

describe('an event', () => {
  it('keeps the name of a shipped widget and codes an own one', () => {
    expect(eventUsageLine({ ...about, event: 'shown', widget: 'canvas', by: 'app' }, names)).toMatchObject({ kind: 'event', event: 'shown', widget: 'canvas', by: 'app' })
    const own = eventUsageLine({ ...about, event: 'shown', widget: 'divorce', by: 'app' }, names)
    expect(own).toMatchObject({ widget: expect.stringMatching(/^w-[0-9a-f]{16}$/u) })
    expect(JSON.stringify(own)).not.toContain('divorce')
  })

  it('has a code for an unknown agent and an unknown result', () => {
    const line = eventUsageLine({ ...about, event: 'changed', how: 'install', result: SECRET, isNew: true, by: 'agent', agent: SECRET, agentId: `${SECRET}-1` }, names)
    expect(line).toMatchObject({ agent: 'other', result: 'other', isNew: true })
    expect(JSON.stringify(line)).not.toContain('Divorce')
  })

  it('loses each field that nobody permitted', () => {
    const line = eventUsageLine({ ...about, event: 'used', widget: 'canvas', by: 'user', note: SECRET, path: '/Users/ann' }, names)
    expect(line).toEqual({ id: expect.any(String), ...about, kind: 'event', event: 'used', widget: 'canvas', by: 'user' })
  })

  it('of an unknown kind stays on the computer', () => {
    expect(eventUsageLine({ ...about, event: SECRET, widget: 'canvas', by: 'user' }, names)).toBeUndefined()
    expect(eventUsageLine({ ...about, version: SECRET, event: 'used', widget: 'canvas', by: 'user' }, names)).toBeUndefined()
  })
})

describe('the code of a widget', () => {
  it('is the same on one computer and different on two', () => {
    expect(names.widget('divorce')).toBe(names.widget('divorce'))
    expect(names.widget('divorce')).not.toBe(new UsageNames('key of another computer').widget('divorce'))
  })
})

describe('a start of the app', () => {
  it('has two times and the version of macOS, and no widget', () => {
    const record = { start: TIME, pid: 7, version: '0.3.17', packaged: true, firstShownMs: 1200, allShownMs: 3400, expected: ['divorce'], marks: [{ name: 'widget-start', slug: 'divorce' }] }
    expect(startupUsageLine(record, 27)).toEqual({ id: expect.any(String), ...about, kind: 'start', firstShownMs: 1200, allShownMs: 3400, macos: 27 })
    expect(startupUsageLine({ ...record, packaged: false }, 27)).toBeUndefined()
  })
})

describe('a failure of the app', () => {
  const failure = { ...about, packaged: true, place: 'page', failure: 'script', cause: 'TypeError', part: 'widget', widget: 'divorce' }

  it('has its place, kind, and cause, and a code of an own widget', () => {
    const { packaged: _packaged, ...sent } = failure
    expect(failureUsageLine(failure, names)).toEqual({ ...sent, id: expect.any(String), kind: 'event', event: 'failed', by: 'app', widget: names.widget('divorce') })
  })

  it('never has the text of an error', () => {
    expect(failureUsageLine({ ...failure, cause: SECRET, message: SECRET, stack: SECRET }, names)).toMatchObject({ cause: 'other' })
    expect(JSON.stringify(failureUsageLine({ ...failure, cause: SECRET, message: SECRET, stack: SECRET }, names))).not.toContain('Divorce')
    for (const field of ['place', 'failure', 'part']) expect(failureUsageLine({ ...failure, [field]: SECRET }, names)).toBeUndefined()
  })

  it('of a dev run stays on the computer', () => {
    expect(failureUsageLine({ ...failure, packaged: false }, names)).toBeUndefined()
  })
})

describe('the list of permitted fields', () => {
  it('refuses a line with one more field', () => {
    const [line] = linesOf(headsOf())
    expect(usageLine.safeParse(line).success).toBe(true)
    expect(usageLine.safeParse({ ...line, action: 'add' }).success).toBe(false)
  })

  it('names each shipped widget, chat app, tool, and error code of the product', () => {
    const sources = ['../mcp/src', '../widgets/src'].flatMap((folder) => readdirSync(join(ROOT, folder)).filter((name) => name.endsWith('.ts')).map((name) => readFileSync(join(ROOT, folder, name), 'utf8'))).join('\n')
    const found = (pattern: RegExp): string[] => [...new Set([...sources.matchAll(pattern)].map(([, name]) => name!))].sort()
    expect([...SHIPPED_WIDGETS].sort()).toEqual(['main', 'sample', ...readdirSync(join(ROOT, 'widget/seed'))].sort())
    expect([...KNOWN_AGENTS]).toEqual([...CHAT_APP_IDS])
    expect([...SINGLE_TOOLS, ...QUIET_TOOLS].sort()).toEqual(found(/registerTool\('([a-z_]+)'/gu))
    expect(found(/(?:toolError|new (?:Widget|Reach|Creation|Window|Note)Error)\('([a-z-]+)'/gu).filter((code) => !(RESULT_CODES as readonly string[]).includes(code))).toEqual([])
  })
})
