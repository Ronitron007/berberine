import type { WidgetHostTarget } from './berberine-window-choice.ts'

const TURN_OFF_TIMEOUT_MS = 65_000

export async function turnOffWidget(target: WidgetHostTarget | undefined, slug: string, place: 'dock' | 'header'): Promise<boolean> {
  try {
    if (target === undefined) throw new Error('the Host is not ready')
    const response = await fetch(new URL('/api/widgets/main/call', target.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: target.cookie },
      body: JSON.stringify({ action: 'turnOff', args: { slug } }),
      signal: AbortSignal.timeout(TURN_OFF_TIMEOUT_MS),
    })
    const text = await response.text()
    const answer = JSON.parse(text) as { ok?: unknown; result?: { ok?: unknown } } | null
    if (answer?.ok !== true || answer.result?.ok !== true) throw new Error(`the Host answered ${String(response.status)} ${text.slice(0, 500)}`)
    return true
  } catch (error) {
    console.warn(`berberine-turn-off: Close in the ${place} did not turn ${slug} off`, error)
    return false
  }
}
