/**
 * Spike `ui_sdk_spike.openui` (not a check): one UI SDK Select under OpenUI in the real dev app. tools/smoke-desktop.mjs
 * runs it with DSH_SMOKE_UISDK=<output folder> and gives it its helpers. It writes `results.json` and PNG screenshots
 * in that folder. It fails only when the harness itself fails; the results carry each measurement.
 *
 * Widget `uisdk-shell` renders in the shared shell (catalog `shadcn-widgets@1`) with three Selects:
 * - Tone: `value` from the Query (`s.tone`), `choice` `$tone`, action `setTone`. The host state is the truth.
 * - Mode: `value` `$mode`, action `setMode`. The page store is the truth.
 * - Size: `value` `$size`, no action. A local filter.
 * Widget `uisdk-page` has a page from `library_template`: its library extends the shell library, adds `Picker`, which
 * uses `@deepwidgets/shell/ui/ui-sdk-select.tsx` directly, and keeps the example `Note`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const TONES = [['neutral', 'Neutral'], ['warm', 'Warm'], ['formal', 'Formal'], ['playful', 'Playful'], ['terse', 'Terse'], ['detailed', 'Detailed']]
const tonesText = `[${TONES.map(([value, label]) => `{value: "${value}", label: "${label}"}`).join(', ')}]`

function source(slug, program, catalog) {
  return `import type { WidgetContext } from 'deepwidgets:widget'
import { z } from 'zod'

const PROGRAM = \`${program}\`

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'UI SDK ${slug}',${catalog === undefined ? '' : `\n    catalog: '${catalog}',`}
    program: PROGRAM,
    initialState: { tone: 'neutral', mode: 'auto', changes: 0 },
    actions: [
      { name: 'get', kind: 'query', handler: (_args, w) => w.state },
      {
        name: 'setTone',
        kind: 'mutation',
        args: z.object({ tone: z.enum([${TONES.map(([value]) => `'${value}'`).join(', ')}]) }),
        handler: ({ tone }, w) => w.update((state) => ({ ...state, tone, changes: state.changes + 1 })),
      },
      {
        name: 'setMode',
        kind: 'mutation',
        args: z.object({ mode: z.enum(['auto', 'manual', 'off']) }),
        handler: ({ mode }, w) => w.update((state) => ({ ...state, mode, changes: state.changes + 1 })),
      },
    ],
  })
}
`
}

const SHELL_PROGRAM = `root = Card([CardHeader("UI SDK Select", "Tone, mode, size"), Select("Tone", tones, s.tone, Action([@Run(setTone), @Run(s)]), $tone), Row([Stat("Saved", s.tone), Stat("Mode", s.mode), Stat("Changes", s.changes)]), Select("Mode", ["auto", "manual", "off"], $mode, Action([@Run(setMode), @Run(s)])), Select("Size", ["XS", "S", "M", "L", "XL", "XXL"], $size), TextContent("Size " + $size)])
$tone = null
$mode = "auto"
$size = "M"
s = Query("get", {}, {tone: "neutral", mode: "auto", changes: 0})
setTone = Mutation("setTone", {tone: $tone})
setMode = Mutation("setMode", {mode: $mode})
tones = ${tonesText}
`

const PAGE_PROGRAM = `root = Card([CardHeader("UI SDK page", "Agent library"), Select("Tone", tones, s.tone, Action([@Run(setTone), @Run(s)]), $tone), Stat("Saved", s.tone), Picker("Local", ["One", "Two", "Three"]), Note("note of the agent library")])
$tone = null
s = Query("get", {}, {tone: "neutral", mode: "auto", changes: 0})
setTone = Mutation("setTone", {tone: $tone})
tones = ${tonesText}
`

/** The agent library: the template example (Note) and a component that uses the shell wrapper directly (Picker). */
export const PAGE_LIBRARY = `import { useState } from 'react'
import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { widgetLibrary } from '@deepwidgets/shell/library'
import { Select } from '@deepwidgets/shell/ui/ui-sdk-select.tsx'

const Note = defineComponent({
  name: 'Note',
  description: 'One short line of text. tone: "info" | "warn".',
  props: z.object({ text: z.string(), tone: z.enum(['info', 'warn']).optional() }),
  component: ({ props }) => (
    <p className={props.tone === 'warn' ? 'text-xs font-medium text-destructive' : 'text-xs text-muted-foreground'} data-dw="note">
      {props.text}
    </p>
  ),
})

const Picker = defineComponent({
  name: 'Picker',
  description: 'A local picker on the shell Select. It shows its choice in the page only.',
  props: z.object({ label: z.string(), options: z.array(z.string()) }),
  component: ({ props }) => {
    const [value, setValue] = useState<string | null>(props.options[0] ?? null)
    return (
      <div className="flex flex-col gap-1">
        <Select label={props.label} options={props.options.map((option) => ({ value: option, label: option }))} value={value} onValueChange={setValue} />
        <p className="text-xs" data-dw="picked">picked {value}</p>
      </div>
    )
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Note, slots: ['Card.children', 'List.children'] }, { component: Picker, slots: ['Card.children', 'List.children'] }] },
})
`

/** The read of the page: each Select, the open list, the focus, the text, and the shell diagnostics. */
const READ = `JSON.stringify((() => {
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  const active = document.activeElement
  const selects = [...document.querySelectorAll('[data-dw=select]')].map((root) => {
    const trigger = root.querySelector('[data-slot=select-trigger]')
    return { label: root.querySelector('[data-slot=select-label]')?.textContent ?? null, text: trigger?.textContent ?? null,
      expanded: trigger?.getAttribute('aria-expanded') ?? null, role: trigger?.getAttribute('role') ?? null,
      placeholder: trigger?.hasAttribute('data-placeholder') ?? null, focused: active === trigger, box: box(trigger) }
  })
  const lists = [...document.querySelectorAll('[data-slot=select-content]')].map((el) => ({
    open: el.hasAttribute('data-open'), side: el.getAttribute('data-side'), popoverOpen: el.matches(':popover-open'), role: el.getAttribute('role'),
    box: box(el), scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, maxHeight: getComputedStyle(el).maxHeight,
    background: getComputedStyle(el).backgroundColor, border: getComputedStyle(el).borderTopWidth + ' ' + getComputedStyle(el).borderTopStyle,
    opacity: getComputedStyle(el).opacity, display: getComputedStyle(el).display, pointerEvents: getComputedStyle(el).pointerEvents,
    items: [...el.querySelectorAll('[data-slot=select-item]')].map((item) => ({ text: item.textContent, highlighted: item.hasAttribute('data-highlighted'), selected: item.hasAttribute('data-selected'), focused: active === item, box: box(item) })),
  }))
  return { selects, lists, active: active === document.body ? 'body' : (active?.getAttribute('data-slot') ?? active?.tagName ?? null),
    activeText: active?.textContent?.slice(0, 40) ?? null, text: document.body.innerText, vw: innerWidth, vh: innerHeight, scrollY: Math.round(scrollY),
    hasFocus: document.hasFocus(), visibility: document.visibilityState, dw: window.__dw ? { state: window.__dw.state, errors: window.__dw.errors, refreshes: window.__dw.refreshes } : null,
    csp: window.__spikeCsp ?? null, errors: window.__spikeErrors ?? null,
    stats: Object.fromEntries([...document.querySelectorAll('[data-dw=stat]')].map((el) => [el.firstElementChild?.textContent ?? '', el.querySelector('[data-dw=stat-value]')?.textContent ?? ''])),
    styles: { ids: [...document.querySelectorAll('style')].map((el) => el.id || el.getAttribute('data-vite-dev-id') || 'style'), adopted: document.adoptedStyleSheets.length } }
})())`

/** Installed before each load: the CSP listener and the marks of the trigger text and the saved text. */
const PRELOAD = `window.__spikeCsp = []
window.__spikeErrors = []
addEventListener('error', (event) => { window.__spikeErrors.push('error ' + String(event.message)) })
addEventListener('unhandledrejection', (event) => { window.__spikeErrors.push('rejection ' + String(event.reason)) })
for (const level of ['error', 'warn']) { const original = console[level]; console[level] = (...args) => { window.__spikeErrors.push(level + ' ' + args.map(String).join(' ').slice(0, 300)); original.apply(console, args) } }
document.addEventListener('securitypolicyviolation', (event) => { window.__spikeCsp.push([event.violatedDirective, event.blockedURI, event.sourceFile, event.lineNumber, event.columnNumber, event.sample, event.disposition].join(' ')) })
window.__spikeMarks = []
document.addEventListener('keydown', (event) => { window.__spikeMarks.push(['key', event.key, Math.round(performance.now())]) }, true)
document.addEventListener('pointerdown', () => { window.__spikeMarks.push(['pointer', '', Math.round(performance.now())]) }, true)
addEventListener('DOMContentLoaded', () => {
  let last = ''
  new MutationObserver(() => {
    const tone = document.querySelector('[data-dw=select] [data-slot=select-trigger]')?.textContent ?? ''
    const saved = [...document.querySelectorAll('[data-dw=stat]')].find((el) => el.textContent.startsWith('Saved'))?.querySelector('[data-dw=stat-value]')?.textContent ?? ''
    const now = tone + '|' + saved
    if (now !== last) { last = now; window.__spikeMarks.push(['dom', now, Math.round(performance.now())]); if (window.__spikeMarks.length > 400) window.__spikeMarks.splice(0, 100) }
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true })
})
`

const KEYS = {
  Enter: { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Tab: { code: 'Tab', windowsVirtualKeyCode: 9 },
  Escape: { code: 'Escape', windowsVirtualKeyCode: 27 },
  ArrowDown: { code: 'ArrowDown', windowsVirtualKeyCode: 40 },
  ArrowUp: { code: 'ArrowUp', windowsVirtualKeyCode: 38 },
  End: { code: 'End', windowsVirtualKeyCode: 35 },
  Home: { code: 'Home', windowsVirtualKeyCode: 36 },
  ' ': { code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  p: { code: 'KeyP', windowsVirtualKeyCode: 80, text: 'p' },
  t: { code: 'KeyT', windowsVirtualKeyCode: 84, text: 't' },
}

/** The element and the slot at a point of the page, for the check that a closed list takes no press. */
const hitAt = (x, y) => `JSON.stringify((() => { const el = document.elementFromPoint(${String(x)}, ${String(y)}); return { tag: el?.tagName ?? null, slot: el?.closest('[data-slot]')?.getAttribute('data-slot') ?? null, inList: el?.closest('[data-slot=select-content]') !== null && el?.closest('[data-slot=select-content]') !== undefined } })())`

/** Frames in 500 ms: a page with no frames does not run its exit transitions. */
const FRAMES = 'new Promise((resolve) => { let count = 0; const start = performance.now(); const next = () => { count += 1; if (performance.now() - start < 500) requestAnimationFrame(next); else resolve(count) }; requestAnimationFrame(next) })'

const openOf = (value) => value?.lists?.find((list) => list.open)
const listInfo = (list) => list === undefined ? null : { side: list.side, box: list.box, scrollHeight: list.scrollHeight, clientHeight: list.clientHeight, maxHeight: list.maxHeight, popoverOpen: list.popoverOpen, role: list.role, background: list.background, border: list.border, opacity: list.opacity, items: list.items.map((item) => `${item.text}:${String(item.box?.y)}${item.selected ? ':selected' : ''}${item.highlighted ? ':highlighted' : ''}${item.focused ? ':focused' : ''}`) }

export async function checkUiSdk(h) {
  const out = h.out
  const shots = join(out, 'shots')
  mkdirSync(shots, { recursive: true })
  const results = { started: new Date().toISOString(), steps: [] }
  const save = () => { writeFileSync(join(out, 'results.json'), `${JSON.stringify(results, null, 1)}\n`) }
  const step = (name, data) => { results.steps.push({ name, ...data }); h.note(`uisdk ${name} ${JSON.stringify(data).slice(0, 600)}`); save() }
  const soon = (ms) => Math.min(h.deadline, Date.now() + ms)

  const call = await h.mcpClient(h.deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const describe = async (slug) => (await tool('widget_describe', { slug })).body?.state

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
    throw new Error(`uisdk: no window at ${url}`)
  }

  /** One CDP session on the page of a window, with the keys, the mouse, the read, and the screenshots. */
  async function driver(target, tag) {
    const session = await h.cdpSession(target.webSocketDebuggerUrl, h.deadline)
    const send = (method, params) => session.send(method, params)
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Page.addScriptToEvaluateOnNewDocument', { source: PRELOAD })
    const evalValue = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))?.result?.value
    const read = async () => JSON.parse(String(await evalValue(READ)))
    const until = async (what, accept, ms = 8000, every = 20) => {
      const end = soon(ms)
      let last
      while (Date.now() < end) {
        try {
          last = await read()
          if (accept(last)) return { ok: true, value: last, at: Date.now() }
        } catch (error) {
          last = { error: error instanceof Error ? error.message : String(error) }
        }
        await delay(every)
      }
      return { ok: false, value: last, what }
    }
    const key = async (name) => {
      const info = KEYS[name]
      const base = { key: name, code: info.code, windowsVirtualKeyCode: info.windowsVirtualKeyCode, nativeVirtualKeyCode: info.windowsVirtualKeyCode }
      await send('Input.dispatchKeyEvent', { type: info.text === undefined ? 'rawKeyDown' : 'keyDown', ...base, ...(info.text === undefined ? {} : { text: info.text, unmodifiedText: info.text }) })
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    }
    /** A click as a person makes it: the button stays down for `holdMs`. */
    const click = async (x, y, holdMs = 80) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
      if (holdMs > 0) await delay(holdMs)
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 })
    }
    const center = (box) => [Math.round(box.x + box.w / 2), Math.round(box.y + box.h / 2)]
    const shot = async (name) => {
      const image = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(shots, `${tag}-${name}.png`), Buffer.from(image.data, 'base64'))
    }
    /** After a close: wait `ms`, then give the lists still in the page and what a press at the middle of each one hits. */
    const afterClose = async (ms = 1500) => {
      await delay(ms)
      const value = await read()
      const hits = []
      for (const list of value.lists) {
        if (list.box.w === 0) continue
        const [x, y] = center(list.box)
        hits.push(JSON.parse(String(await evalValue(hitAt(x, y)))))
      }
      return { mounted: value.lists.map((list) => ({ open: list.open, popoverOpen: list.popoverOpen, opacity: list.opacity, display: list.display, pointerEvents: list.pointerEvents, box: list.box })), hits, active: value.active, activeText: value.activeText }
    }
    return { session, send, evalValue, read, until, key, click, center, shot, afterClose }
  }

  const work = join(out, 'bundles')
  // UISDK_ONLY=page runs only the agent page part.
  let state
  let started
  if (process.env.UISDK_ONLY !== 'page') {
  // Widget uisdk-shell, in the shared shell.
  const shellDir = join(work, 'uisdk-shell')
  mkdirSync(join(shellDir, 'src'), { recursive: true })
  writeFileSync(join(shellDir, 'src', 'index.ts'), source('uisdk-shell', SHELL_PROGRAM))
  started = Date.now()
  const installedShell = await tool('widget_install', { dir: shellDir })
  step('shell.install', { ms: Date.now() - started, isError: installedShell.isError, slug: installedShell.body?.slug, warnings: installedShell.body?.warnings, error: installedShell.body?.error })
  if (installedShell.isError) return `uisdk: widget_install of uisdk-shell failed: ${JSON.stringify(installedShell.body).slice(0, 400)}`

  const shellTarget = await page('uisdk-shell', 'shell')
  const a = await driver(shellTarget, 'shell')
  await a.send('Page.reload', { ignoreCache: false })
  const ready = await a.until('ready', (value) => value.dw?.state === 'ready' && value.selects.length === 3 && value.selects[0].text !== '', 15000, 100)
  const frames = await a.evalValue(FRAMES)
  step('shell.a.bound', { ok: ready.ok, selects: ready.value?.selects, stats: ready.value?.stats, sizeText: ready.value?.text?.match(/Size \w+$/)?.[0], vw: ready.value?.vw, vh: ready.value?.vh, visibility: ready.value?.visibility, framesIn500ms: frames, lists: ready.value?.lists?.length, styles: ready.value?.styles, csp: ready.value?.csp, dw: ready.value?.dw })
  await a.shot('a-rest')

  // Real window focus: Electron main focuses the window, a click opens the Tone list, and a blur of the window closes it.
  try {
    const focused = await h.withWidgetWindows(soon(5000), 'function () { const w = this.windows.get("uisdk-shell")?.window; if (w === undefined) return null; w.focus(); return { visible: w.isVisible(), bounds: w.getBounds() } }')
    await delay(300)
    const state = await a.read()
    await a.click(...a.center(state.selects[0].box))
    const opened = await a.until('open after a real focus', (value) => openOf(value) !== undefined, 3000)
    const blurred = await h.withWidgetWindows(soon(5000), 'function () { const w = this.windows.get("uisdk-shell")?.window; w?.blur(); return w?.isFocused() ?? null }')
    const closed = await a.until('closed after a blur of the window', (value) => openOf(value) === undefined, 3000)
    step('shell.focus.real', { focused, hasFocusWhenOpen: opened.value?.hasFocus, opened: opened.ok, focusedAfterBlur: blurred, closedOnBlur: closed.ok, after: await a.afterClose() })
    if (!closed.ok) await a.key('Escape')
  } catch (error) {
    step('shell.focus.real', { error: error instanceof Error ? error.message : String(error) })
  }

  // The rest drives the page with focus emulation: the page acts as the focused window.
  await a.send('Emulation.setFocusEmulationEnabled', { enabled: true })

  // Keyboard: Tab to the Tone trigger, Enter opens, ArrowDown moves, Enter chooses. Focus goes back to the trigger.
  await a.evalValue('document.activeElement?.blur(); window.scrollTo(0, 0); window.__spikeMarks.length = 0; true')
  const tabs = []
  for (let index = 0; index < 4; index += 1) {
    await a.key('Tab')
    const value = await a.read()
    tabs.push(value.active === 'select-trigger' ? `trigger:${value.activeText}` : String(value.active))
    if (value.selects[0].focused) break
  }
  await a.key('Enter')
  const keyOpen = await a.until('open by Enter', (value) => openOf(value) !== undefined, 3000)
  await a.key('ArrowDown')
  const moved = await a.read()
  await a.key('ArrowDown')
  const moved2 = await a.read()
  const describeBefore = await describe('uisdk-shell')
  await a.key('Enter')
  const keyChose = await a.until('closed and saved', (value) => openOf(value) === undefined && value.stats.Saved === 'formal', 8000)
  const marks = JSON.parse(String(await a.evalValue('JSON.stringify(window.__spikeMarks)')))
  step('shell.keyboard', {
    tabs, openOk: keyOpen.ok, list: listInfo(openOf(keyOpen.value)), activeOnOpen: keyOpen.value?.active, expanded: keyOpen.value?.selects?.[0]?.expanded,
    afterArrow: openOf(moved)?.items?.filter((item) => item.highlighted || item.focused).map((item) => item.text),
    afterArrow2: openOf(moved2)?.items?.filter((item) => item.highlighted || item.focused).map((item) => item.text),
    chooseOk: keyChose.ok, activeAfter: keyChose.value?.active, triggerFocused: keyChose.value?.selects?.[0]?.focused, triggerText: keyChose.value?.selects?.[0]?.text,
    stateBefore: describeBefore, stateAfter: await describe('uisdk-shell'), marks: marks.filter((mark) => mark[0] !== 'key' || mark[1] === 'Enter'),
    afterClose: await a.afterClose(),
  })

  // Typeahead on the closed trigger: "p" with focus on the Tone trigger.
  const beforeType = await describe('uisdk-shell')
  await a.key('p')
  const typed = await a.until('typeahead', (value) => value.selects[0].text === 'Playful' || openOf(value) !== undefined, 3000)
  await delay(500)
  step('shell.typeahead', { ok: typed.ok, text: typed.value?.selects?.[0]?.text, opened: openOf(typed.value) !== undefined, before: beforeType, after: await describe('uisdk-shell') })
  if (openOf(await a.read()) !== undefined) await a.key('Escape')

  // Mouse: a click opens the Tone list at the top of the window. Read the place and take a screenshot. Escape closes it.
  await a.evalValue('window.scrollTo(0, 0); true')
  state = await a.read()
  await a.click(...a.center(state.selects[0].box))
  const mouseOpen = await a.until('open by click', (value) => openOf(value) !== undefined, 3000)
  await delay(200)
  const toneTop = await a.read()
  await a.shot('tone-open-top')
  await a.key('End')
  const atEnd = await a.read()
  await a.key('Escape')
  const escaped = await a.until('closed by Escape', (value) => openOf(value) === undefined, 3000)
  step('shell.tone.top', { openOk: mouseOpen.ok, trigger: state.selects[0].box, list: listInfo(openOf(toneTop)), endKey: openOf(atEnd)?.items?.filter((item) => item.highlighted || item.focused).map((item) => `${item.text}:${String(item.box?.y)}`), endListBox: openOf(atEnd)?.box, vh: state.vh, escapeOk: escaped.ok, activeAfterEscape: escaped.value?.active, triggerFocused: escaped.value?.selects?.[0]?.focused, afterClose: await a.afterClose() })

  // Mouse choose: click the trigger, click the item Warm.
  state = await a.read()
  await a.click(...a.center(state.selects[0].box))
  const open2 = await a.until('open by click', (value) => openOf(value) !== undefined, 3000)
  await delay(200)
  const warm = openOf(await a.read())?.items?.find((item) => item.text === 'Warm')
  if (warm !== undefined) await a.click(...a.center(warm.box))
  const mouseChose = await a.until('saved warm', (value) => openOf(value) === undefined && value.stats.Saved === 'warm', 8000)
  step('shell.mouse', { openOk: open2.ok, clicked: warm?.box ?? null, chooseOk: mouseChose.ok, triggerText: mouseChose.value?.selects?.[0]?.text, active: mouseChose.value?.active, triggerFocused: mouseChose.value?.selects?.[0]?.focused, state: await describe('uisdk-shell'), afterClose: await a.afterClose() })

  // An outside press closes the list. Tab from the open list closes it and moves on.
  state = await a.read()
  await a.click(...a.center(state.selects[0].box))
  await a.until('open', (value) => openOf(value) !== undefined, 3000)
  await delay(200)
  await a.click(5, 40)
  const outside = await a.until('closed by an outside press', (value) => openOf(value) === undefined, 3000)
  await a.evalValue("document.querySelector('[data-dw=select] [data-slot=select-trigger]').focus(); true")
  await a.key('Enter')
  await a.until('open', (value) => openOf(value) !== undefined, 3000)
  await a.key('Tab')
  const tabbed = await a.until('closed by Tab', (value) => openOf(value) === undefined, 3000)
  step('shell.dismiss', { outsideOk: outside.ok, outsideActive: outside.value?.active, outsideToneText: outside.value?.selects?.[0]?.text, tabOk: tabbed.ok, tabActive: tabbed.value?.active, tabActiveText: tabbed.value?.activeText, toneAfter: tabbed.value?.selects?.[0]?.text, state: await describe('uisdk-shell') })

  // (c) A host write over MCP reaches the Tone Select through the live refresh of the Query.
  started = Date.now()
  const written = await tool('widget_call', { slug: 'uisdk-shell', action: 'setTone', args: { tone: 'terse' }, requestId: `uisdk-${String(started)}` })
  const answered = Date.now()
  const refreshed = await a.until('Tone shows Terse', (value) => value.selects[0].text === 'Terse', 8000, 10)
  step('shell.c.host_write', { callOk: !written.isError, callMs: answered - started, refreshOk: refreshed.ok, domMs: refreshed.ok ? refreshed.at - started : null, toneText: refreshed.value?.selects?.[0]?.text, saved: refreshed.value?.stats?.Saved, refreshes: refreshed.value?.dw?.refreshes })

  // The Mode Select binds $mode: a change runs setMode, but a host write does not reach $mode.
  await a.evalValue("document.querySelectorAll('[data-dw=select] [data-slot=select-trigger]')[1].focus(); true")
  await a.key('Enter')
  const modeOpen = await a.until('Mode open', (value) => openOf(value) !== undefined, 3000)
  await a.key('ArrowDown')
  await a.key('Enter')
  const modeChose = await a.until('Mode saved', (value) => openOf(value) === undefined && value.stats.Mode === 'manual', 8000)
  const modeState = await describe('uisdk-shell')
  await tool('widget_call', { slug: 'uisdk-shell', action: 'setMode', args: { mode: 'off' }, requestId: `uisdk-mode-${String(Date.now())}` })
  const modeHost = await a.until('host Mode off', (value) => value.stats.Mode === 'off', 8000)
  await delay(1500)
  const modeAfter = await a.read()
  step('shell.mode_binding', { openOk: modeOpen.ok, chooseOk: modeChose.ok, selectAfterChoose: modeChose.value?.selects?.[1]?.text, stateAfterChoose: modeState, hostWriteShownInStat: modeHost.ok, selectAfterHostWrite: modeAfter.selects[1].text, statAfterHostWrite: modeAfter.stats.Mode })

  // Bottom edge: the Size trigger at the bottom of the window, 6 options. The list must flip above, or fit.
  await a.evalValue('window.scrollTo(0, document.scrollingElement.scrollHeight); true')
  await delay(200)
  state = await a.read()
  await a.click(...a.center(state.selects[2].box))
  const sizeOpen = await a.until('Size open', (value) => openOf(value) !== undefined, 3000)
  await delay(200)
  const sizeList = await a.read()
  await a.shot('size-open-bottom')
  const xxl = openOf(sizeList)?.items?.find((item) => item.text === 'XXL')
  if (xxl !== undefined) await a.click(...a.center(xxl.box))
  const sizeChose = await a.until('Size XXL', (value) => openOf(value) === undefined && value.text.includes('Size XXL'), 4000)
  step('shell.size.bottom', { trigger: state.selects[2].box, scrollY: state.scrollY, vh: state.vh, openOk: sizeOpen.ok, list: listInfo(openOf(sizeList)), chooseOk: sizeChose.ok, sizeText: sizeChose.value?.selects?.[2]?.text })

  // The same trigger, with a press and a release in one instant, as a script gives them (no hold).
  state = await a.read()
  const sizeBefore = state.selects[2].text
  await a.click(...a.center(state.selects[2].box), 0)
  await delay(400)
  const quick = await a.read()
  step('shell.size.quick_click', { before: sizeBefore, after: quick.selects[2].text, open: openOf(quick) !== undefined })
  if (openOf(quick) !== undefined) { await a.key('Escape'); await a.until('closed', (value) => openOf(value) === undefined, 3000) }

  const finalShell = await a.read()
  step('shell.errors', { csp: finalShell.csp, dwErrors: finalShell.dw?.errors, styles: finalShell.styles, errors: finalShell.errors, lists: finalShell.lists.length })
  a.session.close()
  }

  // (d) The agent page: library_template, the agent library, and the page gates with the render check.
  const pageDir = join(work, 'uisdk-page')
  const template = await tool('library_template', { slug: 'uisdk-page' })
  for (const file of template.body?.files ?? []) {
    const path = join(pageDir, file.path)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, file.path === 'page/library.tsx' ? PAGE_LIBRARY : file.text)
  }
  mkdirSync(join(pageDir, 'src'), { recursive: true })
  writeFileSync(join(pageDir, 'src', 'index.ts'), source('uisdk-page', PAGE_PROGRAM, 'uisdk-page@1'))
  started = Date.now()
  const installedPage = await tool('widget_install', { dir: pageDir })
  step('page.install', { ms: Date.now() - started, isError: installedPage.isError, files: (template.body?.files ?? []).map((file) => file.path), gates: installedPage.body?.gates, warnings: installedPage.body?.warnings, page: installedPage.body?.page, error: installedPage.body?.error })
  if (installedPage.isError) return undefined

  const pageTarget = await page('uisdk-page', 'page')
  const b = await driver(pageTarget, 'page')
  await b.send('Page.reload', { ignoreCache: false })
  const pageReady = await b.until('page ready', (value) => value.dw?.state === 'ready' && value.selects.length === 2 && value.selects[0].text !== '', 15000, 100)
  step('page.a.bound', { ok: pageReady.ok, selects: pageReady.value?.selects, stats: pageReady.value?.stats, text: pageReady.value?.text, styles: pageReady.value?.styles, csp: pageReady.value?.csp })
  await b.shot('a-rest')
  await b.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  const pageBefore = await describe('uisdk-page')
  const focusTries = []
  for (let index = 0; index < 3; index += 1) {
    await b.evalValue("document.querySelector('[data-dw=select] [data-slot=select-trigger]').focus(); true")
    await delay(100)
    const value = await b.read()
    focusTries.push({ focused: value.selects[0].focused, active: value.active, dw: JSON.parse(String(await b.evalValue('JSON.stringify({ programLoads: window.__dw.programLoads, events: window.__dw.events.slice(-12) })'))) })
    if (value.selects[0].focused) break
  }
  await b.key('Enter')
  const pageOpen = await b.until('page open', (value) => openOf(value) !== undefined, 3000)
  await delay(200)
  await b.shot('tone-open')
  await b.key('ArrowDown')
  await b.key('ArrowDown')
  await b.key('ArrowDown')
  await b.key('Enter')
  const pageChose = await b.until('page saved', (value) => openOf(value) === undefined && value.stats.Saved === 'playful', 8000)
  step('page.b.keyboard', { focusTries, openOk: pageOpen.ok, list: listInfo(openOf(pageOpen.value)), chooseOk: pageChose.ok, triggerText: pageChose.value?.selects?.[0]?.text, saved: pageChose.value?.stats?.Saved, triggerFocused: pageChose.value?.selects?.[0]?.focused, before: pageBefore, after: await describe('uisdk-page') })
  started = Date.now()
  await tool('widget_call', { slug: 'uisdk-page', action: 'setTone', args: { tone: 'detailed' }, requestId: `uisdk-page-${String(started)}` })
  const pageRefresh = await b.until('page Tone Detailed', (value) => value.selects[0].text === 'Detailed', 8000, 10)
  step('page.c.host_write', { refreshOk: pageRefresh.ok, domMs: pageRefresh.ok ? pageRefresh.at - started : null })
  state = await b.read()
  await b.click(...b.center(state.selects[1].box))
  const pickerOpen = await b.until('Picker open', (value) => openOf(value) !== undefined, 3000)
  await delay(200)
  const three = openOf(await b.read())?.items?.find((item) => item.text === 'Three')
  if (three !== undefined) await b.click(...b.center(three.box))
  const picked = await b.until('picked Three', (value) => value.text.includes('picked Three'), 4000)
  const finalPage = await b.read()
  step('page.picker', { openOk: pickerOpen.ok, pickedOk: picked.ok, csp: finalPage.csp, dwErrors: finalPage.dw?.errors, errors: finalPage.errors, lists: finalPage.lists.length })
  await b.shot('final')
  b.session.close()

  for (const slug of ['uisdk-page', 'uisdk-shell']) await tool('widget_remove', { slug })
  results.ended = new Date().toISOString()
  save()
  return undefined
}
