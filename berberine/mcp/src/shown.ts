import { hold } from './hold.ts'

export const SHOWN_WAIT_MS = 5_000

const HIDDEN_STEP = {
  'minimised': 'The user does not see it: the window of the widget is in the dock. If they asked to see it, call window_set with minimised false. If not, tell them that it is in the dock.',
  'no window': 'The user does not see it: this host has no desktop app, so the widget has no window. Tell them the content in the chat.',
  'not shown yet': 'The page did not report this drawing yet. Call widget_screenshot with this slug to see what the user sees.',
}

const hidden = (result: Record<string, unknown>, why: keyof typeof HIDDEN_STEP): Record<string, unknown> => ({ ...result, shown: false, why, nextStep: HIDDEN_STEP[why] })

export interface ShownDeps {
  state(slug: string): unknown
  minimised(slug: string): boolean
  hasWindows: boolean
  listen(fn: (change: { slug: string, kind: string, action?: string }) => void): () => void
  stop: AbortSignal
  waitMs?: number
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export const hasSlot = (data: unknown): boolean => isObject(data) && isObject(data.slots)

export function slotSeen(data: unknown, id: string): { rev: number, errors: string[] } | undefined {
  const slots = isObject(data) ? data.slots : undefined
  const view = isObject(slots) ? slots[id] : undefined
  const seen = isObject(view) ? view.seen : undefined
  if (!isObject(seen) || typeof seen.rev !== 'number') return undefined
  return { rev: seen.rev, errors: Array.isArray(seen.errors) ? seen.errors.filter((error): error is string => typeof error === 'string') : [] }
}

export async function shownAnswer(deps: ShownDeps, slug: string, args: unknown, result: unknown, signal: AbortSignal): Promise<unknown> {
  const id = isObject(args) && typeof args.slot === 'string' ? args.slot : 'main'
  const rev = isObject(result) ? result.rev : undefined
  const readSeen = (): { rev: number, errors: string[] } | undefined => {
    try {
      return slotSeen(deps.state(slug), id)
    } catch (_error) {
      return undefined
    }
  }
  if (!isObject(result) || typeof rev !== 'number' || readSeen() === undefined) return result
  if (!deps.hasWindows) return hidden(result, 'no window')
  if (deps.minimised(slug)) return hidden(result, 'minimised')
  const check = (): { done: true, errors?: string[] } | { done: false } => {
    const seen = readSeen()
    if (seen === undefined || seen.rev > rev) return { done: true }
    if (seen.rev === rev) return { done: true, errors: seen.errors }
    return { done: false }
  }
  const deadline = Date.now() + (deps.waitMs ?? SHOWN_WAIT_MS)
  let status = check()
  while (!status.done && Date.now() < deadline) {
    const event = await hold({
      request: signal,
      stop: deps.stop,
      timeoutMs: Math.max(1, deadline - Date.now()),
      watch: (end) => deps.listen((change) => {
        if (change.slug !== slug) return
        if ((change.kind === 'state' && change.action === 'seen') || change.kind === 'removed') end()
      }),
    })
    status = check()
    if (event !== 'end') break
  }
  if (!status.done || status.errors === undefined) return hidden(result, 'not shown yet')
  return { ...result, shown: true, errors: status.errors }
}
