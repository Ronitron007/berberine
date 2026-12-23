/**
 * Checks the rules and the helpers of DSH_SMOKE_AGENT_FIXES (tools/smoke-agent-fixes.mjs) with no app. Run it with
 * `node --test tools/smoke-agent-fixes.test.mjs`.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { agentFixSteps, holds, noticeRule, raiseRule, startAdapter } from './smoke-agent-fixes.mjs'

const BERBERINE = [500, 501]
const HOLDER = 900
const BEFORE = { front: HOLDER, space: 4, cover: 0, sample: 1, second: 2 }
const AFTER = { front: HOLDER, space: 4, cover: 1, sample: 0, second: 2, focus: 0 }

test('raiseRule: only sample goes over the cover', () => {
  assert.equal(raiseRule(BEFORE, AFTER, BERBERINE), undefined)
})

test('raiseRule: each wrong order or front app fails', () => {
  const reason = (before, after) => raiseRule({ ...BEFORE, ...before }, { ...AFTER, ...after }, BERBERINE)
  assert.match(reason({ cover: 1, sample: 0 }, {}).reason, /^before the call, the window of the second app is not over sample/)
  assert.match(reason({ cover: 1, sample: 2, second: 0 }, {}).reason, /^before the call, the second widget/)
  assert.match(reason({}, { cover: 0, sample: 1 }).reason, /^after the call, sample is not over/)
  assert.match(reason({}, { cover: 2, sample: 0, second: 1 }).reason, /the second widget moved/)
  assert.match(reason({}, { cover: 2, sample: 1, second: 0 }).reason, /the second widget moved/)
  assert.match(reason({}, { second: -1 }).reason, /the second widget moved/)
  assert.match(reason({}, { front: 500 }).reason, /berberine \(process 500\) is the front app/)
  assert.match(reason({}, { focus: 1 }).reason, /1 focus events/)
})

test('raiseRule: a change of the Space or of the front app by the user runs the step again', () => {
  assert.equal(raiseRule(BEFORE, { ...AFTER, front: 700 }, BERBERINE).again, true)
  assert.equal(raiseRule(BEFORE, { ...AFTER, space: 5 }, BERBERINE).again, true)
  assert.equal(raiseRule(BEFORE, { ...AFTER, front: 500 }, BERBERINE).again, false)
})

test('holds: a cover must hold all of the window', () => {
  const window = { x: 10, y: 10, width: 100, height: 50 }
  assert.equal(holds(window, window), true)
  assert.equal(holds({ ...window, y: 38 }, window), false)
  assert.equal(holds({ ...window, width: 99 }, window), false)
})

const NOTICE = { method: 'notifications/tools/list_changed' }

test('noticeRule: exactly one notice, between the answers', () => {
  assert.equal(noticeRule([{ id: 1 }, { id: 2 }, NOTICE, { id: 3 }, { id: 4 }], 3), undefined)
  for (const messages of [
    [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }],
    [{ id: 1 }, { id: 2 }, { id: 3 }, NOTICE, { id: 4 }],
    [{ id: 1 }, { id: 2 }, NOTICE, { id: 3 }, NOTICE, { id: 4 }],
    [{ id: 1 }, NOTICE, { id: 2 }, { id: 3 }],
    [{ id: 1 }, { id: 2 }, NOTICE],
  ]) assert.match(noticeRule(messages, 3), /want one/)
})

test('startAdapter reads the messages in order, and stop ends the process', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'berberine-agent-fixes-'))
  const script = join(folder, 'adapter')
  // A stand-in of the adapter: a notice before the answer of id 2, and no answer for the method `none`.
  writeFileSync(script, `#!${process.execPath}
process.stdin.setEncoding('utf8').on('data', (text) => {
  for (const line of text.trim().split('\\n')) {
    const { id, method } = JSON.parse(line)
    if (id === 2) console.log(${JSON.stringify(JSON.stringify(NOTICE))})
    if (method !== 'none') console.log(JSON.stringify({ id, result: { method, args: process.argv.slice(2) } }))
  }
})
`)
  chmodSync(script, 0o755)
  const adapter = startAdapter(script)
  try {
    assert.deepEqual(await adapter.ask(1, 'tools/list', {}, Date.now() + 10_000), { method: 'tools/list', args: ['--app', 'smoke-agent-fixes'] })
    await adapter.ask(2, 'tools/list', {}, Date.now() + 10_000)
    assert.equal(noticeRule(adapter.messages, 2), undefined)
    await assert.rejects(adapter.ask(3, 'none', {}, Date.now() + 200), /no result for none/)
  } finally {
    await adapter.stop()
    rmSync(folder, { recursive: true })
  }
})

test('agentFixSteps: display-only runs only the display step, and a wrong value has no steps', () => {
  assert.deepEqual(agentFixSteps('1'), ['covered window', 'app update'])
  assert.deepEqual(agentFixSteps('display'), ['covered window', 'app update', 'display asleep'])
  assert.deepEqual(agentFixSteps('display-only'), ['display asleep'])
  assert.deepEqual(agentFixSteps(''), [])
  assert.equal(agentFixSteps('displya'), undefined)
})

test('a wrong value of DSH_SMOKE_AGENT_FIXES fails the run at its start', () => {
  // DSH_SMOKE_ROWS_SNAPSHOT ends the run before the start of the app, also when the check of the value is gone.
  const env = { ...process.env, DSH_SMOKE_AGENT_FIXES: 'displya', DSH_SMOKE_ROWS_SNAPSHOT: '/no/such/file' }
  const run = spawnSync(process.execPath, [join(import.meta.dirname, 'smoke-desktop.mjs')], { env, encoding: 'utf8', timeout: 20_000 })
  assert.equal(run.status, 1)
  assert.match(run.stdout, /DSH_SMOKE_AGENT_FIXES must be 1, display, or display-only/)
})
