/**
 * berberine turn off: Electron main turns a widget off for Close of a dock item (`dock.window.menu` in
 * `docs/specs/dock.md`). It calls the action `turnOff` of the main widget, as Turn off of the panel does, so the widget
 * keeps its state and its window data, and Turn on of the panel brings it back.
 * @module berberine-turn-off
 */
import type { WidgetHostTarget } from './berberine-window-choice.ts'

/** The time limit of the call. The Host ends the action after 60 s, so its answer comes first. */
const TURN_OFF_TIMEOUT_MS = 65_000

/**
 * Turn the widget of `slug` off. A failure writes one warning and changes nothing here: the item leaves the dock only
 * when the Host says that the widget is gone.
 * @param target - the ready Host, or undefined while the Host is down.
 */
export async function turnOffWidget(target: WidgetHostTarget | undefined, slug: string): Promise<void> {
  try {
    if (target === undefined) throw new Error('the Host is not ready')
    const response = await fetch(new URL('/api/widgets/main/call', target.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: target.cookie },
      body: JSON.stringify({ action: 'turnOff', args: { slug } }),
      signal: AbortSignal.timeout(TURN_OFF_TIMEOUT_MS),
    })
    const text = await response.text()
    // The call can succeed while the action refuses: then `result.ok` is false.
    const answer = JSON.parse(text) as { ok?: unknown; result?: { ok?: unknown } } | null
    if (answer?.ok !== true || answer.result?.ok !== true) throw new Error(`the Host answered ${String(response.status)} ${text.slice(0, 500)}`)
  } catch (error) {
    console.warn(`berberine-turn-off: Close in the dock did not turn ${slug} off`, error)
  }
}
