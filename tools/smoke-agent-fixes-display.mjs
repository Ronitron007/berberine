/**
 * The step of tools/smoke-agent-fixes.mjs with the display asleep (spec `agent_fixes.app`). It puts the display to sleep
 * and calls widget_screenshot of sample. `capturePage()` must reject, and the retry with the DevTools command must give a
 * PNG with more than one colour. An image of `capturePage()` fails the step, because the retry did not run.
 * - The step wakes the display also after a failure. A display that stays dark fails the step.
 * - A SIGINT or SIGTERM during the step wakes the display and stops the app, and the run then fails.
 * tools/smoke-agent-fixes-display.test.mjs checks the step with a stand-in of the display and no app.
 */
import { setTimeout as delay } from 'node:timers/promises'
import { decodePng, oneColor } from './smoke-capture.mjs'

/** The time limit of one command of the step. */
const COMMAND_MS = 10_000
/** The time limit from the sleep command to the answer of widget_screenshot. */
const DARK_MS = 60_000
const TOUCH = 'A touch of the trackpad, the mouse, or the keyboard probably woke it. Do not touch the Mac, and run the check again with DSH_SMOKE_AGENT_FIXES=display-only'

/** Watch the two ways of `captureWidget` for sample in Electron main: `capturePage()` and the DevTools command. */
export const WATCH_CAPTURE = `function () {
  const page = this.captureTarget('sample')?.page
  if (page === undefined) return false
  const seen = { first: 'not used', second: 'not used' }
  const undo = []
  const watch = (object, name, way) => {
    const real = object[name]
    object[name] = async (...args) => {
      seen[way] = 'started'
      try {
        const value = await real.apply(object, args)
        seen[way] = 'gave an image'
        return value
      } catch (error) {
        seen[way] = 'failed: ' + String(error?.message ?? error)
        throw error
      }
    }
    undo.push(() => { object[name] = real })
  }
  watch(page, 'capturePage', 'first')
  watch(page.debugger, 'sendCommand', 'second')
  this.__smokeCapture = { seen, undo }
  return true
}`

/** Give what {@link WATCH_CAPTURE} saw, and put the real functions back. */
export const READ_CAPTURE = `function () {
  const watch = this.__smokeCapture
  delete this.__smokeCapture
  for (const undo of watch?.undo ?? []) undo()
  return watch?.seen ?? null
}`

/** The way that gave the image: `second` only for a retry after `capturePage()` failed, `first`, or `unknown`. */
export function captureWay(seen) {
  if (seen?.second === 'gave an image' && seen.first.startsWith('failed')) return 'second'
  if (seen?.first === 'gave an image' && seen.second === 'not used') return 'first'
  return 'unknown'
}

/** The rule for the way that gave the image. Gives the failure text, or undefined for the second way. */
export function wayRule(seen) {
  const way = captureWay(seen)
  if (way === 'second') return undefined
  if (way === 'first') return 'capturePage() gave the image with the display asleep, so the step did not exercise the retry. It does not prove the retry'
  return `it is unknown which way gave the image, so the step does not prove the retry: ${JSON.stringify(seen)}`
}

/** True while macOS has the main display asleep. */
export async function displayAsleep(h) {
  const { status, stdout, stderr } = await h.capture('osascript', ['-l', 'JavaScript', '-e', "ObjC.import('CoreGraphics'); Number($.CGDisplayIsAsleep($.CGMainDisplayID()))"], COMMAND_MS)
  if (status !== 0) throw new Error(`the check could not read the state of the display: ${stderr || 'no answer'}`)
  return stdout.trim() !== '0'
}

/** Wake the display, in at most 5 tries. It uses no deadline of the run and never rejects. True when the display is awake. */
async function wakeDisplay(h) {
  let awake = false
  for (let attempt = 0; attempt < 5 && !awake; attempt += 1) {
    await h.capture('caffeinate', ['-u', '-t', '2'], COMMAND_MS)
    awake = await displayAsleep(h).then((asleep) => !asleep, (error) => { h.note(`agent fixes display: ${error.message}`); return false })
  }
  h.note(`agent fixes display awake again: ${String(awake)}`)
  return awake
}

/** Put the display to sleep and call widget_screenshot. Gives `{ answer }`, or `{ failed }`. */
async function shootAsleep(h, call, stop) {
  if (stop.signal !== undefined) return { failed: `stopped by ${stop.signal}` }
  const slept = await h.capture('pmset', ['displaysleepnow'], COMMAND_MS)
  const asleep = await h.pollUntil(() => displayAsleep(h), (value) => value === true, Math.min(h.deadline, Date.now() + 10_000), 200)
  if (!asleep.ok) return { failed: `the check did not see the display asleep: ${JSON.stringify({ slept, asleep: asleep.value })}. ${TOUCH}` }
  await delay(3000)
  if (!await displayAsleep(h)) return { failed: `the display woke up before the call. ${TOUCH}` }
  const answer = await call('tools/call', { name: 'widget_screenshot', arguments: { slug: 'sample' } })
  if (!await displayAsleep(h)) return { failed: `the display woke up during the call, so the step proves nothing. ${TOUCH}` }
  return { answer }
}

/** The rule for the answer of widget_screenshot. Gives the failure text, or undefined. */
async function answerRule(answer, seen) {
  const data = answer.content?.find((item) => item?.type === 'image')?.data
  if (answer.isError === true || data === undefined) return `widget_screenshot gave no image with the display asleep: ${JSON.stringify({ error: answer.structuredContent ?? answer.content, seen })}`
  const image = await decodePng(data)
  if (image.format !== 'png' || oneColor(image)) return `the image with the display asleep is not a PNG with more than one colour: ${JSON.stringify({ format: image.format, width: image.width, height: image.height, seen })}`
  return wayRule(seen)
}

/** The step with no signal handler. `ready` waits for the window of sample. */
async function runDisplay(h, ready, stop) {
  const shown = await ready()
  if (!shown.ok) return `the window of sample does not show: ${JSON.stringify(shown.value)}`
  const call = await h.mcpClient(Math.min(h.deadline, Date.now() + DARK_MS))
  // With no watch, the way is unknown and the step fails with that text.
  await h.withWidgetWindows(h.deadline, WATCH_CAPTURE).catch((error) => { h.note(`agent fixes display: no capture watch: ${error.message}`) })
  const shot = await shootAsleep(h, call, stop).catch((error) => ({ failed: error.message }))
  const awake = await wakeDisplay(h)
  const seen = await h.withWidgetWindows(h.deadline, READ_CAPTURE).catch((error) => { h.note(`agent fixes display: no capture read: ${error.message}`); return null })
  h.note(`agent fixes display: ${JSON.stringify({ way: captureWay(seen), seen, failed: shot.failed })}`)
  const failed = shot.failed ?? await answerRule(shot.answer, seen)
  if (awake) return failed
  return ['the display did not wake up again', failed].filter((text) => text !== undefined).join('. ')
}

/**
 * Display asleep: the retry of widget_screenshot gives the page of sample. The handlers of SIGINT and SIGTERM are there
 * only during the step. The display wakes a second time after the stop of the app, because a sleep command can still run
 * when the signal comes.
 * @param h - the helpers of tools/smoke-desktop.mjs. `stopApp` ends each process of the app.
 */
export async function checkDisplay(h, ready) {
  const stop = { signal: undefined }
  let end
  const stopped = new Promise((resolve) => { end = resolve })
  const onSignal = (signal) => {
    if (stop.signal !== undefined) return
    stop.signal = signal
    void (async () => {
      await wakeDisplay(h)
      await h.stopApp()
      const awake = await wakeDisplay(h)
      return `stopped by ${signal}${awake ? '' : '. The display did not wake up again'}`
    })().catch((error) => `stopped by ${signal}: ${error.message}`).then(end)
  }
  const signals = ['SIGINT', 'SIGTERM']
  for (const signal of signals) process.on(signal, onSignal)
  try {
    const step = runDisplay(h, ready, stop).then((failed) => (stop.signal === undefined ? failed : stopped), (error) => { if (stop.signal === undefined) throw error; return stopped })
    return await Promise.race([step, stopped])
  } finally {
    for (const signal of signals) process.off(signal, onSignal)
  }
}
