const MINIMISED_CHOICES = '["layer","locked","minimised"]'

export async function openMinimisePart({ inHost, openEvents, route, waitRows, check }) {
  const records = () => inHost("return loader.ctx.get('widgetRecords').windowData('sample')")
  const stream = await openEvents()
  await stream.next((frame) => frame.type === 'hello')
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
