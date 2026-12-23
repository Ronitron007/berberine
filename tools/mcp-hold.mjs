#!/usr/bin/env node
import { getEventListeners } from 'node:events'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const LONG_MS = 60_000
const SHORT_MS = 30

const failures = []
const check = (line, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${line}${ok || detail === '' ? '' : `: ${detail}`}`)
  if (!ok) failures.push(line)
}

const deadline = setTimeout(() => {
  console.log('mcp-hold: fail: time limit')
  process.exit(1)
}, 20_000)

const mod = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/index.js')).href)
const { hold, ServerStoppedError, serverStopped } = mod
check('lib/index.js exports hold, ServerStoppedError, and serverStopped',
  typeof hold === 'function' && typeof ServerStoppedError === 'function' && typeof serverStopped === 'function')
if (failures.length > 0) {
  console.log('mcp-hold: fail')
  process.exit(1)
}

const aborts = (signal) => getEventListeners(signal, 'abort').length
const timers = () => process.getActiveResourcesInfo().filter((name) => name === 'Timeout').length

async function round(trigger, { timeoutMs = LONG_MS, nextStep } = {}) {
  const request = new AbortController()
  const stop = new AbortController()
  const before = { request: aborts(request.signal), stop: aborts(stop.signal), timers: timers() }
  let combined
  let during
  let disposed = 0
  const promise = hold({
    request: request.signal,
    stop: stop.signal,
    timeoutMs,
    nextStep,
    watch: (end, signal) => {
      combined = signal
      queueMicrotask(() => {
        during = { combined: aborts(signal), timers: timers() }
        trigger({ end, request, stop })
      })
      return () => { disposed += 1 }
    },
  })
  let event
  let error
  try {
    event = await promise
  } catch (thrown) {
    error = thrown
  }
  const after = { request: aborts(request.signal), stop: aborts(stop.signal), combined: aborts(combined), timers: timers() }
  return { event, error, before, during, after, disposed }
}

function checkClean(name, result) {
  const { before, during, after, disposed } = result
  check(`${name}: the helper had one abort listener and one timer during the round`,
    during?.combined === 1 && during.timers === before.timers + 1, JSON.stringify({ before, during }))
  check(`${name}: the combined signal has no abort listener after the round`, after.combined === 0, `count ${String(after.combined)}`)
  check(`${name}: the request signal and the stop signal have their count from before the round`,
    after.request === before.request && after.stop === before.stop, JSON.stringify({ before, after }))
  check(`${name}: the timer of the round is gone`, after.timers === before.timers, JSON.stringify({ before: before.timers, after: after.timers }))
  check(`${name}: the disposer of watch ran once`, disposed === 1, `runs ${String(disposed)}`)
}

const ended = await round(({ end }) => end())
check('end: the helper gives end', ended.event === 'end' && ended.error === undefined, String(ended.event ?? ended.error))
checkClean('end', ended)

const timedOut = await round(() => {}, { timeoutMs: SHORT_MS })
check('timeout: the helper gives timeout', timedOut.event === 'timeout' && timedOut.error === undefined, String(timedOut.event ?? timedOut.error))
checkClean('timeout', timedOut)

const aborted = await round(({ request }) => request.abort())
check('abort: the helper gives abort', aborted.event === 'abort' && aborted.error === undefined, String(aborted.event ?? aborted.error))
checkClean('abort', aborted)

const stopped = await round(({ stop }) => stop.abort())
check('stop: the helper throws ServerStoppedError with the event stop',
  stopped.error instanceof ServerStoppedError && stopped.error.event === 'stop' && stopped.event === undefined, String(stopped.event ?? stopped.error))
checkClean('stop', stopped)

const twice = await round(({ end, stop }) => {
  end()
  end()
  stop.abort()
})
check('end then stop: the helper gives end', twice.event === 'end' && twice.error === undefined, String(twice.event ?? twice.error))
checkClean('end then stop', twice)

for (const [name, which, expect] of [['stop before the round', 'stop', 'stop'], ['abort before the round', 'request', 'abort']]) {
  const request = new AbortController()
  const stop = new AbortController()
  ;(which === 'stop' ? stop : request).abort()
  const before = timers()
  let watched = false
  let result
  try {
    result = await hold({ request: request.signal, stop: stop.signal, timeoutMs: LONG_MS, watch: () => { watched = true; return undefined } })
  } catch (thrown) {
    result = thrown instanceof ServerStoppedError ? 'stop' : thrown
  }
  check(`${name}: the helper gives ${expect} and starts no watch and no timer`,
    result === expect && !watched && timers() === before && aborts(request.signal) === 0 && aborts(stop.signal) === 0, String(result))
}

{
  let disposed = 0
  const before = timers()
  const request = new AbortController()
  const event = await hold({
    request: request.signal,
    stop: new AbortController().signal,
    timeoutMs: LONG_MS,
    watch: (end) => {
      end()
      return () => { disposed += 1 }
    },
  })
  check('end inside watch: the helper gives end, runs the disposer once, and clears its timer',
    event === 'end' && disposed === 1 && timers() === before, JSON.stringify({ event, disposed }))
}

const OWN_STEP = 'Call kit_request again with { id }.'
const withStep = await round(({ stop }) => stop.abort(), { nextStep: OWN_STEP })
const withStepAnswer = withStep.error instanceof ServerStoppedError ? serverStopped(withStep.error) : undefined
check('stop with a nextStep: server-stopped with that next step',
  withStepAnswer?.isError === true && withStepAnswer.structuredContent?.error?.code === 'server-stopped'
  && withStepAnswer.structuredContent.error.nextStep === OWN_STEP, JSON.stringify(withStepAnswer))
const plainAnswer = stopped.error instanceof ServerStoppedError ? serverStopped(stopped.error) : undefined
const plainStep = plainAnswer?.structuredContent?.error?.nextStep
check('stop with no nextStep: server-stopped with the entry of NEXT_STEP',
  plainAnswer?.isError === true && plainAnswer.structuredContent?.error?.code === 'server-stopped'
  && typeof plainStep === 'string' && /call the same tool again with the same input/iu.test(plainStep), JSON.stringify(plainAnswer))
check('the tool error text names server-stopped', JSON.parse(plainAnswer?.content?.[0]?.text ?? '{}').error?.code === 'server-stopped')

clearTimeout(deadline)
if (failures.length > 0) {
  console.log(`mcp-hold: fail (${String(failures.length)})`)
  process.exit(1)
}
console.log('mcp-hold: pass')
