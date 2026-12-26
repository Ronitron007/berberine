import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { installsReport } from './installs.mjs'
import { makeReport } from './report.mjs'
import { compareText, installsText, reportText } from './text.mjs'

const START = Date.parse('2027-01-04T10:00:00Z')
const SECOND = 1_000
const MINUTE = 60 * SECOND
const DAY = 24 * 60 * MINUTE
const SECRET = 'words-of-the-user'
const iso = (at) => new Date(START + at).toISOString()
const lines = (rows) => rows.map((row) => `${JSON.stringify(row)}\n`).join('')

const typed = (at) => ({ type: 'user', timestamp: iso(at), origin: { kind: 'human' }, message: { content: SECRET } })
const fromSession = (at) => ({ type: 'user', timestamp: iso(at), isMeta: true, origin: { kind: 'peer' }, message: { content: SECRET } })
const queued = (at) => ({ type: 'attachment', timestamp: iso(at), attachment: { type: 'queued_command', commandMode: 'prompt', origin: { kind: 'human' }, prompt: SECRET } })
let nextCall = 0
function call(tool, from, to, input, { answer = {}, isError = false } = {}) {
  const id = `call-${String(nextCall += 1)}`
  return [
    { type: 'assistant', timestamp: iso(from), message: { content: [{ type: 'tool_use', id, name: `mcp__berberine__${tool}`, input: { ...input, note: SECRET } }] } },
    { type: 'user', timestamp: iso(to), message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: isError, content: JSON.stringify({ ...answer, note: SECRET }) }] } },
  ]
}
const install = (slug, from, to) => call('widget_install', from, to, {}, { answer: { slug } })
const event = (at, name, widget, by, fields = {}) => ({ time: iso(at), version: '1.0.0', event: name, widget, by, ...fields })
const made = (at, widget, fields = {}) => event(at, 'changed', widget, 'agent', { how: 'install', result: 'ok', isNew: true, ...fields })

async function reportOf(t, { chats = {}, events = [], kit = [], now = 30 * DAY, split }) {
  const root = await mkdtemp(join(tmpdir(), 'berberine-metrics-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'berberine', 'events'), { recursive: true })
  await writeFile(join(root, 'berberine', 'events', '2027-01-04.0001.jsonl'), lines(events))
  await writeFile(join(root, 'berberine', 'kit-matching-metrics.jsonl'), lines(kit))
  for (const [name, rows] of Object.entries(chats)) {
    const file = join(root, 'chats', `${name}.jsonl`)
    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(file, typeof rows === 'string' ? rows : lines(rows))
  }
  const run = () => makeReport({ home: root, chatsRoot: join(root, 'chats'), now: START + now, split, builtIn: new Set(['main', 'sample', 'canvas']) })
  return { root, run, report: await run() }
}

test('the wait for a new widget runs from the ask that started the turn, not from an ask in the middle', async (t) => {
  const { report } = await reportOf(t, { chats: { 'p/a': [typed(0), queued(4 * MINUTE), ...install('ruler', 5 * MINUTE, 6 * MINUTE)] } })
  assert.deepEqual(report.numbers['fast.new'], { count: 1, value: 6 * MINUTE, highest: 6 * MINUTE })
})

test('a message from another session is no ask', async (t) => {
  const { report } = await reportOf(t, { chats: { 'p/a': [typed(0), fromSession(4 * MINUTE), ...install('ruler', 5 * MINUTE, 6 * MINUTE)], 'p/b': [fromSession(0), ...install('lamp', MINUTE, 2 * MINUTE)] } })
  assert.deepEqual(report.numbers['fast.new'], { count: 1, value: 6 * MINUTE, highest: 6 * MINUTE })
  assert.equal(report.reading.chatsWithNoAsk, 1)
  assert.equal(report.numbers['sticks.made'].value, 2)
})

test('a copied chat counts one time, and a call of a subagent belongs to the chat that started it', async (t) => {
  const rows = [typed(0), ...install('ruler', MINUTE, 2 * MINUTE)]
  const helper = install('ruler', 3 * MINUTE, 4 * MINUTE)
  const { report } = await reportOf(t, { chats: { 'p/a': rows, 'p/b': rows, 'p/a/subagents/agent-1': helper } })
  assert.equal(report.reading.calls, 2)
  assert.equal(report.reading.chats, 1)
  assert.equal(report.numbers['right.hour'].value, 2)
  assert.equal(report.numbers['right.asks'].value, 1)
  assert.equal(report.numbers['right.own_changes'].value, 1)
})

test('an ask that came while the agent worked counts as an ask when a change follows it', async (t) => {
  const { report } = await reportOf(t, { chats: { 'p/a': [typed(0), ...install('ruler', MINUTE, 2 * MINUTE), queued(3 * MINUTE), ...install('ruler', 4 * MINUTE, 5 * MINUTE)] } })
  assert.equal(report.numbers['right.asks'].value, 2)
  assert.equal(report.numbers['right.own_changes'].value, 0)
})

test('a refused install and an install after one hour are not in the first hour', async (t) => {
  const refused = call('widget_install', 3 * MINUTE, 4 * MINUTE, {}, { answer: { slug: 'ruler' }, isError: true })
  const { report } = await reportOf(t, { chats: { 'p/a': [typed(0), ...install('ruler', MINUTE, 2 * MINUTE), ...refused, ...install('ruler', 70 * MINUTE, 71 * MINUTE)] } })
  assert.equal(report.numbers['right.hour'].value, 1)
})

test('no text of a chat is in the report, its texts, or the cache', async (t) => {
  const { report, root } = await reportOf(t, { chats: { 'p/a': [typed(0), queued(1), ...install('ruler', MINUTE, 2 * MINUTE)] } })
  const { readFile } = await import('node:fs/promises')
  const cache = await readFile(join(root, 'berberine', 'metrics', 'chats.json'), 'utf8')
  assert.match(cache, /ruler/u)
  assert.doesNotMatch(`${JSON.stringify(report)}${reportText(report)}${cache}`, new RegExp(SECRET, 'u'))
})

test('a second run reads only new logs, and it keeps the times of a log that went away', async (t) => {
  const { run, root, report } = await reportOf(t, { chats: { 'p/a': [typed(0), ...install('ruler', MINUTE, 2 * MINUTE)] } })
  await rm(join(root, 'chats'), { recursive: true })
  assert.deepEqual((await run()).numbers, report.numbers)
  await mkdir(join(root, 'chats', 'p'), { recursive: true })
  await writeFile(join(root, 'chats', 'p', 'b.jsonl'), lines([typed(DAY), ...install('lamp', DAY + MINUTE, DAY + 2 * MINUTE)]))
  assert.equal((await run()).numbers['sticks.made'].value, 2)
})

test('a line that does not read is counted, and an open last line is not', async (t) => {
  const broken = `${lines([typed(0), ...install('ruler', MINUTE, 2 * MINUTE)])}{"type":"user" broken\n{"type":"user", "open`
  const { report } = await reportOf(t, { chats: { 'p/a': broken } })
  assert.equal(report.reading.unreadable, 1)
  assert.match(reportText(report), /Not read: 1 lines/u)
})

test('test widgets and built-in widgets are left out and named by their count', async (t) => {
  const kit = ['road-test2', 'canvas', 'latest-news'].map((slug, at) => ({ ts: iso(at), slug, action: 'install' }))
  const { report } = await reportOf(t, { kit })
  assert.equal(report.numbers['sticks.made'].value, 1)
  assert.equal(report.leftOut, 2)
})

test('with events, a new widget is on screen at its shown event', async (t) => {
  const { report } = await reportOf(t, {
    chats: { 'p/a': [typed(0), ...install('ruler', MINUTE, 2 * MINUTE)] },
    events: [event(-DAY, 'shown', 'other', 'app'), made(2 * MINUTE, 'ruler'), event(2 * MINUTE + 9 * SECOND, 'shown', 'ruler', 'app')],
  })
  assert.equal(report.numbers['fast.new'].value, 2 * MINUTE + 9 * SECOND)
})

test('a new widget that shows before its change is recorded counts, and a show before the install does not', async (t) => {
  const shownAt = async (at) => (await reportOf(t, {
    chats: { 'p/a': [typed(0), ...install('ruler', MINUTE, 2 * MINUTE)] },
    events: [event(-DAY, 'shown', 'other', 'app'), event(at, 'shown', 'ruler', 'app'), made(2 * MINUTE - SECOND, 'ruler')],
  })).report.numbers['fast.new']
  assert.deepEqual(await shownAt(2 * MINUTE - 2 * SECOND), { count: 1, value: 2 * MINUTE - 2 * SECOND, highest: 2 * MINUTE - 2 * SECOND })
  assert.deepEqual(await shownAt(MINUTE - SECOND), { count: 0 })
})

test('an open of a built-in widget is no wait for an existing widget', async (t) => {
  const open = (from, slug) => call('window_set', from, from + SECOND, { slug, minimised: false })
  const { report } = await reportOf(t, { chats: { 'p/a': [typed(0), ...open(3 * SECOND, 'canvas'), typed(MINUTE), ...open(MINUTE + 8 * SECOND, 'ruler')] } })
  assert.deepEqual(report.numbers['fast.existing'], { count: 1, value: 9 * SECOND, highest: 9 * SECOND })
})

test('an action on a widget on screen ends the wait, and an action on a minimised widget does not', async (t) => {
  const act = (from) => call('widget_call', from, from + SECOND, { slug: 'ruler', action: 'put' })
  const events = [event(-DAY, 'shown', 'ruler', 'app'), event(9 * SECOND, 'acted', 'ruler', 'agent'), event(5 * MINUTE, 'window', 'ruler', 'user', { did: 'minimise' }), event(10 * MINUTE + 9 * SECOND, 'acted', 'ruler', 'agent')]
  const { report } = await reportOf(t, { events, chats: { 'p/a': [typed(0), ...act(8 * SECOND), typed(10 * MINUTE), ...act(10 * MINUTE + 8 * SECOND)] } })
  assert.deepEqual(report.numbers['fast.existing'], { count: 1, value: 9 * SECOND, highest: 9 * SECOND })
})

test('closed soon counts one close by the user, and not Minimise all or a late close', async (t) => {
  const opened = (at, widget) => event(at, 'window', widget, 'agent', { did: 'open' })
  const closed = (at, widget) => event(at, 'window', widget, 'user', { did: 'minimise' })
  const { report } = await reportOf(t, { events: [
    opened(0, 'one'), closed(20 * SECOND, 'one'),
    opened(DAY, 'two'), closed(DAY + 61 * SECOND, 'two'),
    opened(2 * DAY, 'three'), closed(2 * DAY + 20 * SECOND, 'three'), closed(2 * DAY + 20 * SECOND, 'one'),
    opened(3 * DAY, 'four'), event(3 * DAY + SECOND, 'window', 'four', 'agent', { did: 'minimise' }),
  ] })
  assert.deepEqual(report.numbers['right.closed_soon'], { count: 4, value: 0.25 })
  assert.deepEqual(report.numbers['right.header'].kinds, { open: { user: 0, agent: 4 }, minimise: { user: 4, agent: 1 } })
})

test('used again needs a use from day 7 to day 13, and a widget of 14 days', async (t) => {
  const { report } = await reportOf(t, { now: 20 * DAY, events: [
    event(-DAY, 'shown', 'ruler', 'app'),
    made(0, 'ruler'), event(8 * DAY, 'used', 'ruler', 'user'),
    made(0, 'lamp'), event(2 * DAY, 'used', 'lamp', 'user'), event(15 * DAY, 'used', 'lamp', 'user'),
    made(10 * DAY, 'young'),
  ] })
  assert.deepEqual(report.numbers['sticks.again'], { count: 2, value: 0.5 })
})

test('a compare takes the same length on both sides, names the versions, and says too few', async (t) => {
  const events = [
    ...Array.from({ length: 5 }, (_, at) => made(at * MINUTE, `old-${String(at)}`)),
    ...Array.from({ length: 6 }, (_, at) => made(4 * DAY + at * MINUTE, `new-${String(at)}`, { version: '1.1.0' })),
    made(9 * DAY, 'late', { version: '1.1.0' }),
  ]
  const { report } = await reportOf(t, { events, now: 20 * DAY, split: '1.1.0' })
  const { days, versions, numbers } = report.compared
  assert.equal(days, 4)
  assert.deepEqual(versions.map(({ version }) => version), ['1.0.0', '1.1.0'])
  const byName = new Map(numbers.map((number) => [number.name, number]))
  assert.deepEqual([byName.get('sticks.made').before.value, byName.get('sticks.made').after.value, byName.get('sticks.made').direction], [5, 6, 'better'])
  assert.equal(byName.get('fast.new').direction, 'too few')
  assert.match(compareText(report), /cannot tell their effects apart/u)
})

test('a split by a version with no event fails and names it', async (t) => {
  await assert.rejects(reportOf(t, { events: [made(0, 'ruler')], split: '9.9.9' }), /version 9\.9\.9/u)
})

const BUILT_IN = new Set(['main', 'sample', 'canvas'])
const NOW = START + 30 * DAY
let nextLine = 0
const row = (install, kind, at, fields) => ({ install, line: JSON.stringify({ id: `line-${String(nextLine += 1)}`, version: '0.3.17', kind, time: iso(at), ...fields }) })
const did = (install, at, event, widget, by, fields = {}) => row(install, 'event', at, { event, ...(widget !== undefined && { widget }), by, ...fields })
const called = (install, at, tool, fields = {}) => row(install, 'call', at, { tool, agent: 'claude-code', run: 'r-1', result: 'ok', durationMs: 20, inputBytes: 1, answerBytes: 1, ...fields })
const started = (install, at, allShownMs) => row(install, 'start', at, { firstShownMs: allShownMs, allShownMs, macos: 27 })
const madeBy = (install, at, widget) => did(install, at, 'changed', widget, 'agent', { run: 'r-1', how: 'install', result: 'ok', isNew: true })
const reportAll = (rows, extra = {}) => installsReport({ rows, now: NOW, builtIn: BUILT_IN, ...extra })

const THREE = [
  started('one', 0, 2_000), called('one', MINUTE, 'widget_guide'), called('one', 4 * MINUTE, 'widget_install', { durationMs: 9_000 }),
  madeBy('one', 5 * MINUTE, 'handoff'), did('one', 5 * MINUTE + SECOND, 'shown', 'handoff', 'app'), did('one', 13 * DAY, 'used', 'handoff', 'user'),
  started('two', 0, 4_000), called('two', MINUTE, 'widget_call', { result: 'unknown-widget', durationMs: 1_500 }),
  madeBy('two', 5 * MINUTE, 'handoff'), did('two', DAY, 'failed', 'handoff', 'app', { place: 'host', failure: 'error', cause: 'TypeError', after: 'restart' }),
  did('two', DAY, 'failed', undefined, 'app', { place: 'page', failure: 'script', cause: 'TypeError', part: 'panel' }),
  did('two', DAY, 'failed', undefined, 'app', { place: 'app', failure: 'ended', cause: 'other' }),
  started('mine', 0, 60_000), madeBy('mine', 5 * MINUTE, 'handoff'),
]

test('two installs with a widget of the same name stay two widgets, and each number has its installs', () => {
  const { installs, numbers } = reportAll(THREE, { own: 'mine' })
  assert.equal(installs, 2)
  assert.deepEqual(numbers['sticks.made'], { count: 2, value: 2, installs: 2 })
  assert.deepEqual(numbers['sticks.again'], { count: 2, value: 0.5, installs: 2 })
  assert.deepEqual(numbers['right.hour'], { count: 2, value: 1, highest: 1, installs: 2 })
})

test('the install of the operator is left out, unless the report runs with it', () => {
  assert.equal(reportAll(THREE, { own: 'mine' }).numbers['fast.start'].highest, 4_000)
  assert.equal(reportAll(THREE, { own: 'mine' }).ownInstall, 'left out')
  assert.equal(reportAll(THREE, { own: 'mine', withMe: true }).numbers['fast.start'].highest, 60_000)
  assert.equal(reportAll(THREE).installs, 3)
})

test('failed calls, slow calls, start time, and failures come from the lines', () => {
  const { numbers } = reportAll(THREE, { own: 'mine' })
  assert.deepEqual(numbers['right.failed_calls'], { count: 3, value: 1 / 3, codes: { 'unknown-widget': 1 }, installs: 2 })
  assert.deepEqual(numbers['fast.slow_calls'], { count: 2, value: 0.5, installs: 2 })
  assert.deepEqual(numbers['fast.start'], { count: 2, value: 3_000, highest: 4_000, installs: 2 })
  const { kinds, ...failures } = numbers['right.failures']
  assert.deepEqual(failures, { count: 5, value: 2, byWidget: 1, starts: 2, ended: 1, installs: 2 })
  assert.deepEqual(Object.entries(kinds).map(([kind, { count }]) => [kind, count]), [['host error TypeError', 1], ['page panel script TypeError', 1]])
})

test('the time from the first call of an agent stops at a break of more than 10 minutes, and needs the window', () => {
  const wait = (rows) => reportAll(rows).numbers['fast.first_call']
  assert.deepEqual(wait(THREE), { count: 1, value: 4 * MINUTE + SECOND, highest: 4 * MINUTE + SECOND, installs: 1 })
  const earlier = [called('one', -20 * MINUTE, 'widget_list'), called('one', 2 * MINUTE, 'widget_list', { run: 'r-2' })]
  assert.equal(wait([...earlier, ...THREE]).value, 4 * MINUTE + SECOND)
})

test('a new widget that shows before its change is recorded has a time from the first call, and one with no call has none', () => {
  const wait = (rows) => reportAll(rows).numbers['fast.first_call']
  const install = [called('one', 0, 'widget_guide'), called('one', MINUTE, 'widget_install', { durationMs: 30_000, widget: 'handoff' }), madeBy('one', MINUTE + 29 * SECOND, 'handoff')]
  const shownAt = (at) => did('one', at, 'shown', 'handoff', 'app')
  assert.equal(wait([...install, shownAt(MINUTE + 28 * SECOND)]).value, MINUTE + 28 * SECOND)
  assert.equal(wait([...install, shownAt(30 * SECOND)]).count, 0)
  assert.equal(wait([madeBy('one', MINUTE, 'handoff'), shownAt(MINUTE + SECOND)]).count, 0)
})

test('an install is in use in a week only when a person or an agent did something', () => {
  const week = 7 * DAY
  const { weeks } = reportAll([called('one', 0, 'widget_list'), did('one', week, 'used', 'canvas', 'user'), called('two', 0, 'widget_list'), started('two', week, 1_000), did('two', week, 'shown', 'canvas', 'app')])
  const [first, second] = weeks.filter(({ inUse }) => inUse > 0)
  assert.deepEqual([first.inUse, second.inUse, second.before, second.back], [2, 1, 2, 1])
})

test('the text over all installs says how many installs each number has, and what it cannot know', () => {
  const text = installsText(reportAll(THREE, { own: 'mine' }))
  assert.match(text, /of 2 installs/u)
  assert.match(text, /left out/u)
  assert.match(text, /failures of the app +2 \(1 by a widget\) in 2 starts, 1 ended with no quit +2 installs/u)
  assert.match(text, /page panel script TypeError +1 +in \d/u)
  assert.match(text, /Why calls failed: unknown-widget 1/u)
  assert.match(text, /Not measured/u)
  assert.match(installsText(reportAll([])), /no data of other people/u)
})

test('each install has a row of its own, the newest first, so two people are never mixed', () => {
  const { each } = reportAll(THREE, { own: 'mine' })
  assert.deepEqual(each.map(({ install, agents, widgets, calls, failedCalls, failures, daysInUse }) => ({ install, agents, widgets, calls, failedCalls, failures, daysInUse })), [
    { install: 'one', agents: ['claude-code'], widgets: 1, calls: 2, failedCalls: 0, failures: 0, daysInUse: 2 },
    { install: 'two', agents: ['claude-code'], widgets: 1, calls: 1, failedCalls: 1, failures: 2, daysInUse: 1 },
  ])
  assert.match(installsText(reportAll(THREE, { own: 'mine' })), /two .+claude-code/u)
})

test('one install alone gives only its numbers, also the install of the operator, and an unclear ID is refused', () => {
  const one = reportAll(THREE, { own: 'mine', only: 'tw' })
  assert.deepEqual([one.installs, one.only, one.numbers['fast.start'].value], [1, 'two', 4_000])
  assert.match(installsText(one), /Only the install two/u)
  assert.equal(one.ownInstall, 'left out')
  assert.equal(reportAll(THREE, { own: 'mine', only: 'mi' }).ownInstall, 'counted')
  assert.equal(reportAll(THREE, { own: 'gone', only: 'tw' }).ownInstall, 'sent nothing')
  assert.throws(() => reportAll(THREE, { only: 'x' }), /no install starts with x/u)
  assert.throws(() => reportAll([...THREE, started('twig', 0, 1)], { only: 'tw' }), /2 installs start with tw/u)
})
