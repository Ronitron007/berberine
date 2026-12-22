/**
 * The setup window at the first start (spec `first_run`, parts `first_run.wizard.window`, `first_run.wizard.first_start`,
 * and `first_run.wizard.reopen`) for the check DSH_SMOKE_FIRST_RUN=1 of `tools/smoke-desktop.mjs`. The run starts with
 * no record `first-run.json`, no marker `connect-seen`, and no `BERBERINE_FIRST_RUN=off`. This module is not a check by
 * itself: the smoke check calls it with its helpers.
 *
 * The first start must open the setup window of 640 by 560 on the setup page, not on top, with the Dock icon. The close
 * button at the step Pick your agent must hide the Dock icon, and the page must write `skipped` at that step. The menu
 * item "Setup Guide…" and the button Setup guide of the Connect tab must open one window. The check then walks the steps
 * with a stub custom agent, whose first call goes through the fixed path. After the first call, the first request and its
 * Copy button must show in the scroll region with no scroll. Done must write `done`, and Finish must close
 * the window. A second start with the record must open no window. A third start with the marker and no record must open
 * no window and write `skipped`. The check saves `steps-<name>.png` for each step in `$TMPDIR/berberine-first-run/`.
 * @module tools/smoke-first-run
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { capturePageRetry } from './smoke-capture.mjs'

/** The folder of the screenshots of DSH_SMOKE_FIRST_RUN. */
export const FIRST_RUN_SHOTS = join(tmpdir(), 'berberine-first-run')
/** `SETUP_URL` of `apps/desktop/src/berberine-setup-window.ts`. */
const SETUP_URL = 'dsh-app://w-main.widget/widget/setup.html'
/** The name of the stub custom agent, and its ID (`first_run.agents.custom`). */
const AGENT_NAME = 'Smoke Agent'
const AGENT_ID = 'smoke-agent'
/** The time that a start with no first start waits for a setup window that must not come. */
const QUIET_MS = 8000
/** Less than `CLOSE_GRACE_MS` of Electron main: a record in this time comes from the page. */
const PAGE_RECORD_MS = 4000

/** Read the setup window in Electron main: the window, its page, the Dock, and the pid. */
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

/**
 * The check. `helpers` gives the functions of the smoke check: `withMainInstance`, `withMenuBar`, `evaluate`, `capture`,
 * `adapterToolsList`, `restartApp`, `pressMainTab`, and `note`, and the values `deadline`, `home`, `rendererPort`, and
 * `mainPageUrl`. Gives the failure text, or undefined.
 */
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

/** The type of the app in `lsappinfo`: `Foreground` with a Dock icon, `UIElement` with none. */
async function appType(h, pid) {
  return /type="(\w+)"/u.exec((await h.capture('lsappinfo', ['info', String(pid)])).stdout)?.[1]
}

/** The Dock icon shows (`want` true) or not, as app.dock.isVisible() and lsappinfo both say. Gives the failure text. */
async function checkDock(h, state, want, when) {
  const type = await appType(h, state.pid)
  h.note(`first-run dock ${when}: lsappinfo type=${String(type)} app.dock.isVisible=${String(state.dock)}`)
  if (state.dock !== want || (type === 'Foreground') !== want) return `first-run: ${when}, the Dock icon is ${want ? 'missing' : 'there'}: lsappinfo type ${String(type)}, app.dock.isVisible ${String(state.dock)}`
  return undefined
}

/** The renderer page of the setup window. */
async function setupPage(h, until) {
  const found = await poll(async () => {
    const targets = await (await fetch(`http://127.0.0.1:${String(h.rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })).json()
    return targets.filter((item) => item?.type === 'page' && item.url === SETUP_URL && typeof item.webSocketDebuggerUrl === 'string')
  }, (pages) => pages.length === 1, until)
  return found.ok ? found.value[0] : undefined
}

/** The step of the wizard, as `data-step` of the page gives it, or null. */
const stepOf = (h, page) => h.evaluate(page.webSocketDebuggerUrl, "document.querySelector('[data-brne=setup]')?.dataset.step ?? null", soon(h, 5000))
const waitStep = (h, page, step, ms = 30_000) => poll(() => stepOf(h, page), (value) => value === step, soon(h, ms))
/** Give the error of a debugger call the name of its step, so a failed run tells which call stopped. */
async function named(what, run) {
  try {
    return await run()
  } catch (error) {
    throw new Error(`first-run: ${what}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const click = (h, page, selector) => named(`click ${selector}`, () => h.evaluate(page.webSocketDebuggerUrl, `(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (node === null) return false; node.click(); return true })()`, soon(h, 5000)))

/**
 * The animations of the step that end: an endless one, such as the pulse of the wait for a widget, never ends, so the
 * screenshot does not wait for it.
 */
const ENDING_ANIMATIONS = "document.getAnimations().filter((item) => item.playState === 'running' && item.effect?.getComputedTiming().endTime !== Infinity).length"

/** Save `steps-<name>.png` of the setup window after the animations of the step end and the page paints again. */
async function shoot(h, page, name) {
  await poll(() => h.evaluate(page.webSocketDebuggerUrl, ENDING_ANIMATIONS, soon(h, 5000)), (count) => count === 0, soon(h, 5000), 100)
  await named(`the paint before the screenshot ${name}`, () => h.evaluate(page.webSocketDebuggerUrl, 'new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(() => { done(true) }) }) })', soon(h, 5000), true))
  const data = await named(`the capture of ${name}`, () => withSetup(h, `async function () {
    ${capturePageRetry.toString()}
    const image = await capturePageRetry(this.current.webContents)
    return image.isEmpty() ? null : image.toPNG().toString('base64')
  }`))
  if (typeof data !== 'string') throw new Error(`first-run: the capture of ${name} is empty`)
  await mkdir(FIRST_RUN_SHOTS, { recursive: true })
  await writeFile(join(FIRST_RUN_SHOTS, `steps-${name}.png`), Buffer.from(data, 'base64'))
}

/**
 * The first start: the setup window opens by itself with the Dock icon. The close button at the step Pick your agent
 * closes it, the Dock icon goes away, and the page writes `skipped` at that step.
 */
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
  // The close button of the title bar: a close of the BrowserWindow, which ends the page with pagehide.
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

/** Open the setup window again from the menu item, then from the button of the Connect tab, which shows the same window. */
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

/** Walk Welcome, Choose your chat app, Connect, More ideas, and Done with the stub custom agent, then Finish. */
async function walkSteps(h) {
  const { page, failed } = await reopen(h)
  if (failed !== undefined) return failed
  if (!(await waitStep(h, page, 'welcome')).ok) return 'first-run: the opened setup window does not start at Welcome'
  await click(h, page, '[data-brne=setup-start]')
  const other = await poll(() => click(h, page, '[data-brne=setup-agent][data-app=other]'), (value) => value === true, soon(h))
  if (!other.ok) return 'first-run: no row Other MCP agent'
  if (!(await waitStep(h, page, 'connect')).ok) return 'first-run: Other MCP agent did not show the step Connect'
  // A copy keeps the agent. The stub of the clipboard keeps the clipboard of this Mac as it is.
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
  // first_run.wizard.first_request: the first call shows Connected, the request stays, and the step stays on Connect.
  const connected = await poll(() => h.evaluate(page.webSocketDebuggerUrl, "document.querySelector('[data-brne=setup-state]')?.dataset.state ?? null", soon(h, 5000)), (value) => value === 'connected', soon(h))
  if (!connected.ok) return `first-run: the first call did not show Connected on the step Connect: ${JSON.stringify(connected.value)}`
  if (await h.evaluate(page.webSocketDebuggerUrl, "document.querySelector('[data-brne=setup-request-text]') !== null", soon(h, 5000)) !== true) return 'first-run: the step Connect does not keep the first request after the first call'
  // The request and its Copy button show in the scroll region of the window with no scroll.
  const inView = await h.evaluate(page.webSocketDebuggerUrl, `(() => {
    const box = document.querySelector('[data-brne=setup-scroll]')?.getBoundingClientRect()
    const copy = document.querySelector('[data-brne=setup-request-copy]')?.getBoundingClientRect()
    const text = document.querySelector('[data-brne=setup-request-text]')?.getBoundingClientRect()
    if (box === undefined || copy === undefined || text === undefined) return { ok: false }
    const inside = (r) => r.top >= box.top && r.bottom <= box.bottom
    return { ok: inside(text) && inside(copy), box: [box.top, box.bottom], text: [text.top, text.bottom], copy: [copy.top, copy.bottom] }
  })()`, soon(h, 5000))
  if (inView?.ok !== true) return `first-run: the first request is not in view with no scroll: ${JSON.stringify(inView)}`
  await shoot(h, page, 'connected')
  await click(h, page, '[data-brne=setup-more]')
  if (!(await waitStep(h, page, 'try')).ok) return 'first-run: More ideas did not show the step More ideas'
  await shoot(h, page, 'try')
  await click(h, page, '[data-brne=setup-made]')
  if (!(await waitStep(h, page, 'done')).ok) return 'first-run: I made a widget did not show Done'
  await shoot(h, page, 'done')
  const done = await poll(() => readRecord(h.record), (value) => value?.status === 'done', soon(h, 10_000))
  if (!done.ok) return `first-run: Done did not write done: ${JSON.stringify(done.value)}`
  await click(h, page, '[data-brne=setup-finish]')
  const finished = await poll(() => withSetup(h, READ_SETUP), (value) => value.window === null && value.dock === false, soon(h, 10_000))
  if (!finished.ok) return `first-run: Finish did not close the setup window and hide the Dock icon: ${JSON.stringify(finished.value)}`
  // After the time of the record of Electron main, the record must still be done.
  await delay(6000)
  if (readRecord(h.record)?.status !== 'done') return `first-run: the record changed after Finish: ${JSON.stringify(readRecord(h.record))}`
  return undefined
}

/** Start the app again, and wait the quiet time after its panel loaded. No setup window may open. */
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

/** A second start with the record, and a third start with the old marker and no record. */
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
