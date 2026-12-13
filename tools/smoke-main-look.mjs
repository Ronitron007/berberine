/**
 * The look of sample in the panel (spec `dock`, part `dock.look.panel`), for the check DSH_SMOKE_MAIN=1 of
 * `tools/smoke-desktop.mjs`. In the section "Icons and colours" of the Settings tab, the icon picker of sample finds
 * the Lucide icon `bell` by a search and picks it, and the hex field of the colour picker sets `#F5E663`. The row shows
 * both, and the check saves `looks.png` with the open colour picker. Then the tile of sample shows the same icon on the
 * same colour in Ink, and Reset brings back the default look. This module is not a check by itself: the smoke check
 * calls it with its helpers.
 * @module tools/smoke-main-look
 */
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** The folder of `looks.png` of DSH_SMOKE_MAIN (dock.look.panel). */
export const LOOKS_SHOTS = join(tmpdir(), 'berberine-main-settings')
const ROW = '[data-brne=settings-looks] [data-brne=look-row][data-slug="sample"]'
const TILE_ICON = '[data-brne=widget-row][data-slug="sample"] [data-brne=look-icon]'
const PICKED = { icon: 'lucide:bell', color: '#f5e663', foreground: 'rgb(10, 10, 11)' }

/**
 * The helpers of `tools/smoke-desktop.mjs` that this module uses.
 * @typedef {object} LookHelpers
 * @property {{ webSocketDebuggerUrl: string }} target - the DevTools target of the page of main.
 * @property {number} deadline - the end of the smoke run, in ms since the epoch.
 * @property {(url: string, expression: string, deadline: number, awaitPromise?: boolean) => Promise<unknown>} evaluate
 * @property {(target: object, selector: string, deadline: number) => Promise<boolean>} clickMain
 * @property {(name: string, deadline: number, folder?: string) => Promise<string>} [shootMain]
 * @property {(line: string) => void} note - writes one line to the log of the run.
 */

/** The icon square at `selector`: its icon, its colour, its foreground, and whether a Lucide icon drew its svg. */
const readIcon = (selector) => `JSON.stringify((() => {
  const node = document.querySelector(${JSON.stringify(selector)})
  if (node === null) return null
  return { icon: node.dataset.icon, color: node.dataset.color, foreground: getComputedStyle(node).color, svg: node.querySelector('svg') !== null, text: node.textContent }
})())`

/** Poll `expression` (JSON text) until `accept` takes its value, for at most 15 s. */
async function poll({ target, deadline, evaluate }, expression, accept) {
  let value = null
  for (const until = Math.min(deadline, Date.now() + 15_000); Date.now() < until; await new Promise((resolve) => setTimeout(resolve, 150))) {
    value = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, expression, deadline)))
    if (value !== null && accept(value)) return { ok: true, value }
  }
  return { ok: false, value }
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

/**
 * dock.look.panel: pick the icon `bell` and the colour `#F5E663` for sample in the Settings tab, and save `looks.png`.
 * Gives undefined, or the text of the first failure.
 * @param {LookHelpers} helpers
 */
export async function pickLooks(helpers) {
  const { target, deadline, evaluate, clickMain, note } = helpers
  const page = (expression) => evaluate(target.webSocketDebuggerUrl, expression, deadline)
  const start = await poll(helpers, readIcon(`${ROW} [data-brne=look-icon]`), (value) => typeof value.color === 'string')
  note(`main looks row=${JSON.stringify(start.value)}`)
  if (!start.ok) return `main looks: the section Icons and colours has no row of sample with its icon: ${JSON.stringify(start.value)}`
  if (await clickMain(target, `${ROW} [data-brne=look-open][data-picker=icon]`, deadline) !== true) return 'main looks: the row of sample has no icon button'
  const picker = await poll(helpers, `JSON.stringify(document.querySelectorAll('${ROW} [data-brne=icon-choice]').length)`, (count) => count > 0)
  if (!picker.ok) return `main looks: the icon picker did not open with a grid of icons: ${JSON.stringify(picker.value)}`
  if (await page(typeInto(`${ROW} [data-brne=icon-search]`, 'bell')) !== true) return 'main looks: the icon picker has no search field'
  const found = await poll(helpers, `JSON.stringify([...document.querySelectorAll('${ROW} [data-brne=icon-choice]')].map((node) => node.dataset.icon))`, (names) => names.includes('bell') && names.every((name) => name.includes('bell')))
  note(`main looks search=${JSON.stringify(found.value)}`)
  if (!found.ok) return `main looks: the search "bell" does not give only icons with bell in the name: ${JSON.stringify(found.value)}`
  if (await clickMain(target, `${ROW} [data-brne=icon-choice][data-icon="bell"]`, deadline) !== true) return 'main looks: no icon bell in the grid'
  const iconed = await poll(helpers, readIcon(`${ROW} [data-brne=look-icon]`), (value) => value.icon === PICKED.icon && value.svg)
  if (!iconed.ok) return `main looks: the row of sample does not show the icon bell: ${JSON.stringify(iconed.value)}`
  if (await clickMain(target, `${ROW} [data-brne=look-open][data-picker=color]`, deadline) !== true) return 'main looks: the row of sample has no colour button'
  await poll(helpers, `JSON.stringify(document.querySelector('${ROW} [data-brne=hex-field]') !== null)`, (there) => there)
  if (await page(typeInto(`${ROW} [data-brne=hex-field]`, '#F5E663')) !== true) return 'main looks: the colour picker has no hex field'
  const colored = await poll(helpers, readIcon(`${ROW} [data-brne=look-icon]`), (value) => value.color === PICKED.color && value.icon === PICKED.icon)
  note(`main looks picked=${JSON.stringify(colored.value)}`)
  if (!colored.ok || colored.value.foreground !== PICKED.foreground) return `main looks: the row of sample does not show the icon bell on #f5e663 in Ink: ${JSON.stringify(colored.value)}`
  await helpers.shootMain?.('looks.png', deadline, LOOKS_SHOTS)
  return undefined
}

/**
 * dock.look.panel: the tile of sample shows the icon and the colour of pickLooks, and Reset in the Settings tab of the
 * page brings back the default look: the first letter of the title of sample. Gives undefined, or the text of the first
 * failure. The tile is in the Widgets tab, which must show.
 * @param {LookHelpers} helpers
 */
export async function tileLook(helpers) {
  const { target, deadline, clickMain, note } = helpers
  const tile = await poll(helpers, readIcon(TILE_ICON), (value) => value.icon === PICKED.icon && value.color === PICKED.color && value.svg)
  note(`main looks tile=${JSON.stringify(tile.value)}`)
  if (!tile.ok || tile.value.foreground !== PICKED.foreground) return `main looks: the tile of sample does not show the icon bell on #f5e663 in Ink: ${JSON.stringify(tile.value)}`
  if (await clickMain(target, `${ROW} [data-brne=look-reset]`, deadline) !== true) return 'main looks: the row of sample has no Reset'
  const reset = await poll(helpers, readIcon(TILE_ICON), (value) => value.icon === 'glyph:S' && value.text === 'S' && value.color !== PICKED.color)
  note(`main looks reset=${JSON.stringify(reset.value)}`)
  if (!reset.ok) return `main looks: Reset does not give the tile of sample its default look: ${JSON.stringify(reset.value)}`
  return undefined
}
