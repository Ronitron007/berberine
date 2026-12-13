/**
 * The host part of `tools/widgets-main.mjs` for the list of the Widgets tab (spec `main_widget`, part
 * `main_widget.widgets.list`, unit main.rows). The row of sample in the query `widgets` gives the live chip value, the
 * count of sample, as text. A `show` with `front` shows the window and then asks Electron main to bring it to the front:
 * a CLI host has no Electron main, so the answer has `front` false. With an IPC parent that never answers, `show` with
 * `front` sends the message `berberine-window-front` with the slug to the parent, and still shows the window with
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
 * The chip value of the row of sample, and a `show` with `front` in a CLI host. Sample shows at the start and at the end.
 * @param {HostHelpers} host
 */
export async function chipFrontPart({ route, check }) {
  const count = (await route('main', 'widget', { slug: 'sample' })).body?.result?.state?.data?.count
  const row = (await route('main', 'widgets')).body?.result?.widgets?.find((item) => item.slug === 'sample')
  const front = await route('main', 'show', { slug: 'sample', front: true })
  check('the row of sample gives its count as the chip value, and show with front gives front false in a CLI host',
    typeof count === 'number' && row?.chip === String(count) && front.body?.result?.ok === true && front.body.result.window === 'shown' && front.body.result.front === false,
    JSON.stringify({ count, chip: row?.chip, front: front.body }))
}

/**
 * A `show` with `front` in a host whose IPC parent never answers.
 * @param {HostHelpers & { child: import('node:child_process').ChildProcess }} host
 */
export async function frontAskPart({ child, route, check }) {
  const asked = []
  const listen = (message) => { if (message?.type === 'berberine-window-front') asked.push(message) }
  child.on('message', listen)
  const started = Date.now()
  const front = await route('main', 'show', { slug: 'sample', front: true })
  const ms = Date.now() - started
  child.off('message', listen)
  check('with a parent that never answers, show with front sends berberine-window-front for sample and shows it with front false',
    asked.length === 1 && asked[0].slug === 'sample' && Number.isSafeInteger(asked[0].callId) && front.body?.result?.ok === true
      && front.body.result.window === 'shown' && front.body.result.front === false && ms < 5_000,
    JSON.stringify({ asked, ms, body: front.body }))
}
