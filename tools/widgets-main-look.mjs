/**
 * The host part of `tools/widgets-main.mjs` for the look of a widget (spec `dock`, parts `dock.look.record`,
 * `dock.look.panel`, and `dock.errors`). The query `widgets` gives the look of each row, also of a row with no window,
 * and the query `widget` gives the same look. `setLook` stores a colour and an icon of sample as operator choices, and
 * the answer, the row, and the records give them. `resetLook` deletes both choices. `setLook` and `resetLook` refuse
 * main and a slug that the host does not know with `unknown-widget`, and a bad colour, a bad icon, and no field with
 * `bad-look`; a refused change writes nothing. At the end, sample has no choice of the look.
 * This module is not a check by itself: `tools/widgets-main.mjs` calls it with the helpers of its host.
 * @module tools/widgets-main-look
 */

/**
 * The helpers of the host of `tools/widgets-main.mjs` that this part uses.
 * @typedef {object} HostHelpers
 * @property {(body: string, arg?: unknown) => Promise<any>} inHost - runs `body` in the host, over the inspector.
 * @property {(slug: string, action: string, args?: object) => Promise<{ status: number, body: any }>} route - calls an
 *   action of a widget, as the page of main does.
 * @property {(name: string, ok: boolean, detail?: string) => void} check - records one check.
 */

/** @param {HostHelpers} host */
export async function lookPart({ inHost, route, check }) {
  const records = () => inHost("return loader.ctx.get('widgetRecords').windowData('sample')")
  const rows = async () => new Map((await route('main', 'widgets')).body?.result?.widgets?.map((row) => [row.slug, row]) ?? [])
  const listed = await rows()
  const detail = (await route('main', 'widget', { slug: 'sample' })).body?.result
  const hasLook = (look) => typeof look?.color === 'string' && /^#[0-9a-f]{6}$/u.test(look.color) && typeof look.foreground === 'string' && typeof look.icon === 'object'
  check('the query widgets gives the look of each row, and the query widget gives the same look of sample',
    listed.size > 0 && [...listed.values()].every((row) => hasLook(row.look)) && JSON.stringify(detail?.look) === JSON.stringify(listed.get('sample')?.look)
      && JSON.stringify(listed.get('sample')?.look) === JSON.stringify(listed.get('sample')?.windowData?.look),
    JSON.stringify({ rows: [...listed.values()].map((row) => [row.slug, row.look]), detail: detail?.look }))

  const color = await route('main', 'setLook', { slug: 'sample', color: '#F5E663' })
  const icon = await route('main', 'setLook', { slug: 'sample', icon: { glyph: 'S' } })
  const chosenRow = (await rows()).get('sample')
  const chosenData = await records()
  const want = { icon: { glyph: 'S' }, color: '#f5e663', foreground: '#0a0a0b' }
  check('setLook of main stores the colour and the icon of sample as operator choices: the answer, the row, and the records give them',
    color.body?.result?.ok === true && icon.body?.result?.ok === true && JSON.stringify(icon.body.result.look) === JSON.stringify(want)
      && JSON.stringify(chosenRow?.look) === JSON.stringify(want) && JSON.stringify(chosenData?.look) === JSON.stringify(want)
      && chosenData.chosen.includes('icon') && chosenData.chosen.includes('color'),
    JSON.stringify({ color: color.body, icon: icon.body, row: chosenRow?.look, records: chosenData }))

  const refusals = {
    main: await route('main', 'setLook', { slug: 'main', color: '#ffffff' }),
    resetMain: await route('main', 'resetLook', { slug: 'main' }),
    unknown: await route('main', 'setLook', { slug: 'no-such-widget', color: '#ffffff' }),
    badColor: await route('main', 'setLook', { slug: 'sample', color: 'red' }),
    badIcon: await route('main', 'setLook', { slug: 'sample', icon: { lucide: 'Not An Icon' } }),
    nothing: await route('main', 'setLook', { slug: 'sample' }),
  }
  const code = (name) => refusals[name].body?.result?.ok === false ? refusals[name].body.result.code : `none: ${JSON.stringify(refusals[name].body)}`
  const afterRefused = await records()
  check('setLook and resetLook refuse main and an unknown slug with unknown-widget, and a bad colour, a bad icon, and no field with bad-look; nothing changes',
    code('main') === 'unknown-widget' && code('resetMain') === 'unknown-widget' && code('unknown') === 'unknown-widget'
      && code('badColor') === 'bad-look' && code('badIcon') === 'bad-look' && code('nothing') === 'bad-look' && JSON.stringify(afterRefused?.look) === JSON.stringify(want),
    JSON.stringify({ codes: Object.keys(refusals).map((name) => [name, code(name)]), look: afterRefused?.look }))

  const reset = await route('main', 'resetLook', { slug: 'sample' })
  const resetData = await records()
  check('resetLook deletes both choices of sample, so its default look comes back',
    reset.body?.result?.ok === true && JSON.stringify(reset.body.result.look) === JSON.stringify(listed.get('sample')?.look)
      && JSON.stringify(resetData?.look) === JSON.stringify(listed.get('sample')?.look) && !resetData.chosen.includes('icon') && !resetData.chosen.includes('color'),
    JSON.stringify({ reset: reset.body, records: resetData }))
}
