import { AsyncLocalStorage } from 'node:async_hooks'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BEAT_SLOT, CALLS_SLOT, CRASH_SLOT, PROVISIONAL_SLOT, RUNNING_SLOT, SLOT_COUNT } from '../src/records.ts'
import { inSlot, outsideSlot, startWatchdog } from '../src/watchdog.ts'

const thread = vi.hoisted(() => ({ workerData: {} as Record<string, unknown> }))
vi.mock('node:worker_threads', () => ({
  threadId: 0,
  parentPort: { on: (_event: string, listen: (message: unknown) => void) => { listen({ type: 'row', index: 1, row: 'sample', root: null, slugs: ['sample'] }) } },
  get workerData() { return thread.workerData },
  Worker: class {
    unref(): void {}
    on(): void {}
    postMessage(): void {}
    terminate(): Promise<number> { return Promise.resolve(0) }
  },
}))

const NAMES = { [BEAT_SLOT]: 'beat', [RUNNING_SLOT]: 'running', [CALLS_SLOT]: 'calls', [PROVISIONAL_SLOT]: 'provisional', [CRASH_SLOT]: 'crash' }
const files = { crashFile: join(tmpdir(), 'berberine-no-crash.json'), provisionalFile: join(tmpdir(), `berberine-provisional-${String(process.pid)}.json`) }

function recordAtomics(): string[] {
  const steps: string[] = []
  for (const name of ['load', 'store', 'add', 'exchange'] as const) {
    const real = Atomics[name] as (...args: unknown[]) => number
    vi.spyOn(Atomics, name).mockImplementation(((...args: unknown[]) => {
      steps.push(`${name} ${NAMES[args[1] as keyof typeof NAMES]}`)
      return real(...args)
    }) as never)
  }
  return steps
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  rmSync(files.provisionalFile, { force: true })
})

describe('the host and the watchdog thread share the slots without a lock, so the order of the steps keeps a false crash record away', () => {
  it('the host ends a call: the slot, then the count, then the flag', () => {
    let stop = (): void => {}
    const ctx = { logger: { info: () => {}, error: () => {} }, effect: (run: () => () => void) => { stop = run() } }
    startWatchdog(ctx as never as Context, new AsyncLocalStorage<string>(), files)
    const steps = recordAtomics()
    inSlot('sample', () => {
      steps.length = 0
      outsideSlot(() => { steps.push('outside') })
      expect(steps).toEqual(['exchange running', 'add calls', 'exchange provisional', 'outside', 'store running'])
      steps.length = 0
    })
    expect(steps).toEqual(['store running', 'add calls', 'exchange provisional'])
    stop()
  })

  it('the watchdog thread reads the count before the slot, and again after it sets the flag', async () => {
    const buffer = new SharedArrayBuffer(SLOT_COUNT * Int32Array.BYTES_PER_ELEMENT)
    Atomics.store(new Int32Array(buffer), RUNNING_SLOT, 1)
    thread.workerData = {
      buffer, thresholdMs: 2_000, idleThresholdMs: 10_000, suspendGapMs: 1_000, disposeLimitMs: 3_000, pollMs: 50,
      ...files, nativeEntry: null, mainThread: '0', testReadDelayMs: 0,
    }
    await import('../src/watchdog-worker.ts')
    const steps = recordAtomics()
    await vi.advanceTimersByTimeAsync(50)
    expect(steps.slice(-2)).toEqual(['load calls', 'load running'])
    await vi.advanceTimersByTimeAsync(600)
    const flagged = steps.indexOf('store provisional')
    expect(flagged).toBeGreaterThan(-1)
    expect(steps[flagged + 1]).toBe('load calls')
    vi.clearAllTimers()
  })
})
