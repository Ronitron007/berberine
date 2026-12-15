/**
 * The lock mark of the header for DSH_SMOKE_WM=1 (window_manager.header, the plan row wm.lock_mark). The check of
 * tools/smoke-desktop.mjs gives the helpers, so this module starts nothing itself. The check runs before any lock of the
 * operator: the lock of an agent leaves locked out of chosen, so only the click on the lock mark can put it there. The
 * lock of the panel shows the lock mark in checkWmMarks of tools/smoke-desktop.mjs.
 */

/** The tooltip of the lock mark (window_manager.header). */
const LOCK_MARK_TOOLTIP = 'Position locked. Click to unlock.'

/**
 * A window_set of an agent locks sample, with the layer normal, so a mark that follows the layer fails. Before the lock,
 * chosen must not name locked. At rest the header then shows the lock mark with its tooltip, and no all-desktops mark,
 * and the check saves locked.png. A click on the lock mark makes isMovable() true, the record has locked false, and
 * chosen names locked: a click that writes as an agent fails here. The lock mark is then gone. A window_set of locked
 * true then locks the window again, the mark shows, and locked leaves chosen (window_manager.agent_choices). A
 * window_set of locked false unlocks it for the next checks. A script in the page of sample finds no lock mark. At the
 * end, the panel sets the layer top again.
 * @param h - the helpers: wmMain, panelLayer, recordOf, windowSet, pageFinds, saveWmShot, and note.
 * @returns a finding, or undefined when each step passed.
 */
export async function checkWmLockMark(h) {
  if (!(await h.panelLayer('normal'))) return 'wm lock mark: the action setLayer of main did not set the layer normal'
  try {
    return await lockMarkSteps(h)
  } finally {
    await h.panelLayer('top')
  }
}

/** The steps of {@link checkWmLockMark} with the layer normal. */
async function lockMarkSteps(h) {
  const before = await h.recordOf()
  if (before === null || before.chosen?.includes('locked') !== false) return `wm lock mark: chosen of sample names locked before the lock of the agent, or the record is missing: ${JSON.stringify(before)}`
  const lock = await h.windowSet({ locked: true })
  if (lock.isError) return `wm lock mark: window_set of locked true did not lock the window of sample: ${JSON.stringify(lock)}`
  const rest = await h.wmMain(`
    const locked = await until((wm) => !wm.movable && !wm.top && wm.host?.locked === true && wm.pending === null, 5000)
    hover({ x: -100000, y: -100000 })
    await until((wm) => !wm.hover, 3000)
    await sleep(300)
    return { ok: locked.ok, header: await header(), shot: await capture() }`)
  h.note(`wm lock mark rest: ${JSON.stringify({ ok: rest?.ok, header: rest?.header })}`)
  if (rest?.ok !== true) return `wm lock mark: window_set did not lock the window with the layer normal: ${JSON.stringify(rest)}`
  const shown = rest.header?.shown ?? {}
  if (shown['lock-mark'] !== true || shown['layer-mark'] !== false || shown['window-button'] !== false || shown.more !== false) {
    return `wm lock mark: at rest, the header of a locked window with the layer normal does not show only the lock mark: ${JSON.stringify(rest.header)}`
  }
  if (rest.header.tips?.['lock-mark'] !== LOCK_MARK_TOOLTIP) return `wm lock mark: the lock mark has not the tooltip "${LOCK_MARK_TOOLTIP}": ${JSON.stringify(rest.header.tips)}`
  await h.saveWmShot('locked.png', rest.shot)
  const clicked = await h.wmMain(`
    const failed = await click('lock-mark')
    if (failed !== undefined) return { failed }
    const done = await until((wm) => wm.movable && wm.host?.locked === false && wm.pending === null, 5000)
    hover({ x: -100000, y: -100000 })
    await until((wm) => !wm.hover, 3000)
    await sleep(300)
    return { ok: done.ok, movable: done.value.movable, locked: done.value.host?.locked, top: done.value.top, shown: (await header()).shown }`)
  h.note(`wm lock mark click: ${JSON.stringify(clicked)}`)
  if (clicked?.failed !== undefined) return `wm lock mark: ${String(clicked.failed)}`
  if (clicked?.ok !== true || clicked.top !== false) return `wm lock mark: a click on the lock mark did not make isMovable() true: ${JSON.stringify(clicked)}`
  if (clicked.shown?.['lock-mark'] !== false) return `wm lock mark: the lock mark shows after the click unlocked the window: ${JSON.stringify(clicked.shown)}`
  const record = await h.recordOf()
  h.note(`wm lock mark record: ${JSON.stringify(record)}`)
  if (record?.locked !== false || !record.chosen?.includes('locked')) return `wm lock mark: the record does not have locked false with the choice of the operator: ${JSON.stringify(record)}`
  const relock = await h.windowSet({ locked: true })
  const after = await h.wmMain('await sleep(500); return { movable: read().movable, shown: (await header()).shown }')
  h.note(`wm lock mark relock: ${JSON.stringify({ relock, after })}`)
  if (relock.isError || relock.body?.window?.chosen?.includes('locked') !== false || after?.movable !== false || after.shown?.['lock-mark'] !== true) {
    return `wm lock mark: window_set of locked true after the click of the operator did not lock the window, or chosen still names locked: ${JSON.stringify({ relock, after })}`
  }
  const unlock = await h.windowSet({ locked: false })
  const free = await h.wmMain('return until((wm) => wm.movable, 5000)')
  if (unlock.isError || free?.ok !== true) return `wm lock mark: window_set of locked false did not unlock the window: ${JSON.stringify({ unlock, free })}`
  const inPage = await h.pageFinds("document.querySelector('[data-bar=lock-mark]') !== null")
  if (inPage !== false) return `wm lock mark: a script in the page of sample finds a lock mark, or the page is missing: ${JSON.stringify(inPage)}`
  return undefined
}
