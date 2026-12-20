import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WatchTracker, type WatchersBySlug } from '../src/watch-tracker.ts'

const send = vi.fn<(snapshot: WatchersBySlug) => void>()
let tracker: WatchTracker
beforeEach(() => {
  vi.useFakeTimers()
  send.mockClear()
  tracker = new WatchTracker(() => ['a', 'b'], send)
})
afterEach(() => { tracker.stop(); vi.useRealTimers() })

const one = [{ harness: 'Codex', count: 1 }]

it('ignores installation-only waits and tracks membership during a wildcard hold', () => {
  tracker.start('1', 'codex', { kinds: ['added'] })
  tracker.start('2', 'codex', { kinds: ['removed'] })
  expect(send).not.toHaveBeenCalled()
  const end = tracker.start('3', 'codex', { kinds: ['added', 'call'] })
  expect(send).toHaveBeenLastCalledWith({ a: one, b: one })
  tracker.membership('a', false)
  tracker.membership('c', true)
  expect(send).toHaveBeenLastCalledWith({ b: one, c: one })
  end(false)
  expect(send).toHaveBeenLastCalledWith({})
})

it('renews matching slugs without flicker and expires unmatched slugs on schedule', () => {
  tracker.start('1', 'codex', {})(true)
  vi.advanceTimersByTime(9999)
  const end = tracker.start('1', 'codex', { slugs: ['a', 'a'] })
  expect(send).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1)
  expect(send).toHaveBeenLastCalledWith({ a: one })
  end(true)
  vi.advanceTimersByTime(10_000)
  expect(send).toHaveBeenLastCalledWith({})
})

it('counts parallel holds separately and aborts only the current hold', () => {
  const a = tracker.start('1', 'codex', { slugs: ['a'] })
  const b = tracker.start('1', 'codex', { slugs: ['a'] })
  tracker.start('2', 'claude-code', { slugs: ['a'] })
  expect(send).toHaveBeenLastCalledWith({ a: [{ harness: 'Claude Code', count: 1 }, { harness: 'Codex', count: 2 }] })
  a(true)
  b(false)
  tracker.start('3', 'codex', { slugs: ['a'] })
  expect(send).toHaveBeenLastCalledWith({ a: [{ harness: 'Claude Code', count: 1 }, { harness: 'Codex', count: 2 }] })
  tracker.stop()
  expect(send).toHaveBeenLastCalledWith({})
  expect(vi.getTimerCount()).toBe(0)
})

it('cancels a renewed grace timer and ignores a late completion after stop', () => {
  tracker.start('1', 'custom', { slugs: ['a'] })(true)
  const end = tracker.start('1', 'custom', { slugs: ['a'] })
  expect(vi.getTimerCount()).toBe(0)
  expect(send).toHaveBeenCalledTimes(1)
  tracker.stop()
  end(true)
  expect(send).toHaveBeenLastCalledWith({})
  expect(vi.getTimerCount()).toBe(0)
})
