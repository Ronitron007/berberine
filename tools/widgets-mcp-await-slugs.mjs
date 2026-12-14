/**
 * The slug cases of widget_await (`turn_delivery.tool.slugs`) for tools/widgets-mcp.mjs. That check imports this file
 * and passes its helpers in, so this file runs nothing by itself.
 */

/**
 * turn_delivery.acceptance: the slug main, and a slug with no live widget, alone and in a list with a live slug.
 * @param {object} t the helpers of awaitPart: tool, timed, cursor, listening, inspector, pause, check, and live, a live slug
 */
export async function awaitSlugCases({ tool, timed, cursor, listening, inspector, pause, check, live }) {
  // The slug main.
  const mainSlug = await tool('widget_await', { since: await cursor(), slugs: ['main'], timeoutMs: 200 })
  const mainCursor = await cursor()
  const heldMain = tool('widget_await', { since: mainCursor, timeoutMs: 800 })
  await pause(200)
  await inspector.run(`await mc.w.update('main', (s) => s, { by: 'await-check' })`)
  const mainHeld = await heldMain
  const raw = await inspector.run(`return mc.w.changes(${JSON.stringify(mainCursor)}).changes.map((change) => change.slug + ':' + change.kind)`)
  const mainLater = await tool('widget_await', { since: mainCursor, timeoutMs: 200 })
  check('the slug main gives unknown-widget, a change of main does not end a wait, and no record of main is in a result',
    mainSlug.isError && mainSlug.body?.error?.code === 'unknown-widget' && Array.isArray(raw) && raw.includes('main:state') && mainHeld.body?.status === 'timeout' && mainLater.body?.status === 'timeout',
    JSON.stringify({ mainSlug: mainSlug.body, raw, mainHeld: mainHeld.body, mainLater: mainLater.body }))

  // turn_delivery.tool.slugs: a slug with no live widget, alone and in a list with a live slug.
  const typo = 'await-typo'
  const typoIdle = await listening()
  const alone = await timed('widget_await', { since: await cursor(), slugs: [typo], timeoutMs: 5000 })
  const listed = await timed('widget_await', { since: await cursor(), slugs: [live, typo, 'await-typo-2'], timeoutMs: 5000 })
  const oldTypo = await timed('widget_await', { since: 'deadbeef:1', slugs: [typo], timeoutMs: 5000 })
  const typoAfter = await listening()
  const describeTypo = await tool('widget_describe', { slug: typo })
  const namesTypo = (answer) => answer.isError && answer.body?.error?.code === 'unknown-widget' && answer.body.error.message.includes(JSON.stringify(typo))
    && answer.body.error.nextStep === describeTypo.body?.error?.nextStep && answer.ms <= 1000
  check('a slug with no live widget, alone and in a list with a live slug, gives unknown-widget with the first such slug in at most 1 s, with the next step of the other tools, also with an old cursor, and the count of listeners does not change',
    describeTypo.body?.error?.code === 'unknown-widget' && namesTypo(alone) && namesTypo(listed) && namesTypo(oldTypo) && typoAfter === typoIdle,
    JSON.stringify({ alone, listed, oldTypo, describe: describeTypo.body, typoIdle, typoAfter }))
}

/**
 * turn_delivery.acceptance: after the installed widget went away during a held wait with no kinds list, and the operator
 * turned it off, the slug gives unknown-widget. Then the widget turns on and is removed, and its slug gives
 * unknown-widget. Then a wait with no slugs list and kinds ["added"] gives the added record of a new install.
 * @param {object} t tool, holdWait, cursor, kinds, check, slug, dir (the source folder), offCursor (the cursor of the
 *   held wait), and turnOn (the Turn on of main)
 */
export async function installedSlugCases({ tool, holdWait, cursor, kinds, check, slug, dir, offCursor, turnOn }) {
  const offNext = await tool('widget_await', { since: offCursor, slugs: [slug], timeoutMs: 2000 })
  check('after a widget goes away during a held wait with no kinds list, the next call with that slug, of a widget that the operator turned off, gives unknown-widget',
    offNext.isError && offNext.body?.error?.code === 'unknown-widget', JSON.stringify(offNext.body))
  const on = await turnOn()
  const removed = await tool('widget_remove', { slug })
  check('the installed await test widget turns on and is removed', on.body?.result?.ok === true && !removed.isError, JSON.stringify({ on: on.body, removed: removed.body?.error ?? 'removed' }))
  const removedNext = await tool('widget_await', { since: await cursor(), slugs: [slug], timeoutMs: 2000 })
  check('the slug of a widget that was removed gives unknown-widget', removedNext.isError && removedNext.body?.error?.code === 'unknown-widget', JSON.stringify(removedNext.body))

  // turn_delivery.tool.slugs: to wait for a widget that registers later, no slugs list and kinds ["added"].
  const addedWait = await holdWait({ since: await cursor(), kinds: ['added'], timeoutMs: 30_000 })
  const again = await tool('widget_install', { dir })
  const addedHeld = await addedWait.wait
  check('no slugs list and kinds ["added"], and a widget installs during the wait, gives changed with the added record of that widget',
    addedWait.held && !again.isError && addedHeld.body?.status === 'changed' && kinds(addedHeld) === JSON.stringify([`${slug}:added`]),
    JSON.stringify({ held: addedWait.held, again: again.body?.error ?? again.body?.application, ms: addedHeld.ms, body: addedHeld.body }))
  const removedAgain = await tool('widget_remove', { slug })
  check('the installed await test widget is removed again', !removedAgain.isError, JSON.stringify(removedAgain.body?.error ?? 'removed'))
}
