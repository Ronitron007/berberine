import type { DockPointer } from './berberine-dock-place.ts'

export const DOCK_DWELL_MS = 200
export const DOCK_LEAVE_MS = 300
export const DOCK_SLIDE_MS = 200
export const DOCK_CLEAR_MS = 100
export const DOCK_ITEM_PEEK_MS = 1_500
export const DOCK_ATTENTION_PEEK_MS = 3_000
export const DOCK_FRESH_MS = 5_000

export type DockReveal =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'dwelling'; readonly since: number }
  | { readonly kind: 'resting' }
  | { readonly kind: 'open' }
  | { readonly kind: 'leaving'; readonly until: number }
  | { readonly kind: 'peek'; readonly until: number }
  | { readonly kind: 'closing'; readonly wide: boolean; readonly until: number }

export interface DockRevealInput {
  readonly now: number
  readonly pointer: DockPointer
  readonly menu: boolean
  readonly hides: boolean
}

export interface DockView {
  readonly inView: boolean
  readonly shown: boolean
  readonly wide: boolean
}

export const DOCK_HIDDEN: DockReveal = { kind: 'hidden' }
const DOCK_RESTING: DockReveal = { kind: 'resting' }
const DOCK_OPEN: DockReveal = { kind: 'open' }

export function stepReveal(state: DockReveal, { now, pointer, menu, hides }: DockRevealInput): DockReveal {
  const held = menu || pointer === 'dock' || (hides && pointer !== 'away')
  if (!hides && state.kind !== 'open' && state.kind !== 'leaving') return held ? DOCK_OPEN : DOCK_RESTING
  switch (state.kind) {
    case 'hidden':
      return pointer === 'edge' ? { kind: 'dwelling', since: now } : state
    case 'dwelling':
      if (pointer !== 'edge') return DOCK_HIDDEN
      return now - state.since >= DOCK_DWELL_MS ? DOCK_OPEN : state
    case 'resting':
      return held ? DOCK_OPEN : { kind: 'closing', wide: false, until: now + DOCK_SLIDE_MS }
    case 'open':
      return held ? state : { kind: 'leaving', until: now + DOCK_LEAVE_MS }
    case 'leaving':
    case 'peek':
      if (held) return DOCK_OPEN
      if (now < state.until) return state
      return hides ? { kind: 'closing', wide: state.kind === 'leaving', until: now + DOCK_SLIDE_MS } : DOCK_RESTING
    case 'closing':
      if (held) return DOCK_OPEN
      return now >= state.until ? DOCK_HIDDEN : state
  }
}

export function peekReveal(state: DockReveal, now: number, ms: number): DockReveal {
  if (ms === 0) return state
  const until = now + ms
  switch (state.kind) {
    case 'open':
    case 'resting':
      return state
    case 'leaving':
    case 'peek':
      return { kind: state.kind, until: Math.max(state.until, until) }
    case 'closing':
      return { kind: state.wide ? 'leaving' : 'peek', until }
    case 'hidden':
    case 'dwelling':
      return { kind: 'peek', until }
  }
}

export function clearReveal(state: DockReveal, now: number): DockReveal {
  const { inView, wide } = revealView(state)
  return inView ? { kind: 'closing', wide, until: now + DOCK_CLEAR_MS } : DOCK_HIDDEN
}

export function revealView(state: DockReveal): DockView {
  switch (state.kind) {
    case 'hidden':
    case 'dwelling':
      return { inView: false, shown: false, wide: false }
    case 'open':
    case 'leaving':
      return { inView: true, shown: true, wide: true }
    case 'resting':
    case 'peek':
      return { inView: true, shown: true, wide: false }
    case 'closing':
      return { inView: true, shown: false, wide: state.wide }
  }
}

export interface DockTimes {
  readonly slug: string
  readonly minimisedAt: number | undefined
  readonly attentionAt: number | undefined
}

export function newsPeek(entries: readonly DockTimes[], docked: ReadonlySet<string>, known: Map<string, DockTimes>, now: number): number {
  const isNews = (at: number | undefined, last: number | undefined): boolean => at !== undefined && at !== last && now - at <= DOCK_FRESH_MS
  let peek = 0
  for (const { slug, minimisedAt, attentionAt } of entries) {
    const last = known.get(slug)
    known.set(slug, { slug, minimisedAt, attentionAt })
    if (!docked.has(slug) && isNews(minimisedAt, last?.minimisedAt)) peek = Math.max(peek, DOCK_ITEM_PEEK_MS)
    if (isNews(attentionAt, last?.attentionAt)) peek = Math.max(peek, DOCK_ATTENTION_PEEK_MS)
  }
  return peek
}
