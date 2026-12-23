/**
 * Checks the rules and the helpers of DSH_SMOKE_AGENT_FIXES (tools/smoke-agent-fixes.mjs) with no app. Run it with
 * `node --test tools/smoke-agent-fixes.test.mjs`.
 */
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { captureWay, holds, noticeRule, raiseRule, READ_CAPTURE, startAdapter, WATCH_CAPTURE } from './smoke-agent-fixes.mjs'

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

/** Run the two functions of Electron main on a stand-in of the widget windows. */
async function watched(capturePage, sendCommand) {
  const page = { capturePage, debugger: { sendCommand } }
  const windows = { captureTarget: () => ({ page }) }
  const run = (source) => new Function(`return (${source})`)().call(windows)
  assert.equal(run(WATCH_CAPTURE), true)
  const answer = await page.capturePage().catch(() => page.debugger.sendCommand('Page.captureScreenshot'))
  const seen = run(READ_CAPTURE)
  assert.equal(page.capturePage, capturePage)
  assert.equal(page.debugger.sendCommand, sendCommand)
  assert.equal(run(READ_CAPTURE), null)
  return { answer, seen, way: captureWay(seen) }
}

test('the capture watch names the way that gave the image, and puts the real functions back', async () => {
  const first = await watched(async () => 'one', async () => 'two')
  assert.deepEqual(first, { answer: 'one', seen: { first: 'gave an image', second: 'not used' }, way: 'first way (capturePage)' })
  const second = await watched(async () => { throw new Error('UnknownVizError') }, async (command) => command)
  assert.deepEqual(second, { answer: 'Page.captureScreenshot', seen: { first: 'failed: UnknownVizError', second: 'gave an image' }, way: 'second way (DevTools)' })
  assert.equal(captureWay(null), 'unknown')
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
