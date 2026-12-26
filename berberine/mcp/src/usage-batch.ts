import type { CallFiles } from './call-files.ts'
import { parsedHead } from './call-index.ts'
import { readTail } from './line-tail.ts'
import type { TailPlace } from './line-tail.ts'
import { USAGE_BATCH_LINES } from './usage-line.ts'
import type { UsageLine } from './usage-line.ts'
import { eventUsageLine, failureUsageLine, startupUsageLine, UsageCalls, UsageNames } from './usage-lines.ts'
import type { UsageInstall, UsageOutbox, UsageProgress } from './usage-state.ts'

export type LineSource = Pick<CallFiles, 'folder' | 'partNames'>

export interface UsageSources {
  starts: LineSource
  failures: LineSource
  events: LineSource
  calls: LineSource
}

export function firstProgress(since: number): UsageProgress {
  const beforeDay: TailPlace = { part: `${new Date(since).toISOString().slice(0, 10)}.0000.jsonl`, inode: 0, offset: 0 }
  return { places: { events: beforeDay, calls: beforeDay }, open: {} }
}

function recordOf(line: Buffer): unknown {
  try {
    return JSON.parse(line.toString('utf8'))
  } catch {
    return undefined
  }
}

export async function makeBatch({ id, key, progress }: UsageInstall, { sources, since, macos }: { sources: UsageSources, since: number, macos: number }): Promise<UsageOutbox> {
  const names = new UsageNames(key)
  const calls = new UsageCalls(names, structuredClone(progress.open))
  const lines: UsageLine[] = []
  let lastStart = 0
  const isFull = (): boolean => lines.length >= USAGE_BATCH_LINES
  const isNew = (time: string): boolean => Date.parse(time) >= since

  async function take(source: LineSource, place: TailPlace | undefined, lineOf: (text: Buffer) => UsageLine | undefined): Promise<TailPlace | undefined> {
    if (isFull()) return place
    const tail = await readTail(source, place, (text) => {
      const line = lineOf(text)
      if (line !== undefined) lines.push(line)
      return isFull() ? 'stop' : 'next'
    })
    return tail.place
  }

  function newLine(line: UsageLine | undefined): UsageLine | undefined {
    return line !== undefined && isNew(line.time) ? line : undefined
  }

  function callLine(text: Buffer): UsageLine | undefined {
    const head = parsedHead(text)?.head
    if (head === undefined || (head.event === 'start' && !isNew(head.time))) return undefined
    if (head.event === 'start') lastStart = Date.parse(head.time)
    return calls.add(head)
  }

  const starts = await take(sources.starts, progress.places.starts, (text) => newLine(startupUsageLine(recordOf(text), macos)))
  const failures = await take(sources.failures, progress.places.failures, (text) => newLine(failureUsageLine(recordOf(text), names)))
  const events = await take(sources.events, progress.places.events, (text) => newLine(eventUsageLine(recordOf(text), names)))
  const called = await take(sources.calls, progress.places.calls, callLine)
  calls.dropOlder(lastStart)
  return { batch: { install: id, lines }, next: { places: { starts, failures, events, calls: called }, open: calls.open } }
}
