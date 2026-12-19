/**
 * The host part of `tools/widgets-main.mjs` for the list of the Widgets tab (spec `main_widget`, part
 * `main_widget.widgets.list`, unit main.rows). The row of sample in the query `widgets` gives the live chip value, the
 * count of sample, as text. An `open` with `front` opens the window and then asks Electron main to bring it to the front:
 * a CLI host has no Electron main, so the answer has `front` false. With an IPC parent that never answers, `open` with
 * `front` sends the message `berberine-window-front` with the slug to the parent, and still opens the window with
 * `front` false, well before the limit of the action.
 * This module is not a check by itself: `tools/widgets-main.mjs` calls it with the helpers of its host.
 * @module tools/widgets-main-rows
 */

/**
 * The helpers of the host of `tools/widgets-main.mjs` that this part uses.
 * @typedef {object} HostHelpers
 * @property {(slug: string, action: string, args?: object) => Promise<{ status: number, body: any }>} route - calls an
 *   action of a widget, as the page of main does.
 * @property {(name: string, ok: boolean, detail?: string) => void} check - records one check.
 */

/**
 * The chip value of the row of sample, and an `open` with `front` in a CLI host. Sample is on screen at the start and at
 * the end. A `front` of a window on screen stores no choice, so `chosen` stays without `minimised`.
 * @param {HostHelpers & { inHost: (body: string, arg?: unknown) => Promise<any> }} host
 */
export async function chipFrontPart({ inHost, route, check }) {
  await inHost("return loader.ctx.get('widgetRecords').setWindow('sample', { minimised: false }, { by: 'agent' })")
  const count = (await route('main', 'widget', { slug: 'sample' })).body?.result?.state?.data?.count
  const row = (await route('main', 'widgets')).body?.result?.widgets?.find((item) => item.slug === 'sample')
  const front = await route('main', 'open', { slug: 'sample', front: true })
  check('the row of sample gives its count as the chip value, and open with front gives front false in a CLI host',
    typeof count === 'number' && row?.chip === String(count) && front.body?.result?.ok === true && front.body.result.windowData?.minimised === false && front.body.result.front === false,
    JSON.stringify({ count, chip: row?.chip, front: front.body }))
  const { chosen } = await inHost("return loader.ctx.get('widgetRecords').windowData('sample')")
  const none = await route('main', 'open', { slug: 'no-such-widget', front: true })
  check('open with front of a window on screen stores no choice, and it refuses a slug with no window with no-window',
    Array.isArray(chosen) && !chosen.includes('minimised') && none.body?.result?.code === 'no-window', JSON.stringify({ chosen, none: none.body }))
}

/**
 * An `open` with `front` in a host whose IPC parent never answers.
 * @param {HostHelpers & { child: import('node:child_process').ChildProcess }} host
 */
export async function frontAskPart({ child, route, check }) {
  const asked = []
  const listen = (message) => { if (message?.type === 'berberine-window-front') asked.push(message) }
  child.on('message', listen)
  const started = Date.now()
  const front = await route('main', 'open', { slug: 'sample', front: true })
  const ms = Date.now() - started
  child.off('message', listen)
  check('with a parent that never answers, open with front sends berberine-window-front for sample and opens it with front false',
    asked.length === 1 && asked[0].slug === 'sample' && Number.isSafeInteger(asked[0].callId) && front.body?.result?.ok === true
      && front.body.result.windowData?.minimised === false && front.body.result.front === false && ms < 5_000,
    JSON.stringify({ asked, ms, body: front.body }))
}
