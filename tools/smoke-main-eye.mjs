/**
 * The eye of the row of sample in the Widgets tab of the panel (spec `dock`, part `dock.eye.rules`, unit main.rows), for
 * the check DSH_SMOKE_MAIN=1 of `tools/smoke-desktop.mjs`. The eye is a toggle button that shows while the pointer is on
 * the row. A real pointer click at its middle hides a window that is open on screen, and shows a hidden or a minimised
 * window. After each click, the group of the row, the window, aria-pressed, and the label of the eye match. The note of
 * the first click tells if a real pointer click reaches the eye (`dock.open`). Space on the focused eye toggles it, and
 * the eye keeps the focus. Show all of the group Hidden keeps a minimised window as its chip. This module is not a check
 * by itself: the smoke check calls it with its helpers.
 * @module tools/smoke-main-eye
 */

/**
 * The helpers of `tools/smoke-desktop.mjs` that this module uses.
 * @typedef {object} EyeHelpers
 * @property {{ webSocketDebuggerUrl: string }} target - the DevTools target of the page of main.
 * @property {number} deadline - the end of the smoke run, in ms since the epoch.
 * @property {(url: string, expression: string, deadline: number) => Promise<unknown>} evaluate - Runtime.evaluate.
 * @property {(url: string, deadline: number) => Promise<{ close: () => void }>} cdpSession - a DevTools session.
 * @property {(session: object, method: string, params: object) => Promise<unknown>} cdpCall - one DevTools call.
 * @property {(deadline: number, body: string) => Promise<any>} wmMain - runs `body` in Electron main for sample.
 * @property {(target: object, until: number, accept: (value: any) => boolean) => Promise<{ ok: boolean, value: any }>} pollRows
 *   - polls the read of the Widgets tab (`rowsReadExpression` of tools/smoke-main-rows.mjs).
 * @property {(slug: string, want: boolean, until: number) => Promise<boolean | null>} waitWindowShown - polls the window.
 * @property {(line: string) => void} note - writes one line to the log of the run.
 */

const SAMPLE_EYE = '[data-brne=widget-row][data-slug="sample"] [data-brne=eye]'

/**
 * dock.eye.rules: a real pointer click at the middle of the first element at `selector` in the page of main. It scrolls
 * the element into view and sends a mouse move to its middle with Input.dispatchMouseEvent of the DevTools protocol, so
 * the row under the pointer shows its tools (main_widget.widgets.list). Then it reads the element that the hit test of
 * the page finds there, and sends a press and a release, so the click goes through the hit test, as a click of the
 * operator does. Gives `{ x, y, hit, onTarget }`, where `hit` names the element at the point (the `data-brne` of its
 * closest marked element), or `{ failed }`. It sends no click when the hit test finds another element.
 * @param {EyeHelpers} helpers
 * @param {string} selector
 * @param {'left' | 'right'} [button] - the mouse button; right opens the menu of a row.
 */
export async function pointerClick({ target, deadline, evaluate, cdpSession, cdpCall }, selector, button = 'left') {
  const middle = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, `JSON.stringify((() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (node === null) return null
    node.scrollIntoView({ block: 'center', inline: 'center' })
    const box = node.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  })())`, deadline)))
  if (middle === null) return { failed: `no element at ${selector}` }
  const session = await cdpSession(target.webSocketDebuggerUrl, deadline)
  try {
    await cdpCall(session, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: middle.x, y: middle.y, button: 'none', buttons: 0, clickCount: 0 })
    await new Promise((resolve) => setTimeout(resolve, 150))
    const at = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, `JSON.stringify((() => {
      const node = document.querySelector(${JSON.stringify(selector)})
      const hit = document.elementFromPoint(${String(middle.x)}, ${String(middle.y)})
      return { x: ${String(middle.x)}, y: ${String(middle.y)}, hit: hit?.closest('[data-brne]')?.getAttribute('data-brne') ?? hit?.tagName ?? null, onTarget: node !== null && hit !== null && (hit === node || node.contains(hit)) }
    })())`, deadline)))
    if (!at.onTarget) return { ...at, failed: `the hit test at the middle of ${selector} (${String(Math.round(at.x))}, ${String(Math.round(at.y))}) finds ${String(at.hit)}, not the element` }
    const buttons = button === 'left' ? 1 : 2
    for (const [type, held] of [['mousePressed', buttons], ['mouseReleased', 0]]) {
      await cdpCall(session, 'Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button, buttons: held, clickCount: 1 })
    }
    return at
  } finally {
    session.close()
  }
}

/** The row of sample in a read of the Widgets tab. */
const sampleTile = (value) => value?.rows?.find((item) => item.slug === 'sample')

/** A test of the row of sample: its group, and the action, aria-pressed, label, and title of its eye, with no call that waits. */
const eyeIs = (group, action, pressed, label) => (value) => {
  const tile = sampleTile(value)
  return tile?.group === group && tile.eye === action && tile.pressed === pressed && tile.eyeLabel === label && tile.eyeTitle === label && !tile.busy
}

/** The two toggles from a window that is open on screen: the group, the eye action, aria-pressed, the label, and the window. */
const EYE_STEPS = [['hidden', 'show', 'false', 'Show Sample', false], ['on-screen', 'hide', 'true', 'Hide Sample', true]]

/** The end of a wait of 15 s, before the end of the run. */
const soonOf = (deadline) => () => Math.min(deadline, Date.now() + 15_000)

/**
 * The body of a wait in Electron main (wmMain) for a settled chip of sample: `test` holds, the chip shows, its page
 * loaded, and its bounds did not change for 300 ms. A chip that closes while it changes its size can end Electron main
 * (wm.header, as `chipSettled` of tools/smoke-desktop-keys.mjs says), so each step that closes the chip waits for this.
 * @param {string} test - a test of the read `wm`, as source text.
 */
const settledChip = (test) => `
    let last
    let same = 0
    return until((wm) => {
      const bounds = JSON.stringify(wm.chip?.bounds ?? null)
      same = bounds === last ? same + 1 : 0
      last = bounds
      return ${test} && wm.chip?.shown === true && wm.chip.loaded === true && same >= 6
    }, 5000)`

/**
 * The checks of the eye of sample: a pointer click hides the window that is open on screen, and a second one shows it.
 * Then Space does the same, a Minimise and a click open the window, and Show all keeps the chip. Gives the failure text,
 * or undefined.
 * @param {EyeHelpers} helpers
 */
export async function checkMainEye(helpers) {
  const { target, deadline, pollRows, waitWindowShown, note } = helpers
  const soon = soonOf(deadline)
  const start = await pollRows(target, soon(), eyeIs('on-screen', 'hide', 'true', 'Hide Sample'))
  if (!start.ok) return `main rows: the eye of sample on screen is not pressed with the label Hide Sample: ${JSON.stringify(sampleTile(start.value) ?? start.value)}`
  for (const [index, [face, action, pressed, label, visible]] of EYE_STEPS.entries()) {
    const clicked = await pointerClick(helpers, SAMPLE_EYE)
    if (index === 0) note(`main rows eye first pointer click (dock.open)=${JSON.stringify(clicked)}`)
    if (clicked.failed !== undefined) return `main rows: a pointer click on the eye of sample: ${clicked.failed}`
    const changed = await pollRows(target, soon(), eyeIs(face, action, pressed, label))
    const shown = await waitWindowShown('sample', visible, soon())
    note(`main rows eye ${face}=${JSON.stringify({ tile: sampleTile(changed.value), shown })}`)
    if (!changed.ok || shown !== visible) {
      return `main rows: after a pointer click on the eye, the row of sample is not ${face} with aria-pressed ${pressed} and the label ${label}, or its window ${visible ? 'does not show' : 'still shows'}: ${JSON.stringify({ tile: sampleTile(changed.value) ?? changed.value, shown })}`
    }
    const head = changed.value.heads?.find((item) => item.group === face)?.text
    if (head !== `${face === 'hidden' ? 'Hidden' : 'On screen'} · 1`) return `main rows: the line of the group of sample does not give its name and the count 1: ${JSON.stringify(changed.value.heads)}`
  }
  return (await checkKeyboardEye(helpers)) ?? (await minimise(helpers)) ?? (await openFromChip(helpers, 'a Minimise')) ?? (await checkShowAllChip(helpers))
}

/**
 * A keyboard toggle: Space on the focused eye hides sample, and Space again shows it. While the call waits the eye is
 * aria-disabled, not disabled, so it keeps the focus and the second Space reaches it. Gives the failure text, or undefined.
 * @param {EyeHelpers} helpers
 */
async function checkKeyboardEye(helpers) {
  const { target, deadline, evaluate, cdpSession, cdpCall, pollRows, waitWindowShown, note } = helpers
  const soon = soonOf(deadline)
  const eye = JSON.stringify(SAMPLE_EYE)
  await evaluate(target.webSocketDebuggerUrl, `document.querySelector(${eye})?.focus()`, deadline)
  for (const [face, action, pressed, label, visible] of EYE_STEPS) {
    const session = await cdpSession(target.webSocketDebuggerUrl, deadline)
    try {
      for (const type of ['keyDown', 'keyUp']) {
        await cdpCall(session, 'Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, ...(type === 'keyDown' ? { text: ' ' } : {}) })
      }
    } finally {
      session.close()
    }
    const changed = await pollRows(target, soon(), eyeIs(face, action, pressed, label))
    const shown = await waitWindowShown('sample', visible, soon())
    const focused = String(await evaluate(target.webSocketDebuggerUrl, `String(document.activeElement === document.querySelector(${eye}))`, deadline))
    note(`main rows eye space ${face}=${JSON.stringify({ tile: sampleTile(changed.value), shown, focused })}`)
    if (!changed.ok || shown !== visible || focused !== 'true') {
      return `main rows: after Space on the focused eye, the row of sample is not ${face}, its window ${visible ? 'does not show' : 'still shows'}, or the eye lost the focus: ${JSON.stringify({ tile: sampleTile(changed.value) ?? changed.value, shown, focused })}`
    }
  }
  return undefined
}

/**
 * Minimise sample through the route, as the menu of the pill does. A minimised window is not open on screen: its row is
 * in the group In dock, its eye is not pressed, and its label is Open Sample. Gives the failure text, or undefined.
 * @param {EyeHelpers} helpers
 */
async function minimise({ target, deadline, wmMain, pollRows, note }) {
  const chipped = await wmMain(deadline, `
    const posted = await post({ minimised: true })
    if (posted.status !== 200) return { failed: 'POST /api/widget-windows/sample with minimised true gave ' + String(posted.status) + ' ' + JSON.stringify(posted.body) }
    ${settledChip('!wm.visible && wm.pending === null && wm.host?.minimised === true')}`)
  if (chipped?.failed !== undefined || chipped?.ok !== true) return `main rows: sample did not become a chip: ${JSON.stringify(chipped?.failed ?? chipped?.value ?? chipped)}`
  const asChip = await pollRows(target, soonOf(deadline)(), eyeIs('in-dock', 'show', 'false', 'Open Sample'))
  note(`main rows eye minimised=${JSON.stringify(sampleTile(asChip.value) ?? asChip.value)}`)
  if (!asChip.ok) return `main rows: while sample is minimised, its eye is not unpressed with the label Open Sample: ${JSON.stringify(sampleTile(asChip.value) ?? asChip.value)}`
  return undefined
}

/**
 * A pointer click on the eye of minimised sample calls Show, which sets minimised to false: the window opens, the chip
 * goes, and the eye is pressed again. Gives the failure text, or undefined.
 * @param {EyeHelpers} helpers
 * @param {string} after - the step that made the chip, for the failure text.
 */
async function openFromChip(helpers, after) {
  const { target, deadline, wmMain, pollRows, note } = helpers
  const clicked = await pointerClick(helpers, SAMPLE_EYE)
  if (clicked.failed !== undefined) return `main rows: a pointer click on the eye of minimised sample after ${after}: ${clicked.failed}`
  const opened = await wmMain(deadline, 'return until((wm) => wm.visible && wm.chip === null && wm.pending === null && wm.host?.minimised === false, 5000)')
  const openTile = await pollRows(target, soonOf(deadline)(), eyeIs('on-screen', 'hide', 'true', 'Hide Sample'))
  note(`main rows eye open after ${after}=${JSON.stringify({ window: opened?.ok, host: opened?.value?.host ?? opened, tile: sampleTile(openTile.value) })}`)
  if (opened?.ok !== true || !openTile.ok) {
    return `main rows: after ${after}, a pointer click on the eye of minimised sample does not open its window, or the eye is not pressed with the label Hide Sample: ${JSON.stringify({ window: opened?.value ?? opened, tile: sampleTile(openTile.value) ?? openTile.value })}`
  }
  return undefined
}

/**
 * Show all of the group Hidden keeps the minimised form: after a Minimise, the Close of the pill hides the chip, and the
 * row goes to Hidden. Show all of Hidden shows the chip again, not the window, and the row goes back to In dock.
 * Electron main keeps minimised true. Then the eye opens the window for the later steps. Gives the failure text, or
 * undefined.
 * @param {EyeHelpers} helpers
 */
async function checkShowAllChip(helpers) {
  const { target, deadline, wmMain, pollRows, note } = helpers
  const failed = await minimise(helpers)
  if (failed !== undefined) return failed
  const closed = await wmMain(deadline, `
    const posted = await post({ shown: false })
    if (posted.status !== 200) return { failed: 'POST /api/widget-windows/sample with shown false gave ' + String(posted.status) + ' ' + JSON.stringify(posted.body) }
    return until((wm) => !wm.visible && wm.chip?.shown !== true && wm.pending === null && wm.host?.minimised === true, 5000)`)
  const hidden = await pollRows(target, soonOf(deadline)(), eyeIs('hidden', 'show', 'false', 'Show Sample'))
  note(`main rows close minimised=${JSON.stringify({ ok: closed?.ok, chip: closed?.value?.chip, tile: sampleTile(hidden.value) })}`)
  if (closed?.ok !== true || !hidden.ok) return `main rows: after the Close of the pill with sample minimised, the chip still shows, or the row is not in Hidden: ${JSON.stringify({ window: closed?.failed ?? closed?.value ?? closed, tile: sampleTile(hidden.value) ?? hidden.value })}`
  const clicked = await pointerClick(helpers, '[data-brne=group-head][data-group=hidden] [data-brne=show-all]')
  if (clicked.failed !== undefined) return `main rows: a pointer click on Show all of Hidden with sample minimised: ${clicked.failed}`
  const state = await wmMain(deadline, settledChip('!wm.visible && wm.chip?.shown === true && wm.pending === null && wm.host?.minimised === true'))
  const tile = await pollRows(target, soonOf(deadline)(), eyeIs('in-dock', 'show', 'false', 'Open Sample'))
  note(`main rows show-all minimised=${JSON.stringify({ ok: state?.ok, chip: state?.value?.chip, host: state?.value?.host, tile: sampleTile(tile.value) })}`)
  if (state?.ok !== true || !tile.ok) {
    return `main rows: after Show all of Hidden with sample minimised, the chip does not show, minimised is not true, or the row is not in In dock: ${JSON.stringify({ window: state?.value ?? state, tile: sampleTile(tile.value) ?? tile.value })}`
  }
  return openFromChip(helpers, 'Show all')
}
