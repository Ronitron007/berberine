import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'
import { setDockHide } from './smoke-dock-setting.mjs'

export const WM_DOCK_SHOTS = join(tmpdir(), 'berberine-wm-dock')

export const WM_DOCK_HELPERS = `
    const dockOf = () => {
      const window = this.dock.window
      return window === undefined || window.isDestroyed() ? undefined : window
    }
    const readChip = () => {
      const window = dockOf()
      if (window === undefined || !this.dock.items.some((item) => item.slug === 'sample')) return null
      const page = window.webContents
      return {
        shown: this.dock.loaded, inView: window.isVisible(), loaded: !page.isLoading(), bounds: window.getBounds(), top: window.isAlwaysOnTop(),
        allSpaces: window.isVisibleOnAllWorkspaces(), ownRenderer: page.getOSProcessId() !== pageContents.getOSProcessId(),
        slugs: this.dock.items.map((item) => item.slug), reveal: this.dock.reveal.kind,
      }
    }
    const dockDom = async () => {
      const window = dockOf()
      if (window === undefined || window.webContents.isLoading()) return null
      return JSON.parse(await window.webContents.executeJavaScript('JSON.stringify({ hover: document.querySelector("[data-brnd=dock]")?.dataset.hover ?? null, shown: document.querySelector("[data-brnd=dock]")?.dataset.shown ?? null, sliding: (document.querySelector("[data-brnd=dock]")?.getAnimations().length ?? 0) > 0, area: { x: screen.availLeft, y: screen.availTop, width: screen.availWidth, height: screen.availHeight }, items: [...document.querySelectorAll("[data-brnd=item]")].map((item) => { const box = item.getBoundingClientRect(); const text = item.querySelector(".brnd-text"); return { slug: item.dataset.slug, color: item.querySelector("[data-brnd=icon]")?.dataset.color ?? null, background: getComputedStyle(item.querySelector("[data-brnd=icon]")).backgroundColor, title: item.querySelector("[data-brnd=title]")?.textContent ?? null, value: item.querySelector("[data-brnd=value]")?.textContent ?? "", textShown: text !== null && getComputedStyle(text).display !== "none", rect: { x: box.x, y: box.y, width: box.width, height: box.height } } }) })'))
    }
    const AWAY = { x: -100000, y: -100000 }
    const stripPoint = (bounds) => ({ x: bounds.x + bounds.width + 7, y: bounds.y + Math.round(bounds.height / 2) })
    const onDock = (bounds) => ({ x: bounds.x + bounds.width - 20, y: bounds.y + Math.round(bounds.height / 2) })
    const openDock = async () => {
      const window = dockOf()
      if (window === undefined || this.dock.items.length === 0) return 'the dock has no item'
      hover((this.dock.hides ? stripPoint : onDock)(window.getBounds()))
      let dom = null
      for (const end = Date.now() + 5000; Date.now() < end; await sleep(50)) {
        dom = await dockDom()
        if (window.isVisible() && this.dock.reveal.kind === 'open' && dom?.hover === 'true' && dom.shown === 'true' && !dom.sliding && dom.items.every((item) => item.textShown)) return dom
      }
      return 'the pointer did not open the dock: ' + JSON.stringify({ reveal: this.dock.reveal, visible: window.isVisible(), dom })
    }
    const clickItem = async (slug, button = 'left') => {
      const dom = await openDock()
      if (typeof dom === 'string') return dom
      const item = dom.items.find((entry) => entry.slug === slug)
      if (item === undefined) return 'the dock has no item of ' + slug + ': ' + JSON.stringify(dom)
      const point = { x: Math.round(item.rect.x + item.rect.width / 2), y: Math.round(item.rect.y + item.rect.height / 2) }
      const page = dockOf().webContents
      page.sendInputEvent({ type: 'mouseMove', ...point })
      page.sendInputEvent({ type: 'mouseDown', ...point, button, clickCount: 1 })
      page.sendInputEvent({ type: 'mouseUp', ...point, button, clickCount: 1 })
      return { point, dom }
    }
    const captureDock = async () => {
      const window = dockOf()
      if (window === undefined) return null
      const { width, height } = window.getContentBounds()
      return { size: { width, height }, layers: [{ ...(await raw(window.webContents)), bounds: { x: 0, y: 0, width, height } }] }
    }
    const chipWindows = () => dockOf()?.constructor.getAllWindows().map((item) => item.getTitle()).filter((title) => title.endsWith('chip')) ?? []`

const SECOND = 'dock-second'

function dockWant(area, count, hover) {
  const width = hover ? 220 : 40
  const height = Math.min(12 + count * 28 + Math.max(0, count - 1) * 6, Math.floor(area.height * 0.8))
  return { x: area.x + area.width - 8 - width, y: area.y + Math.round((area.height - height) / 2), width, height }
}

export async function installWidget({ deadline, mcpClient, withWidgetWindows, temp }, slug, title, source) {
  const call = await mcpClient(deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const template = legacyTemplate(slug, title)
  const dir = join(temp, slug)
  for (const file of template.body?.files ?? []) {
    await mkdir(join(dir, file.path, '..'), { recursive: true })
    await writeFile(join(dir, file.path), source !== undefined && file.path === 'src/index.ts' ? source : file.text)
  }
  const installed = await tool('widget_install', { dir })
  if (installed.isError || installed.body?.application !== 'applied') return { failed: `the install of ${slug} failed: ${JSON.stringify(installed.body?.error ?? installed.body)}` }
  const loaded = await withWidgetWindows(deadline, `async function () {
    const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
    for (const end = Date.now() + 20000; Date.now() < end; await sleep(100)) {
      const entry = this.windows.get(${JSON.stringify(slug)})
      if (entry !== undefined && !entry.window.isDestroyed() && entry.window.isVisible() && entry.loaded === true) return true
    }
    return false
  }`)
  return { remove: () => tool('widget_remove', { slug }), loaded }
}

async function dockFirst({ deadline, wmMain, note }) {
  const minimised = await wmMain(deadline, `
    const before = read()
    if (!before.visible || before.chip !== null || before.minimised) return { failed: 'the window of sample does not show as a window before Minimise', before }
    const failed = await click('minimise')
    if (failed !== undefined) return { failed }
    hover(AWAY)
    const rest = await until((wm) => !wm.visible && wm.chip?.inView === true && wm.chip.reveal === 'resting', 5000)
    await sleep(400)
    const dom = await dockDom()
    const docked = await until((wm) => wm.pending === null && wm.host?.minimised === true, 5000)
    return { before: before.bounds, ok: rest.ok && docked.ok, value: { ...docked.value, chip: rest.value.chip }, dom, look: this.host.get('sample')?.look ?? null }`)
  note(`wm dock: ${JSON.stringify(minimised)}`)
  if (minimised?.failed !== undefined) return { failed: `${String(minimised.failed)}: ${JSON.stringify(minimised.before ?? null)}` }
  if (minimised?.ok !== true) return { failed: `Minimise did not hide the window and show the dock at rest, or the host does not have minimised true: ${JSON.stringify(minimised?.value)}` }
  const problems = []
  const dock = minimised.value.chip
  const area = minimised.dom?.area
  const want = area === undefined ? null : dockWant(area, 1, false)
  if (JSON.stringify(dock?.bounds) !== JSON.stringify(want)) problems.push(`the dock is not 8 points from the right edge of the work area, in the middle: ${JSON.stringify({ dock: dock?.bounds, want, area })}`)
  if (dock?.top !== true || dock.allSpaces !== true || dock.ownRenderer !== true) problems.push(`the dock is not on top, on all Spaces, in its own renderer: ${JSON.stringify(dock)}`)
  const items = minimised.dom?.items
  if (minimised.dom?.shown !== 'true' || minimised.dom.hover !== 'false') problems.push(`the dock at rest is not narrow and in view: ${JSON.stringify(minimised.dom)}`)
  if (items?.length !== 1 || items[0].slug !== 'sample' || typeof items[0].color !== 'string' || items[0].color !== minimised.look?.color || items[0].textShown) {
    problems.push(`the dock does not show one item of sample in the colour of sample, with no text at rest: ${JSON.stringify({ items, look: minimised.look })}`)
  }
  return problems.length > 0 ? { failed: problems.join('; ') } : { before: minimised.before, area }
}

async function dockPointer({ deadline, wmMain, note }, hides, problems) {
  const mode = hides ? 'hidden' : 'resting'
  const seen = await wmMain(deadline, `
    const atRest = (wm) => wm.chip?.reveal === '${mode}' && wm.chip.inView === ${String(!hides)}
    const settled = await until(atRest, 5000)
    await sleep(4000)
    const stays = atRest(read())
    const { bounds } = read().chip
    const strip = stripPoint(bounds)
    hover(${hides ? '{ x: strip.x, y: bounds.y - 4 }' : 'strip'})
    await sleep(800)
    const ignored = atRest(read())
    const opened = await openDock()
    hover(AWAY)
    const back = await until(atRest, 3000)
    return { settled: settled.ok, stays, ignored, opened: typeof opened === 'string' ? opened : 'open', back: back.ok, chip: back.value.chip }`)
  note(`wm dock pointer ${mode}: ${JSON.stringify(seen)}`)
  if (seen?.settled !== true || seen.stays !== true) problems.push(`with no pointer on it, the dock is not ${mode}: ${JSON.stringify(seen)}`)
  if (seen?.ignored !== true) problems.push(`a pointer ${hides ? 'at the edge above the dock' : 'in the edge strip'} changed the ${mode} dock`)
  if (seen?.opened !== 'open') problems.push(String(seen?.opened))
  if (seen?.back !== true) problems.push(`the dock is not ${mode} again after the pointer leaves it: ${JSON.stringify(seen?.chip)}`)
}

async function dockTwo({ deadline, wmMain, hostWidgets, saveWmShot, note }, area, problems) {
  const count = (await hostWidgets(deadline, "async (widgets) => widgets.get('sample')", []))?.data?.count
  const two = await wmMain(deadline, `
    this.minimiseChosen(${JSON.stringify(SECOND)}, true)
    const both = await until((wm) => wm.chip?.slugs?.length === 2 && wm.chip.inView, 5000)
    await sleep(400)
    const rest = { value: both.value, dom: await dockDom() }
    const dom = await openDock()
    if (typeof dom === 'string') return { rest, failed: dom }
    return { rest, wide: true, hover: { value: read(), dom }, shot: await captureDock() }`)
  note(`wm dock two: ${JSON.stringify({ ...two, shot: two?.shot ? 'taken' : null })}`)
  const slugs = two?.rest?.dom?.items?.map((entry) => entry.slug)
  if (JSON.stringify(slugs) !== JSON.stringify(['sample', SECOND])) problems.push(`two minimised widgets do not give two items with the older one at the top: ${JSON.stringify(slugs)}`)
  const rest = two?.rest?.value?.chip?.bounds
  const wide = two?.hover?.value?.chip?.bounds
  if (JSON.stringify(rest) !== JSON.stringify(dockWant(area, 2, false))) problems.push(`the dock of two items is not at its place: ${JSON.stringify(rest)}`)
  if (two?.failed !== undefined) problems.push(String(two.failed))
  if (two?.wide !== true || JSON.stringify(wide) !== JSON.stringify(dockWant(area, 2, true)) || wide.x + wide.width !== rest?.x + rest?.width) {
    problems.push(`open, the dock is not 220 points wide with its right edge in place: ${JSON.stringify({ rest, wide })}`)
  }
  const shown = two?.hover?.dom?.items ?? []
  if (shown[0]?.title !== 'Sample' || shown[0].value !== String(count) || !shown[0].textShown || shown[1]?.title !== 'Dock Second' || !shown[1].textShown) {
    problems.push(`open, the items do not show their title and chip value: ${JSON.stringify({ count, shown })}`)
  }
  if (two?.shot) await saveWmShot('dock.png', two.shot, WM_DOCK_SHOTS)
  else problems.push('the check could not capture the dock')
  const added = await hostWidgets(deadline, "async (widgets) => (await widgets.call('sample', 'add', { by: 1 }, { caller: 'smoke-wm' })).rev", [])
  const live = await wmMain(deadline, `
    let dom = null
    for (const end = Date.now() + 5000; Date.now() < end; await sleep(100)) {
      dom = await dockDom()
      if (dom?.items?.[0]?.value === ${JSON.stringify(String(count + 1))}) return { ok: true, dom }
    }
    return { ok: false, dom }`)
  note(`wm dock live: ${JSON.stringify({ added, live })}`)
  if (live?.ok !== true) problems.push(`after an add of sample, its item does not show ${String(count + 1)}: ${JSON.stringify(live?.dom?.items)}`)
}

async function dockOpen({ deadline, wmMain, hostWidgets, note }, before, problems) {
  const opened = await wmMain(deadline, `
    const clicked = await clickItem('sample')
    if (typeof clicked === 'string') return { failed: clicked }
    const back = await until((wm) => wm.visible && wm.chip === null && wm.pending === null && wm.host?.minimised === false, 5000)
    await sleep(300)
    return { ok: back.ok, bounds: read().bounds, focused: entry.window.isFocused(), slugs: this.dock.items.map((item) => item.slug) }`)
  note(`wm dock click: ${JSON.stringify(opened)}`)
  if (opened?.failed !== undefined) {
    problems.push(String(opened.failed))
    return
  }
  if (opened?.ok !== true || JSON.stringify(opened.slugs) !== JSON.stringify([SECOND])) problems.push(`a click on the item of sample did not open the window and remove the item, or the host does not have minimised false: ${JSON.stringify(opened)}`)
  if (JSON.stringify(opened?.bounds) !== JSON.stringify(before)) problems.push(`a click on the item opened the window at ${JSON.stringify(opened?.bounds)}, not at its last size and place ${JSON.stringify(before)}`)
  if (opened?.focused !== true) problems.push('a click on the item of sample did not give the window the focus')
  const record = await hostWidgets(deadline, "async (widgets) => (await widgets.call('main', 'widgets', {}, { caller: 'smoke-wm' })).result?.widgets?.find((row) => row.slug === 'sample')?.windowData ?? null", [])
  if (record?.minimised !== false || !record.chosen?.includes('minimised')) problems.push(`the record of sample does not have minimised false with its choice: ${JSON.stringify(record)}`)
  const empty = await wmMain(deadline, `
    const clicked = await clickItem(${JSON.stringify(SECOND)})
    if (typeof clicked === 'string') return { failed: clicked }
    hover(AWAY)
    const gone = await until(() => this.dock.items.length === 0 && dockOf()?.isVisible() !== true, 5000)
    return { ok: gone.ok, chips: chipWindows(), second: this.windows.get(${JSON.stringify(SECOND)})?.window.isVisible() ?? null }`)
  note(`wm dock empty: ${JSON.stringify(empty)}`)
  if (empty?.failed !== undefined || empty?.ok !== true || empty.second !== true) problems.push(`with no item left, the dock still shows, or the second window did not open: ${JSON.stringify(empty)}`)
  if (empty?.chips?.length !== 0) problems.push(`Electron main has a chip window: ${JSON.stringify(empty?.chips)}`)
}

async function dockClose({ deadline, wmMain, hostWidgets, note }, problems) {
  const closed = await wmMain(deadline, `
    this.minimiseChosen(${JSON.stringify(SECOND)}, true)
    const docked = await until((wm) => this.dock.items.length === 1 && !this.pending.has(${JSON.stringify(SECOND)}), 5000)
    if (!docked.ok) return { failed: 'Minimise did not put the second widget in the dock' }
    const clicked = await clickItem(${JSON.stringify(SECOND)}, 'right')
    if (typeof clicked === 'string') return { failed: clicked }
    if (!(await until(() => this.dock.popup !== undefined, 3000)).ok) return { failed: 'a right click on the item did not open the menu' }
    const menu = this.dock.popup
    const labels = menu.items.map((item) => item.label || item.type)
    // macOS shows the menu in a later task: a close before it shows does nothing. Close it until it is gone.
    for (const end = Date.now() + 5000; this.dock.popup !== undefined && Date.now() < end; await sleep(250)) menu.closePopup(dockOf())
    if (this.dock.popup !== undefined) return { failed: 'the menu of the item did not close' }
    menu.items.at(-1).click()
    const gone = await until(() => this.dock.items.length === 0 && !this.windows.has(${JSON.stringify(SECOND)}) && dockOf()?.isVisible() !== true, 10000)
    return { labels, ok: gone.ok, slugs: this.dock.items.map((item) => item.slug) }`)
  note(`wm dock close: ${JSON.stringify(closed)}`)
  if (closed?.failed !== undefined) {
    problems.push(String(closed.failed))
    return
  }
  if (JSON.stringify(closed?.labels) !== JSON.stringify(['Open', 'Settings…', 'separator', 'Close'])) problems.push(`the menu of the item is not Open, Settings…, a separator, and Close: ${JSON.stringify(closed?.labels)}`)
  if (closed?.ok !== true) problems.push(`Close did not remove the item and the window of the second widget: ${JSON.stringify(closed)}`)
  const row = await hostWidgets(deadline, "async (widgets, slug) => (await widgets.call('main', 'widgets', {}, { caller: 'smoke-wm' })).result?.widgets?.find((row) => row.slug === slug) ?? null", [SECOND])
  if (row?.status?.kind !== 'turned-off') problems.push(`after Close, the panel does not have the second widget as turned off: ${JSON.stringify(row)}`)
  const back = await wmMain(deadline, `
    hover(AWAY)
    const answer = await fetch(new URL('/api/widgets/main/call', this.target.url), { method: 'POST', headers: { 'content-type': 'application/json', cookie: this.target.cookie }, body: ${JSON.stringify(JSON.stringify({ action: 'turnOn', args: { slug: SECOND } }))} })
    const on = await answer.json()
    const docked = await until(() => this.dock.items.length === 1, 10000)
    await sleep(500)
    const peeked = dockOf()?.isVisible() ?? null
    const shown = this.windows.get(${JSON.stringify(SECOND)})?.window.isVisible() ?? null
    const clicked = await clickItem(${JSON.stringify(SECOND)})
    hover(AWAY)
    const empty = await until(() => this.dock.items.length === 0 && dockOf()?.isVisible() !== true, 5000)
    return { on, docked: docked.ok, peeked, shown, clicked, empty: empty.ok }`)
  note(`wm dock close, turn on: ${JSON.stringify(back)}`)
  if (back?.on?.result?.ok !== true || back.docked !== true || back.peeked !== false || back.shown !== false || back.empty !== true) problems.push(`Turn on after Close did not bring the second widget back in the hidden dock: ${JSON.stringify(back)}`)
}

export async function checkWmDock(helpers) {
  const { deadline, findWidgetPage, evaluate } = helpers
  const first = await dockFirst(helpers)
  if (first.failed !== undefined) return `wm dock: ${first.failed}`
  const problems = []
  const second = await installWidget(helpers, SECOND, 'Dock Second')
  if (second.failed !== undefined) return `wm dock: ${second.failed}`
  try {
    if (second.loaded !== true) return `wm dock: the window of ${SECOND} did not show`
    await dockPointer(helpers, false, problems)
    const hidden = await setDockHide(helpers, true)
    if (hidden !== undefined) return `wm dock: ${hidden}`
    await dockPointer(helpers, true, problems)
    await dockTwo(helpers, first.area, problems)
    await dockOpen(helpers, first.before, problems)
    await dockClose(helpers, problems)
  } finally {
    await setDockHide(helpers, false).catch(() => undefined) // ignore-error: the next run starts from a new profile
    await second.remove().catch(() => undefined) // ignore-error: the next run starts from a new profile
  }
  const page = await findWidgetPage('sample', Math.min(deadline, Date.now() + 15_000))
  const reach = page === undefined ? null : JSON.parse(String(await evaluate(page.webSocketDebuggerUrl, "JSON.stringify({ dock: document.querySelector('[data-brnd], [data-berberine-chip]') !== null, bridge: typeof window.berberineDock })", deadline)))
  if (reach?.dock !== false || reach.bridge !== 'undefined') problems.push(`a script in the page of sample finds a dock element or the dock bridge, or the page is gone: ${JSON.stringify(reach)}`)
  return problems.length === 0 ? undefined : `wm dock: ${problems.join('; ')}`
}
