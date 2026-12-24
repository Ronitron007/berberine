import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { berberinePids, macWindows, startHolder, stopHolder } from './smoke-desktop-keys-front.mjs'

const LAYER_MARK_TOOLTIP = 'Shows on all desktops. Click to show it only on this desktop.'
const TIPS_SHOTS = join(tmpdir(), 'berberine-wm-tips')

export async function checkWmTips(h) {
  const start = await h.wmMain('hover({ x: -100000, y: -100000 }); await until((wm) => !wm.hover, 3000); return { pid: process.pid, bounds: read().bounds }')
  if (!Number.isInteger(start?.pid)) return `wm tips: no window of sample: ${JSON.stringify(start)}`
  const front = await frontIsOther(start.pid, 0)
  h.note(`wm tips front at the start: ${JSON.stringify(front)}`)
  if (front.ok) return tipSteps(h, start.pid)
  const { bounds } = start
  const place = { x: bounds.x >= 220 ? bounds.x - 200 : bounds.x + bounds.width + 20, y: bounds.y + 40, width: 160, height: 100 }
  const holder = await startHolder(h.root, h.deadline, place)
  try {
    h.note(`wm tips holder=${JSON.stringify(holder.ready)}`)
    if (holder.ready.ready !== true) return `wm tips: the second app did not start: ${JSON.stringify(holder.ready)}`
    return await tipSteps(h, start.pid)
  } finally {
    await stopHolder(holder)
    const settled = await h.wmMain(SETTLE_DISPLAYS)
    h.note(`wm tips displays after the second app: ${JSON.stringify(settled)}`)
  }
}

const SETTLE_DISPLAYS = `
    const owner = this
    const handler = Object.getPrototypeOf(owner).displaysChanged
    let last = Date.now()
    let count = 0
    owner.displaysChanged = function () { last = Date.now(); count += 1; return handler.call(this) }
    try {
      for (const end = Date.now() + 10000; Date.now() - last < 1000 && Date.now() < end;) await sleep(100)
    } finally {
      delete owner.displaysChanged
    }
    return { count, quiet: Date.now() - last >= 1000 }`

async function frontIsOther(pid, wait = 5000) {
  for (const end = Date.now() + wait; ; await new Promise((resolve) => { setTimeout(resolve, 200) })) {
    const front = (await macWindows([])).front
    const ours = await berberinePids(pid)
    if (Number.isInteger(front) && !ours.includes(front)) return { ok: true, front }
    if (Date.now() > end) return { ok: false, front, ours: ours.length }
  }
}

async function tipSteps(h, pid) {
  const before = await frontIsOther(pid)
  if (!before.ok) return `wm tips: berberine is the front app with the second app started: ${JSON.stringify(before)}`
  const shown = await h.wmMain(`
    const tip = async () => JSON.parse(await contents.executeJavaScript('JSON.stringify((() => { const tip = document.querySelector("[data-bar=tip]"); const mark = document.querySelector("[data-bar=layer-mark]"); const box = tip?.getBoundingClientRect(); return { hidden: tip?.hidden ?? null, text: tip?.textContent ?? null, box: box === undefined ? null : { x: box.x, y: box.y, right: box.right, bottom: box.bottom }, title: mark?.hasAttribute("title") ?? null } })())'))
    if (!(await hoverWindow()).ok) return { failed: 'the header does not show its controls with the hook point in the window' }
    const mark = await screenRect('layer-mark')
    if (mark === null) return { failed: 'the header has no all-desktops mark inside its view' }
    // The trace of the label in Electron main, for the note: each hide, show, and script call, and its answer.
    const label0 = barEntry()?.header?.tip
    const trace = []
    const rested = Date.now()
    for (const name of ['hide', 'show', 'run']) {
      const method = Object.getPrototypeOf(label0)[name]
      label0[name] = function (...args) {
        const value = method.apply(this, args)
        if (trace.length < 40) trace.push({ name, at: Date.now() - rested, arg: name === 'show' ? args[0] : undefined })
        if (value instanceof Promise) void value.then((result) => { if (trace.length < 40) trace.push({ name: name + ':done', at: Date.now() - rested, result }) })
        return value
      }
    }
    hover(centerOf(mark))
    await sleep(250)
    const early = await tip()
    let label = early
    for (const end = rested + 3000; label.hidden !== false && Date.now() < end; await sleep(50)) label = await tip()
    const after = Date.now() - rested
    const inside = { point: label0.point ?? null, waiting: label0.timer !== undefined, bottom: label0.bottom, mark: centerOf(mark), content: window.getContentBounds() }
    for (const name of ['hide', 'show', 'run']) delete label0[name]
    const value = read()
    const shot = await capture()
    hover({ x: -100000, y: -100000 })
    let gone = await tip()
    for (const end = Date.now() + 3000; (gone.hidden !== true || read().barBounds.height !== HEADER) && Date.now() < end; await sleep(50)) gone = await tip()
    return { early, label, after, trace: label.hidden === false ? trace.length : trace, inside, focused: window.isFocused(), barFocused: value.focused, bounds: value.bounds, barBounds: value.barBounds, shot, gone, rest: read().barBounds }`)
  const { shot, ...noted } = shown ?? {}
  h.note(`wm tips: ${JSON.stringify(noted)}`)
  if (shown?.failed !== undefined) return `wm tips: ${String(shown.failed)}`
  if (shown?.focused !== false || shown.barFocused !== false) return `wm tips: the window of sample has the focus with the second app in front: ${JSON.stringify(noted)}`
  if (shown.label?.title !== false) return `wm tips: the all-desktops mark has a title attribute: ${JSON.stringify(shown.label)}`
  if (shown.early?.hidden !== true) return `wm tips: the label shows 250 ms after the point stops on the mark, before 500 ms: ${JSON.stringify(shown.early)}`
  const { label, bounds, barBounds } = shown
  if (label?.hidden !== false || label.text !== LAYER_MARK_TOOLTIP) return `wm tips: no label "${LAYER_MARK_TOOLTIP}" 3 s after the point stopped on the all-desktops mark of a window with no focus: ${JSON.stringify(noted)}`
  const box = label.box
  if (box === null || box.y < 28 || box.x < 0 || box.right > bounds.width || box.bottom > barBounds.height || barBounds.height > bounds.height) {
    return `wm tips: the label is not under the header inside the window and the header view: ${JSON.stringify({ box, bounds, barBounds })}`
  }
  await h.saveWmShot('tips.png', shot, TIPS_SHOTS)
  if (shown.gone?.hidden !== true || shown.rest?.height !== 28) return `wm tips: the label did not hide when the point left the window: ${JSON.stringify({ gone: shown.gone, rest: shown.rest })}`
  const after = await frontIsOther(pid)
  if (!after.ok) return `wm tips: berberine became the front app after the hover: ${JSON.stringify(after)}`
  return undefined
}
