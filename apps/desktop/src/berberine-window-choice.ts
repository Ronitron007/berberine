/**
 * berberine window choice: an operator choice of a widget window that waits for the Host, and its send to the Host route
 * `POST /api/widget-windows/<slug>` with the Host cookie (`window_manager.route` in `docs/specs/window-manager.md`).
 * `berberine-windows.ts` keeps the choices of each slug and sends them one at a time.
 * @module berberine-window-choice
 */
import {
  choiceBody, settleChoice, withPending, type HostWindowData, type PendingChoice, type WidgetWindowData,
} from './berberine-window-place.ts'

/** The ready Host that serves the events. */
export interface WidgetHostTarget {
  readonly url: string
  readonly cookie: string
}

/**
 * An operator choice that waits for the Host, with Reset Position of the header (`window_manager.header`). `reset` goes
 * to the route alone, because the route refuses it with a position. It deletes the stored place of the window and of
 * the chip, as the Reset position of the panel does (`window_manager.route`).
 */
export interface WindowChoice extends PendingChoice {
  readonly reset?: true
}

/** The time limit of one send of an operator choice. */
const CHOICE_TIMEOUT_MS = 10_000

/**
 * One send of the choices of `slug` to `POST /api/widget-windows/<slug>`.
 * @param current - true while `target` is the current Host. A failed send to an older Host writes no warning.
 * @returns `stored` when the Host stored them, `refused` when the Host refused them for their values, and `later`
 *   when the send did not reach the Host or the Host could not take it now.
 */
export async function sendWindowChoice(
  target: WidgetHostTarget, slug: string, choice: WindowChoice, current: () => boolean,
): Promise<'stored' | 'refused' | 'later'> {
  try {
    const response = await fetch(new URL(`/api/widget-windows/${slug}`, target.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: target.cookie },
      body: JSON.stringify(choice.reset === true ? { reset: true } : choiceBody(choice)),
      signal: AbortSignal.timeout(CHOICE_TIMEOUT_MS),
    })
    type Answer = { ok?: unknown; error?: { code?: unknown; message?: unknown } } | undefined
    // A body that is not JSON has no `ok`, so the choice waits.
    const answer = await response.json().catch(() => undefined) as Answer // ignore-error: no JSON is no ok
    if (response.ok && answer?.ok === true) return 'stored'
    const code = answer?.error?.code
    if (code === 'not-resizable' || code === 'bad-request') {
      console.warn(`berberine-windows: the Host refused a window choice of ${slug}: ${code}: ${JSON.stringify(answer?.error?.message)}`)
      return 'refused'
    }
    console.warn(`berberine-windows: POST /api/widget-windows/${slug} answered ${String(response.status)} ${JSON.stringify(code)}; the choice waits`)
    return 'later'
  } catch (error) {
    if (current()) console.warn(`berberine-windows: POST /api/widget-windows/${slug} failed; the choice waits`, error)
    return 'later'
  }
}

/**
 * The window data that a window shows: the data of the Host, with each choice that waits over it. A Reset Position that
 * waits hides the stored place of the Host, unless a later drag gave a new place.
 * @param host - the window data of the last frame.
 * @param pending - the choices that the Host does not have yet.
 */
export function shownData(host: WidgetWindowData, pending: WindowChoice | undefined): WidgetWindowData {
  const shown = withPending(host, pending)
  if (pending?.reset !== true) return shown
  return { ...shown, position: pending.position, chipPosition: pending.chipPosition }
}

/**
 * The choices that still wait after one send ended, with Reset Position (`window_manager.header`). A sent reset goes,
 * and a reset that came during a send of other choices stays.
 * @param pending - the choices that wait now.
 * @param sent - the choices of the send.
 */
export function settleWindowChoice(pending: WindowChoice | undefined, sent: WindowChoice): WindowChoice | undefined {
  if (pending === undefined) return undefined
  if (sent.reset === true) {
    const { reset: _reset, ...rest } = pending
    return Object.keys(rest).length === 0 ? undefined : rest
  }
  const rest = settleChoice(pending, sent)
  return pending.reset === true ? { ...rest, reset: true } : rest
}

/**
 * One send of the choices of a slug, until its answer comes. `berberine-windows.ts` gives it each frame of the slug and
 * the close of the slug while it waits.
 */
export class ChoiceSend {
  /**
   * True after a frame with each sent value. Only then does a stored answer make the window match the last frame
   * (MirrorConverges). Else the frame of the write is still on its way, and a match would show the old data for a moment.
   */
  private seen = false
  /** True after a close of the slug: the answer settles no choice that came after the close (RemoveForgets). */
  private dropped = false

  constructor(readonly choice: WindowChoice) {}

  /** Take one frame of the slug of the send. */
  frame(frame: HostWindowData): void {
    if (frameHasChoice(frame, this.choice)) this.seen = true
  }

  /** The close of the slug: the answer of the send settles nothing. */
  drop(): void {
    this.dropped = true
  }

  /**
   * The choices that still wait after the answer `stored` or `refused`, and true when the window takes the data of the
   * last frame again.
   * @param pending - the choices that wait now.
   * @param outcome - the answer of the Host.
   */
  settle(pending: WindowChoice | undefined, outcome: 'stored' | 'refused'): { readonly rest: WindowChoice | undefined; readonly rematch: boolean } {
    if (this.dropped) return { rest: pending, rematch: false }
    return { rest: settleWindowChoice(pending, this.choice), rematch: outcome === 'refused' || this.seen }
  }
}

/**
 * True when the window data of a frame has each value of a send: the frame of the write of the send came, or a frame
 * with the same values. Without such a frame, the frame of the write is still on its way.
 * @param frame - the window data of one frame of the Host.
 * @param sent - the choices of the send.
 */
function frameHasChoice(frame: HostWindowData, sent: WindowChoice): boolean {
  if (sent.reset === true) return frame.position === undefined && frame.chipPosition === undefined
  const values: PendingChoice = {
    shown: frame.shown,
    layer: frame.layer,
    size: { width: frame.width, height: frame.height },
    minimised: frame.minimised,
    ...(frame.position === undefined ? {} : { position: frame.position }),
    ...(frame.chipPosition === undefined ? {} : { chipPosition: frame.chipPosition }),
  }
  return settleChoice(sent, values) === undefined
}
