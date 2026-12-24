import {
  choiceBody, settleChoice, withPending, type HostWindowData, type PendingChoice, type WidgetWindowData,
} from './berberine-window-place.ts'

export interface WidgetHostTarget {
  readonly url: string
  readonly cookie: string
}

export interface WindowChoice extends PendingChoice {
  readonly reset?: true
}

const CHOICE_TIMEOUT_MS = 10_000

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

export function shownData(host: WidgetWindowData, pending: WindowChoice | undefined): WidgetWindowData {
  const shown = withPending(host, pending)
  if (pending?.reset !== true) return shown
  return { ...shown, position: pending.position }
}

export function settleWindowChoice(pending: WindowChoice | undefined, sent: WindowChoice): WindowChoice | undefined {
  if (pending === undefined) return undefined
  if (sent.reset === true) {
    const { reset: _reset, ...rest } = pending
    return Object.keys(rest).length === 0 ? undefined : rest
  }
  const rest = settleChoice(pending, sent)
  return pending.reset === true ? { ...rest, reset: true } : rest
}

export class ChoiceSend {
  private seen = false
  private dropped = false

  constructor(readonly choice: WindowChoice) {}

  frame(frame: HostWindowData): void {
    if (frameHasChoice(frame, this.choice)) this.seen = true
  }

  drop(): void {
    this.dropped = true
  }

  settle(pending: WindowChoice | undefined, outcome: 'stored' | 'refused'): { readonly rest: WindowChoice | undefined; readonly rematch: boolean } {
    if (this.dropped) return { rest: pending, rematch: false }
    return { rest: settleWindowChoice(pending, this.choice), rematch: outcome === 'refused' || this.seen }
  }
}

function frameHasChoice(frame: HostWindowData, sent: WindowChoice): boolean {
  if (sent.reset === true) return frame.position === undefined
  const values: PendingChoice = {
    layer: frame.layer,
    locked: frame.locked,
    size: { width: frame.width, height: frame.height },
    minimised: frame.minimised,
    ...(frame.position === undefined ? {} : { position: frame.position }),
  }
  return settleChoice(sent, values) === undefined
}
