/**
 * Settings… of a dock item (`dock.window.menu` in `docs/specs/dock.md`): Electron main sends the DOM event of the detail
 * to the page of the panel until the page shows the detail of the slug. The core of the page mounts the Widgets tab only
 * at the first show of the panel, and the tab mounts its list only after the first query `widgets` answers. Thus the
 * first event can come before any listener, and one event alone would be lost (finding event_before_mount of the review
 * of #377). The connect tab of the first start uses the same loop (`berberine-menu-bar.ts`).
 * @module berberine-panel-detail
 */
import { setTimeout as delay } from 'node:timers/promises'

/** The DOM event of the detail. Its `detail` is the slug. Same name as `DETAIL_EVENT` of `widget-board.tsx` of the shell. */
export const PANEL_DETAIL_EVENT = 'berberine-panel-detail'
/** The loop sends the event again at this interval until the page shows the detail. */
export const DETAIL_RETRY_MS = 250
/** The loop stops after this time. The slug can be gone, for example after a Remove. */
export const DETAIL_DEADLINE_MS = 10_000

/** The webContents of the panel, as far as the loop uses it. */
export interface DetailPage {
  executeJavaScript(code: string): Promise<unknown>
}

/**
 * The script for the page: dispatch the event, and tell if the open detail is the detail of the slug. The slug goes
 * into the script only as a JSON string.
 */
export function detailScript(slug: string): string {
  const name = JSON.stringify(PANEL_DETAIL_EVENT)
  const text = JSON.stringify(slug)
  return `(() => {
    window.dispatchEvent(new CustomEvent(${name}, { detail: ${text} }))
    return document.querySelector('[data-brne=widget-row][data-open=true]')?.getAttribute('data-slug') === ${text}
  })()`
}

/**
 * Send the event until the page shows the detail of `slug`. The first send happens before the first wait, so a caller
 * that shows the panel after this call shows it after the first event.
 * @param page - the webContents of the panel, or undefined when the panel has none: the loop then stops.
 * @param current - false once a newer request, or the end of the menu bar, stops this loop.
 * @returns true when the page showed the detail.
 */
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
    // A page that loads again (after a crash of its renderer) rejects the call; the next try reaches the new page.
    const shown: unknown = await contents.executeJavaScript(script).catch(() => false) // ignore-error: the next try reaches the new page
    if (shown === true) return true
    await wait(DETAIL_RETRY_MS)
  }
  return false
}
