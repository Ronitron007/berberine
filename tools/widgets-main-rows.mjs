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
