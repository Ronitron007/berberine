/**
 * The attention of a widget (spec `dock`, part `dock.attention`) for the check DSH_SMOKE_WM=1 of `tools/smoke-desktop.mjs`.
 * It installs the widget of `tools/fixtures/attention-widget.mjs` and minimises it. Its action `ask` calls `w.attention()`:
 * the item must start one jiggle animation and show the Hive dot, and the check saves attention.png in
 * $TMPDIR/berberine-wm-dock/. A click on the item opens the window and clears the dot: minimised again, the item has no
 * dot. With reduced motion (`Emulation.setEmulatedMedia` in the dock page), the next `ask` shows the dot with no
 * animation. At the end, the check opens the window and removes the widget. This module is not a check by itself: the
 * smoke check calls it with its helpers, as `tools/smoke-dock-window.mjs` does.
 * @module tools/smoke-dock-attention
 */
import { attentionSource } from './fixtures/attention-widget.mjs'
import { installWidget, WM_DOCK_SHOTS } from './smoke-dock-window.mjs'

const SLUG = 'attention-smoke'
const S = JSON.stringify(SLUG)
/** The name of the CSS animation of the jiggle in berberine/shell/src/dock/dock.css. */
const JIGGLE = 'brnd-jiggle'
/** The colours of the dot: a Hive fill (#FFC41F) with a Bark rim in light mode and a Root rim in dark mode. */
const HIVE = 'rgb(255, 196, 31)'
const BARK = 'rgb(138, 102, 8)'
const ROOT = 'rgb(201, 154, 14)'

/**
 * A script for the dock page: start an empty log of the animation events of the items in
 * `document.body.dataset.smokeAnimations`. It adds its listeners one time. Gives true with reduced motion.
 */
const LOG_ANIMATIONS = `(() => {
  document.body.dataset.smokeAnimations = '[]'
  if (document.body.dataset.smokeLogging !== 'true') {
    document.body.dataset.smokeLogging = 'true'
    for (const type of ['animationstart', 'animationiteration', 'animationend']) {
      document.addEventListener(type, (event) => {
        const log = JSON.parse(document.body.dataset.smokeAnimations ?? '[]')
        log.push({ type, name: event.animationName, slug: event.target.closest('[data-slug]')?.dataset.slug ?? null })
        document.body.dataset.smokeAnimations = JSON.stringify(log)
      }, true)
    }
  }
  return matchMedia('(prefers-reduced-motion: reduce)').matches
})()`

/** A script for the dock page: the item of the widget, its dot, its jiggle mark, its running animations, and the log. */
const READ_ITEM = `JSON.stringify((() => {
  const item = document.querySelector('[data-brnd=item][data-slug=${SLUG}]')
  const icon = item?.querySelector('[data-brnd=icon]') ?? null
  const dot = icon?.querySelector('[data-brnd=dot]') ?? null
  const box = dot?.getBoundingClientRect()
  const square = icon?.getBoundingClientRect()
  const style = dot === null ? null : getComputedStyle(dot)
  return {
    dark: matchMedia('(prefers-color-scheme: dark)').matches,
    item: item !== null, label: item?.getAttribute('aria-label') ?? null, jiggle: icon?.dataset.jiggle ?? null,
    running: icon === null ? [] : icon.getAnimations().map((animation) => animation.animationName ?? null),
    dot: dot === null ? null : { fill: style.backgroundColor, rim: style.borderTopColor, width: box.width, height: box.height, right: box.right - square.right, top: square.top - box.top },
    log: JSON.parse(document.body.dataset.smokeAnimations ?? '[]'),
    still: matchMedia('(prefers-reduced-motion: reduce)').matches,
  }
})())`

/** The body part for wmMain: `readItem()` reads the item of the widget in the dock page. */
const READ_HELPER = `const readItem = async () => JSON.parse(await dockOf().webContents.executeJavaScript(${JSON.stringify(READ_ITEM)}))`

/**
 * The body part for wmMain: `waitDot()` waits for the dot, and then until the jiggle ended or for `rest` ms. It gives
 * the read at the dot and the read after the wait.
 */
const WAIT_DOT = `const waitDot = async (rest) => {
  let item = await readItem()
  for (const end = Date.now() + 5000; Date.now() < end && item.dot === null; await sleep(50)) item = await readItem()
  for (const end = Date.now() + rest; Date.now() < end && !item.log.some((entry) => entry.type === 'animationend'); await sleep(50)) item = await readItem()
  await sleep(300)
  return { item, after: await readItem() }
}`

/**
 * Minimise the widget, and wait for its item in the dock with the host data. The hook point leaves the dock, so the
 * dock is at rest.
 */
function minimise({ deadline, wmMain }) {
  return wmMain(deadline, `
    ${READ_HELPER}
    this.minimiseChosen(${S}, true)
    hover({ x: -100000, y: -100000 })
    let ready = false
    for (const end = Date.now() + 5000; Date.now() < end && !ready; await sleep(100)) {
      ready = this.dock.items.some((item) => item.slug === ${S}) && dockOf()?.isVisible() === true && !dockOf().webContents.isLoading() && this.host.get(${S})?.minimised === true
    }
    await sleep(300)
    return { ready, item: ready ? await readItem() : null }`)
}

/** Call the action `ask` of the widget in the host. It calls `w.attention()`. */
const ask = ({ deadline, hostWidgets }) => hostWidgets(deadline, `async (widgets) => (await widgets.call(${S}, 'ask', {}, { caller: 'smoke-wm' })).result`, [])

/** The checks of one read after an attention with motion: one jiggle that ended, and the dot. */
function jiggleProblems(seen) {
  const problems = []
  const log = seen?.after?.log ?? []
  const ours = (type) => log.filter((entry) => entry.type === type && entry.name === JIGGLE && entry.slug === SLUG).length
  if (ours('animationstart') !== 1 || ours('animationend') !== 1 || log.some((entry) => entry.type === 'animationiteration')) {
    problems.push(`the item did not start exactly one jiggle animation that ended: ${JSON.stringify(log)}`)
  }
  const dot = seen?.after?.dot
  const near = (value, want) => typeof value === 'number' && Math.abs(value - want) < 0.5
  if (dot?.fill !== HIVE || dot.rim !== (seen.after.dark ? ROOT : BARK) || !near(dot.width, 8) || !near(dot.height, 8) || !near(dot.right, 2) || !near(dot.top, 2)) {
    problems.push(`the item does not show the dot of 8 points, Hive with the active skin’s accent rim, 2 points past its top-right corner: ${JSON.stringify(dot)}`)
  }
  if (seen?.after?.jiggle !== null || seen.after.running.length !== 0) problems.push(`the jiggle mark or an animation stays after the jiggle: ${JSON.stringify(seen?.after)}`)
  if (!Number.isSafeInteger(seen?.host?.attentionAt)) problems.push(`Electron main has no attentionAt for the item: ${JSON.stringify(seen?.host)}`)
  return problems
}

/** Ask with motion: one jiggle and the dot. The check saves attention.png. */
async function jigglePart(helpers, problems) {
  const { deadline, wmMain, saveWmShot, note } = helpers
  const start = await wmMain(deadline, `return await dockOf().webContents.executeJavaScript(${JSON.stringify(LOG_ANIMATIONS)})`)
  const asked = await ask(helpers)
  const seen = await wmMain(deadline, `
    ${READ_HELPER}
    ${WAIT_DOT}
    const { item, after } = await waitDot(3000)
    return { item, after, host: this.host.get(${S}) ?? null, shot: await captureDock() }`)
  note(`wm attention: ${JSON.stringify({ start, asked, ...seen, shot: seen?.shot ? 'taken' : null })}`)
  if (start !== false) problems.push(`the dock page has reduced motion before the step of reduced motion: ${JSON.stringify(start)}`)
  if (asked !== 'asked') problems.push(`the action ask did not answer: ${JSON.stringify(asked)}`)
  problems.push(...jiggleProblems(seen))
  if (seen?.shot) await saveWmShot('attention.png', seen.shot, WM_DOCK_SHOTS)
  else problems.push('the check could not capture the dock with the dot')
}

/** A click on the item opens the window, and the host clears the dot: minimised again, the item has no dot. */
async function openPart(helpers, problems) {
  const { deadline, wmMain, note } = helpers
  const opened = await wmMain(deadline, `
    const clicked = await clickItem(${S})
    if (typeof clicked === 'string') return { failed: clicked }
    const opened = this.windows.get(${S})
    for (const end = Date.now() + 5000; Date.now() < end && !(opened?.window.isVisible() === true && this.host.get(${S})?.minimised === false); await sleep(50)) { /* wait */ }
    hover({ x: -100000, y: -100000 })
    return { visible: opened?.window.isVisible() === true, host: this.host.get(${S}) ?? null }`)
  const again = await minimise(helpers)
  note(`wm attention open: ${JSON.stringify({ opened, again })}`)
  if (opened?.failed !== undefined) problems.push(String(opened.failed))
  else if (opened?.visible !== true || opened.host?.minimised !== false || opened.host.attentionAt !== undefined) {
    problems.push(`a click on the item did not open the window and clear the dot in the host data: ${JSON.stringify(opened)}`)
  }
  if (again?.ready !== true || again.item?.item !== true || again.item.dot !== null) problems.push(`minimised again, the item still shows a dot: ${JSON.stringify(again)}`)
}

/** With reduced motion, the next ask shows the dot with no animation. The emulation ends after the step. */
async function stillPart(helpers, problems) {
  const { deadline, wmMain, note } = helpers
  const start = await wmMain(deadline, `
    const page = dockOf().webContents
    if (!page.debugger.isAttached()) page.debugger.attach('1.3')
    await page.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    return await page.executeJavaScript(${JSON.stringify(LOG_ANIMATIONS)})`)
  const asked = await ask(helpers)
  const seen = await wmMain(deadline, `
    ${READ_HELPER}
    ${WAIT_DOT}
    const { item, after } = await waitDot(1500)
    const page = dockOf().webContents
    await page.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] })
    page.debugger.detach()
    return { item, after }`)
  note(`wm attention still: ${JSON.stringify({ start, asked, seen })}`)
  const after = seen?.after
  if (start !== true || after?.still !== true) problems.push(`the dock page did not take the emulated reduced motion: ${JSON.stringify({ start, after })}`)
  if (asked !== 'asked' || after?.dot?.fill !== HIVE || after.log.length !== 0 || after.running.length !== 0 || after.jiggle !== null) {
    problems.push(`with reduced motion, the item does not show the dot with no animation: ${JSON.stringify({ asked, after })}`)
  }
}

/**
 * dock.attention: the steps of {@link jigglePart}, {@link openPart}, and {@link stillPart} on the widget of
 * `tools/fixtures/attention-widget.mjs`. At the end, a click on the item opens the window, and the widget goes.
 * @param {import('./smoke-dock-window.mjs').DockHelpers} helpers
 */
export async function checkWmAttention(helpers) {
  const { deadline, wmMain } = helpers
  const widget = await installWidget(helpers, SLUG, 'Attention Check', attentionSource(SLUG))
  if (widget.failed !== undefined) return `wm attention: ${widget.failed}`
  const problems = []
  try {
    if (widget.loaded !== true) return `wm attention: the window of ${SLUG} did not show`
    const docked = await minimise(helpers)
    if (docked?.ready !== true || docked.item?.item !== true || docked.item.dot !== null) return `wm attention: Minimise did not put the widget in the dock with no dot: ${JSON.stringify(docked)}`
    await jigglePart(helpers, problems)
    await openPart(helpers, problems)
    await stillPart(helpers, problems)
  } finally {
    await wmMain(deadline, `
      if (this.dock.items.some((item) => item.slug === ${S})) await clickItem(${S})
      hover({ x: -100000, y: -100000 })
      return true`)
    await widget.remove().catch(() => undefined) // ignore-error: the next run starts from a new profile
  }
  return problems.length === 0 ? undefined : `wm attention: ${problems.join('; ')}`
}
