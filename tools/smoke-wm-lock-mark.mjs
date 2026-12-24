const LOCK_MARK_TOOLTIP = 'Position locked. Click to unlock.'

export async function checkWmLockMark(h) {
  if (!(await h.panelLayer('normal'))) return 'wm lock mark: the action setLayer of main did not set the layer normal'
  try {
    return await lockMarkSteps(h)
  } finally {
    await h.panelLayer('top')
  }
}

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
  if (shown['lock-mark'] !== true || rest.header?.pin !== 'off' || shown['window-button'] !== false || shown.more !== false) {
    return `wm lock mark: at rest, the header of a locked window with the layer normal does not show only the lock mark and the crossed-out pin: ${JSON.stringify(rest.header)}`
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
