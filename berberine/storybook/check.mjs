/**
 * Opens each story of the running Storybook in headless Chrome, in the light and the dark skin. A story fails when it
 * gives an error, draws nothing, is wider than its window of 320 points, or when its interaction test (`play`) fails.
 * Then the check presses the real Tab key. The control that gets the focus must show a mark of 2 px (`design.depth`).
 * Start `pnpm dev` before it.
 *
 *   node berberine/storybook/check.mjs [--shots <folder>] [--only <text in the story id>]
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'

/** The first and the last time zone of the day, one for each skin, so a date that shifts fails in one of them. */
const TIME_ZONE = { light: 'Pacific/Kiritimati', dark: 'Pacific/Pago_Pago' }
/**
 * The parts of before `kit_components.base`: `outline-none` in their classes hides the focus mark. Each part leaves this
 * list when it gets its mark. A part in the list that shows its mark fails the check, so the list can not go stale.
 */
const NO_FOCUS_MARK = new Set([
  'type-input', 'choose-checkbox', 'choose-combobox', 'choose-select', 'choose-slider', 'choose-switch',
  'move-tabs', 'popups-dialog', 'popups-popover', 'charts-chart',
  // The control in this one story is an Input.
  'popups-tooltip--on-a-field',
])

const { values } = parseArgs({ options: { shots: { type: 'string' }, only: { type: 'string', default: '' }, url: { type: 'string', default: 'http://localhost:6016' } } })
if (values.shots !== undefined) mkdirSync(values.shots, { recursive: true })
const { entries } = await (await fetch(`${values.url}/index.json`)).json()
const ids = Object.values(entries).filter((entry) => entry.type === 'story' && entry.id.includes(values.only)).map((entry) => entry.id)
if (ids.length === 0) throw new Error(`no story has "${values.only}" in its id`)

/** Whether the control that the Tab key reaches shows a focus mark. Undefined for a story with no control to reach. */
async function focusMark(page) {
  // A test can end with the focus on the last control, and then Tab leaves the page and comes back.
  for (let press = 0; press < 3; press += 1) {
    await page.keyboard.press('Tab')
    await page.waitForTimeout(250)
    const mark = await page.evaluate(() => {
      const control = document.activeElement
      if (control === null || control === document.body || control.closest('#storybook-root') === null) return undefined
      // The focus of a SegmentedControl is on a hidden radio, so an element around the control can show the mark.
      for (let element = control, steps = 0; element !== null && steps < 3; element = element.parentElement, steps += 1) {
        const style = getComputedStyle(element)
        if (style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2) return true
      }
      return false
    })
    if (mark !== undefined) return mark
  }
  return undefined
}

const browser = await chromium.launch({ channel: 'chrome' })
const failures = []
for (const colorScheme of ['light', 'dark']) {
  const context = await browser.newContext({ colorScheme, timezoneId: TIME_ZONE[colorScheme], viewport: { width: 320, height: 300 }, deviceScaleFactor: 2 })
  for (const id of ids) {
    const page = await context.newPage()
    const problems = []
    page.on('pageerror', (error) => { problems.push(error.message) })
    page.on('console', (message) => { if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) problems.push(`${message.text()} ${message.location().url}`) })
    // `storyRendered` comes after the interaction test. A test that fails gives its own event in its place.
    await page.addInitScript(() => {
      let channel
      Object.defineProperty(globalThis, '__STORYBOOK_ADDONS_CHANNEL__', {
        configurable: true,
        get: () => channel,
        set: (next) => {
          channel = next
          next.on('storyRendered', () => { globalThis.storyEnd ??= {} })
          for (const event of ['playFunctionThrewException', 'unhandledErrorsWhilePlaying', 'storyThrewException', 'storyErrored', 'storyMissing']) {
            next.on(event, (detail) => { globalThis.storyEnd = { problem: `${event}: ${String([detail].flat()[0]?.message ?? detail?.title ?? detail)}` } })
          }
        },
      })
    })
    await page.goto(`${values.url}/iframe.html?id=${id}&viewMode=story`)
    await page.waitForFunction(() => globalThis.storyEnd !== undefined, undefined, { timeout: 30_000 }).catch(() => { problems.push('the story did not end in 30 s') })
    const end = await page.evaluate(() => globalThis.storyEnd)
    if (end?.problem !== undefined) problems.push(end.problem)
    await page.evaluate(() => document.fonts.ready)
    const seen = await page.evaluate(() => {
      const root = document.querySelector('#storybook-root > *')
      return { failed: document.body.classList.contains('sb-show-errordisplay'), parts: root?.querySelectorAll('*').length ?? 0, width: document.documentElement.scrollWidth }
    })
    if (seen.failed) problems.push(await page.locator('#error-message').innerText())
    if (seen.parts === 0) problems.push('draws nothing')
    if (seen.width > 320) problems.push(`is ${seen.width} points wide`)
    const unmarked = NO_FOCUS_MARK.has(id.split('--')[0]) || NO_FOCUS_MARK.has(id)
    const marked = await focusMark(page)
    if (marked !== undefined && marked === unmarked) problems.push(marked ? 'shows a focus mark now: take it out of NO_FOCUS_MARK' : 'the real Tab key gives no focus mark')
    if (values.shots !== undefined) await page.screenshot({ path: join(values.shots, `${id}.${colorScheme}.png`) })
    if (problems.length > 0) failures.push(`${id} (${colorScheme}): ${problems.join(' | ').slice(0, 400)}`)
    await page.close()
  }
  await context.close()
}
await browser.close()
for (const failure of failures) console.error(failure)
console.log(`storybook check: ${ids.length} stories in 2 skins, ${failures.length} failed`)
process.exitCode = failures.length === 0 ? 0 : 1
