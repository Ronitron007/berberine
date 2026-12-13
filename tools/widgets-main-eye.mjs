/**
 * The host part of `tools/widgets-main.mjs` for the eye of a tile (spec `dock`, part `dock.eye.rules`). A Show of main
 * opens a minimised window: it writes `minimised` false in the same write as `shown`, as an operator choice that
 * `chosen` names. The answer, the first `window` frame after the Show, the row of the query `widgets`, and the window
 * data of the records service give it. A Show of a window that is not minimised writes no `minimised` choice. The Show
 * of Show all (`keepMinimised`) keeps the minimised form: after a Minimise, a Hide, and that Show, the window is a dock item.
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
 * Sample is hidden with the choices layer and locked when this part starts. At the end, it is hidden again, for the
 * check of the next host start.
 * @param {HostHelpers} host
 */
export async function showMinimisedPart({ inHost, openEvents, route, windowRoute, waitRows, check }) {
  const records = () => inHost("return loader.ctx.get('widgetRecords').windowData('sample')")
  const stream = await openEvents()
  await stream.next((frame) => frame.type === 'hello')
  const shown = await route('main', 'show', { slug: 'sample' })
  const shownData = await records()
  check('a Show of main of sample that is not minimised writes no minimised choice',
    shown.body?.result?.ok === true && shownData?.shown === true && shownData.minimised === false && JSON.stringify(shownData.chosen) === '["layer","locked"]',
    JSON.stringify({ answer: shown.body, records: shownData }))

  const minimised = await windowRoute('sample', { minimised: true })
  const minimisedFrame = await stream.next((frame) => frame.type === 'window' && frame.slug === 'sample' && frame.window?.minimised === true)
  check('the route minimises sample with its choice',
    minimised.status === 200 && minimised.body?.window?.minimised === true && JSON.stringify(minimised.body.window.chosen) === MINIMISED_CHOICES && minimisedFrame !== undefined,
    JSON.stringify({ minimised: minimised.body, frame: minimisedFrame }))

  // Only a frame after the Show can be its frame. The first one must already be open: a second write would give a frame
  // with minimised true first.
  const before = stream.frames.length
  const opened = await route('main', 'show', { slug: 'sample' })
  const openFrame = await stream.next((frame, index) => index >= before && frame.type === 'window' && frame.slug === 'sample' && frame.window?.minimised === false)
  const firstFrame = stream.frames.slice(before).find((frame) => frame.type === 'window' && frame.slug === 'sample')
  const openRow = (await waitRows((rows) => rows.get('sample')?.windowData?.minimised === false)).get('sample')
  const openData = await records()
  const open = (window) => window?.shown === true && window.minimised === false && JSON.stringify(window.chosen) === MINIMISED_CHOICES
  check('a Show of main of minimised sample sets minimised false with its choice in the same write: the answer, the window frame, the row, and the records give it',
    opened.body?.result?.ok === true && opened.body.result.window === 'shown' && openFrame?.shown === true && open(openFrame.window) && firstFrame === openFrame
      && openRow?.window === 'shown' && open(openRow.windowData) && open(openData),
    JSON.stringify({ answer: opened.body, frame: openFrame, first: firstFrame, row: openRow?.windowData, records: openData }))

  // Show all after Hide all: the shell calls show with keepMinimised, and the window comes back as its dock item.
  await windowRoute('sample', { minimised: true })
  const hiddenChip = await route('main', 'hide', { slug: 'sample' })
  const shownAll = await route('main', 'show', { slug: 'sample', keepMinimised: true })
  const chipData = await records()
  check('a Hide and the Show of Show all keep minimised sample as its dock item, with its choice',
    hiddenChip.body?.result?.ok === true && shownAll.body?.result?.ok === true && chipData?.shown === true && chipData.minimised === true
      && JSON.stringify(chipData.chosen) === MINIMISED_CHOICES,
    JSON.stringify({ hidden: hiddenChip.body, shown: shownAll.body, records: chipData }))

  await route('main', 'show', { slug: 'sample' })
  const hidden = await route('main', 'hide', { slug: 'sample' })
  const hiddenRow = (await waitRows((rows) => rows.get('sample')?.window === 'hidden')).get('sample')
  await stream.close()
  check('a Hide of main hides sample again and keeps minimised false',
    hidden.body?.result?.ok === true && hiddenRow?.windowData?.shown === false && hiddenRow.windowData.minimised === false,
    JSON.stringify({ hidden: hidden.body, row: hiddenRow?.windowData }))
}
