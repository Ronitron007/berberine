/**
 * The host part of `tools/widgets-windows.mjs` for the attention of a widget (spec `dock`, part `dock.attention`). It
 * installs the widget of `tools/fixtures/attention-widget.mjs` with the files of the template, and checks:
 * - An attention on a shown window changes nothing: no `window` frame, and no attention in the window data.
 * - An attention on a minimised window gives a `window` frame with `attention` true and a new `attentionAt`.
 * - A second attention within 10 s gives no new `attentionAt`. After 10 s, `ctx.widgets.attention` from a timer gives a
 *   new one.
 * - `window_set` of the layer keeps the dot, `chosen` names no attention field, and `window_set` of `attention` changes
 *   nothing. The dot stays through a host start.
 * - `minimised` false clears the dot. On a minimised window with no dot, a mutation that calls `w.attention()` and then
 *   throws stores no attention, and a query that calls it gets the refusal of a write.
 * - `shown` false, the Close of the header, and the Hide of `main` clear the dot.
 * At the end, the Remove of `main` removes the widget and its window record.
 * This module is not a check by itself: `tools/widgets-windows.mjs` calls it with the helpers of its host.
 * @module tools/widgets-dock-attention
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { ASK_LATER_MS, ATTENTION_THROW_TEXT, attentionSource } from './fixtures/attention-widget.mjs'

const SLUG = 'attention-check'
/** The limit of attention for each slug (`dock.provisional`), `ATTENTION_LIMIT_MS` of `@berberine/widgets`. */
const LIMIT_MS = 10_000

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** True when the window data has no dot: no `attention` and no `attentionAt`. */
const noDot = (window) => typeof window === 'object' && window !== null && !('attention' in window) && !('attentionAt' in window)

/** The window frames of the slug in `frames` from `index` on. */
const windowFrames = (frames, index) => frames.slice(index).filter((frame) => frame.type === 'window' && frame.slug === SLUG)

/**
 * The helpers of the host of `tools/widgets-windows.mjs` that this part uses.
 * @typedef {object} HostHelpers
 * @property {(name: string, args?: object) => Promise<{ isError: boolean, body: any }>} call - one MCP tool call.
 * @property {(slug: string, action: string, args?: object) => Promise<{ status: number, body: any }>} route - one action
 *   through the call route, as a page calls it.
 * @property {(slug: string, change: object) => Promise<{ status: number, body: any }>} windowRoute - POST
 *   /api/widget-windows/<slug> with the host cookie, as Electron main does.
 * @property {() => Promise<{ frames: any[], next: (test: (frame: any, index: number) => boolean, ms?: number) => Promise<any>, close: () => Promise<void> }>} openEvents
 *   - opens GET /api/widgets/events.
 * @property {(slug: string) => Promise<any>} helloWindow - the window data of `slug` in a new hello frame.
 * @property {(between?: () => Promise<void> | void) => Promise<void>} restart - stops the host and starts it again.
 * @property {(test: (rows: Map<string, any>) => boolean) => Promise<Map<string, any>>} waitRows - polls the query
 *   `widgets` of main.
 * @property {(name: string, ok: boolean, detail?: string) => void} check - records one check.
 * @property {string} work - the work folder of the check.
 */

/** Install the attention widget from the files of the template. Gives false when the install fails. */
async function install({ call, waitRows, check, work }) {
  const template = await call('widget_template', { slug: SLUG, title: 'Attention Check' })
  const dir = join(work, 'agent', SLUG)
  for (const file of template.body?.files ?? []) {
    mkdirSync(dirname(join(dir, file.path)), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  writeFileSync(join(dir, 'src', 'index.ts'), attentionSource(SLUG))
  const installed = await call('widget_install', { dir })
  const rows = await waitRows((items) => items.get(SLUG)?.status?.kind === 'live')
  const ok = !installed.isError && installed.body?.application === 'applied' && rows.get(SLUG)?.status?.kind === 'live'
  if (!ok) check('the attention widget of tools/fixtures/attention-widget.mjs installs', false, JSON.stringify(installed.body?.error ?? installed.body))
  return ok
}

/**
 * The window frames of one attention: a shown window changes nothing, a minimised one gets the dot, the limit of 10 s
 * holds, and an attention after it gives a new `attentionAt`.
 * @param {HostHelpers} host
 * @returns {Promise<number | undefined>} the last `attentionAt`.
 */
async function framesPart({ route, windowRoute, openEvents, helloWindow, check }) {
  await sleep(500)
  const stream = await openEvents()
  await stream.next((frame) => frame.type === 'hello')
  const shownAsk = await route(SLUG, 'ask')
  await sleep(500)
  const shownHello = await helloWindow(SLUG)
  check('dock.attention: an attention on a shown window changes nothing: no window frame, and no dot in the window data',
    shownAsk.body?.ok === true && windowFrames(stream.frames, 0).length === 0 && shownHello?.minimised === false && noDot(shownHello),
    JSON.stringify({ answer: shownAsk.body, frames: windowFrames(stream.frames, 0), hello: shownHello }))

  const minimised = await windowRoute(SLUG, { minimised: true })
  const before = stream.frames.length
  const first = await route(SLUG, 'ask')
  const firstFrame = await stream.next((frame, index) => index >= before && frame.type === 'window' && frame.slug === SLUG && frame.window?.attention === true)
  const at = firstFrame?.window?.attentionAt
  check('dock.attention: an attention on a minimised window gives a window frame with attention true and a new attentionAt, and chosen names no attention field',
    minimised.status === 200 && noDot(minimised.body?.window) && first.body?.ok === true && Number.isSafeInteger(at) && at >= minimised.body.window.minimisedAt
      && firstFrame.window.chosen.every((field) => !field.startsWith('attention')),
    JSON.stringify({ minimised: minimised.body?.window, answer: first.body, frame: firstFrame?.window }))

  const mark = stream.frames.length
  const second = await route(SLUG, 'ask')
  await sleep(500)
  const secondHello = await helloWindow(SLUG)
  const newer = windowFrames(stream.frames, mark).filter((frame) => frame.window?.attentionAt !== at)
  check('dock.attention: a second attention within 10 s gives no new attentionAt',
    second.body?.ok === true && Date.now() - at < LIMIT_MS && newer.length === 0 && secondHello?.attention === true && secondHello.attentionAt === at,
    JSON.stringify({ at, answer: second.body, newer: newer.map((frame) => frame.window), hello: secondHello }))

  await sleep(Math.max(0, at + LIMIT_MS + 200 - Date.now()))
  const lateMark = stream.frames.length
  const later = await route(SLUG, 'askLater')
  const laterFrame = await stream.next((frame, index) => index >= lateMark && frame.type === 'window' && frame.slug === SLUG && frame.window?.attentionAt !== at, ASK_LATER_MS + 5_000)
  await stream.close()
  const next = laterFrame?.window?.attentionAt
  check('dock.attention: an attention after 10 s, from ctx.widgets.attention in a timer, gives a window frame with a new attentionAt',
    later.body?.ok === true && laterFrame?.window?.attention === true && Number.isSafeInteger(next) && next - at >= LIMIT_MS,
    JSON.stringify({ at, answer: later.body, frame: laterFrame?.window }))
  return next
}

/**
 * The attention fields are not operator choices, and the dot stays through `window_set` and a host start. The open of the
 * window, its Close, and the Hide of `main` clear it, and a throw or a query stores none.
 * @param {HostHelpers} host
 * @param {number | undefined} at - the `attentionAt` of the dot.
 */
async function clearPart({ call, route, windowRoute, helloWindow, restart, waitRows, check }, at) {
  const layered = await call('window_set', { slug: SLUG, layer: 'normal' })
  const set = await call('window_set', { slug: SLUG, attention: false })
  const kept = await helloWindow(SLUG)
  check('dock.attention: window_set of the layer keeps the dot out of chosen, and window_set of attention changes nothing',
    !layered.isError && kept?.layer === 'normal' && kept.attention === true && kept.attentionAt === at && kept.chosen.every((field) => !field.startsWith('attention')),
    JSON.stringify({ layered: layered.body?.error ?? 'ok', set: set.isError ? set.body?.error : set.body, kept }))

  await restart()
  await waitRows((rows) => rows.get(SLUG)?.status?.kind === 'live')
  const restarted = await helloWindow(SLUG)
  check('dock.attention: the dot stays through a host start', restarted?.attention === true && restarted.attentionAt === at, JSON.stringify(restarted))

  const opened = await windowRoute(SLUG, { minimised: false })
  const openedHello = await helloWindow(SLUG)
  check('dock.attention: minimised false, a click on the dock item, clears the dot',
    opened.status === 200 && opened.body?.window?.minimised === false && noDot(opened.body.window) && noDot(openedHello), JSON.stringify({ opened: opened.body, openedHello }))

  await windowRoute(SLUG, { minimised: true })
  const thrown = await route(SLUG, 'askThenThrow')
  const queried = await route(SLUG, 'askInQuery')
  await sleep(300)
  const clean = await helloWindow(SLUG)
  check('dock.attention: on a minimised window, a mutation that calls w.attention() and then throws stores no attention, and a query that calls it gets the refusal of a write',
    thrown.body?.ok === false && String(thrown.body.error?.message).includes(ATTENTION_THROW_TEXT) && queried.body?.ok === false
      && String(queried.body.error?.message).includes('the query askInQuery cannot write') && clean?.minimised === true && noDot(clean),
    JSON.stringify({ thrown: thrown.body, queried: queried.body, clean }))

  await route(SLUG, 'ask')
  const asked = await helloWindow(SLUG)
  const closed = await windowRoute(SLUG, { shown: false })
  await windowRoute(SLUG, { shown: true, minimised: true })
  await route(SLUG, 'ask')
  const askedAgain = await helloWindow(SLUG)
  const hidden = await route('main', 'hide', { slug: SLUG })
  const hiddenHello = await helloWindow(SLUG)
  check('dock.attention: shown false, the Close of the header, and the Hide of main each clear the dot',
    asked?.attention === true && closed.status === 200 && noDot(closed.body?.window) && askedAgain?.attention === true
      && hidden.body?.result?.ok === true && hiddenHello?.shown === false && noDot(hiddenHello),
    JSON.stringify({ asked, closed: closed.body?.window, askedAgain, hidden: hidden.body, hiddenHello }))
}

/**
 * dock.attention: the steps of {@link framesPart} and {@link clearPart} on the attention widget.
 * @param {HostHelpers} host
 */
export async function attentionPart(host) {
  if (!await install(host)) return
  try {
    const at = await framesPart(host)
    await clearPart(host, at)
  } finally {
    await host.route('main', 'remove', { slug: SLUG })
  }
}
