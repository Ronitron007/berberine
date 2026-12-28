import { attentionSource } from './fixtures/attention-widget.mjs'
import { setDockHide } from './smoke-dock-setting.mjs'
import { installWidget, WM_DOCK_SHOTS } from './smoke-dock-window.mjs'

const SLUG = 'attention-smoke'
const S = JSON.stringify(SLUG)
const JIGGLE = 'brnd-jiggle'
const HIVE = 'rgb(255, 196, 31)'
const BARK = 'rgb(138, 102, 8)'
const ROOT = 'rgb(201, 154, 14)'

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

const READ_HELPER = `const readItem = async () => JSON.parse(await dockOf().webContents.executeJavaScript(${JSON.stringify(READ_ITEM)}))`

const WAIT_DOT = `const waitDot = async (rest) => {
  let item = await readItem()
  for (const end = Date.now() + 5000; Date.now() < end && item.dot === null; await sleep(50)) item = await readItem()
  for (const end = Date.now() + rest; Date.now() < end && !item.log.some((entry) => entry.type === 'animationend'); await sleep(50)) item = await readItem()
  await sleep(300)
  return { item, after: await readItem() }
}`

function minimise({ deadline, wmMain }) {
  return wmMain(deadline, `
    ${READ_HELPER}
    this.minimiseChosen(${S}, true)
    hover(AWAY)
    let ready = false
    for (const end = Date.now() + 5000; Date.now() < end && !ready; await sleep(100)) {
      ready = this.dock.items.some((item) => item.slug === ${S}) && dockOf()?.webContents.isLoading() === false && this.host.get(${S})?.minimised === true
    }
    await sleep(300)
    return { ready, item: ready ? await readItem() : null }`)
}

const ask = ({ deadline, hostWidgets }) => hostWidgets(deadline, `async (widgets) => (await widgets.call(${S}, 'ask', {}, { caller: 'smoke-wm' })).result`, [])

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

async function jigglePart(helpers, problems, want) {
  const { deadline, wmMain, saveWmShot, note } = helpers
  const start = await wmMain(deadline, `return await dockOf().webContents.executeJavaScript(${JSON.stringify(LOG_ANIMATIONS)})`)
  const rest = want === 'peek' ? 'hidden' : 'resting'
  const rested = await wmMain(deadline, `
    for (const end = Date.now() + 5000; Date.now() < end && this.dock.reveal.kind !== '${rest}'; await sleep(50)) { /* wait */ }
    return this.dock.reveal.kind`)
  if (rested !== rest) problems.push(`before the attention, the dock is ${JSON.stringify(rested)}, not ${rest}`)
  const asked = await ask(helpers)
  const seen = await wmMain(deadline, `
    ${READ_HELPER}
    ${WAIT_DOT}
    const { item, after } = await waitDot(3000)
    const view = this.dock.reveal.kind
    const opened = await openDock()
    return { item, after, view, host: this.host.get(${S}) ?? null, shot: typeof opened === 'string' ? null : await captureDock() }`)
  note(`wm attention: ${JSON.stringify({ start, asked, ...seen, shot: seen?.shot ? 'taken' : null })}`)
  if (start !== false) problems.push(`the dock page has reduced motion before the step of reduced motion: ${JSON.stringify(start)}`)
  if (seen?.view !== want) problems.push(`after the attention, the dock is ${JSON.stringify(seen?.view)}, not ${want}`)
  if (asked !== 'asked') problems.push(`the action ask did not answer: ${JSON.stringify(asked)}`)
  problems.push(...jiggleProblems(seen))
  if (seen?.shot) await saveWmShot(`attention-${want}.png`, seen.shot, WM_DOCK_SHOTS)
  else problems.push('the check could not capture the dock with the dot')
}

async function openPart(helpers, problems) {
  const { deadline, wmMain, note } = helpers
  const opened = await wmMain(deadline, `
    const clicked = await clickItem(${S})
    if (typeof clicked === 'string') return { failed: clicked }
    const opened = this.windows.get(${S})
    for (const end = Date.now() + 5000; Date.now() < end && !(opened?.window.isVisible() === true && this.host.get(${S})?.minimised === false); await sleep(50)) { /* wait */ }
    hover(AWAY)
    return { visible: opened?.window.isVisible() === true, host: this.host.get(${S}) ?? null }`)
  const again = await minimise(helpers)
  note(`wm attention open: ${JSON.stringify({ opened, again })}`)
  if (opened?.failed !== undefined) problems.push(String(opened.failed))
  else if (opened?.visible !== true || opened.host?.minimised !== false || opened.host.attentionAt !== undefined) {
    problems.push(`a click on the item did not open the window and clear the dot in the host data: ${JSON.stringify(opened)}`)
  }
  if (again?.ready !== true || again.item?.item !== true || again.item.dot !== null) problems.push(`minimised again, the item still shows a dot: ${JSON.stringify(again)}`)
}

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

export async function checkWmAttention(helpers) {
  const { deadline, wmMain } = helpers
  const widget = await installWidget(helpers, SLUG, 'Attention Check', attentionSource(SLUG))
  if (widget.failed !== undefined) return `wm attention: ${widget.failed}`
  const problems = []
  try {
    if (widget.loaded !== true) return `wm attention: the window of ${SLUG} did not show`
    const docked = await minimise(helpers)
    if (docked?.ready !== true || docked.item?.item !== true || docked.item.dot !== null) return `wm attention: Minimise did not put the widget in the dock with no dot: ${JSON.stringify(docked)}`
    await jigglePart(helpers, problems, 'resting')
    await openPart(helpers, problems)
    const hidden = await setDockHide(helpers, true)
    if (hidden !== undefined) return `wm attention: ${hidden}`
    await jigglePart(helpers, problems, 'peek')
    await openPart(helpers, problems)
    await stillPart(helpers, problems)
  } finally {
    await setDockHide(helpers, false).catch(() => undefined) // ignore-error: the next run starts from a new profile
    await wmMain(deadline, `
      if (this.dock.items.some((item) => item.slug === ${S})) await clickItem(${S})
      hover(AWAY)
      return true`)
    await widget.remove().catch(() => undefined) // ignore-error: the next run starts from a new profile
  }
  return problems.length === 0 ? undefined : `wm attention: ${problems.join('; ')}`
}
