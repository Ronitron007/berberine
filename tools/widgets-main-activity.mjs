import { appendFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const MARK = 'activity-check-private-text'
const CUT_CALL = 'activity-cut-off'
const ENDED_HOST = { pid: 2 ** 22 + 1, started: 1 }
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

function traceFolder(home) {
  const folder = join(home, 'berberine', 'calls')
  const parts = () => existsSync(folder) ? readdirSync(folder).sort() : []
  return { parts, newest: () => join(folder, parts().at(-1)), text: () => parts().map((name) => readFileSync(join(folder, name), 'utf8')).join('') }
}

function pageReads(route) {
  const read = async (action, args = {}) => (await route('main', action, args)).body?.result
  const until = async (filter, test) => {
    let last
    for (let i = 0; i < 100; i += 1) {
      last = await read('calls', filter)
      if (test(last)) return last
      await pause(50)
    }
    return last
  }
  return { read, until }
}

async function listCase({ call, page, check }) {
  await call('widget_call', { slug: 'ghost', action: 'write', args: { text: MARK } })
  const listed = await page.until({}, (answer) => answer?.calls?.[0]?.state.kind === 'ended')
  const [newest] = listed.calls
  check('trace.tab: the query calls gives the newest call first, with its widget, action, and result, and no contents',
    newest?.tool === 'widget_call' && newest.widget === 'ghost' && newest.action === 'write' && newest.state.result === 'unknown-widget' && newest.failed === true
      && !JSON.stringify(listed).includes(MARK) && listed.calls.every((one) => !('contents' in one) && !('sent' in one)) && listed.recording.on === true,
    JSON.stringify({ newest, recorded: listed.recorded, recording: listed.recording }))
  const opened = await page.read('call', { id: newest.id })
  check('trace.tab: the query call gives what the agent sent and what berberine sent back',
    opened?.ok === true && opened.sent.text.includes(MARK) && opened.received?.[0]?.text.includes('unknown-widget') && typeof opened.version === 'string', JSON.stringify(opened))
  const gone = await page.read('call', { id: 'no-such-call' })
  check('trace.tab: the query call refuses an id with no record', gone?.ok === false && gone.code === 'unknown-call', JSON.stringify(gone))
}

async function runningCase({ call, page, check }) {
  const { cursor } = (await call('widget_changes')).body
  const held = call('widget_await', { since: cursor, slugs: ['sample'], timeoutMs: 20_000 })
  const waits = await page.until({}, (answer) => answer?.calls?.some((one) => one.tool === 'widget_await' && one.state.kind === 'running'))
  const running = waits.calls.find((one) => one.tool === 'widget_await')
  const open = await page.read('call', { id: running?.id })
  await call('widget_call', { slug: 'sample', action: 'add', args: { by: 1 } })
  await held
  const ended = (await page.until({}, (answer) => answer?.calls?.some((one) => one.id === running?.id && one.state.kind === 'ended'))).calls.find((one) => one.id === running?.id)
  check('trace.tab: a held call shows as running with what the agent sent, and then as ended',
    running?.state.kind === 'running' && running.failed === false && open?.sent.text.includes('sample') && open.received === undefined && ended?.state.result === 'ok',
    JSON.stringify({ running, open, ended }))
}

async function brokenLinesCase({ page, trace, check }) {
  const start = { id: CUT_CALL, event: 'start', time: new Date().toISOString(), agent: 'Ended Agent', agentId: 'ended', tool: 'widget_describe', widget: 'sample', version: '0.0.0', host: ENDED_HOST, numbers: { inputBytes: 2 }, contents: { input: { text: '{}', bytes: 2 } } }
  const orphan = { id: 'activity-no-start', event: 'end', result: 'ok', numbers: { durationMs: 1, answerBytes: 2 }, contents: { answer: [] } }
  const before = (await page.read('calls')).recorded
  appendFileSync(trace.newest(), `${JSON.stringify(start)}\n${JSON.stringify(orphan)}\n{"id":"activity-torn","event":"start","ti\nnot json\n\n`)
  const listed = await page.read('calls')
  const cut = listed.calls.find((one) => one.id === CUT_CALL)
  check('trace.tab: a call of a host that ended shows as cut off, and an end with no start and a broken line show nothing',
    cut?.state.kind === 'cut-off' && cut.failed === true && listed.recorded === before + 1 && (await page.read('call', { id: CUT_CALL })).sent?.text === '{}', JSON.stringify({ cut, before, recorded: listed.recorded }))
}

async function filterCase({ page, check }) {
  const [agent, widget, failed] = await Promise.all([page.read('calls', { agent: 'Ended Agent' }), page.read('calls', { widget: 'ghost' }), page.read('calls', { failed: true })])
  check('trace.tab: each filter narrows the list, and the names of the filters stay whole',
    agent.matching === 1 && agent.calls[0]?.id === CUT_CALL && widget.matching >= 1 && widget.calls.every((one) => one.widget === 'ghost')
      && failed.matching >= 2 && failed.calls.every((one) => one.failed) && failed.matching < failed.recorded
      && agent.agents.length >= 2 && agent.agents.includes('Ended Agent') && widget.widgets.includes('sample'),
    JSON.stringify({ agent: agent.matching, widget: widget.matching, failed: failed.matching, agents: agent.agents, widgets: widget.widgets }))
}

async function switchCase({ call, page, check, settingsFile }) {
  writeFileSync(settingsFile, JSON.stringify({ note: 'kept', modes: { window: true }, trace: { later: 1 } }))
  const off = await page.read('setTraceCalls', { on: false })
  const written = JSON.parse(readFileSync(settingsFile, 'utf8'))
  const before = await page.read('calls')
  await call('widget_list')
  await pause(300)
  const after = await page.read('calls')
  const on = await page.read('setTraceCalls', { on: true })
  await call('widget_list')
  const again = await page.until({}, (answer) => answer?.recorded === before.recorded + 1)
  check('trace.tab: the switch writes trace.calls, keeps each other key, and stops and starts the records',
    off?.ok === true && off.on === false && JSON.stringify(written) === JSON.stringify({ note: 'kept', modes: { window: true }, trace: { later: 1, calls: false } })
      && before.recording.on === false && after.recorded === before.recorded && on?.on === true && again.recording.on === true && again.recorded === before.recorded + 1,
    JSON.stringify({ off, written, before: before.recorded, after: after.recorded, again: again.recorded }))
  writeFileSync(settingsFile, '{ "trace": ')
  const broken = await page.read('calls')
  const refused = await page.read('setTraceCalls', { on: true })
  check('trace.tab: a settings file that does not parse shows why no call is recorded, and the switch keeps the file',
    broken.recording.on === false && broken.recording.problem?.code === 'settings-unreadable' && refused?.ok === false && refused.code === 'settings-unreadable' && readFileSync(settingsFile, 'utf8') === '{ "trace": ',
    JSON.stringify({ recording: broken.recording, refused }))
  rmSync(settingsFile)
}

async function clearCase({ call, page, trace, check }) {
  const writes = Promise.all(Array.from({ length: 60 }, (_, index) => call('widget_call', { slug: 'sample', action: 'get', requestId: `activity-${String(index)}` })))
  const during = await page.read('clearCalls')
  const answers = await writes
  await pause(300)
  const left = await page.read('calls')
  check('trace.tab: Clear works while calls are written, and each of these calls still answers',
    during?.ok === true && answers.every((answer) => !answer.isError) && left.recorded <= 60 && !trace.text().includes(MARK) && left.calls.every((one) => one.id !== CUT_CALL), JSON.stringify({ during, left: left.recorded }))
  const cleared = await page.read('clearCalls')
  const [files, empty] = [trace.parts(), await page.read('calls')]
  await call('widget_list')
  const next = await page.until({}, (answer) => answer?.recorded === 1 && answer.calls[0].state.kind === 'ended')
  check('trace.tab: Clear leaves no file, also not the open part, and the next call is recorded again',
    cleared?.ok === true && files.length === 0 && empty.recorded === 0 && empty.calls.length === 0 && next.recorded === 1, JSON.stringify({ cleared, files, empty: empty.recorded, next: next.recorded }))
}

async function clearHeldCase({ call, page, trace, check }) {
  const { cursor } = (await call('widget_changes')).body
  const held = call('widget_await', { since: cursor, slugs: ['sample'], timeoutMs: 20_000 })
  await page.until({}, (answer) => answer?.calls?.some((one) => one.tool === 'widget_await' && one.state.kind === 'running'))
  const cleared = await page.read('clearCalls')
  const added = await call('widget_call', { slug: 'sample', action: 'add', args: { by: 1 } })
  const answer = await held
  const listed = await page.until({}, (now) => now?.recorded === 1 && now.calls[0].state.kind === 'ended')
  await pause(300)
  check('trace.tab: after Clear, nothing of a call that waited during it comes to the disk or to the page',
    cleared?.ok === true && !answer.isError && !added.isError && listed.recorded === 1 && listed.calls[0].tool === 'widget_call' && trace.text().trimEnd().split('\n').length === 2,
    JSON.stringify({ cleared, listed: listed.calls, lines: trace.text().trimEnd().split('\n').length }))
}

async function privateCase({ call, route, check }) {
  const listed = await call('widget_list')
  const refused = await Promise.all([['calls', {}], ['call', { id: CUT_CALL }], ['clearCalls', {}], ['setTraceCalls', { on: false }]].map(([action, args]) => call('widget_call', { slug: 'main', action, args })))
  const otherPage = await route('sample', 'calls')
  check('trace.tab: no agent and no page of another widget reads the records or changes them',
    !JSON.stringify(listed.body).includes('clearCalls') && refused.every((answer) => answer.isError && answer.body?.error?.code === 'unknown-widget') && otherPage.body?.ok !== true,
    JSON.stringify({ refused: refused.map((answer) => answer.body?.error?.code), otherPage: otherPage.body }))
}

export async function activityPart({ home, call, route, check }) {
  const run = { call, route, check, page: pageReads(route), trace: traceFolder(home), settingsFile: join(home, 'berberine', 'settings.json') }
  const settings = existsSync(run.settingsFile) ? readFileSync(run.settingsFile, 'utf8') : undefined
  rmSync(run.settingsFile, { force: true })
  await listCase(run)
  await runningCase(run)
  await brokenLinesCase(run)
  await filterCase(run)
  await privateCase(run)
  await switchCase(run)
  await clearCase(run)
  await clearHeldCase(run)
  if (settings !== undefined) writeFileSync(run.settingsFile, settings)
}
