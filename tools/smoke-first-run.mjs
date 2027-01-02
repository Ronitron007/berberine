import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { capturePageRetry } from './smoke-capture.mjs'

export const FIRST_RUN_SHOTS = join(tmpdir(), 'berberine-first-run')
const SETUP_URL = 'dsh-app://w-main.widget/widget/setup.html'
const AGENT_NAME = 'Smoke Agent'
const AGENT_ID = 'smoke-agent'
const QUIET_MS = 8000
const PAGE_RECORD_MS = 4000

const READ_SETUP = `function () {
  const window = this.current
  return {
    pid: process.pid,
    dock: this.options.app.dock.isVisible(),
    window: window === undefined ? null : {
      visible: window.isVisible(), top: window.isAlwaysOnTop(), content: window.getContentSize(), url: window.webContents.getURL(),
      loading: window.webContents.isLoading(), title: window.getTitle(),
    },
  }
}`

export async function checkFirstRun(helpers) {
  const h = { ...helpers, record: join(helpers.home, 'berberine', 'first-run.json') }
  return await firstStart(h) ?? await walkSteps(h) ?? await laterStarts(h)
}

const soon = (h, ms = 30_000) => Math.min(h.deadline, Date.now() + ms)
const withSetup = (h, declaration) => h.withMainInstance('DesktopSetupWindow', 'open', h.deadline, declaration)
const readRecord = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null } }

async function poll(read, accept, until, gap = 250) {
  let value
  while (Date.now() < until) {
    try {
      value = await read()
      if (accept(value)) return { value, ok: true }
    } catch (error) {
      value = { error: error instanceof Error ? error.message : String(error) }
    }
    await delay(gap)
  }
  return { value, ok: false }
}

async function appType(h, pid) {
  return /type="(\w+)"/u.exec((await h.capture('lsappinfo', ['info', String(pid)])).stdout)?.[1]
}

async function checkDock(h, state, want, when) {
  const type = await appType(h, state.pid)
  h.note(`first-run dock ${when}: lsappinfo type=${String(type)} app.dock.isVisible=${String(state.dock)}`)
  if (state.dock !== want || (type === 'Foreground') !== want) return `first-run: ${when}, the Dock icon is ${want ? 'missing' : 'there'}: lsappinfo type ${String(type)}, app.dock.isVisible ${String(state.dock)}`
  return undefined
}

async function setupPage(h, until) {
  const found = await poll(async () => {
    const targets = await (await fetch(`http://127.0.0.1:${String(h.rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })).json()
    return targets.filter((item) => item?.type === 'page' && item.url === SETUP_URL && typeof item.webSocketDebuggerUrl === 'string')
  }, (pages) => pages.length === 1, until)
  return found.ok ? found.value[0] : undefined
}

const stepOf = (h, page) => h.evaluate(page.webSocketDebuggerUrl, "document.querySelector('[data-brne=setup]')?.dataset.step ?? null", soon(h, 5000))
const waitStep = (h, page, step, ms = 30_000) => poll(() => stepOf(h, page), (value) => value === step, soon(h, ms))
async function named(what, run) {
  try {
    return await run()
  } catch (error) {
    throw new Error(`first-run: ${what}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const click = (h, page, selector) => named(`click ${selector}`, () => h.evaluate(page.webSocketDebuggerUrl, `(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (node === null) return false; node.click(); return true })()`, soon(h, 5000)))

const ENDING_ANIMATIONS = "document.getAnimations().filter((item) => item.playState === 'running' && item.effect?.getComputedTiming().endTime !== Infinity).length"

async function shoot(h, page, name) {
  const seen = await h.evaluate(page.webSocketDebuggerUrl, 'document.visibilityState', soon(h, 5000))
  h.note(`first-run before the screenshot ${name}: the page is ${String(seen)}`)
  const raised = await withSetup(h, 'function () { if (!this.current.isVisible()) return false; this.options.app.focus({ steal: true }); this.current.moveTop(); return true }')
  if (raised !== true) throw new Error(`first-run: the setup window does not show before the screenshot ${name}`)
  await poll(() => h.evaluate(page.webSocketDebuggerUrl, ENDING_ANIMATIONS, soon(h, 5000)), (count) => count === 0, soon(h, 5000), 100)
  await named(`the paint before the screenshot ${name}, on a page that was ${String(seen)}`, () => h.evaluate(page.webSocketDebuggerUrl, 'new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(() => { done(true) }) }) })', soon(h, 5000), true))
  const data = await named(`the capture of ${name}`, () => withSetup(h, `async function () {
    ${capturePageRetry.toString()}
    const image = await capturePageRetry(this.current.webContents)
    return image.isEmpty() ? null : image.toPNG().toString('base64')
  }`))
  if (typeof data !== 'string') throw new Error(`first-run: the capture of ${name} is empty`)
  await mkdir(FIRST_RUN_SHOTS, { recursive: true })
  await writeFile(join(FIRST_RUN_SHOTS, `steps-${name}.png`), Buffer.from(data, 'base64'))
}

async function firstStart(h) {
  const opened = await poll(() => withSetup(h, READ_SETUP), (value) => value.window?.visible === true && value.window.url === SETUP_URL && !value.window.loading, soon(h, 90_000))
  h.note(`first-run window at the first start=${JSON.stringify(opened.value)}`)
  if (!opened.ok) return `first-run: the setup window did not open at the first start: ${JSON.stringify(opened.value)}`
  const { window } = opened.value
  if (JSON.stringify(window.content) !== '[640,560]' || window.top) return `first-run: the setup window is not a normal window of 640 by 560: ${JSON.stringify(window)}`
  const dock = await checkDock(h, opened.value, true, 'while the setup window shows')
  if (dock !== undefined) return dock
  const page = await setupPage(h, soon(h))
  if (page === undefined) return `first-run: no one page at ${SETUP_URL}`
  if (!(await waitStep(h, page, 'welcome')).ok) return 'first-run: the setup page does not show the step Welcome'
  await shoot(h, page, 'welcome')
  if (await click(h, page, '[data-brne=setup-start]') !== true) return 'first-run: no button Get started'
  if (!(await waitStep(h, page, 'pick')).ok) return 'first-run: Get started did not show the step Pick your agent'
  if (!(await poll(() => h.evaluate(page.webSocketDebuggerUrl, "document.querySelectorAll('[data-brne=setup-agent]').length", soon(h, 5000)), (count) => count > 1, soon(h))).ok) return 'first-run: the step Pick your agent shows no agents'
  await shoot(h, page, 'pick')
  await withSetup(h, 'function () { this.current.close(); return true }')
  const closed = await poll(() => withSetup(h, READ_SETUP), (value) => value.window === null && value.dock === false, soon(h, 10_000))
  if (!closed.ok) return `first-run: the close button did not close the setup window and hide the Dock icon: ${JSON.stringify(closed.value)}`
  const noDock = await checkDock(h, closed.value, false, 'after the close')
  if (noDock !== undefined) return noDock
  const skipped = await poll(() => readRecord(h.record), (value) => value?.status === 'skipped', soon(h, PAGE_RECORD_MS))
  h.note(`first-run record after the close=${JSON.stringify(skipped.value)}`)
  if (!skipped.ok || skipped.value.step !== 'pick') return `first-run: after the close at the step Pick your agent, the page did not write skipped at that step in ${String(PAGE_RECORD_MS)} ms: ${JSON.stringify(skipped.value)}`
  return undefined
}

async function reopen(h) {
  await h.withMenuBar(h.deadline, "function () { this.contextMenu.items.find((item) => item.label === 'Setup Guide…').click(); return true }")
  const page = await setupPage(h, soon(h))
  if (page === undefined) return { failed: 'first-run: the menu item Setup Guide… did not open the setup window' }
  await h.withMenuBar(h.deadline, 'function () { this.open(); return true }')
  const panel = await poll(async () => {
    const targets = await (await fetch(`http://127.0.0.1:${String(h.rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })).json()
    return targets.find((item) => item?.type === 'page' && item.url === h.mainPageUrl)
  }, (value) => value !== undefined, soon(h))
  if (!panel.ok) return { failed: 'first-run: no page of the panel' }
  await h.evaluate(panel.value.webSocketDebuggerUrl, "window.dispatchEvent(new Event('berberine-panel-connect-tab')); true", soon(h, 5000))
  const button = await poll(() => h.evaluate(panel.value.webSocketDebuggerUrl, "(() => { const node = document.querySelector('[data-brne=setup-guide]'); if (node === null) return false; node.click(); return true })()", soon(h, 5000)), (value) => value === true, soon(h))
  if (!button.ok) return { failed: 'first-run: the Connect tab has no button Setup guide' }
  await delay(1000)
  const count = (await setupPage(h, soon(h, 3000))) === undefined ? 'not one' : 'one'
  const state = await withSetup(h, READ_SETUP)
  h.note(`first-run reopen pages=${count} state=${JSON.stringify(state)}`)
  if (count !== 'one' || state.window?.visible !== true) return { failed: `first-run: the button Setup guide did not show the one setup window: ${JSON.stringify(state)}` }
  return { page }
}

const READ_TEACH = `(() => ({
  title: document.querySelector('[data-brne=setup-step-widgets] h1')?.textContent ?? null,
  loading: document.querySelector('[data-brne=setup-widgets-loading]') !== null,
  none: document.querySelector('[data-brne=setup-widgets-none]') !== null,
  cards: [...document.querySelectorAll('[data-brne=setup-widget]')].map((card) => ({ slug: card.dataset.widget, picked: card.dataset.picked })),
}))()`

async function walkSteps(h) {
  const { page, failed } = await reopen(h)
  if (failed !== undefined) return failed
  if (!(await waitStep(h, page, 'welcome')).ok) return 'first-run: the opened setup window does not start at Welcome'
  await click(h, page, '[data-brne=setup-start]')
  const other = await poll(() => click(h, page, '[data-brne=setup-agent][data-app=other]'), (value) => value === true, soon(h))
  if (!other.ok) return 'first-run: no row Other MCP agent'
  if (!(await waitStep(h, page, 'connect')).ok) return 'first-run: Other MCP agent did not show the step Connect'
  const typed = await h.evaluate(page.webSocketDebuggerUrl, `(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true })
    const input = document.querySelector('[data-brne=custom-name]')
    if (input === null) return false
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(AGENT_NAME)})
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`, soon(h, 5000))
  if (typed !== true) return 'first-run: the step Connect has no name field for Other MCP agent'
  const copied = await poll(() => click(h, page, '[data-brne=copy-custom-json]'), (value) => value === true, soon(h, 10_000))
  if (!copied.ok) return 'first-run: no Copy button of the JSON entry'
  const waiting = await poll(() => h.evaluate(page.webSocketDebuggerUrl, `document.querySelector('[data-brne=custom-agent][data-app=${AGENT_ID}]')?.dataset.state ?? null`, soon(h, 5000)), (value) => value === 'waiting', soon(h))
  if (!waiting.ok) return `first-run: the row of ${AGENT_ID} does not wait for the first call: ${JSON.stringify(waiting.value)}`
  await shoot(h, page, 'connect')
  const listed = await h.adapterToolsList(AGENT_ID, soon(h))
  h.note(`first-run tools/list of ${AGENT_ID}=${JSON.stringify(listed)}`)
  if (!listed.names.includes('widget_list')) return `first-run: the fixed path did not answer tools/list: ${JSON.stringify(listed)}`
  const connected = await poll(() => h.evaluate(page.webSocketDebuggerUrl, "document.querySelector('[data-brne=setup-restart]')?.dataset.state ?? null", soon(h, 5000)), (value) => value === 'connected', soon(h))
  if (!connected.ok) return `first-run: the first call did not show Connected on the step Connect: ${JSON.stringify(connected.value)}`
  await shoot(h, page, 'connected')
  await click(h, page, '[data-brne=setup-restarted]')
  if (!(await waitStep(h, page, 'widgets')).ok) return 'first-run: Continue did not show the step Teach'
  const teach = await poll(() => h.evaluate(page.webSocketDebuggerUrl, READ_TEACH, soon(h, 5000)), (value) => value?.loading === false && (value.none || value.cards.length > 0), soon(h))
  h.note(`first-run step Teach=${JSON.stringify(teach.value)}`)
  if (!teach.ok || teach.value.title !== 'Teach my agent to use these widgets') return `first-run: the step Teach does not show its list: ${JSON.stringify(teach.value)}`
  const { cards } = teach.value
  if (cards.some((card) => card.picked !== 'true' || card.slug === 'sample' || card.slug === 'main')) return `first-run: the step Teach must pick each widget at the start, with no sample and no main: ${JSON.stringify(cards)}`
  await shoot(h, page, 'widgets')
  await click(h, page, '[data-brne=setup-widgets-next]')
  if (!(await waitStep(h, page, 'ask')).ok) return 'first-run: Continue did not show the step Ask'
  const text = await h.evaluate(page.webSocketDebuggerUrl, "document.querySelector('[data-brne=setup-request-text]')?.textContent ?? ''", soon(h, 5000))
  const missing = cards.filter(({ slug }) => !text.includes(`${slug} ("`)).map(({ slug }) => slug)
  if (!text.includes('Please save these rules') || missing.length > 0 || text.includes('Now get the memories') !== cards.length > 0) return `first-run: the text to copy does not have the rules and the picked widgets: ${JSON.stringify({ missing, text })}`
  const askedOff = () => h.evaluate(page.webSocketDebuggerUrl, "document.querySelector('[data-brne=setup-asked]')?.disabled ?? null", soon(h, 5000))
  if (await askedOff() !== true) return 'first-run: Done of the step Ask is on before the copy'
  await shoot(h, page, 'ask')
  await click(h, page, '[data-brne=setup-request-copy]')
  if (!(await poll(askedOff, (value) => value === false, soon(h, 5000))).ok) return 'first-run: the copy did not turn Done of the step Ask on'
  await click(h, page, '[data-brne=setup-asked]')
  if (!(await waitStep(h, page, 'done')).ok) return 'first-run: Done of the step Ask did not show Done'
  const keys = await poll(() => h.evaluate(page.webSocketDebuggerUrl, "document.querySelector('[data-brne=setup-switcher]')?.textContent ?? null", soon(h, 5000)), (value) => value !== null, soon(h, 10_000))
  h.note(`first-run switcher line=${JSON.stringify(keys.value)}`)
  if (keys.value !== 'To switch widgets, hold ⌃⌥, press →, and let go.') return `first-run: the step Done does not tell the keys of the switcher: ${JSON.stringify(keys.value)}`
  await shoot(h, page, 'done')
  await click(h, page, '[data-brne=setup-back]')
  if (!(await waitStep(h, page, 'ask')).ok) return 'first-run: Back of the step Done did not show the step Ask'
  await click(h, page, '[data-brne=setup-asked]')
  if (!(await waitStep(h, page, 'done')).ok) return 'first-run: Done of the step Ask did not work again after Back'
  const done = await poll(() => readRecord(h.record), (value) => value?.status === 'done', soon(h, 10_000))
  if (!done.ok) return `first-run: Done did not write done: ${JSON.stringify(done.value)}`
  await click(h, page, '[data-brne=setup-finish]')
  const finished = await poll(() => withSetup(h, READ_SETUP), (value) => value.window === null && value.dock === false, soon(h, 10_000))
  if (!finished.ok) return `first-run: Finish did not close the setup window and hide the Dock icon: ${JSON.stringify(finished.value)}`
  await delay(6000)
  if (readRecord(h.record)?.status !== 'done') return `first-run: the record changed after Finish: ${JSON.stringify(readRecord(h.record))}`
  return undefined
}

async function quietStart(h, what) {
  const failed = await h.restartApp(h.deadline)
  if (failed !== undefined) return `first-run: ${what}: ${failed}`
  const loaded = await poll(() => h.withMenuBar(h.deadline, 'function () { const panel = this.panel; return panel !== undefined && !panel.webContents.isLoading() && panel.webContents.getURL() !== "" }'), (value) => value === true, soon(h, 90_000))
  if (!loaded.ok) return `first-run: ${what}: the panel did not load: ${JSON.stringify(loaded.value)}`
  await delay(QUIET_MS)
  const state = await withSetup(h, READ_SETUP)
  h.note(`first-run ${what}=${JSON.stringify(state)}`)
  if (state.window !== null) return `first-run: ${what}: a setup window opened: ${JSON.stringify(state.window)}`
  return checkDock(h, state, false, what)
}

async function laterStarts(h) {
  const before = readFileSync(h.record, 'utf8')
  const second = await quietStart(h, 'the start with the record')
  if (second !== undefined) return second
  if (readFileSync(h.record, 'utf8') !== before) return 'first-run: the start with the record changed the record'
  rmSync(h.record)
  writeFileSync(join(h.home, 'berberine', 'connect-seen'), '')
  const third = await quietStart(h, 'the start with the old marker')
  if (third !== undefined) return third
  const record = existsSync(h.record) ? readRecord(h.record) : null
  h.note(`first-run record of the old home=${JSON.stringify(record)}`)
  if (record?.status !== 'skipped') return `first-run: the start with the old marker did not write skipped: ${JSON.stringify(record)}`
  return undefined
}
