import type { AsyncLocalStorage } from 'node:async_hooks'
import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { threadId, Worker } from 'node:worker_threads'
import type { Context } from '@deepseek-ai/cordis'
import {
  BEAT_SLOT, CALLS_SLOT, CRASH_SLOT, PROVISIONAL_SLOT, RUNNING_SLOT, SLOT_COUNT,
  type CrashRecord, type WatchdogData, type WatchdogRowMessage,
} from './records.ts'

export const WATCHDOG_THRESHOLD_MS = 2_000
export const IDLE_THRESHOLD_MS = 10_000
export const SUSPEND_GAP_MS = 1_000
export const CRASH_DISPOSE_LIMIT_MS = 3_000
export const DISPOSER_LIMIT_MS = 5_000
const BEAT_MS = Math.max(20, Math.min(100, Math.floor(WATCHDOG_THRESHOLD_MS / 5)))
const POLL_MS = Math.max(10, Math.floor(BEAT_MS / 2))
const NATIVE_PACKAGE = '@sentry/node-native-stacktrace'
const TEST_READ_DELAY_ENV = 'BERBERINE_WATCHDOG_TEST_READ_DELAY_MS'

interface Active {
  readonly slots: Int32Array
  readonly provisionalFile: string
  index(row: string): number
}
let active: Active | undefined

function removeOwnProvisional(file: string): void {
  try {
    const record = JSON.parse(readFileSync(file, 'utf8')) as Partial<CrashRecord>
    if (record.pid === process.pid && record.applied !== true) unlinkSync(file)
  } catch { /* no record */ }
}

export function inSlot<T>(row: string, fn: () => T): T {
  const watch = active
  if (watch === undefined) return fn()
  const previous = Atomics.exchange(watch.slots, RUNNING_SLOT, watch.index(row))
  try {
    return fn()
  } finally {
    Atomics.store(watch.slots, RUNNING_SLOT, previous)
    Atomics.add(watch.slots, CALLS_SLOT, 1)
    if (Atomics.exchange(watch.slots, PROVISIONAL_SLOT, 0) !== 0) removeOwnProvisional(watch.provisionalFile)
  }
}

export function outsideSlot<T>(fn: () => T): T {
  const watch = active
  if (watch === undefined) return fn()
  const previous = Atomics.exchange(watch.slots, RUNNING_SLOT, 0)
  if (previous !== 0) {
    Atomics.add(watch.slots, CALLS_SLOT, 1)
    if (Atomics.exchange(watch.slots, PROVISIONAL_SLOT, 0) !== 0) removeOwnProvisional(watch.provisionalFile)
  }
  try {
    return fn()
  } finally {
    Atomics.store(watch.slots, RUNNING_SLOT, previous)
  }
}

interface NativeRegister {
  registerThread(storage: { asyncLocalStorage: AsyncLocalStorage<unknown> }, threadName: string): void
}

function loadNative(ctx: Context, store: AsyncLocalStorage<string>): string | null {
  const require = createRequire(import.meta.url)
  try {
    const folder = dirname(require.resolve(`${NATIVE_PACKAGE}/package.json`))
    if (process.versions.electron !== undefined && !existsSync(join(folder, 'build', 'Release', 'stack-trace.node'))) {
      throw new Error('it has no build for Electron (build it with @electron/rebuild)')
    }
    const entry = require.resolve(NATIVE_PACKAGE)
    const native = require(entry) as NativeRegister
    native.registerThread({ asyncLocalStorage: store }, String(threadId))
    return entry
  } catch (error) {
    ctx.logger.info(`widgets: watchdog: ${NATIVE_PACKAGE} did not load, so a stall with no widget in the slot waits ${String(IDLE_THRESHOLD_MS)} ms: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`)
    return null
  }
}

export interface WatchdogFiles {
  crashFile: string
  provisionalFile: string
}

export interface Watchdog {
  track(row: string, root: string | undefined, slugs: string[]): void
  crashing(): void
}

export function startWatchdog(ctx: Context, store: AsyncLocalStorage<string>, files: WatchdogFiles): Watchdog {
  const slots = new Int32Array(new SharedArrayBuffer(SLOT_COUNT * Int32Array.BYTES_PER_ELEMENT))
  const rows = new Map<string, WatchdogRowMessage>()
  const data: WatchdogData = {
    buffer: slots.buffer,
    thresholdMs: WATCHDOG_THRESHOLD_MS,
    idleThresholdMs: IDLE_THRESHOLD_MS,
    suspendGapMs: SUSPEND_GAP_MS,
    disposeLimitMs: CRASH_DISPOSE_LIMIT_MS,
    pollMs: POLL_MS,
    crashFile: files.crashFile,
    provisionalFile: files.provisionalFile,
    nativeEntry: loadNative(ctx, store),
    mainThread: String(threadId),
    testReadDelayMs: Math.max(0, Number(process.env[TEST_READ_DELAY_ENV] ?? 0) || 0),
  }
  const worker = new Worker(join(dirname(fileURLToPath(import.meta.url)), 'watchdog-worker.js'), { workerData: data })
  worker.unref()
  worker.on('error', (error) => { ctx.logger.error('widgets: watchdog: the watchdog thread failed', error) })

  function rowOf(row: string): WatchdogRowMessage {
    let item = rows.get(row)
    if (item === undefined) {
      item = { type: 'row', index: rows.size + 1, row, root: null, slugs: [] }
      rows.set(row, item)
      worker.postMessage(item)
    }
    return item
  }
  const watch: Active = { slots, provisionalFile: files.provisionalFile, index: (row) => rowOf(row).index }
  const crashed = (): boolean => Atomics.load(slots, CRASH_SLOT) !== 0

  ctx.effect(() => {
    active = watch
    const beat = setInterval(() => { Atomics.add(slots, BEAT_SLOT, 1) }, BEAT_MS)
    beat.unref()
    return () => {
      clearInterval(beat)
      if (active === watch) active = undefined
      if (!crashed()) void worker.terminate()
      Atomics.store(slots, PROVISIONAL_SLOT, 0)
      removeOwnProvisional(files.provisionalFile)
    }
  }, 'widgets: the watchdog')
  ctx.logger.info(`widgets: watchdog: threshold ${String(WATCHDOG_THRESHOLD_MS)} ms with a widget, ${String(IDLE_THRESHOLD_MS)} ms with none, beat ${String(BEAT_MS)} ms, native ${data.nativeEntry === null ? 'off' : 'on'}`)

  return {
    track(row, root, slugs) {
      const item = rowOf(row)
      item.root ??= root ?? null
      item.slugs = slugs
      worker.postMessage(item)
    },
    crashing() {
      Atomics.store(slots, CRASH_SLOT, 1)
    },
  }
}
