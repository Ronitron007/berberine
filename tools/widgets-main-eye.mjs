/**
 * The host part of `tools/widgets-main.mjs` for the eye of a row (spec `dock`, part `dock.eye.rules`, and spec
 * `window_manager`, part `window_manager.one_state`). Open and Minimise of main write `minimised` as an operator choice
 * that `chosen` names. The answer, the first `window` frame after the call, the row of the query `widgets`, and the
 * window data of the records service give it.
 * This module is not a check by itself: `tools/widgets-main.mjs` calls it with the helpers of its host.
 * @module tools/widgets-main-eye
 */

/**
 * The helpers of the host of `tools/widgets-main.mjs` that this part uses.
 * @typedef {object} HostHelpers
 * @property {(body: string, arg?: unknown) => Promise<any>} inHost - runs `body` in the host, over the inspector.
 * @property {() => Promise<{ frames: any[], next: (test: (frame: any, index: number) => boolean, ms?: number) => Promise<any>, close: () => Promise<void> }>} openEvents
 *   - opens GET /api/widgets/events.
 * @property {(slug: string, action: string, args?: object) => Promise<{ status: number, body: any }>} route - calls an
 *   action of a widget, as the page of main does.
 * @property {(slug: string, change: object) => Promise<{ status: number, body: any }>} windowRoute - POST
 *   /api/widget-windows/<slug> with the host cookie, as Electron main does.
 * @property {(test: (rows: Map<string, any>) => boolean) => Promise<Map<string, any>>} waitRows - polls the query
 *   `widgets` of main.
 * @property {(name: string, ok: boolean, detail?: string) => void} check - records one check.
 */

/** The `chosen` entries of sample in this part: windowDataPart leaves the layer and the lock. */
const MINIMISED_CHOICES = '["layer","locked","minimised"]'

/**
 * Sample is minimised with the choices layer, locked, and minimised when this part starts. At the end, it is minimised
 * again, for the check of the next host start.
 * @param {HostHelpers} host
 */
export async function openMinimisePart({ inHost, openEvents, route, waitRows, check }) {
  const records = () => inHost("return loader.ctx.get('widgetRecords').windowData('sample')")
  const stream = await openEvents()
  await stream.next((frame) => frame.type === 'hello')
  // Only a frame after the call can be its frame.
  async function step(action, minimised) {
    const before = stream.frames.length
    const answer = await route('main', action, { slug: 'sample' })
    const frame = await stream.next((item, index) => index >= before && item.type === 'window' && item.slug === 'sample')
    const row = (await waitRows((rows) => rows.get('sample')?.windowData?.minimised === minimised)).get('sample')
    const data = await records()
    const given = [answer.body?.result?.windowData, frame?.window, row?.windowData, data]
    return { ok: answer.body?.result?.ok === true && given.every((window) => window?.minimised === minimised && JSON.stringify(window.chosen) === MINIMISED_CHOICES), answer: answer.body, given }
  }
  const opened = await step('open', false)
  check('Open of main opens minimised sample, as an operator choice: the answer, the window frame, the row, and the records give it', opened.ok, JSON.stringify(opened))
  const down = await step('minimise', true)
  check('Minimise of main minimises sample, as an operator choice: the answer, the window frame, the row, and the records give it',
    down.ok && Number.isSafeInteger(down.given[3]?.minimisedAt), JSON.stringify(down))
  const old = [await route('main', 'show', { slug: 'sample' }), await route('main', 'hide', { slug: 'sample' })]
  check('main has no actions show and hide', old.every((answer) => answer.body?.error?.code === 'unknown-action'), JSON.stringify(old.map((answer) => answer.body)))
  await stream.close()
}
