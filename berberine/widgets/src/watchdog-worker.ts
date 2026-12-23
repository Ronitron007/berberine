import { readFileSync, unlinkSync, writeSync } from 'node:fs'
import { createRequire } from 'node:module'
import { sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parentPort, workerData } from 'node:worker_threads'
import {
  BEAT_SLOT, CALLS_SLOT, CRASH_SLOT, PROVISIONAL_SLOT, RUNNING_SLOT, packageHash, writeJsonSync,
  type BlameMethod, type CrashRecord, type WatchdogData, type WatchdogRowMessage,
} from './records.ts'

const data = workerData as WatchdogData
const slots = new Int32Array(data.buffer)
const byIndex = new Map<number, WatchdogRowMessage>()
parentPort?.on('message', (message: WatchdogRowMessage) => {
  byIndex.set(message.index, message)
})

interface NativeStacks {
  captureStackTrace(): Record<string, { frames?: { function: string, filename: string, lineno: number, colno: number }[], asyncState?: unknown } | undefined>
}

const native = ((): NativeStacks | undefined => {
  if (data.nativeEntry === null) return undefined
  try {
    return createRequire(import.meta.url)(data.nativeEntry) as NativeStacks
  } catch {
    return undefined
  }
})()

const say = (line: string): void => {
  try { writeSync(2, `berberine: watchdog: ${line}\n`) } catch { /* no stderr */ }
}

interface Blame { row: WatchdogRowMessage | undefined, method: BlameMethod | null, stack: string }

const NO_BLAME: Blame = { row: undefined, method: null, stack: '' }

function slotBlame(slot: number): Blame {
  const row = byIndex.get(slot)
  return row === undefined ? NO_BLAME : { row, method: 'slot', stack: '' }
}

function frameFile(name: string): string {
  try {
    return name.startsWith('file:') ? fileURLToPath(name) : name
  } catch {
    return name
  }
}

function nativeBlame(): Blame {
  if (native === undefined) return NO_BLAME
  try {
    const main = native.captureStackTrace()[data.mainThread]
    if (data.testReadDelayMs > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, data.testReadDelayMs)
    const frames = main?.frames ?? []
    const store = typeof main?.asyncState === 'string' ? main.asyncState : JSON.stringify(main?.asyncState ?? null)
    const stack = [`    store ${store}`, ...frames.slice(0, 20).map((frame) => `    at ${frame.function || '<anonymous>'} (${frame.filename}:${String(frame.lineno)}:${String(frame.colno)})`)].join('\n')
    const innermost = frames.find((frame) => frame.filename !== '')
    if (innermost === undefined) return { ...NO_BLAME, stack }
    const file = frameFile(innermost.filename)
    const row = [...byIndex.values()].find((item) => item.root !== null && file.startsWith(item.root + sep))
    return row === undefined ? { ...NO_BLAME, stack } : { row, method: 'native-stack', stack }
  } catch (error) {
    return { ...NO_BLAME, stack: `the native stack capture failed: ${String(error)}` }
  }
}

function recordOf(found: Blame, event: CrashRecord['event'], name: string, message: string, at: number): CrashRecord {
  const root = found.row?.root ?? null
  return {
    row: found.row?.row ?? null,
    slugs: found.row?.slugs ?? [],
    error: { name, message, stack: found.stack },
    at,
    event,
    method: found.method,
    root,
    hash: root === null ? null : packageHash(root),
    pid: process.pid,
    applied: false,
  }
}

function removeProvisional(at: number): void {
  try {
    const current = JSON.parse(readFileSync(data.provisionalFile, 'utf8')) as Partial<CrashRecord>
    if (current.pid === process.pid && current.at === at && current.applied !== true) unlinkSync(data.provisionalFile)
  } catch { /* no record */ }
}

let last = Atomics.load(slots, BEAT_SLOT)
let since = performance.now()
let polled = since
let slotSeen = Atomics.load(slots, RUNNING_SLOT)
let callsSeen = Atomics.load(slots, CALLS_SLOT)
let callSince = since
let provisionalAt: number | undefined
let crashSince: number | undefined
let nativeAt = data.thresholdMs

function restart(now: number): void {
  since = now
  nativeAt = data.thresholdMs
}

function kill(found: Blame, message: string, stalledMs: number): void {
  if (Atomics.load(slots, CRASH_SLOT) !== 0) return
  try {
    writeJsonSync(data.crashFile, recordOf(found, 'stall', 'WatchdogStall', message, Date.now()))
    if (provisionalAt !== undefined) removeProvisional(provisionalAt)
  } catch (error) {
    say(`the crash record was not written: ${String(error)}`)
  }
  say(`stall of ${String(stalledMs)} ms blamed on ${found.row?.row ?? 'no widget'} (${found.method ?? 'none'}); the host is killed now`)
  process.kill(process.pid, 'SIGKILL')
}

function writeProvisional(slot: number, calls: number, stalledMs: number): void {
  const found = slotBlame(slot)
  if (found.row === undefined) return
  const message = `the event loop stalled for at least ${String(stalledMs)} ms, and the host ended before it came back (for example an out-of-memory abort)`
  try {
    const at = Date.now()
    writeJsonSync(data.provisionalFile, recordOf(found, 'provisional-stall', 'ProvisionalStall', message, at))
    Atomics.store(slots, PROVISIONAL_SLOT, 1)
    provisionalAt = at
    if (Atomics.load(slots, CALLS_SLOT) !== calls && Atomics.exchange(slots, PROVISIONAL_SLOT, 0) !== 0) {
      removeProvisional(at)
      provisionalAt = undefined
    }
  } catch (error) {
    say(`the provisional record was not written: ${String(error)}`)
  }
}

setInterval(() => {
  const now = performance.now()
  const gap = now - polled
  polled = now
  if (Atomics.load(slots, CRASH_SLOT) !== 0) {
    if (crashSince === undefined || gap >= data.suspendGapMs) crashSince = now
    if (now - crashSince < data.disposeLimitMs) return
    say(`the dispose after the crash took ${String(data.disposeLimitMs)} ms; the host is killed now`)
    process.kill(process.pid, 'SIGKILL')
    return
  }
  if (provisionalAt !== undefined && Atomics.load(slots, PROVISIONAL_SLOT) === 0) provisionalAt = undefined
  const beat = Atomics.load(slots, BEAT_SLOT)
  if (beat !== last) {
    last = beat
    restart(now)
    if (provisionalAt !== undefined) {
      Atomics.store(slots, PROVISIONAL_SLOT, 0)
      removeProvisional(provisionalAt)
      provisionalAt = undefined
    }
    return
  }
  if (gap >= data.suspendGapMs) {
    say(`this thread did not run for ${String(Math.round(gap))} ms, so the process was stopped or asleep; the stall clock starts again`)
    restart(now)
    return
  }
  const calls = Atomics.load(slots, CALLS_SLOT)
  const slot = Atomics.load(slots, RUNNING_SLOT)
  if (slot !== slotSeen || calls !== callsSeen) {
    slotSeen = slot
    callsSeen = calls
    callSince = now
  }
  const stalledMs = Math.round(now - since)
  const widgetMs = slot === 0 ? 0 : Math.round(now - Math.max(since, callSince))
  if (provisionalAt === undefined && slot !== 0 && widgetMs >= data.thresholdMs / 4) writeProvisional(slot, calls, widgetMs)
  if (slot !== 0 && widgetMs >= data.thresholdMs) {
    kill(slotBlame(slot), `the event loop stalled for ${String(widgetMs)} ms in a widget call (threshold ${String(data.thresholdMs)} ms)`, widgetMs)
    return
  }
  if (slot === 0 && native !== undefined && stalledMs >= nativeAt && stalledMs < data.idleThresholdMs) {
    const found = nativeBlame()
    polled = performance.now()
    nativeAt = stalledMs + data.thresholdMs
    if (found.row !== undefined) {
      kill(found, `the event loop stalled for ${String(stalledMs)} ms, and the innermost frame of the stuck thread is in the files of a widget (threshold ${String(data.thresholdMs)} ms)`, stalledMs)
      return
    }
  }
  if (stalledMs < data.idleThresholdMs) return
  kill(NO_BLAME, `the event loop stalled for ${String(stalledMs)} ms with no widget stall (threshold ${String(data.idleThresholdMs)} ms)`, stalledMs)
}, data.pollMs)
