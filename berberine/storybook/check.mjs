import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'

const TIME_ZONE = { light: 'Pacific/Kiritimati', dark: 'Pacific/Pago_Pago' }
const LOCALE = { light: 'en-US', dark: 'de-DE' }
const MOTION = { light: 'no-preference', dark: 'reduce' }

const LEAST_TARGET = 24
const LEAST_DENSITY = 0.875
const POPUP_FOLLOWS_MS = 400

const DEFAULT_SKIN = JSON.parse(readFileSync(new URL('../shell/src/skin/default.json', import.meta.url), 'utf8')).name

const { values } = parseArgs({ options: { shots: { type: 'string' }, only: { type: 'string', default: '' }, skin: { type: 'string', default: DEFAULT_SKIN }, url: { type: 'string', default: 'http://localhost:6016' } } })
if (values.shots !== undefined) mkdirSync(values.shots, { recursive: true })
const { entries } = await (await fetch(`${values.url}/index.json`)).json()
const ids = Object.values(entries).filter((entry) => entry.type === 'story' && entry.id.includes(values.only)).map((entry) => entry.id)
if (ids.length === 0) throw new Error(`no story has "${values.only}" in its id`)

async function tabIn(page) {
  for (let press = 0; press < 3; press += 1) {
    await page.keyboard.press('Tab')
    await page.waitForTimeout(250)
    if (await page.evaluate(() => document.activeElement?.closest('#storybook-root') != null)) return
  }
}

function focusMarks(page) {
  return page.evaluate(() => {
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
      if (control.tabIndex < 0 && (control.closest('[aria-hidden=true]') !== null || control.closest('[role=tablist], [role=toolbar], [role=radiogroup]') === null)) continue
      control.focus({ preventScroll: false })
      if (document.activeElement !== control || !control.matches(':focus-visible')) continue
      const name = `${control.tagName.toLowerCase()} "${(control.getAttribute('aria-label') ?? control.textContent ?? '').trim().slice(0, 30)}"`
      const marked = around(control).slice(0, 3).find((element) => {
        const style = getComputedStyle(element)
        return style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2
      })
      if (marked === undefined) problems.add(`${name} shows no focus mark`)
      else if (cut(marked)) problems.add(`the focus mark of ${name} is cut off`)
    }
    still.remove()
    return [...problems]
  })
}

function movements(page) {
  return page.evaluate(() => {
    const MOVES = /^(?:all|transform|translate|scale|rotate|offset.*|inset.*|top|right|bottom|left|(?:min-|max-)?(?:width|height)|margin.*|padding.*|gap)$/
    const listOf = (value) => value.split(/,\s*/)
    const moving = new Set()
    for (const element of document.querySelectorAll('body *:not(.sb-wrapper, .sb-wrapper *)')) {
      const { transitionProperty, transitionDuration } = getComputedStyle(element)
      const times = listOf(transitionDuration)
      const property = listOf(transitionProperty).find((one, at) => MOVES.test(one) && Number.parseFloat(times[at % times.length]) > 0)
      if (property !== undefined) moving.add(`${element.getAttribute('data-brne') ?? element.getAttribute('data-slot') ?? element.tagName.toLowerCase()} moves (${property}) with less motion on`)
    }
    return [...moving]
  })
}

function smallTargets(page) {
  return page.evaluate(async ([least, density, settle]) => {
    document.body.style.setProperty('--spacing', `${density * 0.25}rem`)
    await new Promise((settled) => { setTimeout(settled, settle) })
    const small = new Set()
    for (const control of document.querySelectorAll(':is(#storybook-root, [popover], [role=dialog]) :is(button, summary, input:not([type=hidden]), [role=button], [role=tab], [role=option], [role=menuitem], [role=checkbox], [role=switch], [role=radio])')) {
      if (control.closest('[data-brne=closable-tabs-list]')?.querySelector('[data-dragging]')) continue
      control.scrollIntoView({ block: 'center', inline: 'center' })
      const { left, top, width, height } = control.getBoundingClientRect()
      const [x, y] = [left + width / 2, top + height / 2]
      const label = control.closest('label') ?? (control.id === '' ? null : document.querySelector(`label[for="${CSS.escape(control.id)}"]`))
      const card = control.dataset.covers === 'card' ? control.parentElement : null
      const own = (across, down) => { const at = document.elementFromPoint(across, down); return at !== null && (control.contains(at) || label?.contains(at) === true || card?.contains(at) === true) }
      if (width < 2 || height < 2 || !own(x, y)) continue
      const steps = (across, down) => { let far = 0; while (far < least && own(x + across * (far + 0.25), y + down * (far + 0.25))) far += 0.5; return far }
      const [wide, high] = [steps(-1, 0) + steps(1, 0), steps(0, -1) + steps(0, 1)]
      if (wide < least - 1 || high < least - 1) small.add(`${control.getAttribute('data-brne') ?? control.getAttribute('data-slot') ?? control.tagName.toLowerCase()} takes a click on ${wide} by ${high} points only`)
    }
    document.body.style.removeProperty('--spacing')
    return [...small]
  }, [LEAST_TARGET, LEAST_DENSITY, POPUP_FOLLOWS_MS])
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
    await page.goto(`${values.url}/iframe.html?id=${id}&viewMode=story&globals=skin:${values.skin}`)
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
    if (MOTION[colorScheme] === 'reduce') problems.push(...await movements(page))
    problems.push(...await focusMarks(page), ...await smallTargets(page))
    if (problems.length > 0) failures.push(`${id} (${colorScheme}): ${problems.join(' | ').slice(0, 400)}`)
    await page.close()
  }
  await context.close()
}
await browser.close()
for (const failure of failures) console.error(failure)
console.log(`storybook check: ${ids.length} stories in the skin ${values.skin}, light and dark, ${failures.length} failed`)
process.exitCode = failures.length === 0 ? 0 : 1
