import type { Fiber } from '@deepseek-ai/cordis'
import { z } from 'zod'
import type { WidgetError, WindowRecord } from './index.ts'

export const ATTENTION_LIMIT_MS = 10_000

export const ATTENTION_RECORD_FIELDS = {
  attention: z.boolean().optional(),
  attentionAt: z.number().optional(),
}

export interface AttentionFields {
  attention?: boolean
  attentionAt?: number
}

export interface AttentionScope {
  attention(): void
}

export interface AttentionRun {
  attention?: boolean
}

interface RunState extends AttentionRun {
  readonly signal: AbortSignal | undefined
  readonly action: string | undefined
  readonly query: boolean
  readonly writes: Set<Promise<unknown>>
  readonly settled: boolean
  readonly ended: boolean
}

export interface AttentionRuntime {
  attention(slug: string, fiber: Fiber): Promise<void>
}

export interface AttentionDeps {
  current(): { readonly slug: string, readonly run: RunState } | undefined
  liveEntry(slug: string): unknown
  lateWrite(fiber: Fiber, slug: string): WidgetError | undefined
  changeWindow(slug: string, change: (current: WindowRecord | undefined) => WindowRecord | null | undefined): Promise<void>
  fail(code: 'handler-error' | 'timeout', message: string): WidgetError
  warn(message: string): void
}

export function attentionRecord(current: WindowRecord | undefined, now: number): WindowRecord | undefined {
  if (current?.minimised !== true) return undefined
  if (current.attention === true && current.attentionAt !== undefined && now - current.attentionAt < ATTENTION_LIMIT_MS) return undefined
  return { ...current, attention: true, attentionAt: now, updatedAt: now }
}

export function dockChange(next: WindowRecord, change: { readonly minimised?: boolean }): void {
  if (change.minimised === true) next.minimisedAt = Date.now()
  if (change.minimised !== false) return
  delete next.attention
  delete next.attentionAt
}

export function attentionOf(record: WindowRecord | undefined): AttentionFields {
  return record?.attention === true && record.attentionAt !== undefined ? { attention: true, attentionAt: record.attentionAt } : {}
}

export function createAttention(deps: AttentionDeps) {
  const store = (slug: string): Promise<void> => deps.changeWindow(slug, (current) => attentionRecord(current, Date.now()))

  function mark(run: RunState, action: { readonly name: string, readonly kind: 'query' | 'mutation' }): void {
    if (action.kind !== 'mutation') throw deps.fail('handler-error', `the query ${action.name} cannot write`)
    if (run.signal?.aborted === true) throw deps.fail('timeout', 'a write after the timeout was refused')
    if (run.ended) throw deps.fail('handler-error', 'a write after the handler ended was refused')
    run.attention = true
  }

  async function request(slug: string, fiber: Fiber): Promise<void> {
    const late = deps.lateWrite(fiber, slug)
    if (late !== undefined) throw late
    const current = deps.current()
    if (current?.run.signal?.aborted === true) throw deps.fail('timeout', 'a write after the timeout was refused')
    if (current?.slug === slug && current.run.action !== undefined && !current.run.settled && !current.run.ended) {
      mark(current.run, { name: current.run.action, kind: current.run.query ? 'query' : 'mutation' })
      return
    }
    deps.liveEntry(slug)
    await store(slug)
  }

  function commit(slug: string, run: RunState): void {
    if (run.attention !== true || run.signal?.aborted === true) return
    run.writes.add(store(slug).catch((error: unknown) => {
      deps.warn(`widgets: the attention of ${slug} was not stored: ${error instanceof Error ? error.message : String(error)}`)
    }))
  }

  return { mark, request, commit }
}
