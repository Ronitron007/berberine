/**
 * The window check of the units `ui_sdk.select` and `ui_sdk.controls` (spec `ui_sdk`, `ui_sdk.select`,
 * `ui_sdk.controls`, `ui_sdk.value`, `ui_sdk.surface`): the controls of UI SDK in real widget windows of the dev app. tools/smoke-desktop.mjs runs it with DSH_SMOKE_UISDK=1 and
 * gives it its helpers. An MCP client installs the test widgets of tools/fixtures/ui-sdk-widgets.mjs with
 * widget_install, and the check drives each window with the DevTools protocol: Input.dispatchKeyEvent,
 * Input.dispatchMouseEvent with the button down for 80 ms, and Runtime.evaluate for each read. It finds each part by
 * its data-brne names and its ARIA roles. A key needs focus in the window, so the check turns on the focus emulation of
 * DevTools before the first key. It reads the host state with widget_describe and writes it with widget_call.
 * - The widget uisdk-shell renders in the shared shell with three Selects: Tone for host state, Mode for a $variable
 *   with an action, and Size for a filter of the page. Each bound value must show. The window must be 320 by 300.
 *   Tab must reach the Tone trigger. Enter must open the list with the focus on the selected item, ArrowDown must move
 *   one item, and Enter must choose it: the list closes, the focus goes back to the trigger, and widget_describe gives
 *   the new tone. A click must open the list at the top of the window inside the window. End must go to the last item,
 *   and Escape must close the list with the value kept and the focus on the trigger. A click on an item must choose
 *   it, and the action must write the host state. Tab in the open list must close it and move the focus to the next
 *   trigger. A widget_call write must show in Tone within 1 s. A choice in Mode must run its action. The list of Size,
 *   near the bottom of the window, must open above its trigger, inside the window.
 * - The widget uisdk-page has a page from widget_template. Its library extends the shell library and adds Picker,
 *   which imports @berberine/shell/ui/select.tsx. The install must pass the page gates with 0 warnings. A choice
 *   with the keys must write the host state, a widget_call write must show within 1 s, and a click must choose in
 *   Picker.
 * - The widgets uisdk-controls (shared shell) and uisdk-controls-page (a page from widget_template, as it is) render the
 *   Combobox, the Slider, the Dialog, and the Popover of the catalog. In each window: typed text must filter the options
 *   of the Tone Combobox, and Enter must choose the match and write the host state. ArrowRight and ArrowLeft must change
 *   the Slider, one run of the action for each key. A drag of the thumb over 5 steps must show the moving value and run
 *   the action one time. A widget_call write must show in the Combobox and in the Slider within 1 s. A click must open
 *   the Dialog in the window, a Button in it must run its action with the Dialog still open, and Escape, the close
 *   button, and a press on the backdrop must close it. After a scroll to the bottom, the list of the Size Combobox and
 *   the Popover must stay in the window, and the Popover must open above its trigger. Escape must close the Dialog and
 *   the Popover with the focus back on the trigger, and a press outside must close the Popover.
 * - Each page must have 0 console errors and 0 program errors. Each securitypolicyviolation event must be the eval
 *   probe of zod 4: the blocked URI eval, at the line and column of a script of the start load where zod runs
 *   `new Function("")`.
 * A failed install of the test gate with a stall (`widget.gate_stall`) runs one more time. The reload of a page, which
 * installs the listeners of the check, waits for the first load of the window.
 * The check writes results.json and the screenshots in $TMPDIR/berberine-ui-sdk-parts/. It gives undefined when
 * each step passes, or the reason of the first failed step.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { INITIAL_STATE, writeControlsPage, writeControlsShell, writeSelectPage, writeSelectShell } from './fixtures/ui-sdk-widgets.mjs'

/** The folder of results.json and the screenshots. */
const OUT = join(tmpdir(), 'berberine-ui-sdk-parts')
const SHELL_SLUG = 'uisdk-shell'
const PAGE_SLUG = 'uisdk-page'
const CONTROLS_SLUG = 'uisdk-controls'
const CONTROLS_PAGE_SLUG = 'uisdk-controls-page'
/** The size of a widget window in points (`WINDOW_DEFAULTS` of berberine/widgets). */
const WINDOW = { w: 320, h: 300 }
/** The time limit of a host write: from the start of widget_call to the new text in the trigger. */
const HOST_WRITE_MS = 1000
/** The time limit of one DevTools command. A session of a page that went away gets no answer. */
const SEND_MS = 10_000

/** The read of the page: each Select, the open list, the focus, the text, and the diagnostics of the page. */
const READ = `JSON.stringify((() => {
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  const active = document.activeElement
  const activeOption = active?.getAttribute('role') === 'option' ? active : (active?.getAttribute('aria-activedescendant') ? document.getElementById(active.getAttribute('aria-activedescendant')) : null)
  const selects = [...document.querySelectorAll('[data-brne=select]')].map((root) => {
    const trigger = root.querySelector('[data-brne=select-trigger]')
    return { label: root.firstElementChild?.textContent ?? null, text: root.querySelector('[data-brne=select-value]')?.textContent ?? null,
      expanded: trigger?.getAttribute('aria-expanded') ?? null, role: trigger?.getAttribute('role') ?? null, focused: active === trigger, box: box(trigger) }
  })
  const lists = [...document.querySelectorAll('[data-brne=select-content]')]
    .filter((el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0)
    .map((el) => ({ box: box(el), role: el.getAttribute('role'),
      items: [...el.querySelectorAll('[role=option]')].map((item) => ({ text: item.textContent, selected: item.getAttribute('aria-selected') === 'true', current: item === activeOption, box: box(item) })) }))
  const stats = Object.fromEntries([...document.querySelectorAll('[data-brne=stat]')].map((el) => [el.firstElementChild?.textContent ?? '', el.querySelector('[data-brne=stat-value]')?.textContent ?? '']))
  return { selects, lists, active: active === document.body ? 'body' : (active?.getAttribute('data-brne') ?? active?.getAttribute('role') ?? active?.tagName ?? null),
    activeText: active?.textContent?.slice(0, 40) ?? null, text: document.body.innerText, vw: innerWidth, vh: innerHeight, scrollY: Math.round(scrollY),
    dw: window.__dw ? { state: window.__dw.state, errors: window.__dw.errors } : null, errors: window.__uisdkErrors ?? null, stats }
})())`

/** Installed before each load: the listeners of the errors and of the securitypolicyviolation events. */
const PRELOAD = `window.__uisdkCsp = []
window.__uisdkErrors = []
addEventListener('error', (event) => { window.__uisdkErrors.push('error ' + String(event.message)) })
addEventListener('unhandledrejection', (event) => { window.__uisdkErrors.push('rejection ' + String(event.reason)) })
{ const original = console.error; console.error = (...args) => { window.__uisdkErrors.push('console.error ' + args.map(String).join(' ').slice(0, 300)); original.apply(console, args) } }
document.addEventListener('securitypolicyviolation', (event) => {
  window.__uisdkCsp.push({ directive: event.effectiveDirective, blockedURI: event.blockedURI, sourceFile: event.sourceFile, line: event.lineNumber, column: event.columnNumber })
})
`

/**
 * Each securitypolicyviolation event, with the script of the start load that has the eval probe of zod 4 at its place.
 * The event names only the scheme of a dsh-app:// script, so the read looks at its line and column in each script and
 * module preload that the page names: zod runs `new Function("")` in a `try` there (`ui_sdk_spike.openui.csp`). An
 * event at another place, or from a lazy chunk, finds no script.
 */
const CSP_READ = `(async () => {
  const urls = [...new Set([...document.querySelectorAll('script[src]')].map((el) => el.src).concat([...document.querySelectorAll('link[rel=modulepreload][href]')].map((el) => el.href)))]
  const texts = await Promise.all(urls.map(async (url) => { try { return { url, lines: (await (await fetch(url)).text()).split('\\n') } } catch { return { url, lines: [] } } }))
  return JSON.stringify(window.__uisdkCsp.map((event) => {
    const found = texts.map(({ url, lines }) => ({ url, near: (lines[event.line - 1] ?? '').slice(Math.max(0, event.column - 100), event.column + 40) }))
      .find(({ near }) => near.includes('Function') && /new [\\w$]+\\(""\\)/.test(near))
    return { ...event, script: found?.url ?? null, near: found?.near ?? '' }
  }))
})()`

/** The read of the controls of `ui_sdk.controls`: each Combobox, the Slider, the Dialog, the Popover, and the stats. */
const CONTROLS_READ = `JSON.stringify((() => {
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  const shown = (el) => el !== null && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0
  const active = document.activeElement
  const combos = [...document.querySelectorAll('[data-brne=combobox]')].map((root) => {
    const input = root.querySelector('[data-brne=combobox-input]')
    return { label: root.firstElementChild?.textContent ?? null, value: input?.value ?? null, role: input?.getAttribute('role') ?? null, expanded: input?.getAttribute('aria-expanded') ?? null,
      focused: input !== null && active === input, box: box(input), trigger: box(root.querySelector('[data-brne=combobox-trigger]')) }
  })
  const highlighted = active?.getAttribute('aria-activedescendant') ? document.getElementById(active.getAttribute('aria-activedescendant')) : null
  const lists = [...document.querySelectorAll('[data-brne=combobox-content]')].filter(shown).map((el) => ({ box: box(el),
    items: [...el.querySelectorAll('[role=option]')].filter((item) => item.getBoundingClientRect().height > 0).map((item) => ({ text: item.textContent, highlighted: item === highlighted || item.hasAttribute('data-highlighted'), box: box(item) })) }))
  const sliderRoot = document.querySelector('[data-brne=slider]')
  const thumbInput = sliderRoot?.querySelector('[role=slider]') ?? null
  const thumb = sliderRoot?.querySelector('[data-brne=slider-thumb]') ?? null
  const slider = sliderRoot ? { value: thumbInput?.getAttribute('aria-valuetext') ?? null, shown: sliderRoot.querySelector('[data-brne=slider-value]')?.textContent ?? null,
    focused: thumbInput !== null && active === thumbInput, thumb: box(thumb), track: box(thumb?.parentElement ?? null), name: thumbInput?.getAttribute('aria-labelledby') ? document.getElementById(thumbInput.getAttribute('aria-labelledby'))?.textContent ?? null : null } : null
  const popup = (name) => {
    const trigger = document.querySelector('[data-brne=' + name + '-trigger]')
    const content = [...document.querySelectorAll('[data-brne=' + name + '-content]')].find(shown) ?? null
    return { trigger: box(trigger), triggerText: trigger?.textContent ?? null, triggerFocused: trigger !== null && active === trigger, open: content !== null, box: box(content),
      role: content?.getAttribute('role') ?? null, text: content?.innerText ?? '', focusInside: content !== null && content.contains(active),
      buttons: content === null ? [] : [...content.querySelectorAll('[data-brne=button]')].map((el) => ({ text: el.textContent, box: box(el) })) }
  }
  const stats = Object.fromEntries([...document.querySelectorAll('[data-brne=stat]')].map((el) => [el.firstElementChild?.textContent ?? '', el.querySelector('[data-brne=stat-value]')?.textContent ?? '']))
  return { combos, lists, slider, dialog: popup('dialog'), popover: popup('popover'), stats,
    active: active === document.body ? 'body' : (active?.getAttribute('data-brne') ?? active?.getAttribute('role') ?? active?.tagName ?? null),
    text: document.body.innerText, vw: innerWidth, vh: innerHeight, scrollY: Math.round(scrollY),
    dw: window.__dw ? { state: window.__dw.state, errors: window.__dw.errors } : null, errors: window.__uisdkErrors ?? null }
})())`

const KEYS = {
  Enter: { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  ArrowRight: { code: 'ArrowRight', windowsVirtualKeyCode: 39 },
  ArrowLeft: { code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
  Tab: { code: 'Tab', windowsVirtualKeyCode: 9 },
  Escape: { code: 'Escape', windowsVirtualKeyCode: 27 },
  ArrowDown: { code: 'ArrowDown', windowsVirtualKeyCode: 40 },
  End: { code: 'End', windowsVirtualKeyCode: 35 },
}

/** The frames that the page draws in 500 ms. A window that draws no frames runs no transition, so a list never closes. */
const FRAMES = 'new Promise((resolve) => { let count = 0; const start = performance.now(); const next = () => { count += 1; if (performance.now() - start < 500) requestAnimationFrame(next); else resolve(count) }; requestAnimationFrame(next) })'

const openList = (value) => (value?.lists?.length === 1 ? value.lists[0] : undefined)
const current = (value) => openList(value)?.items?.find((item) => item.current)?.text ?? null
const inWindow = (box, value) => box !== null && box.x >= 0 && box.y >= 0 && box.x + box.w <= value.vw && box.y + box.h <= value.vh
const closedOn = (value, index) => value.lists.length === 0 && value.selects[index] !== undefined && value.selects[index].expanded !== 'true'

/** A failed step: the check stops at the first one. */
class StepFailed extends Error {}

/**
 * Run the check. `h` holds the helpers of tools/smoke-desktop.mjs: `deadline`, `mcpClient`, `widgetUrl`,
 * `rendererPort`, `cdpSession`, and `note`.
 */
export async function checkUiSdkParts(h) {
  mkdirSync(join(OUT, 'shots'), { recursive: true })
  const t0 = Date.now()
  const results = { started: new Date(t0).toISOString(), steps: [] }
  const save = () => { writeFileSync(join(OUT, 'results.json'), `${JSON.stringify(results, null, 1)}\n`) }
  /** Record a step. When `ok` is false, the check stops with the name of the step. */
  const expect = (name, ok, data = {}) => {
    results.steps.push({ name, ok: Boolean(ok), at: Date.now() - t0, ...data })
    h.note(`uisdk ${ok ? 'PASS' : 'FAIL'} ${name} ${JSON.stringify(data).slice(0, 600)}`)
    save()
    if (!ok) throw new StepFailed(`uisdk: ${name}: ${JSON.stringify(data).slice(0, 600)}`)
  }
  const soon = (ms) => Math.min(h.deadline, Date.now() + ms)

  const call = await h.mcpClient(h.deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const describe = async (slug) => (await tool('widget_describe', { slug })).body?.state
  /**
   * widget_install, one more time after a stall of the test gate (`widget.gate_stall`). While the kit of a new profile
   * starts, a page install gives kit-unavailable at once (`kit.gates`), so the install runs again for up to 60 s.
   */
  const install = async (dir, name) => {
    let answer = await tool('widget_install', { dir })
    const kitWait = soon(60_000)
    while (answer.isError && answer.body?.error?.code === 'kit-unavailable' && Date.now() < kitWait) {
      await delay(2000)
      answer = await tool('widget_install', { dir })
    }
    const stalled = (value) => value.isError && value.body?.error?.gate === 'test' && (value.body?.error?.diagnostics ?? []).some((line) => String(line).startsWith('stall:'))
    if (stalled(answer)) {
      results.steps.push({ name: `${name}: the test gate stalled, so the install runs one more time`, ok: true, at: Date.now() - t0, error: answer.body?.error })
      answer = await tool('widget_install', { dir })
    }
    return answer
  }

  /** The DevTools target of the window page of `slug` at its widget origin. */
  async function page(slug, mode) {
    const url = h.widgetUrl(slug, mode)
    while (Date.now() < h.deadline) {
      try {
        const targets = await (await fetch(`http://127.0.0.1:${String(h.rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })).json()
        const match = targets.find((target) => target?.type === 'page' && target.url === url && typeof target.webSocketDebuggerUrl === 'string')
        if (match !== undefined) return match
      } catch { /* the list is not ready */ }
      await delay(200)
    }
    throw new StepFailed(`uisdk: no window at ${url}`)
  }

  /** One DevTools session on the page of a window, with the keys, the mouse, the reads, and the screenshots. */
  async function driver(target, tag) {
    const session = await h.cdpSession(target.webSocketDebuggerUrl, h.deadline)
    const send = async (method, params) => {
      const timer = new AbortController()
      const late = delay(SEND_MS, undefined, { signal: timer.signal }).then(() => { throw new StepFailed(`uisdk: ${tag}: no answer to ${method} in ${String(SEND_MS)} ms`) }, () => undefined)
      try {
        return await Promise.race([session.send(method, params), late])
      } finally {
        timer.abort()
      }
    }
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Page.addScriptToEvaluateOnNewDocument', { source: PRELOAD })
    const evalValue = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))?.result?.value
    const read = async () => JSON.parse(String(await evalValue(READ)))
    /** Read the page until `accept` takes the value, or `ms` ends. */
    const until = async (accept, ms = 8000, every = 20, readWith = read) => {
      const end = soon(ms)
      let last
      while (Date.now() < end) {
        try {
          last = await readWith()
          if (accept(last)) return { ok: true, value: last, at: Date.now() }
        } catch (error) {
          last = { error: error instanceof Error ? error.message : String(error) }
        }
        await delay(every)
      }
      return { ok: false, value: last }
    }
    const key = async (name) => {
      const info = KEYS[name]
      const base = { key: name, code: info.code, windowsVirtualKeyCode: info.windowsVirtualKeyCode, nativeVirtualKeyCode: info.windowsVirtualKeyCode }
      await send('Input.dispatchKeyEvent', { type: info.text === undefined ? 'rawKeyDown' : 'keyDown', ...base, ...(info.text === undefined ? {} : { text: info.text, unmodifiedText: info.text }) })
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    }
    /** A click as a person makes it: the button stays down for 80 ms. */
    const click = async (box) => {
      const x = Math.round(box.x + box.w / 2)
      const y = Math.round(box.y + box.h / 2)
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
      await delay(80)
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 })
    }
    const shot = async (name) => {
      const image = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(OUT, 'shots', `${tag}-${name}.png`), Buffer.from(image.data, 'base64'))
    }
    /**
     * Load the page again with the listeners of PRELOAD, and wait until the program shows `count` Selects. The reload
     * waits for the first load of the window: a reload during that load aborts it, and the window counts a failed load.
     */
    const loadUntil = async (accept, readWith = read) => {
      const end = soon(15000)
      while (Date.now() < end && await evalValue("document.readyState === 'complete' && window.__dw?.state === 'ready'").catch(() => false) !== true) await delay(100)
      await delay(300)
      await send('Page.reload', { ignoreCache: false })
      // Only the new document has the listeners of PRELOAD, so a read of the old document does not pass.
      const stop = soon(15000)
      let last
      while (Date.now() < stop) {
        try {
          last = await readWith()
          if (last.errors !== null && last.dw?.state === 'ready' && accept(last)) return { ok: true, value: last, at: Date.now() }
        } catch (error) {
          last = { error: error instanceof Error ? error.message : String(error) }
        }
        await delay(100)
      }
      return { ok: false, value: last }
    }
    const load = (count) => loadUntil((value) => value.selects.length === count && value.selects.every((select) => (select.text ?? '') !== ''))
    /** Text as a person types it, into the element with the focus. */
    const type = async (text) => { await send('Input.insertText', { text }) }
    /** A drag with the left button from `from` along `points`, with a pause after each move, and a release at the end. */
    const drag = async (from, points, between) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y })
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', buttons: 1, clickCount: 1 })
      for (const [index, point] of points.entries()) {
        await delay(60)
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, button: 'left', buttons: 1 })
        await between?.(index)
      }
      await delay(60)
      const last = points.at(-1) ?? from
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: last.x, y: last.y, button: 'left', buttons: 0, clickCount: 1 })
    }
    /** The console errors, the program errors, and each securitypolicyviolation event that is not the zod probe. */
    const problems = async () => {
      const value = await read()
      const csp = JSON.parse(String(await evalValue(CSP_READ)))
      const zod = (event) => event.blockedURI === 'eval' && /^script-src/.test(String(event.directive)) && event.script !== null
      return { errors: value.errors ?? ['no error listener'], programErrors: value.dw?.errors ?? ['no diagnostics'], csp: csp.filter((event) => !zod(event)), zodProbes: csp.filter(zod).length }
    }
    return { session, send, evalValue, read, until, key, click, shot, load, loadUntil, type, drag, problems }
  }

  /**
   * The check of the four controls of `ui_sdk.controls` in the window of `slug`, with the program CONTROLS_PROGRAM.
   * `tag` names the window in the steps: shell or page.
   */
  async function checkControls(slug, mode, tag) {
    const c = await driver(await page(slug, mode), tag)
    const read = async () => JSON.parse(String(await c.evalValue(CONTROLS_READ)))
    const until = (accept, ms = 8000, every = 20) => c.until(accept, ms, every, read)
    const ready = await c.loadUntil((value) => value.combos.length === 2 && value.combos.every((combo) => (combo.value ?? '') !== '') && value.slider !== null && value.slider.value !== null
      && value.dialog.trigger !== null && value.popover.trigger !== null, read)
    expect(`${tag}: the program renders two Comboboxes, the Slider, the Dialog, and the Popover from their lazy chunks`, ready.ok, { value: ready.value })
    const rest = ready.value
    expect(`${tag}: each control shows its value and its label`, rest.combos.map((combo) => combo.value).join() === 'Neutral,M' && rest.combos.every((combo) => combo.role === 'combobox')
      && rest.combos.map((combo) => combo.label).join() === 'Tone,Size' && rest.slider.value === String(INITIAL_STATE.level) && rest.slider.name === 'Level'
      && rest.dialog.triggerText === 'Details' && rest.popover.triggerText === 'More' && !rest.dialog.open && !rest.popover.open,
    { combos: rest.combos, slider: rest.slider, dialog: rest.dialog.triggerText, popover: rest.popover.triggerText })
    expect(`${tag}: the window is 320 by 300`, rest.vw === WINDOW.w && rest.vh === WINDOW.h, { vw: rest.vw, vh: rest.vh })
    await c.shot('controls-rest')
    await c.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    const start = await describe(slug)

    // The Combobox: typed text filters the options by label, and Enter chooses the first match.
    await c.evalValue("window.scrollTo(0, 0); const input = document.querySelector('[data-brne=combobox-input]'); input.focus(); input.select(); true")
    await c.type('fo')
    const filtered = await until((value) => value.lists.length === 1 && value.lists[0].items.map((item) => item.text).join() === 'Formal', 3000)
    expect(`${tag}: typed text filters the options of the Tone Combobox, and its list stays in the window`,
      filtered.ok && filtered.value.combos[0].expanded === 'true' && filtered.value.lists[0].items[0].highlighted && inWindow(filtered.value.lists[0].box, filtered.value),
      { list: filtered.value?.lists, input: filtered.value?.combos?.[0] })
    await c.shot('combobox-filtered')
    await c.key('Enter')
    const chosen = await until((value) => value.lists.length === 0 && value.combos[0].value === 'Formal' && value.stats.Saved === 'formal', 8000)
    const afterCombo = await describe(slug)
    expect(`${tag}: Enter chooses the match, the action writes the host state, and the focus stays in the field`,
      chosen.ok && chosen.value.combos[0].focused && afterCombo?.tone === 'formal' && afterCombo?.changes === start.changes + 1,
      { input: chosen.value?.combos?.[0], active: chosen.value?.active, state: afterCombo })
    let started = Date.now()
    const toneWrite = await tool('widget_call', { slug, action: 'setTone', args: { tone: 'terse' }, requestId: `uisdk-${tag}-tone-${String(started)}` })
    const toneShown = await until((value) => value.combos[0].value === 'Terse', 8000, 10)
    expect(`${tag}: a widget_call write shows in the Tone Combobox within ${String(HOST_WRITE_MS)} ms`, !toneWrite.isError && toneShown.ok && toneShown.at - started <= HOST_WRITE_MS,
      { ms: toneShown.ok ? toneShown.at - started : null, value: toneShown.value?.combos?.[0]?.value, error: toneWrite.body?.error })

    // The Slider: each arrow key is one commit and one run of the action.
    await c.evalValue("document.querySelector('[data-brne=slider] [role=slider]').focus(); true")
    let before = await describe(slug)
    await c.key('ArrowRight')
    const right = await until((value) => value.slider.value === String(before.level + 1) && value.stats.Level === String(before.level + 1), 8000)
    await c.key('ArrowLeft')
    const left = await until((value) => value.slider.value === String(before.level) && value.stats.Level === String(before.level), 8000)
    const afterKeys = await describe(slug)
    expect(`${tag}: ArrowRight and ArrowLeft change the Slider, and each key runs the action one time`,
      right.ok && left.ok && left.value.slider.focused && afterKeys?.level === before.level && afterKeys?.changes === before.changes + 2,
      { right: right.value?.slider, left: left.value?.slider, state: afterKeys })

    // A drag of the thumb over 5 steps: the thumb shows each step while it moves, and the action runs one time.
    before = await describe(slug)
    const placed = await read()
    const track = placed.slider.track
    const thumb = placed.slider.thumb
    const stepPx = track.w / 10
    const from = { x: Math.round(thumb.x + thumb.w / 2), y: Math.round(track.y + track.h / 2) }
    const points = [1, 2, 3, 4, 5].map((steps) => ({ x: Math.round(from.x + steps * stepPx), y: from.y }))
    const during = []
    await c.drag(from, points, async (index) => {
      if (index !== 2) return
      const value = await read()
      during.push({ shown: value.slider.value, changes: (await describe(slug))?.changes })
    })
    const dropped = await until((value) => value.slider.value === String(before.level + 5) && value.stats.Level === String(before.level + 5), 8000)
    // A run at each move would arrive within this time too.
    await delay(1000)
    const afterDrag = await describe(slug)
    expect(`${tag}: a drag of the thumb over 5 steps shows each step while it moves and runs the action one time`,
      dropped.ok && during[0]?.shown === String(before.level + 3) && during[0]?.changes === before.changes && afterDrag?.level === before.level + 5 && afterDrag?.changes === before.changes + 1,
      { during, slider: dropped.value?.slider, before, after: afterDrag, from, stepPx })
    started = Date.now()
    const levelWrite = await tool('widget_call', { slug, action: 'setLevel', args: { level: 9 }, requestId: `uisdk-${tag}-level-${String(started)}` })
    const levelShown = await until((value) => value.slider.value === '9', 8000, 10)
    expect(`${tag}: a widget_call write shows in the Slider within ${String(HOST_WRITE_MS)} ms`, !levelWrite.isError && levelShown.ok && levelShown.at - started <= HOST_WRITE_MS,
      { ms: levelShown.ok ? levelShown.at - started : null, value: levelShown.value?.slider?.value, error: levelWrite.body?.error })

    // The Dialog: a click opens it in the window. A Button inside runs its action, and the box stays open. Escape, the
    // close button, and a press on the backdrop close it. After Escape, the focus goes back to the trigger.
    await c.evalValue('window.scrollTo(0, 0); true')
    await delay(100)
    let state = await read()
    await c.click(state.dialog.trigger)
    const dialogOpen = await until((value) => value.dialog.open && value.dialog.buttons.length === 1, 3000)
    await delay(200)
    const dialogShown = await read()
    expect(`${tag}: a click opens the Dialog in the window, with its title, its children, and the focus inside`,
      dialogOpen.ok && dialogShown.dialog.role === 'dialog' && dialogShown.dialog.text.includes('Tone details') && dialogShown.dialog.text.includes('Saved tone terse')
      && dialogShown.dialog.focusInside && inWindow(dialogShown.dialog.box, dialogShown), { dialog: dialogShown.dialog, vw: dialogShown.vw, vh: dialogShown.vh })
    await c.shot('dialog-open')
    before = await describe(slug)
    await c.click(dialogShown.dialog.buttons[0].box)
    const bumped = await until((value) => value.stats.Bumps === String(before.bumps + 1), 8000)
    await delay(300)
    const stillOpen = await read()
    const afterBump = await describe(slug)
    expect(`${tag}: a Button in the Dialog runs its action, and the Dialog stays open`, bumped.ok && stillOpen.dialog.open && afterBump?.bumps === before.bumps + 1,
      { open: stillOpen.dialog.open, state: afterBump })
    await c.key('Escape')
    const dialogEscaped = await until((value) => !value.dialog.open && value.dialog.triggerFocused, 3000)
    expect(`${tag}: Escape closes the Dialog, and the focus goes back to its trigger`, dialogEscaped.ok, { dialog: dialogEscaped.value?.dialog, active: dialogEscaped.value?.active })
    state = await read()
    await c.click(state.dialog.trigger)
    await until((value) => value.dialog.open, 3000)
    await delay(200)
    await c.evalValue("document.querySelector('[data-brne=dialog-close]').focus(); true")
    await c.key('Enter')
    const dialogClosed = await until((value) => !value.dialog.open, 3000)
    state = await read()
    await c.click(state.dialog.trigger)
    await until((value) => value.dialog.open, 3000)
    await delay(200)
    await c.click({ x: 2, y: WINDOW.h - 6, w: 4, h: 4 })
    const dialogOutside = await until((value) => !value.dialog.open, 3000)
    expect(`${tag}: the close button and a press on the backdrop close the Dialog`, dialogClosed.ok && dialogOutside.ok,
      { closeButton: dialogClosed.ok, backdrop: dialogOutside.ok, dialog: dialogOutside.value?.dialog })

    // Near the bottom of the window: the list of the Size Combobox and the Popover stay in the window.
    await c.evalValue('window.scrollTo(0, document.scrollingElement.scrollHeight); true')
    await delay(200)
    state = await read()
    const sizeTrigger = state.combos[1].box
    await c.click(state.combos[1].trigger)
    const sizeOpen = await until((value) => value.lists.length === 1 && value.lists[0].items.length === 6, 3000)
    await delay(200)
    const sizeShown = await read()
    expect(`${tag}: the list of the Size Combobox near the bottom stays in the window`,
      sizeOpen.ok && sizeTrigger.y + sizeTrigger.h > WINDOW.h / 2 && inWindow(sizeShown.lists[0]?.box ?? null, sizeShown),
      { trigger: sizeTrigger, list: sizeShown.lists[0]?.box, scrollY: state.scrollY })
    await c.shot('combobox-bottom')
    await c.key('Escape')
    const sizeEscaped = await until((value) => value.lists.length === 0 && value.combos[1].value === 'M', 3000)
    expect(`${tag}: Escape closes the list of the Size Combobox and keeps its value`, sizeEscaped.ok, { combos: sizeEscaped.value?.combos })

    state = await read()
    const moreTrigger = state.popover.trigger
    await c.click(moreTrigger)
    const popoverOpen = await until((value) => value.popover.open, 3000)
    await delay(200)
    const popoverShown = await read()
    expect(`${tag}: a click opens the Popover near the bottom above its trigger, in the window, with its children`,
      popoverOpen.ok && moreTrigger.y + moreTrigger.h > WINDOW.h / 2 && popoverShown.popover.box !== null && popoverShown.popover.box.y + popoverShown.popover.box.h <= moreTrigger.y + 1
      && inWindow(popoverShown.popover.box, popoverShown) && popoverShown.popover.text.includes('Level is 9'),
      { trigger: moreTrigger, popover: popoverShown.popover })
    await c.shot('popover-bottom')
    await c.key('Escape')
    const popoverEscaped = await until((value) => !value.popover.open && value.popover.triggerFocused, 3000)
    expect(`${tag}: Escape closes the Popover, and the focus goes back to its trigger`, popoverEscaped.ok, { popover: popoverEscaped.value?.popover, active: popoverEscaped.value?.active })
    state = await read()
    await c.click(state.popover.trigger)
    await until((value) => value.popover.open, 3000)
    await delay(200)
    await c.click({ x: 2, y: 2, w: 4, h: 4 })
    const popoverOutside = await until((value) => !value.popover.open, 3000)
    expect(`${tag}: a press outside closes the Popover`, popoverOutside.ok, { popover: popoverOutside.value?.popover })

    const found = await c.problems()
    expect(`${tag}: the controls give no console error, no program error, and no securitypolicyviolation event other than the eval probe of zod 4`,
      found.errors.length === 0 && found.programErrors.length === 0 && found.csp.length === 0, found)
    await c.shot('controls-final')
    c.session.close()
  }

  const work = await mkdtemp(join(tmpdir(), 'berberine-ui-sdk-parts-'))
  try {
    // The widget in the shared shell.
    let started = Date.now()
    const shellInstall = await install(writeSelectShell(join(work, SHELL_SLUG), SHELL_SLUG), 'shell')
    expect('shell: widget_install passes', !shellInstall.isError, { ms: Date.now() - started, error: shellInstall.body?.error, warnings: shellInstall.body?.warnings })
    const a = await driver(await page(SHELL_SLUG, 'shell'), 'shell')
    const ready = await a.load(3)
    expect('shell: the program renders three Selects', ready.ok, { value: ready.value })
    const rest = ready.value
    const frames = await a.evalValue(FRAMES)
    expect('shell: the window draws frames', frames > 10, { framesIn500ms: frames })
    expect('shell: the window is 320 by 300', rest.vw === WINDOW.w && rest.vh === WINDOW.h, { vw: rest.vw, vh: rest.vh })
    expect('shell: each trigger is a combobox with its label', rest.selects.every((select) => select.role === 'combobox') && rest.selects.map((select) => select.label).join() === 'Tone,Mode,Size', { selects: rest.selects })
    expect('shell: each bound value shows', rest.selects.map((select) => select.text).join() === 'Neutral,auto,M' && rest.stats.Saved === 'neutral', { texts: rest.selects.map((select) => select.text), stats: rest.stats })
    await a.shot('rest')
    await a.send('Emulation.setFocusEmulationEnabled', { enabled: true })

    // The keys: Tab to the Tone trigger, Enter opens, ArrowDown moves, Enter chooses.
    await a.evalValue('document.activeElement?.blur(); window.scrollTo(0, 0); true')
    const tabs = []
    for (let index = 0; index < 4; index += 1) {
      await a.key('Tab')
      const value = await a.read()
      tabs.push(String(value.active))
      if (value.selects[0].focused) break
    }
    expect('shell: Tab reaches the Tone trigger', (await a.read()).selects[0].focused, { tabs })
    await a.key('Enter')
    const keyOpen = await a.until((value) => openList(value) !== undefined && current(value) !== null, 3000)
    expect('shell: Enter opens the Tone list with the focus on the selected item', keyOpen.ok && keyOpen.value.selects[0].expanded === 'true' && current(keyOpen.value) === 'Neutral' && openList(keyOpen.value).role === 'listbox',
      { current: current(keyOpen.value), expanded: keyOpen.value?.selects?.[0]?.expanded, list: openList(keyOpen.value) })
    await a.key('ArrowDown')
    const down1 = await a.until((value) => current(value) === 'Warm', 2000)
    await a.key('ArrowDown')
    const down2 = await a.until((value) => current(value) === 'Formal', 2000)
    expect('shell: ArrowDown moves one item at each key', down1.ok && down2.ok, { first: current(down1.value), second: current(down2.value) })
    await a.key('Enter')
    const keyChose = await a.until((value) => closedOn(value, 0) && value.stats.Saved === 'formal', 8000)
    const afterKeys = await describe(SHELL_SLUG)
    expect('shell: Enter chooses the item, the action writes the host state, and the focus goes back to the trigger',
      keyChose.ok && keyChose.value.selects[0].text === 'Formal' && keyChose.value.selects[0].focused && afterKeys?.tone === 'formal' && afterKeys?.changes === INITIAL_STATE.changes + 1,
      { text: keyChose.value?.selects?.[0]?.text, active: keyChose.value?.active, state: afterKeys })

    // The mouse: a click opens the Tone list at the top of the window. End goes to the last item. Escape closes it.
    await a.evalValue('window.scrollTo(0, 0); true')
    let state = await a.read()
    await a.click(state.selects[0].box)
    const clickOpen = await a.until((value) => openList(value) !== undefined, 3000)
    await delay(200)
    const top = await a.read()
    expect('shell: a click opens the Tone list, and the list of a trigger at the top stays in the window', clickOpen.ok && openList(top) !== undefined && inWindow(openList(top).box, top),
      { trigger: state.selects[0].box, list: openList(top)?.box, vw: top.vw, vh: top.vh })
    await a.shot('tone-open-top')
    await a.key('End')
    const end = await a.until((value) => current(value) === 'Detailed', 2000)
    const lastItem = openList(end.value)?.items?.find((item) => item.text === 'Detailed')
    const listBox = openList(end.value)?.box
    expect('shell: End goes to the last item, and the list scrolls it into view', end.ok && lastItem !== undefined && lastItem.box.y >= listBox.y && lastItem.box.y + lastItem.box.h <= listBox.y + listBox.h + 1,
      { current: current(end.value), item: lastItem?.box, list: listBox })
    await a.key('Escape')
    const escaped = await a.until((value) => closedOn(value, 0), 3000)
    expect('shell: Escape closes the list, keeps the value, and the focus goes back to the trigger', escaped.ok && escaped.value.selects[0].text === 'Formal' && escaped.value.selects[0].focused,
      { text: escaped.value?.selects?.[0]?.text, active: escaped.value?.active })

    // A click on an item chooses it, and the action writes the host state.
    state = await a.read()
    await a.click(state.selects[0].box)
    await a.until((value) => openList(value) !== undefined, 3000)
    await delay(200)
    const warm = openList(await a.read())?.items?.find((item) => item.text === 'Warm')
    if (warm !== undefined) await a.click(warm.box)
    const mouseChose = await a.until((value) => closedOn(value, 0) && value.stats.Saved === 'warm', 8000)
    const afterClick = await describe(SHELL_SLUG)
    expect('shell: a click on an item chooses it, the action writes the host state, and the focus goes back to the trigger',
      warm !== undefined && mouseChose.ok && mouseChose.value.selects[0].text === 'Warm' && mouseChose.value.selects[0].focused && afterClick?.tone === 'warm' && afterClick?.changes === INITIAL_STATE.changes + 2,
      { item: warm?.box ?? null, text: mouseChose.value?.selects?.[0]?.text, active: mouseChose.value?.active, state: afterClick })

    // Tab in the open list closes it and moves the focus to the next trigger, in the order of the page.
    await a.evalValue("document.querySelector('[data-brne=select-trigger]').focus(); true")
    await a.key('Enter')
    const tabOpen = await a.until((value) => openList(value) !== undefined, 3000)
    await a.key('Tab')
    const tabbed = await a.until((value) => closedOn(value, 0) && value.selects[1].focused, 3000)
    await a.key('Tab')
    const tabbed2 = await a.until((value) => value.selects[2].focused, 3000)
    expect('shell: Tab in the open list closes it, keeps the value, and moves the focus to the next trigger', tabOpen.ok && tabbed.ok && tabbed.value.selects[0].text === 'Warm' && tabbed2.ok,
      { active: tabbed.value?.active, text: tabbed.value?.selects?.[0]?.text, next: tabbed2.value?.active })

    // A host write over widget_call shows in the Tone Select, whose value is a Query field.
    started = Date.now()
    const written = await tool('widget_call', { slug: SHELL_SLUG, action: 'setTone', args: { tone: 'terse' }, requestId: `uisdk-${String(started)}` })
    const refreshed = await a.until((value) => value.selects[0].text === 'Terse', 8000, 10)
    expect(`shell: a widget_call write shows in the Tone Select within ${String(HOST_WRITE_MS)} ms`, !written.isError && refreshed.ok && refreshed.at - started <= HOST_WRITE_MS,
      { ms: refreshed.ok ? refreshed.at - started : null, text: refreshed.value?.selects?.[0]?.text, error: written.body?.error })

    // The Mode Select binds $mode, with an action: a choice runs setMode.
    await a.evalValue("document.querySelectorAll('[data-brne=select-trigger]')[1].focus(); true")
    await a.key('Enter')
    const modeOpen = await a.until((value) => openList(value) !== undefined && current(value) === 'auto', 3000)
    await a.key('ArrowDown')
    await a.until((value) => current(value) === 'manual', 2000)
    await a.key('Enter')
    const modeChose = await a.until((value) => closedOn(value, 1) && value.stats.Mode === 'manual', 8000)
    const afterMode = await describe(SHELL_SLUG)
    expect('shell: a choice in the Mode Select ($mode) runs its action', modeOpen.ok && modeChose.ok && modeChose.value.selects[1].text === 'manual' && afterMode?.mode === 'manual',
      { text: modeChose.value?.selects?.[1]?.text, state: afterMode })

    // The Size Select near the bottom of the window: its list opens above the trigger, in the window.
    await a.evalValue('window.scrollTo(0, document.scrollingElement.scrollHeight); true')
    await delay(200)
    state = await a.read()
    const sizeTrigger = state.selects[2].box
    await a.click(sizeTrigger)
    const sizeOpen = await a.until((value) => openList(value) !== undefined, 3000)
    await delay(200)
    const bottom = await a.read()
    const sizeList = openList(bottom)?.box ?? null
    expect('shell: the list of the Size trigger near the bottom opens above it, in the window',
      sizeOpen.ok && sizeTrigger.y + sizeTrigger.h > WINDOW.h / 2 && sizeList !== null && sizeList.y + sizeList.h <= sizeTrigger.y + 1 && inWindow(sizeList, bottom),
      { trigger: sizeTrigger, list: sizeList, scrollY: state.scrollY })
    await a.shot('size-open-bottom')
    const xxl = openList(bottom)?.items?.find((item) => item.text === 'XXL')
    if (xxl !== undefined) await a.click(xxl.box)
    const sizeChose = await a.until((value) => closedOn(value, 2) && value.selects[2].text === 'XXL' && value.text.includes('Size XXL'), 4000)
    expect('shell: a click chooses XXL in the Size filter ($size)', xxl !== undefined && sizeChose.ok, { text: sizeChose.value?.selects?.[2]?.text })

    const shellProblems = await a.problems()
    expect('shell: no console error, no program error, and no securitypolicyviolation event other than the eval probe of zod 4',
      shellProblems.errors.length === 0 && shellProblems.programErrors.length === 0 && shellProblems.csp.length === 0, shellProblems)
    a.session.close()

    // The widget with a page from widget_template: the page gates, the catalog Select, and the part in Picker.
    const template = await tool('widget_template', { slug: PAGE_SLUG, title: 'UI SDK page', brief: { summary: 'Tone picker', needs: ['Select a tone', 'Show the current selection in a custom Picker'] } })
    expect('page: widget_template gives the page files', !template.isError && (template.body?.files ?? []).some((file) => file.path === 'page/library.tsx'), { error: template.body?.error })
    started = Date.now()
    const pageInstall = await install(writeSelectPage(join(work, PAGE_SLUG), PAGE_SLUG, template.body.files), 'page')
    const gates = (pageInstall.body?.gates ?? []).map((gate) => `${String(gate.gate)}:${String(gate.ok)}`)
    expect('page: widget_install passes each gate with the render check and 0 warnings',
      !pageInstall.isError && gates.includes('page-render:true') && gates.every((gate) => gate.endsWith(':true')) && (pageInstall.body?.warnings ?? ['no warnings field']).length === 0,
      { ms: Date.now() - started, gates, warnings: pageInstall.body?.warnings, error: pageInstall.body?.error })
    const b = await driver(await page(PAGE_SLUG, 'page'), 'page')
    const pageReady = await b.load(2)
    expect('page: the page renders the Tone Select and Picker with their values', pageReady.ok && pageReady.value.selects.map((select) => select.text).join() === 'Neutral,One',
      { value: pageReady.value })
    await b.shot('rest')
    await b.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    let focused = false
    for (let index = 0; index < 3 && !focused; index += 1) {
      await b.evalValue("document.querySelector('[data-brne=select-trigger]').focus(); true")
      await delay(100)
      focused = (await b.read()).selects[0].focused
    }
    expect('page: the Tone trigger takes the focus', focused)
    await b.key('Enter')
    const pageOpen = await b.until((value) => openList(value) !== undefined && current(value) === 'Neutral', 3000)
    await b.shot('tone-open')
    for (const expected of ['Warm', 'Formal', 'Playful']) {
      await b.key('ArrowDown')
      await b.until((value) => current(value) === expected, 2000)
    }
    await b.key('Enter')
    const pageChose = await b.until((value) => closedOn(value, 0) && value.stats.Saved === 'playful', 8000)
    const afterPage = await describe(PAGE_SLUG)
    expect('page: a choice with the keys writes the host state, and the focus goes back to the trigger',
      pageOpen.ok && pageChose.ok && pageChose.value.selects[0].text === 'Playful' && pageChose.value.selects[0].focused && afterPage?.tone === 'playful',
      { text: pageChose.value?.selects?.[0]?.text, active: pageChose.value?.active, state: afterPage })
    started = Date.now()
    const pageWrite = await tool('widget_call', { slug: PAGE_SLUG, action: 'setTone', args: { tone: 'detailed' }, requestId: `uisdk-page-${String(started)}` })
    const pageRefresh = await b.until((value) => value.selects[0].text === 'Detailed', 8000, 10)
    expect(`page: a widget_call write shows in the Tone Select within ${String(HOST_WRITE_MS)} ms`, !pageWrite.isError && pageRefresh.ok && pageRefresh.at - started <= HOST_WRITE_MS,
      { ms: pageRefresh.ok ? pageRefresh.at - started : null, text: pageRefresh.value?.selects?.[0]?.text })
    state = await b.read()
    await b.click(state.selects[1].box)
    await b.until((value) => openList(value) !== undefined, 3000)
    await delay(200)
    const three = openList(await b.read())?.items?.find((item) => item.text === 'Three')
    if (three !== undefined) await b.click(three.box)
    const picked = await b.until((value) => closedOn(value, 1) && value.selects[1].text === 'Three' && value.text.includes('picked Three'), 4000)
    expect('page: a click chooses an item in Picker, the agent component on the part', three !== undefined && picked.ok, { text: picked.value?.selects?.[1]?.text })
    const pageProblems = await b.problems()
    expect('page: no console error, no program error, and no securitypolicyviolation event other than the eval probe of zod 4',
      pageProblems.errors.length === 0 && pageProblems.programErrors.length === 0 && pageProblems.csp.length === 0, pageProblems)
    await b.shot('final')
    b.session.close()

    // The four controls of ui_sdk.controls, in the shared shell and on a page from widget_template.
    started = Date.now()
    const controlsInstall = await install(writeControlsShell(join(work, CONTROLS_SLUG), CONTROLS_SLUG), 'controls shell')
    expect('controls shell: widget_install passes with 0 warnings', !controlsInstall.isError && (controlsInstall.body?.warnings ?? ['no warnings field']).length === 0,
      { ms: Date.now() - started, error: controlsInstall.body?.error, warnings: controlsInstall.body?.warnings })
    await checkControls(CONTROLS_SLUG, 'shell', 'controls shell')
    const controlsTemplate = await tool('widget_template', { slug: CONTROLS_PAGE_SLUG, title: 'UI SDK controls page', brief: { summary: 'Tone and level controls', needs: ['Adjust level with a slider', 'Filter sizes with a combobox', 'Show details in a dialog', 'Open more options in a popover'] } })
    expect('controls page: widget_template gives the page files', !controlsTemplate.isError && (controlsTemplate.body?.files ?? []).some((file) => file.path === 'page/library.tsx'), { error: controlsTemplate.body?.error })
    started = Date.now()
    const controlsPageInstall = await install(writeControlsPage(join(work, CONTROLS_PAGE_SLUG), CONTROLS_PAGE_SLUG, controlsTemplate.body.files), 'controls page')
    const controlsGates = (controlsPageInstall.body?.gates ?? []).map((gate) => `${String(gate.gate)}:${String(gate.ok)}`)
    expect('controls page: widget_install passes each gate with the render check and 0 warnings',
      !controlsPageInstall.isError && controlsGates.includes('page-render:true') && controlsGates.every((gate) => gate.endsWith(':true')) && (controlsPageInstall.body?.warnings ?? ['no warnings field']).length === 0,
      { ms: Date.now() - started, gates: controlsGates, warnings: controlsPageInstall.body?.warnings, error: controlsPageInstall.body?.error })
    await checkControls(CONTROLS_PAGE_SLUG, 'page', 'controls page')

    for (const slug of [CONTROLS_PAGE_SLUG, CONTROLS_SLUG, PAGE_SLUG, SHELL_SLUG]) {
      const removed = await tool('widget_remove', { slug })
      expect(`widget_remove of ${slug} passes`, !removed.isError, { error: removed.body?.error })
    }
    return undefined
  } catch (error) {
    if (error instanceof StepFailed) return error.message
    throw error
  } finally {
    results.ended = new Date().toISOString()
    save()
  }
}
