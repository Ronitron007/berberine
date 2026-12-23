/**
 * Checks the pass rule of the front step of DSH_SMOKE_KEYS (tools/smoke-desktop-keys-front.mjs) with no app. Run it
 * with `node --test tools/smoke-desktop-keys-front.test.mjs`.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { test } from 'node:test'
import { berberinePids, frontRule, processTree, stopHolder } from './smoke-desktop-keys-front.mjs'

const MAIN = 500
const BERBERINE = [MAIN, 501, 502, 503]
const HOLDER = 900
const EDITOR = 700
const SPACE = 4

/** One read: the front app, the Space, the places of the cover window and of sample, and the focus events of sample. */
const read = (front, cover, sample, space = SPACE, focus = 0) => ({ front, space, cover, sample, focus })

test('before Bring all to front, the window of the second app over sample passes with the second app in front', () => {
  assert.equal(frontRule(read(HOLDER, 0, 1), SPACE, BERBERINE, 'cover'), undefined)
})

test('before Bring all to front, another app in front passes: the second app does not have to be in front', () => {
  assert.equal(frontRule(read(EDITOR, 2, 5), SPACE, BERBERINE, 'cover'), undefined)
})

test('before Bring all to front, berberine in front fails, also for a process under Electron main', () => {
  assert.match(frontRule(read(MAIN, 0, 1), SPACE, BERBERINE, 'cover').reason, /berberine \(process 500\) is the front app/)
  assert.match(frontRule(read(502, 0, 1), SPACE, BERBERINE, 'cover').reason, /berberine \(process 502\) is the front app/)
})

test('before Bring all to front, sample over the window of the second app fails', () => {
  assert.deepEqual(frontRule(read(HOLDER, 3, 1), SPACE, BERBERINE, 'cover'), { space: false, reason: 'the window of the second app is not over sample' })
})

test('after Bring all to front, sample over the window of the second app passes, also when another app took the front', () => {
  assert.equal(frontRule(read(HOLDER, 1, 0), SPACE, BERBERINE, 'sample'), undefined)
  assert.equal(frontRule(read(EDITOR, 4, 2), SPACE, BERBERINE, 'sample'), undefined)
})

test('after Bring all to front, the mutant window.show() fails: berberine is the front app, with sample over the cover', () => {
  assert.deepEqual(frontRule(read(MAIN, 1, 0), SPACE, BERBERINE, 'sample'), { space: false, reason: 'berberine (process 500) is the front app' })
})

test('after Bring all to front, the mutant window.show() fails also when another app took the front again before the read', () => {
  assert.deepEqual(frontRule(read(EDITOR, 1, 0, SPACE, 1), SPACE, BERBERINE, 'sample'),
    { space: false, reason: 'sample got 1 focus events, so berberine was the front app' })
})

test('after Bring all to front, no count of the focus events fails, and before the call the rule does not need the count', () => {
  assert.equal(frontRule(read(EDITOR, 1, 0, SPACE, null), SPACE, BERBERINE, 'sample').reason, 'the check could not count the focus events of sample')
  assert.equal(frontRule({ front: HOLDER, space: SPACE, cover: 0, sample: 1 }, SPACE, BERBERINE, 'cover'), undefined)
})

test('after Bring all to front, sample under the window of the second app fails', () => {
  assert.deepEqual(frontRule(read(EDITOR, 0, 1), SPACE, BERBERINE, 'sample'), { space: false, reason: 'sample is not over the window of the second app' })
})

test('a window that is not on the screen fails, and no front app fails', () => {
  assert.equal(frontRule(read(EDITOR, -1, 0), SPACE, BERBERINE, 'sample').reason, 'a window is not in the on-screen window list')
  assert.equal(frontRule(read(EDITOR, 1, -1), SPACE, BERBERINE, 'cover').reason, 'a window is not in the on-screen window list')
  assert.equal(frontRule(read(undefined, 1, 0), SPACE, BERBERINE, 'sample').reason, 'macOS gave no front app')
})

test('a change of the Space gives space true, so the step can run again, before each other rule', () => {
  assert.deepEqual(frontRule(read(MAIN, -1, -1, 1338), SPACE, BERBERINE, 'sample'), { space: true, reason: 'the Space changed from 4 to 1338' })
})

test('processTree gives the root and each process under it, and no other process', () => {
  const text = ' 1 0\n 500 1\n 501 500\n 502 501\n 503 500\n 700 1\n 704 700\n\n bad line\n'
  assert.deepEqual(processTree(500, text).sort((a, b) => a - b), [500, 501, 502, 503])
  assert.deepEqual(processTree(42, text), [42])
})

test('berberinePids reads ps: it gives this process and a child of it', async () => {
  const child = spawn('sleep', ['30'])
  try {
    const pids = await berberinePids(process.pid)
    assert.ok(pids.includes(process.pid))
    assert.ok(pids.includes(child.pid))
  } finally {
    child.kill()
  }
})

test('stopHolder ends a second app that ignores SIGTERM', { timeout: 15_000 }, async () => {
  const child = spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); console.log('on'); setInterval(() => {}, 1000)"], { stdio: ['ignore', 'pipe', 'ignore'] })
  try {
    await new Promise((resolve) => { child.stdout.once('data', resolve) })
    await stopHolder({ process: child })
    assert.equal(child.signalCode, 'SIGKILL')
  } finally {
    child.kill('SIGKILL')
  }
})
