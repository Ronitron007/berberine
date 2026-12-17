/**
 * Opens each story of the running Storybook in headless Chrome, in the light and the dark skin. A story fails when it
 * gives an error, draws nothing, is wider than its window of 320 points, or when its interaction test (`play`) fails.
 * Then the check presses the real Tab key, and gives the focus to each control after it. Each one must show a mark of 2 px
 * (`design.depth`), and no box around it may cut the mark off.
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
/** One skin has another language and "Reduce motion", so a text in fixed English and a motion that never stops fail in it. */
const LOCALE = { light: 'en-US', dark: 'de-DE' }
const MOTION = { light: 'no-preference', dark: 'reduce' }
/**
 * The parts of before `kit_components.base`: `outline-none` in their classes hides the focus mark. Each part leaves this
 * list when it gets its mark. A part in the list that shows its mark fails the check, so the list can not go stale.
 * A trigger of a Popover with a `title` has the look of its page, so it is not in the list.
 */
const NO_FOCUS_MARK = [
  '[data-slot=input]', '[data-slot=checkbox]', '[data-slot=switch]', '[data-slot=tabs-trigger]', '[data-slot=tabs-content]', '[data-slot=chart] svg',
  '[data-brne=combobox-input]', '[data-brne=select-trigger]', '[data-brne=slider-thumb] input', '[data-brne=dialog-trigger]', '[data-brne=dialog-close]', '[data-brne=popover-trigger]:not([title])',
]

const { values } = parseArgs({ options: { shots: { type: 'string' }, only: { type: 'string', default: '' }, url: { type: 'string', default: 'http://localhost:6016' } } })
if (values.shots !== undefined) mkdirSync(values.shots, { recursive: true })
const { entries } = await (await fetch(`${values.url}/index.json`)).json()
const ids = Object.values(entries).filter((entry) => entry.type === 'story' && entry.id.includes(values.only)).map((entry) => entry.id)
if (ids.length === 0) throw new Error(`no story has "${values.only}" in its id`)

/** Presses the real Tab key until it is in the story. A test can end on the last control, and then Tab leaves the page and comes back. */
async function tabIn(page) {
  for (let press = 0; press < 3; press += 1) {
    await page.keyboard.press('Tab')
    await page.waitForTimeout(250)
    if (await page.evaluate(() => document.activeElement?.closest('#storybook-root') != null)) return
  }
}

/** Gives the focus to each control of the story, as the Tab key does, and tells which one shows no whole focus mark. */
function focusMarks(page) {
  return page.evaluate((noMark) => {
    const still = document.head.appendChild(document.createElement('style'))
    still.textContent = '*, *::before, *::after { transition: none !important; animation: none !important }'
    const around = (element) => element === null || element === document.body ? [] : [element, ...around(element.parentElement)]
    const cut = (element) => {
      const style = getComputedStyle(element)
      const room = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset) - 0.5
      const mark = element.getBoundingClientRect()
      for (const box of around(element.parentElement)) {
        const { overflow, position } = getComputedStyle(box)
        const { left, top } = box.getBoundingClientRect()
        const [x, y] = [left + box.clientLeft, top + box.clientTop]
        // A side that can still scroll is not the end of the content.
        if (overflow !== 'visible' && room > 0 && (
          (box.scrollTop <= 0 && mark.top - room < y) || (box.scrollTop + box.clientHeight >= box.scrollHeight - 1 && mark.bottom + room > y + box.clientHeight)
          || (box.scrollLeft <= 0 && mark.left - room < x) || (box.scrollLeft + box.clientWidth >= box.scrollWidth - 1 && mark.right + room > x + box.clientWidth)
        )) return true
        if (position === 'fixed' || box.matches(':popover-open, :modal')) return false
      }
      return false
    }
    const problems = new Set()
    for (const control of document.querySelectorAll('#storybook-root :is(a[href], button, input, select, textarea, [contenteditable=true], [tabindex])')) {
      // The arrow keys reach the other tabs of a bar and the other controls of a Toolbar, which have the tabindex -1.
      if (control.tabIndex < 0 && (control.closest('[aria-hidden=true]') !== null || control.closest('[role=tablist], [role=toolbar], [role=radiogroup]') === null)) continue
      control.focus({ preventScroll: false })
      if (document.activeElement !== control || !control.matches(':focus-visible')) continue
      const name = `${control.tagName.toLowerCase()} "${(control.getAttribute('aria-label') ?? control.textContent ?? '').trim().slice(0, 30)}"`
      // The focus of a SegmentedControl is on a hidden radio, so an element around the control can show the mark.
      const marked = around(control).slice(0, 3).find((element) => {
        const style = getComputedStyle(element)
        return style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2
      })
      const old = noMark.find((selector) => control.matches(selector))
      if (old !== undefined) { if (marked !== undefined) problems.add(`${old} shows a focus mark now: take it out of NO_FOCUS_MARK`) }
      else if (marked === undefined) problems.add(`${name} shows no focus mark`)
      else if (cut(marked)) problems.add(`the focus mark of ${name} is cut off`)
    }
    still.remove()
    return [...problems]
  }, NO_FOCUS_MARK)
}

const browser = await chromium.launch({ channel: 'chrome' })
const failures = []
for (const colorScheme of ['light', 'dark']) {
  const context = await browser.newContext({ colorScheme, timezoneId: TIME_ZONE[colorScheme], locale: LOCALE[colorScheme], reducedMotion: MOTION[colorScheme], viewport: { width: 320, height: 300 }, deviceScaleFactor: 2 })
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
    await tabIn(page)
    if (values.shots !== undefined) await page.screenshot({ path: join(values.shots, `${id}.${colorScheme}.png`) })
    problems.push(...await focusMarks(page))
    if (problems.length > 0) failures.push(`${id} (${colorScheme}): ${problems.join(' | ').slice(0, 400)}`)
    await page.close()
  }
  await context.close()
}
await browser.close()
for (const failure of failures) console.error(failure)
console.log(`storybook check: ${ids.length} stories in 2 skins, ${failures.length} failed`)
process.exitCode = failures.length === 0 ? 0 : 1
