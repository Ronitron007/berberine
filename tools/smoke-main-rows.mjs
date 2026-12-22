/**
 * The list of the Widgets tab of the panel (spec `main_widget`, part `main_widget.widgets.list`, unit main.rows), for
 * the check DSH_SMOKE_MAIN=1 of `tools/smoke-desktop.mjs`. The row of sample moves from On screen to Minimised after a
 * Minimise, and to Off after Turn off. A click on the row of sample opens its detail in each of these groups, and calls
 * no open. Open in the detail opens a minimised window, and Open in the menu of a row on screen brings its window to the
 * front with focus. A row at rest shows no button; on hover it shows Turn off and the eye. The icon of the detail opens the look popover, and a colour pick shows on the row. With
 * 12 widgets, Minimise all and Open all of a group change each window, and the check saves `list-12.png`. A failed widget
 * is in Needs attention with its reason, and Reload brings it back. A widget with a stale page keeps its group and shows
 * Reload on hover (`tools/smoke-main-stale.mjs`, `skins.old_pages`), and the check saves `stale.png`. This module is not a check by itself: the smoke
 * check calls it with its helpers.
 * @module tools/smoke-main-rows
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { checkMainEye, pointerClick } from './smoke-main-eye.mjs'
import { checkStaleRow } from './smoke-main-stale.mjs'
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'

/** The folder of the screenshots of the list: list-12.png, look.png, detail.png, failed.png, and stale.png. */
export const ROWS_SHOTS = join(tmpdir(), 'berberine-main-rows')
const SAMPLE = '[data-brne=widget-row][data-slug="sample"]'
const PICKED = { icon: 'lucide:bell', color: '#f5e663', foreground: 'rgb(10, 10, 11)' }

/** Read the Widgets tab: each row with its group, value, eye, and look, each group line, and the problems. */
export function rowsReadExpression() {
  return `JSON.stringify((() => {
  const row = (node) => {
    const tools = node.querySelector('.brnem-row-tools')
    const icon = node.querySelector('[data-brne=row] [data-brne=look-icon]')
    const eye = node.querySelector('[data-brne=eye]')
    return {
      slug: node.dataset.slug, group: node.dataset.group, place: node.dataset.place, open: node.dataset.open, hidden: node.hidden,
      value: node.querySelector('[data-brne=row-value]')?.textContent ?? null,
      eye: eye?.dataset.action ?? null, pressed: eye?.getAttribute('aria-pressed') ?? null,
      eyeLabel: eye?.getAttribute('aria-label') ?? null, eyeTitle: eye?.getAttribute('title') ?? null,
      rowTurnOff: node.querySelector('[data-brne=row-turn-off]') !== null, turnOn: node.querySelector('[data-brne=turn-on]') !== null,
      reload: node.querySelector('[data-brne=reload]') !== null, busy: node.querySelector('[data-brne=row-busy]') !== null,
      tools: tools === null ? null : getComputedStyle(tools).opacity,
      icon: icon?.dataset.icon ?? null, color: icon?.dataset.color ?? null, text: icon?.textContent ?? null,
      foreground: icon === null ? null : getComputedStyle(icon).color,
    }
  }
  return {
    open: document.querySelector('[data-brne=widget-table]')?.dataset.open ?? null,
    rows: [...document.querySelectorAll('[data-brne=widget-list] > [data-brne=widget-row]')].map(row),
    heads: [...document.querySelectorAll('[data-brne=group-head]')].map((node) => ({ group: node.dataset.group, text: node.querySelector(':scope > span')?.textContent ?? null, expanded: node.getAttribute('aria-expanded') })),
    filter: document.querySelector('[data-brne=widget-filter]') !== null,
    problems: [...document.querySelectorAll('[data-brne=main-problem], [data-brne=control-error]')].map((node) => node.textContent),
  }
})())`
}

/**
 * The helpers of `tools/smoke-desktop.mjs` that this module uses, with those of `tools/smoke-main-eye.mjs`.
 * @typedef {object} RowHelpers
 * @property {{ webSocketDebuggerUrl: string }} target - the DevTools target of the page of main.
 * @property {number} deadline - the end of the smoke run, in ms since the epoch.
 * @property {(note: string) => void} note - writes one line to the log of the run.
 */

/** The row of `slug` in a read. */
const rowOf = (value, slug = 'sample') => value?.rows?.find((item) => item.slug === slug)
/** The rows that show in a read. */
const shown = (value) => value?.rows?.filter((item) => !item.hidden) ?? []

/** Poll the Widgets tab until `accept` takes the read, for at most 15 s. */
const pollRows = (h, accept, ms = 15_000) => h.pollPage(h.target, rowsReadExpression(), Math.min(h.deadline, Date.now() + ms), accept)

/** Move the pointer to `x`, `y` of the page of main with a real mouse move. */
async function moveTo(h, x, y) {
  const session = await h.cdpSession(h.target.webSocketDebuggerUrl, h.deadline)
  try {
    await h.cdpCall(session, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0, clickCount: 0 })
  } finally {
    session.close()
  }
}

/** Put the pointer on the tab bar and drop the focus, so that no row is under the pointer or has the focus. */
async function rest(h) {
  await moveTo(h, 8, 8)
  await h.evaluate(h.target.webSocketDebuggerUrl, '(() => { document.activeElement?.blur(); window.scrollTo(0, 0); return true })()', h.deadline)
}

/** Open the menu of the row of `slug` with a real right click, and choose `item`. */
async function rowMenu(h, slug, item) {
  const clicked = await pointerClick(h, `[data-brne=widget-row][data-slug="${slug}"] [data-brne=row-toggle]`, 'right')
  if (clicked.failed !== undefined) return `a right click on the row of ${slug}: ${clicked.failed}`
  const menu = await h.pollPage(h.target, `JSON.stringify([...document.querySelectorAll('[data-brne=row-menu-item]')].map((node) => node.dataset.item))`, Math.min(h.deadline, Date.now() + 5000), (items) => items.includes(item))
  if (!menu.ok) return `the menu of the row of ${slug} has no ${item}: ${JSON.stringify(menu.value)}`
  return await h.clickMain(h.target, `[data-brne=row-menu-item][data-item=${item}]`, h.deadline) === true ? undefined : `no ${item} in the menu of ${slug}`
}

/**
 * The row of sample alone: On screen, with its count as the value. At rest it shows no button; on hover it shows Turn
 * off and the eye. Gives the failure text, or undefined.
 * @param {RowHelpers} h
 */
async function checkRest(h) {
  await rest(h)
  const one = await pollRows(h, (value) => value.open === 'false' && shown(value).length === 1 && rowOf(value)?.group === 'on-screen' && rowOf(value).tools === '0')
  h.note(`main rows one=${JSON.stringify(one.value)}`)
  const sample = rowOf(one.value)
  if (!one.ok || !/^\d+$/u.test(sample.value ?? '') || one.value.filter || JSON.stringify(one.value.heads) !== '[{"group":"on-screen","text":"On screen · 1","expanded":null}]') {
    return `main rows: with one widget, the list does not show sample On screen with its count, the line On screen · 1, no filter, and no button at rest: ${JSON.stringify(one.value)}`
  }
  const body = await h.evaluate(h.target.webSocketDebuggerUrl, `JSON.stringify(document.querySelector('${SAMPLE} [data-brne=row-toggle]').getBoundingClientRect())`, h.deadline)
  const box = JSON.parse(String(body))
  await moveTo(h, box.left + box.width / 2, box.top + box.height / 2)
  const hover = await pollRows(h, (value) => rowOf(value)?.tools === '1' && rowOf(value).eye === 'minimise' && rowOf(value).rowTurnOff)
  h.note(`main rows hover=${JSON.stringify(rowOf(hover.value))}`)
  if (!hover.ok) return `main rows: on hover, the row of sample does not show Turn off and the eye: ${JSON.stringify(rowOf(hover.value) ?? hover.value)}`
  await rest(h)
  return undefined
}

/**
 * A real click on the row of sample opens its detail, in the group that it is in, and calls no open. Gives the failure
 * text, or undefined. The detail stays open.
 * @param {RowHelpers} h
 */
async function clickOpensDetail(h, group) {
  await h.evaluate(h.target.webSocketDebuggerUrl, h.countCallsSource(), h.deadline)
  const clicked = await pointerClick(h, `${SAMPLE} [data-brne=row-toggle]`)
  if (clicked.failed !== undefined) return `main rows: a click on the row of sample in ${group}: ${clicked.failed}`
  const open = await pollRows(h, (value) => rowOf(value)?.open === 'true')
  const calls = await h.countedCalls(h.target, h.deadline)
  h.note(`main rows click ${group}=${JSON.stringify({ row: rowOf(open.value), calls })}`)
  if (!open.ok || rowOf(open.value).group !== group || (calls?.open ?? 0) !== 0) return `main rows: a click on the row of sample in ${group} did not open its detail with no call of open: ${JSON.stringify({ row: rowOf(open.value) ?? open.value, calls })}`
  return undefined
}

/** Back of the detail of sample. Gives the failure text, or undefined. */
async function backToList(h) {
  await h.clickMain(h.target, '[data-brne=detail-back]', h.deadline)
  const closed = await pollRows(h, (value) => rowOf(value)?.open === 'false')
  return closed.ok ? undefined : 'main rows: Back did not close the detail of sample'
}

/**
 * The groups of sample: Minimised after a Minimise of the header, and On screen after Open in its detail. Then Off
 * after a click on Turn off of the row, and On screen after Turn on. In each group, a click on the row opens the detail.
 * Gives the failure text, or undefined.
 * @param {RowHelpers} h
 */
async function checkGroups(h) {
  const chipped = await h.wmMain(h.deadline, `
    const posted = await post({ minimised: true })
    if (posted.status !== 200) return { failed: 'minimised true gave ' + String(posted.status) }
    return until((wm) => !wm.visible && wm.chip?.shown === true && wm.pending === null && wm.host?.minimised === true, 5000)`)
  const docked = await pollRows(h, (value) => rowOf(value)?.group === 'minimised')
  h.note(`main rows minimised=${JSON.stringify({ chip: chipped?.ok, row: rowOf(docked.value) })}`)
  if (chipped?.ok !== true || !docked.ok) return `main rows: after Minimise, the row of sample is not in Minimised: ${JSON.stringify({ window: chipped?.failed ?? chipped?.value, row: rowOf(docked.value) ?? docked.value })}`
  const dockedClick = await clickOpensDetail(h, 'minimised')
  if (dockedClick !== undefined) return dockedClick
  const detail = await h.pollMain(h.target, Math.min(h.deadline, Date.now() + 10_000), (value) => value.rows?.find((row) => row.slug === 'sample')?.window === 'minimised' && value.rows.find((row) => row.slug === 'sample').button === 'open')
  if (!detail.ok) return `main rows: the detail of minimised sample does not say Minimised with Open: ${JSON.stringify(detail.value)}`
  const clicked = await pointerClick(h, `${SAMPLE} [data-brne=controls] [data-brne=open]`)
  if (clicked.failed !== undefined) return `main rows: a click on Open in the detail of minimised sample: ${clicked.failed}`
  const back = await pollRows(h, (value) => rowOf(value)?.group === 'on-screen')
  const calls = await h.countedCalls(h.target, h.deadline)
  const visible = await h.waitWindowShown('sample', true, Math.min(h.deadline, Date.now() + 10_000))
  h.note(`main rows open from the detail=${JSON.stringify({ row: rowOf(back.value), calls, visible })}`)
  if (!back.ok || visible !== true || calls?.open !== 1) return `main rows: Open in the detail of minimised sample did not open its window with one open: ${JSON.stringify({ row: rowOf(back.value) ?? back.value, calls, visible })}`
  const shownBack = await backToList(h)
  if (shownBack !== undefined) return shownBack
  const turnOff = await pointerClick(h, `${SAMPLE} [data-brne=row-turn-off]`)
  if (turnOff.failed !== undefined) return `main rows: a click on Turn off of the row of sample: ${turnOff.failed}`
  const off = await pollRows(h, (value) => rowOf(value)?.group === 'off' && rowOf(value).hidden && value.heads?.some((head) => head.group === 'off' && head.text === 'Off · 1' && head.expanded === 'false') === true)
  h.note(`main rows off=${JSON.stringify({ row: rowOf(off.value), heads: off.value?.heads })}`)
  if (!off.ok) return `main rows: after Turn off, the row of sample is not in a closed group Off: ${JSON.stringify(off.value)}`
  await h.clickMain(h.target, '[data-brne=group-head][data-group=off]', h.deadline)
  const opened = await pollRows(h, (value) => rowOf(value)?.group === 'off' && !rowOf(value).hidden && rowOf(value).turnOn)
  if (!opened.ok) return `main rows: the open group Off does not show sample with Turn on: ${JSON.stringify(rowOf(opened.value) ?? opened.value)}`
  const offClick = await clickOpensDetail(h, 'off') ?? await backToList(h)
  if (offClick !== undefined) return offClick
  if (await h.clickMain(h.target, `${SAMPLE} [data-brne=turn-on]`, h.deadline) !== true) return 'main rows: no Turn on on the row of sample in Off'
  const on = await pollRows(h, (value) => rowOf(value)?.group === 'on-screen' && !rowOf(value).busy)
  if (!on.ok || await h.waitWindowShown('sample', true, Math.min(h.deadline, Date.now() + 15_000)) !== true) return `main rows: Turn on did not bring sample back On screen with its window: ${JSON.stringify(rowOf(on.value) ?? on.value)}`
  return undefined
}

/**
 * A click on the row of sample on screen opens its detail. Then Open in the menu of the row brings its window to the
 * front with focus, and the panel gets the focus back for the later steps. Gives the failure text, or undefined.
 * @param {RowHelpers} h
 */
async function checkFront(h) {
  await rest(h)
  const clicked = await clickOpensDetail(h, 'on-screen') ?? await backToList(h)
  if (clicked !== undefined) return clicked
  const menu = await rowMenu(h, 'sample', 'front')
  if (menu !== undefined) return `main rows: ${menu}`
  const front = await h.wmMain(h.deadline, 'return until((wm) => wm.visible && window.isFocused(), 5000)')
  h.note(`main rows front=${JSON.stringify({ ok: front?.ok, error: front?.error })}`)
  await h.withMenuBar(h.deadline, 'function () { this.panel?.focus(); return true }')
  if (front?.ok !== true) return `main rows: Open in the menu of the row of sample on screen did not bring its window to the front with focus: ${JSON.stringify(front?.error ?? front?.value?.visible ?? front)}`
  return undefined
}

/** Type `text` into the input at `selector` as a user does: the value setter of the element, then an input event. */
const typeInto = (selector, text) => `(() => {
  const input = document.querySelector(${JSON.stringify(selector)})
  if (input === null) return false
  input.focus()
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(text)})
  input.dispatchEvent(new Event('input', { bubbles: true }))
  return true
})()`

/** Open the detail of sample and its look popover with real clicks. Gives the failure text, or undefined. */
async function openLook(h) {
  if (await h.clickMain(h.target, `${SAMPLE} [data-brne=row-toggle]`, h.deadline) !== true) return 'no row of sample to click'
  const trigger = `${SAMPLE} [data-brne=popover-trigger]`
  const ready = await h.pollPage(h.target, `JSON.stringify(document.querySelector('${trigger}') !== null)`, Math.min(h.deadline, Date.now() + 10_000), (there) => there)
  if (!ready.ok) return 'the detail of sample has no icon button'
  const clicked = await pointerClick(h, trigger)
  if (clicked.failed !== undefined) return `a click on the icon of the detail: ${clicked.failed}`
  const icons = await h.pollPage(h.target, `JSON.stringify([...document.querySelectorAll('[data-brne=popover-content] [data-brne=icon-choice]')].map((node) => node.dataset.icon))`, Math.min(h.deadline, Date.now() + 10_000), (names) => names.length > 0)
  h.note(`main rows look icons=${JSON.stringify(icons.value?.slice(0, 6))}`)
  return icons.ok && icons.value[0] === 'bell' ? undefined : `the look popover does not open with the starter icons: ${JSON.stringify(icons.value)}`
}

/**
 * dock.look.panel: the icon of the detail opens the popover; the icon bell and the colour #F5E663 show on the row of
 * sample, and Reset brings back its default look. The check saves look.png. Gives the failure text, or undefined.
 * @param {RowHelpers} h
 */
async function checkLook(h) {
  const page = (expression) => h.evaluate(h.target.webSocketDebuggerUrl, expression, h.deadline)
  const opened = await openLook(h)
  if (opened !== undefined) return `main rows: ${opened}`
  if (await page(typeInto('[data-brne=popover-content] [data-brne=icon-search]', 'bell')) !== true) return 'main rows: the look popover has no search field'
  const found = await h.pollPage(h.target, `JSON.stringify([...document.querySelectorAll('[data-brne=popover-content] [data-brne=icon-choice]')].map((node) => node.dataset.icon))`, Math.min(h.deadline, Date.now() + 10_000), (names) => names.includes('bell') && names.every((name) => name.includes('bell')))
  if (!found.ok || await h.clickMain(h.target, '[data-brne=popover-content] [data-brne=icon-choice][data-icon="bell"]', h.deadline) !== true) return `main rows: the search bell does not give the icon bell: ${JSON.stringify(found.value)}`
  const tab = await pointerClick(h, '[data-brne=popover-content] [data-brne=look-open][data-picker=color]')
  if (tab.failed !== undefined) return `main rows: a click on the tab Colour: ${tab.failed}`
  await h.pollPage(h.target, `JSON.stringify(document.querySelector('[data-brne=hex-field]') !== null)`, Math.min(h.deadline, Date.now() + 10_000), (there) => there)
  if (await page(typeInto('[data-brne=hex-field]', '#F5E663')) !== true) return 'main rows: the colour picker has no hex field'
  const iconed = await h.pollPage(h.target, `JSON.stringify(document.querySelector('${SAMPLE} [data-brne=popover-trigger] [data-brne=look-icon]')?.dataset.color ?? null)`, Math.min(h.deadline, Date.now() + 10_000), (color) => color === PICKED.color)
  if (!iconed.ok) return `main rows: the icon of the detail does not show #f5e663: ${JSON.stringify(iconed.value)}`
  await h.shootMain('look.png', h.deadline, ROWS_SHOTS)
  await page("(() => { document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true })()")
  await h.clickMain(h.target, '[data-brne=detail-back]', h.deadline)
  const row = await pollRows(h, (value) => rowOf(value)?.open === 'false' && rowOf(value).icon === PICKED.icon && rowOf(value).color === PICKED.color)
  h.note(`main rows look=${JSON.stringify(rowOf(row.value))}`)
  if (!row.ok || rowOf(row.value).foreground !== PICKED.foreground) return `main rows: the row of sample does not show the icon bell on #f5e663 in Ink: ${JSON.stringify(rowOf(row.value) ?? row.value)}`
  const again = await openLook(h)
  if (again !== undefined || await h.clickMain(h.target, '[data-brne=popover-content] [data-brne=look-reset]', h.deadline) !== true) return `main rows: no Reset in the look popover: ${String(again)}`
  await page("(() => { document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true })()")
  await h.clickMain(h.target, '[data-brne=detail-back]', h.deadline)
  const reset = await pollRows(h, (value) => rowOf(value)?.open === 'false' && rowOf(value).icon === 'glyph:S' && rowOf(value).text === 'S' && rowOf(value).color !== PICKED.color)
  h.note(`main rows look reset=${JSON.stringify(rowOf(reset.value))}`)
  return reset.ok ? undefined : `main rows: Reset does not give the row of sample its default look: ${JSON.stringify(rowOf(reset.value) ?? reset.value)}`
}

/**
 * Twelve widgets: sample and 11 test widgets. Minimise all of On screen minimises each window, and Open all of
 * Minimised opens each one. Then five windows go to the dock, and one turns off, and the check saves list-12.png. Gives the
 * failure text, or undefined. `bundles` gets each installed bundle, for the removes.
 * @param {RowHelpers} h
 * @param {{ name: string, folder: string }[]} bundles
 */
async function checkTwelve(h, bundles) {
  for (let n = 1; n <= 11; n += 1) {
    const bundle = await h.writeTileBundle(n)
    const installed = await h.installBundle(bundle.folder, h.deadline)
    if (installed?.application !== 'applied') return `main rows: the bundle ${bundle.name} did not apply: ${JSON.stringify(installed)}`
    bundles.push(bundle)
  }
  const slugs = ['sample', ...bundles.map((bundle) => bundle.name.replace('berberine-widget-', ''))]
  const all = await pollRows(h, (value) => shown(value).length === 12 && shown(value).every((item) => item.group === 'on-screen') && value.filter, 60_000)
  if (!all.ok) {
    const page = await h.evaluate(h.target.webSocketDebuggerUrl, 'JSON.stringify({ visibility: document.visibilityState, focus: document.hasFocus() })', h.deadline)
    const panel = await h.withMenuBar(h.deadline, 'function () { return JSON.stringify({ visible: this.panel?.isVisible(), focused: this.panel?.isFocused(), bounds: this.panel?.getBounds() }) }')
    return `main rows: the list does not show 12 widgets On screen with the filter: ${JSON.stringify({ heads: all.value?.heads, slugs: all.value?.rows?.map((item) => item.slug), filter: all.value?.filter, problems: all.value?.problems, page, panel })}`
  }
  for (const [button, group, visible] of [['on-screen', 'minimised', false], ['minimised', 'on-screen', true]]) {
    const clicked = await pointerClick(h, `[data-brne=group-head][data-group=${button}] [data-brne=${visible ? 'open-all' : 'minimise-all'}]`)
    if (clicked.failed !== undefined) return `main rows: a click on the batch of ${button}: ${clicked.failed}`
    const moved = await pollRows(h, (value) => shown(value).length === 12 && shown(value).every((item) => item.group === group) && value.heads?.some((head) => head.group === button) === false, 30_000)
    const windows = []
    for (const slug of slugs) windows.push(await h.waitWindowShown(slug, visible, Math.min(h.deadline, Date.now() + 10_000)))
    h.note(`main rows batch ${button}=${JSON.stringify({ heads: moved.value?.heads, windows })}`)
    if (!moved.ok || windows.some((value) => value !== visible)) return `main rows: the batch of ${button} did not move each of the 12 widgets to ${group}: ${JSON.stringify({ heads: moved.value?.heads, windows })}`
  }
  await h.withWidgetWindows(h.deadline, `function () { for (const slug of ['sample', 'smoke-tile-1', 'smoke-tile-2', 'smoke-tile-3', 'smoke-tile-4']) this.minimiseChosen(slug, true); return true }`)
  const menu = await rowMenu(h, 'smoke-tile-5', 'turnOff')
  if (menu !== undefined) return `main rows: ${menu}`
  const mixed = await pollRows(h, (value) => JSON.stringify(value.heads?.map((head) => head.text)) === '["On screen · 6","Minimised · 5","Off · 1"]' && value.rows?.some((item) => item.busy) === false, 30_000)
  h.note(`main rows twelve=${JSON.stringify(mixed.value?.heads)}`)
  if (!mixed.ok) return `main rows: with 12 widgets, the list does not show 6 On screen, 5 Minimised, and 1 Off: ${JSON.stringify(mixed.value?.heads ?? mixed.value)}`
  await rest(h)
  await delay(300)
  await h.shootMain('list-12.png', h.deadline, ROWS_SHOTS)
  const restored = await h.wmMain(h.deadline, `
    const posted = await post({ minimised: false })
    return until((wm) => wm.visible && wm.chip === null && wm.pending === null && wm.host?.minimised === false, 5000)`)
  return restored?.ok === true ? undefined : `main rows: sample did not open from the dock after list-12.png: ${JSON.stringify(restored?.value ?? restored)}`
}

/**
 * A failed widget (main_widget.widgets.list): the agent widget smoke-failing has a timer that throws 8 s after it loads.
 * The throw ends the host, and the next host keeps the row in quarantine: the row is in Needs attention with the reason
 * and Reload. The check removes the throw from the source folder, and Reload runs the gates again and replaces the
 * bundle. The row goes On screen, and the host does not crash. Gives the failure text, or undefined.
 * @param {RowHelpers} h
 */
async function checkFailed(h) {
  const until = Math.min(h.deadline, Date.now() + 150_000)
  const slug = 'smoke-failing'
  const failing = (value) => rowOf(value, slug)
  const throwLine = "  ctx.timeout(() => { throw new Error('smoke-failing: the timer threw') }, 8000)\n"
  let call = await h.mcpClient(h.deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const template = legacyTemplate(slug, 'Smoke Failing')
  const dir = join(h.temp, slug)
  for (const file of template.body?.files ?? []) {
    await mkdir(join(dir, file.path, '..'), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  const source = join(dir, 'src', 'index.ts')
  const head = 'export function apply(ctx: WidgetContext): void {\n'
  if (!existsSync(source) || !readFileSync(source, 'utf8').includes(head)) return 'main rows: the legacy template gave no apply function to change'
  writeFileSync(source, readFileSync(source, 'utf8').replace(head, head + throwLine))
  const start = Date.now()
  const oldPid = h.hostPid()
  const installed = await tool('widget_install', { dir })
  if (installed.isError || installed.body?.application !== 'applied') return `main rows: widget_install of ${slug} failed: ${JSON.stringify(installed.body?.error ?? installed.body)}`
  if (await h.waitForSupervisor(start, (event) => event.event === 'host-failed', until) === undefined) return `main rows: the timer of ${slug} did not end the host`
  if (!await h.waitForNewHost(oldPid, until)) return 'main rows: no new host after the crash'
  const failed = await h.pollPage(h.target, rowsReadExpression(), until, (value) => failing(value)?.group === 'attention' && (failing(value).value ?? '').includes('the timer threw') && failing(value).reload)
  h.note(`main rows failed=${JSON.stringify(failing(failed.value) ?? failed.value)}`)
  if (!failed.ok) return `main rows: after the crash, ${slug} is not in Needs attention with the reason and Reload: ${JSON.stringify(failed.value)}`
  await rest(h)
  await h.shootMain('failed.png', h.deadline, ROWS_SHOTS)
  writeFileSync(source, readFileSync(source, 'utf8').replace(throwLine, ''))
  const reloadAt = Date.now()
  if (await h.clickMain(h.target, `[data-brne=widget-row][data-slug="${slug}"] [data-brne=reload]`, h.deadline) !== true) return `main rows: no Reload on the row of ${slug}`
  const live = await h.pollPage(h.target, rowsReadExpression(), until, (value) => failing(value)?.group === 'on-screen')
  if (!live.ok) return `main rows: Reload did not bring ${slug} back On screen: ${JSON.stringify(live.value)}`
  await delay(10_000)
  const again = h.noCrashSince(reloadAt, 'after Reload')
  if (again !== undefined) return `main rows: ${again}`
  call = await h.mcpClient(h.deadline)
  const removed = await tool('widget_remove', { slug })
  return removed.isError ? `main rows: widget_remove of ${slug} failed: ${JSON.stringify(removed.body?.error)}` : undefined
}

/**
 * main_widget.widgets.list (unit main.rows): the list of the Widgets tab. At the end, the list shows only sample, and
 * the detail of sample is open for the later steps, which read its state rev. Gives the failure text, or undefined.
 * @param {RowHelpers} h
 */
export async function checkMainRows(h) {
  await h.pressMainTab(h.target, 0, h.deadline)
  await h.clickMain(h.target, '[data-brne=detail-back]', h.deadline)
  const eye = { ...h, pollRows: (target, until, accept) => h.pollPage(target, rowsReadExpression(), until, accept) }
  const first = await checkRest(h) ?? await checkGroups(h) ?? await checkMainEye(eye) ?? await checkLook(h) ?? await checkFront(h)
  if (first !== undefined) return first
  const bundles = []
  try {
    const twelve = await checkTwelve(h, bundles)
    if (twelve !== undefined) return twelve
  } finally {
    for (const bundle of bundles) await h.removeBundle(bundle.name, h.deadline).catch((error) => { h.note(`main rows: remove ${bundle.name}: ${error instanceof Error ? error.message : String(error)}`) })
  }
  const failing = await checkFailed(h) ?? await checkStaleRow(h, h.shootMain, ROWS_SHOTS)
  if (failing !== undefined) return failing
  const cleaned = await pollRows(h, (value) => value.rows?.length === 1 && rowOf(value)?.group === 'on-screen', 30_000)
  if (!cleaned.ok) return `main rows: after the removes, the list does not show only sample On screen: ${JSON.stringify(cleaned.value)}`
  if (await h.clickMain(h.target, `${SAMPLE} [data-brne=row-toggle]`, h.deadline) !== true) return 'main rows: no row of sample to click at the end'
  const reopened = await h.pollMain(h.target, Math.min(h.deadline, Date.now() + 15_000), (value) => value.rows?.find((item) => item.slug === 'sample')?.open === 'true')
  h.note(`main rows focus at the end=${await h.withMenuBar(h.deadline, 'function () { return JSON.stringify({ before: this.focusedBefore?.webContents?.getURL() ?? null, panelFocused: this.panel?.isFocused() }) }')}`)
  return reopened.ok ? undefined : `main rows: the detail of sample did not open at the end: ${JSON.stringify(reopened.value)}`
}
