/**
 * The answer of a slot `draw` or `edit` through `widget_call` (`listen_loop.shown`). The action itself can not wait for
 * the page: a mutation stores its state only when its handler ends, and the `seen` of the page is another mutation. So
 * `widget_call` holds its answer until the page reports the new rev with `seen`, and answers at once when no page can.
 * @module @berberine/mcp/shown
 */
import { hold } from './hold.ts'

/** The longest time that a slot `draw` or `edit` waits for the page to show its rev. */
export const SHOWN_WAIT_MS = 5_000

/** agent_fixes.shown: what the agent does when the user does not see the drawing, for each `why`. */
const HIDDEN_STEP = {
  'minimised': 'The user does not see it: the window of the widget is in the dock. If they asked to see it, call window_set with minimised false. If not, tell them that it is in the dock.',
  'no window': 'The user does not see it: this host has no desktop app, so the widget has no window. Tell them the content in the chat.',
  'not shown yet': 'The page did not report this drawing yet. Call widget_screenshot with this slug to see what the user sees.',
}

/** The answer of a drawing that the user does not see. */
const hidden = (result: Record<string, unknown>, why: keyof typeof HIDDEN_STEP): Record<string, unknown> => ({ ...result, shown: false, why, nextStep: HIDDEN_STEP[why] })

/** What the answer needs of the host. */
export interface ShownDeps {
  /** The state of a live widget. */
  state(slug: string): unknown
  /** True when the window of the slug is minimised. */
  minimised(slug: string): boolean
  /** True when an Electron main runs the windows. A CLI host has none. */
  hasWindows: boolean
  /** Calls `fn` on each change of the log. Gives the function that stops it. */
  listen(fn: (change: { slug: string, kind: string, action?: string }) => void): () => void
  /** The stop signal of the plugin scope. */
  stop: AbortSignal
  waitMs?: number
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** True for the state of a slot widget: it has slots. */
export const hasSlot = (data: unknown): boolean => isObject(data) && isObject(data.slots)

/** What the page reported for one slot (`seen`), from the state of a slot widget. Undefined for state of another shape. */
export function slotSeen(data: unknown, id: string): { rev: number, errors: string[] } | undefined {
  const slots = isObject(data) ? data.slots : undefined
  const view = isObject(slots) ? slots[id] : undefined
  const seen = isObject(view) ? view.seen : undefined
  if (!isObject(seen) || typeof seen.rev !== 'number') return undefined
  return { rev: seen.rev, errors: Array.isArray(seen.errors) ? seen.errors.filter((error): error is string => typeof error === 'string') : [] }
}

/**
 * The answer of a `draw` or `edit` of a slot widget: `shown` true with the errors that the page found, else `shown` false
 * with `why`, "minimised", "no window", or "not shown yet" after {@link SHOWN_WAIT_MS}, and `nextStep`. Any other answer
 * comes back as it is.
 */
export async function shownAnswer(deps: ShownDeps, slug: string, args: unknown, result: unknown, signal: AbortSignal): Promise<unknown> {
  const id = isObject(args) && typeof args.slot === 'string' ? args.slot : 'main'
  const rev = isObject(result) ? result.rev : undefined
  const readSeen = (): { rev: number, errors: string[] } | undefined => {
    try {
      return slotSeen(deps.state(slug), id)
    } catch (_error) {
      // Widget was removed or stopped after the mutation committed; treat as not shown.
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
  // A `seen` of an older rev ends a round too, so wait again until the rev matches, is superseded, or the time is up.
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
