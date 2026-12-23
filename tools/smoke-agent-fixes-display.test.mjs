/**
 * Checks the step of DSH_SMOKE_AGENT_FIXES with the display asleep (tools/smoke-agent-fixes-display.mjs) with a stand-in
 * of the display and of the app. No test changes the real display. Run it with
 * `node --test tools/smoke-agent-fixes-display.test.mjs`.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { captureWay, checkDisplay, READ_CAPTURE, wayRule, WATCH_CAPTURE } from './smoke-agent-fixes-display.mjs'
import { composeShot } from './smoke-capture.mjs'
import { capture } from './smoke-command.mjs'

const FIRST = { first: 'gave an image', second: 'not used' }
const SECOND = { first: 'failed: UnknownVizError', second: 'gave an image' }
const STARTED = { first: 'started', second: 'not used' }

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
  return { answer, seen }
}

test('the capture watch sees the way that gave the image, and puts the real functions back', async () => {
  assert.deepEqual(await watched(async () => 'one', async () => 'two'), { answer: 'one', seen: FIRST })
  assert.deepEqual(await watched(async () => { throw new Error('UnknownVizError') }, async (command) => command), { answer: 'Page.captureScreenshot', seen: SECOND })
})

test('wayRule: only a retry after a failed capturePage() passes', () => {
  assert.equal(wayRule(SECOND), undefined)
  assert.match(wayRule(FIRST), /did not exercise the retry/)
  for (const seen of [null, STARTED, { first: 'not used', second: 'gave an image' }]) {
    assert.equal(captureWay(seen), 'unknown')
    assert.match(wayRule(seen), /unknown which way/)
  }
})

/** A PNG of 2 by 1 pixels: with two colours, or with one. */
function png(second) {
  const data = Buffer.from([0, 0, 0, 255, ...second, 255]).toString('base64')
  const size = { width: 2, height: 1 }
  return composeShot('test', { size, layers: [{ data, size, dip: size, scale: 1, bounds: { x: 0, y: 0, ...size } }] }).png.toString('base64')
}

/**
 * The helpers of the smoke with a stand-in of the display. `touch` wakes the display after that many reads of its state,
 * `stuck` keeps it dark, and `during` runs in the call of widget_screenshot.
 */
function standIn({ seen = SECOND, touch = Infinity, stuck = false, during = async () => undefined, image = png([255, 255, 255]) } = {}) {
  const state = { asleep: false, reads: 0, limits: [], notes: [], appStops: 0, shots: 0 }
  const h = {
    deadline: Date.now() + 60_000,
    note: (line) => { state.notes.push(line) },
    async capture(command, args, limitMs) {
      state.limits.push(limitMs)
      if (command === 'pmset') state.asleep = true
      if (command === 'caffeinate' && !stuck) state.asleep = false
      if (command === 'osascript') {
        state.reads += 1
        if (state.reads > touch) state.asleep = false
      }
      return { status: 0, stdout: state.asleep ? '1\n' : '0\n', stderr: '' }
    },
    async pollUntil(read, accept) {
      const value = await read()
      return { value, ok: accept(value) }
    },
    withWidgetWindows: async (_deadline, source) => (source === READ_CAPTURE ? seen : true),
    mcpClient: async () => async () => {
      state.shots += 1
      await during()
      return { content: [{ type: 'image', data: image }] }
    },
    stopApp: async () => { state.appStops += 1 },
  }
  return { state, run: () => checkDisplay(h, async () => ({ ok: true })) }
}

const listeners = () => ['SIGINT', 'SIGTERM'].map((signal) => process.listenerCount(signal))

test('the step passes for the second way, with a time limit on each command and no handler left', async () => {
  const before = listeners()
  const { state, run } = standIn()
  assert.equal(await run(), undefined)
  assert.equal(state.asleep, false)
  assert.ok(state.limits.length > 0 && state.limits.every((limit) => limit > 0), JSON.stringify(state.limits))
  assert.deepEqual(listeners(), before)
})

test('the step fails for the first way, for an unknown way, and for an image of one colour', async () => {
  const [first, unknown, plain] = await Promise.all([{ seen: FIRST }, { seen: null }, { image: png([0, 0, 0]) }].map((options) => standIn(options).run()))
  assert.match(first, /did not exercise the retry/)
  assert.match(unknown, /unknown which way/)
  assert.match(plain, /not a PNG with more than one colour/)
})

test('a display that wakes in the sleep wait or in the call fails the step, and the text names a touch', async () => {
  const cases = [0, 1, 2].map((touch) => standIn({ touch }))
  const [never, wait, call] = await Promise.all(cases.map(({ run }) => run()))
  assert.match(never, /did not see the display asleep.*touch .* probably woke it/)
  assert.match(wait, /woke up before the call.*touch .* probably woke it/)
  assert.match(call, /woke up during the call.*touch .* probably woke it/)
  assert.deepEqual(cases.map(({ state }) => state.shots), [0, 0, 1])
})

test('a display that stays dark fails the step, also when the image is good', async () => {
  assert.equal(await standIn({ stuck: true }).run(), 'the display did not wake up again')
})

test('a call that fails still wakes the display', async () => {
  const { state, run } = standIn({ during: async () => { throw new Error('no answer') } })
  assert.equal(await run(), 'no answer')
  assert.equal(state.asleep, false)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  test(`${signal} during the step wakes the display, stops the app, and leaves no handler`, { timeout: 15_000 }, async () => {
    const before = listeners()
    // The call never ends, so only the signal can end the step.
    const { state, run } = standIn({ during: () => { process.kill(process.pid, signal); return new Promise(() => {}) } })
    assert.equal(await run(), `stopped by ${signal}`)
    assert.equal(state.asleep, false)
    assert.equal(state.appStops, 1)
    assert.deepEqual(listeners(), before)
  })
}

test('capture ends a command after its time limit, also one that ignores SIGTERM', { timeout: 15_000 }, async () => {
  const start = Date.now()
  const result = await capture(process.execPath, ['-e', "process.on('SIGTERM', () => {}); setTimeout(() => {}, 12000)"], 1000)
  assert.equal(result.status, 1)
  assert.ok(Date.now() - start < 8000)
  assert.deepEqual(await capture(process.execPath, ['-e', 'process.exit(3)'], 10_000), { status: 3, stdout: '', stderr: '' })
})
