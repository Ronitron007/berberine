import { setTimeout as delay } from 'node:timers/promises'

export const PANEL_DETAIL_EVENT = 'berberine-panel-detail'
export const DETAIL_RETRY_MS = 250
export const DETAIL_DEADLINE_MS = 10_000

export interface DetailPage {
  executeJavaScript(code: string): Promise<unknown>
}

export function detailScript(slug: string): string {
  const name = JSON.stringify(PANEL_DETAIL_EVENT)
  const text = JSON.stringify(slug)
  return `(() => {
    window.dispatchEvent(new CustomEvent(${name}, { detail: ${text} }))
    return document.querySelector('[data-brne=widget-row][data-open=true]')?.getAttribute('data-slug') === ${text}
  })()`
}

export async function showPanelDetail(
  page: () => DetailPage | undefined,
  slug: string,
  current: () => boolean,
  wait: (ms: number) => Promise<unknown> = delay,
  now: () => number = Date.now,
): Promise<boolean> {
  const script = detailScript(slug)
  const end = now() + DETAIL_DEADLINE_MS
  while (current() && now() < end) {
    const contents = page()
    if (contents === undefined) return false
    const shown: unknown = await contents.executeJavaScript(script).catch(() => false) // ignore-error: the next try reaches the new page
    if (shown === true) return true
    await wait(DETAIL_RETRY_MS)
  }
  return false
}
