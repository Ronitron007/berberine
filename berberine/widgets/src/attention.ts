/**
 * The attention of a widget (`dock.attention` in `docs/specs/dock.md`). Widget code asks for the eye of the operator
 * with `w.attention()` in a mutation, or with `ctx.widgets.attention(slug)` outside a call, for example in a timer.
 * While the window of the slug is a dock item (shown and minimised), the runtime writes `attention` true and
 * `attentionAt` to its window record. Electron main follows `attentionAt`: the item jiggles one time and keeps a dot.
 * The runtime accepts an attention when the slug has no dot, or when the last accepted attention is at least
 * {@link ATTENTION_LIMIT_MS} old, and ignores each other one. The dot goes when the window opens (`minimised` false) or
 * hides (`shown` false), and it stays through a Host start. Neither field is an operator choice, and `window_set` does
 * not take them.
 *
 * The attention of a call is a part of its draft (`commit_at_end.rules`): the commit of the call stores it after the
 * state of the call, and a throw or a timeout stores none. A query can not ask: it gets the refusal of a write.
 * @module @berberine/widgets/attention
 */
import type { Fiber } from '@deepseek-ai/cordis'
import { z } from 'zod'
import type { WidgetError, WindowRecord } from './index.ts'

/** The limit of attention for each slug (`dock.provisional`): one accepted attention while the dot is younger is ignored. */
export const ATTENTION_LIMIT_MS = 10_000

/** The fields of an attention in the stored window record. */
export const ATTENTION_RECORD_FIELDS = {
  attention: z.boolean().optional(),
  attentionAt: z.number().optional(),
}

/** The attention fields of the window data (`dock.attention`). Both are present only while the dock item has its dot. */
export interface AttentionFields {
  /** True while the dock item shows the dot. */
  attention?: boolean
  /** The time of the last accepted attention. A new value makes the dock item jiggle one time. */
  attentionAt?: number
}

/** `w.attention()` of a handler. */
export interface AttentionScope {
  /**
   * Ask for the eye of the operator. The commit of the call stores the request with the state of the call. It acts only
   * while the window is a dock item. A query can not ask: it throws the refusal of a write.
   */
  attention(): void
}

/** The attention of a running call or write (`Run` of the runtime): a part of its draft. */
export interface AttentionRun {
  /** True after `w.attention()`, or `ctx.widgets.attention` of the slug of the call. The commit of the call stores it. */
  attention?: boolean
}

/** The fields of a run that the attention reads. */
interface RunState extends AttentionRun {
  readonly signal: AbortSignal | undefined
  readonly action: string | undefined
  readonly query: boolean
  readonly writes: Set<Promise<unknown>>
  readonly settled: boolean
  readonly ended: boolean
}

/** `ctx.widgets.attention` of the runtime. */
export interface AttentionRuntime {
  /**
   * @param fiber - the fiber of the caller, for the refusal of a late write (`safe_host.hmr`).
   */
  attention(slug: string, fiber: Fiber): Promise<void>
}

/** What the attention needs of the runtime. */
export interface AttentionDeps {
  /** The slug and the run of the job whose async context runs now, or undefined outside a job. */
  current(): { readonly slug: string, readonly run: RunState } | undefined
  /** Throws `unknown-widget` or `widget-failed` for a slug that is not live. */
  liveEntry(slug: string): unknown
  /** The refusal of a write of `fiber` after a late disposer, or undefined. */
  lateWrite(fiber: Fiber, slug: string): WidgetError | undefined
  /** Run one change of the window record of `slug` at its turn. Undefined from `change` writes nothing. */
  changeWindow(slug: string, change: (current: WindowRecord | undefined) => WindowRecord | null | undefined): Promise<void>
  /** The error of the runtime with its code. */
  fail(code: 'handler-error' | 'timeout', message: string): WidgetError
  /** Log one warning line. */
  warn(message: string): void
}

/**
 * The record after one attention at `now`, or undefined to write nothing: the window is not a dock item, or the slug
 * has a dot from less than {@link ATTENTION_LIMIT_MS} ago.
 * @param current - the stored window record of the slug, or undefined.
 */
export function attentionRecord(current: WindowRecord | undefined, now: number): WindowRecord | undefined {
  if (current === undefined || !current.shown || current.minimised !== true) return undefined
  if (current.attention === true && current.attentionAt !== undefined && now - current.attentionAt < ATTENTION_LIMIT_MS) return undefined
  return { ...current, attention: true, attentionAt: now, updatedAt: now }
}

/** The record without the dot. */
export function withoutDot(record: WindowRecord): WindowRecord {
  const { attention: _attention, attentionAt: _at, ...rest } = record
  return rest
}

/**
 * The dock fields of one change of the window data, in place (`dock.window.items`, `dock.attention`): a Minimise writes
 * `minimisedAt`, and an open (`minimised` false) or a Close (`shown` false) deletes the dot.
 * @param next - the next record of the change.
 */
export function dockChange(next: WindowRecord, change: { readonly shown?: boolean, readonly minimised?: boolean }): void {
  if (change.minimised === true) next.minimisedAt = Date.now()
  if (change.minimised !== false && change.shown !== false) return
  delete next.attention
  delete next.attentionAt
}

/** The attention fields of the window data of `record`. */
export function attentionOf(record: WindowRecord | undefined): AttentionFields {
  return record?.attention === true && record.attentionAt !== undefined ? { attention: true, attentionAt: record.attentionAt } : {}
}

/**
 * The attention of the runtime: `w.attention()`, `ctx.widgets.attention(slug)`, and the store of the attention of a
 * call at its commit.
 */
export function createAttention(deps: AttentionDeps) {
  const store = (slug: string): Promise<void> => deps.changeWindow(slug, (current) => attentionRecord(current, Date.now()))

  /**
   * One attention of a running call: it joins the draft of the call. A query, a call after its timeout, and a call
   * whose handler ended get the refusal of a write.
   */
  function mark(run: RunState, action: { readonly name: string, readonly kind: 'query' | 'mutation' }): void {
    if (action.kind !== 'mutation') throw deps.fail('handler-error', `the query ${action.name} cannot write`)
    if (run.signal?.aborted === true) throw deps.fail('timeout', 'a write after the timeout was refused')
    if (run.ended) throw deps.fail('handler-error', 'a write after the handler ended was refused')
    run.attention = true
  }

  /**
   * `ctx.widgets.attention(slug)`, as `update` takes a write: in a running call of the slug it joins the draft of the
   * call, or a query gets the refusal of a write. Each other attention stores at once, also one from a timer that a
   * handler started after the handler ended.
   */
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

  /**
   * The commit of a call that ended with success, right after its state: store its attention, unless the call timed
   * out. The run keeps the write, so the answer of the call and its queue slot wait for it. A failed write is logged,
   * and the call keeps its answer: its state is already stored.
   */
  function commit(slug: string, run: RunState): void {
    if (run.attention !== true || run.signal?.aborted === true) return
    run.writes.add(store(slug).catch((error: unknown) => {
      deps.warn(`widgets: the attention of ${slug} was not stored: ${error instanceof Error ? error.message : String(error)}`)
    }))
  }

  return { mark, request, commit }
}
