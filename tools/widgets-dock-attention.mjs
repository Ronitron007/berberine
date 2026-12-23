import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { ASK_LATER_MS, ATTENTION_THROW_TEXT, attentionSource } from './fixtures/attention-widget.mjs'
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'

const SLUG = 'attention-check'
const LIMIT_MS = 10_000

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const noDot = (window) => typeof window === 'object' && window !== null && !('attention' in window) && !('attentionAt' in window)

const windowFrames = (frames, index) => frames.slice(index).filter((frame) => frame.type === 'window' && frame.slug === SLUG)

async function install({ call, waitRows, check, work }) {
  const template = legacyTemplate(SLUG, 'Attention Check')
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

async function framesPart({ route, windowRoute, openEvents, helloWindow, check }) {
  await sleep(500)
  const stream = await openEvents()
  await stream.next((frame) => frame.type === 'hello')
  const shownAsk = await route(SLUG, 'ask')
  await sleep(500)
  const shownHello = await helloWindow(SLUG)
  check('dock.attention: an attention on a window on screen changes nothing: no window frame, and no dot in the window data',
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
  const mainOpened = await route('main', 'open', { slug: SLUG })
  const mainHello = await helloWindow(SLUG)
  check('dock.attention: the Open of main clears the dot',
    asked?.attention === true && mainOpened.body?.result?.ok === true && mainHello?.minimised === false && noDot(mainHello),
    JSON.stringify({ asked, opened: mainOpened.body, mainHello }))
}

export async function attentionPart(host) {
  if (!await install(host)) return
  try {
    const at = await framesPart(host)
    await clearPart(host, at)
  } finally {
    await host.route('main', 'remove', { slug: SLUG })
  }
}
