/**
 * Opens each story of the running Storybook in headless Chrome, in the light and the dark skin. A story fails when it
 * gives an error, draws nothing, is wider than its window of 320 points, or when its interaction test (`play`) fails.
 * Start `pnpm dev` before it.
 *
 *   node berberine/storybook/check.mjs [--shots <folder>] [--only <text in the story id>]
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'

const { values } = parseArgs({ options: { shots: { type: 'string' }, only: { type: 'string', default: '' }, url: { type: 'string', default: 'http://localhost:6016' } } })
if (values.shots !== undefined) mkdirSync(values.shots, { recursive: true })
const { entries } = await (await fetch(`${values.url}/index.json`)).json()
const ids = Object.values(entries).filter((entry) => entry.type === 'story' && entry.id.includes(values.only)).map((entry) => entry.id)
if (ids.length === 0) throw new Error(`no story has "${values.only}" in its id`)

const browser = await chromium.launch({ channel: 'chrome' })
const failures = []
for (const colorScheme of ['light', 'dark']) {
  const context = await browser.newContext({ colorScheme, viewport: { width: 320, height: 300 }, deviceScaleFactor: 2 })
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
