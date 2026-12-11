/**
 * The eye of the tile of sample in the Widgets tab of the panel (spec `dock`, part `dock.eye.rules`), for the check
 * DSH_SMOKE_MAIN=1 of `tools/smoke-desktop.mjs`. The eye is a toggle button. A real pointer click at its middle hides a
 * window that is open on screen, and shows a hidden or a minimised window. After each click, the window, aria-pressed,
 * and the label of the eye match. The note of the first click tells if a real pointer click reaches the eye
 * (`dock.open`). Space on the focused eye toggles it, and the eye keeps the focus. Show all keeps a minimised window as
 * its chip. This module is not a check by itself: the smoke check calls it with its helpers.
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
 * @property {(target: object, until: number, accept: (value: any) => boolean) => Promise<{ ok: boolean, value: any }>} pollTiles
 *   - polls the read of the Widgets tab.
 * @property {(slug: string, want: boolean, until: number) => Promise<boolean | null>} waitWindowShown - polls the window.
 * @property {(line: string) => void} note - writes one line to the log of the run.
 */

const SAMPLE_EYE = '[data-brne=widget-row][data-slug="sample"] [data-brne=eye]'

/**
 * dock.eye.rules: a real pointer click at the middle of the first element at `selector` in the page of main. It scrolls
 * the element into view and reads the element that the hit test of the page finds at its middle. Then it sends a mouse
 * move, a press, and a release there with Input.dispatchMouseEvent of the DevTools protocol, so the click goes through
 * the hit test, as a click of the operator does. Gives `{ x, y, hit, onTarget }`, where `hit` names the element at the
 * point (the `data-brne` of its closest marked element), or `{ failed }`. It sends no click when the hit test finds
 * another element.
 * @param {EyeHelpers} helpers
 * @param {string} selector
 */
export async function pointerClick({ target, deadline, evaluate, cdpSession, cdpCall }, selector) {
  const at = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, `JSON.stringify((() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (node === null) return null
    node.scrollIntoView({ block: 'center', inline: 'center' })
    const box = node.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    const hit = document.elementFromPoint(x, y)
    return { x, y, hit: hit?.closest('[data-brne]')?.getAttribute('data-brne') ?? hit?.tagName ?? null, onTarget: hit !== null && (hit === node || node.contains(hit)) }
  })())`, deadline)))
  if (at === null) return { failed: `no element at ${selector}` }
  if (!at.onTarget) return { ...at, failed: `the hit test at the middle of ${selector} (${String(Math.round(at.x))}, ${String(Math.round(at.y))}) finds ${String(at.hit)}, not the element` }
  const session = await cdpSession(target.webSocketDebuggerUrl, deadline)
  try {
    for (const [type, buttons] of [['mouseMoved', 0], ['mousePressed', 1], ['mouseReleased', 0]]) {
      await cdpCall(session, 'Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 })
    }
  } finally {
    session.close()
  }
  return at
}

/** The tile of sample in a read of the Widgets tab. */
const sampleTile = (value) => value?.tiles?.find((item) => item.slug === 'sample')

/** A test of the tile of sample: its face, and the action, aria-pressed, label, and title of its eye, with no call that waits. */
const eyeIs = (face, action, pressed, label) => (value) => {
  const tile = sampleTile(value)
  return tile?.face === face && tile.eye === action && tile.pressed === pressed && tile.eyeLabel === label && tile.eyeTitle === label && !tile.busy
}

/** The two toggles from a window that is open on screen: the face, the eye action, aria-pressed, the label, and the window. */
const EYE_STEPS = [['hidden', 'show', 'false', 'Show Sample', false], ['shown', 'hide', 'true', 'Hide Sample', true]]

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
  const { target, deadline, pollTiles, waitWindowShown, note } = helpers
  const soon = soonOf(deadline)
  const start = await pollTiles(target, soon(), eyeIs('shown', 'hide', 'true', 'Hide Sample'))
  if (!start.ok) return `main tiles: the eye of sample on screen is not pressed with the label Hide Sample: ${JSON.stringify(sampleTile(start.value) ?? start.value)}`
  for (const [index, [face, action, pressed, label, visible]] of EYE_STEPS.entries()) {
    const clicked = await pointerClick(helpers, SAMPLE_EYE)
    if (index === 0) note(`main tiles eye first pointer click (dock.open)=${JSON.stringify(clicked)}`)
    if (clicked.failed !== undefined) return `main tiles: a pointer click on the eye of sample: ${clicked.failed}`
    const changed = await pollTiles(target, soon(), eyeIs(face, action, pressed, label))
    const shown = await waitWindowShown('sample', visible, soon())
    note(`main tiles eye ${face}=${JSON.stringify({ tile: sampleTile(changed.value), shown })}`)
    if (!changed.ok || shown !== visible) {
      return `main tiles: after a pointer click on the eye, the tile of sample is not ${face} with aria-pressed ${pressed} and the label ${label}, or its window ${visible ? 'does not show' : 'still shows'}: ${JSON.stringify({ tile: sampleTile(changed.value) ?? changed.value, shown })}`
    }
    if (face === 'hidden' && (sampleTile(changed.value).strip || changed.value.onScreen !== 'On screen · 0 of 1')) return `main tiles: a hidden tile keeps its strip or the count: ${JSON.stringify(changed.value)}`
  }
  return (await checkKeyboardEye(helpers)) ?? (await minimise(helpers)) ?? (await openFromChip(helpers, 'a Minimise')) ?? (await checkShowAllChip(helpers))
}

/**
 * A keyboard toggle: Space on the focused eye hides sample, and Space again shows it. While the call waits the eye is
 * aria-disabled, not disabled, so it keeps the focus and the second Space reaches it. Gives the failure text, or undefined.
 * @param {EyeHelpers} helpers
 */
async function checkKeyboardEye(helpers) {
  const { target, deadline, evaluate, cdpSession, cdpCall, pollTiles, waitWindowShown, note } = helpers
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
    const changed = await pollTiles(target, soon(), eyeIs(face, action, pressed, label))
    const shown = await waitWindowShown('sample', visible, soon())
    const focused = String(await evaluate(target.webSocketDebuggerUrl, `String(document.activeElement === document.querySelector(${eye}))`, deadline))
    note(`main tiles eye space ${face}=${JSON.stringify({ tile: sampleTile(changed.value), shown, focused })}`)
    if (!changed.ok || shown !== visible || focused !== 'true') {
      return `main tiles: after Space on the focused eye, the tile of sample is not ${face}, its window ${visible ? 'does not show' : 'still shows'}, or the eye lost the focus: ${JSON.stringify({ tile: sampleTile(changed.value) ?? changed.value, shown, focused })}`
    }
  }
  return undefined
}

/**
 * Minimise sample through the route, as the menu of the pill does. A minimised window is not open on screen: its eye is
 * not pressed, and its label is Open Sample. Gives the failure text, or undefined.
 * @param {EyeHelpers} helpers
 */
async function minimise({ target, deadline, wmMain, pollTiles, note }) {
  const chipped = await wmMain(deadline, `
    const posted = await post({ minimised: true })
    if (posted.status !== 200) return { failed: 'POST /api/widget-windows/sample with minimised true gave ' + String(posted.status) + ' ' + JSON.stringify(posted.body) }
    ${settledChip('!wm.visible && wm.pending === null && wm.host?.minimised === true')}`)
  if (chipped?.failed !== undefined || chipped?.ok !== true) return `main tiles: sample did not become a chip: ${JSON.stringify(chipped?.failed ?? chipped?.value ?? chipped)}`
  const asChip = await pollTiles(target, soonOf(deadline)(), eyeIs('shown', 'show', 'false', 'Open Sample'))
  note(`main tiles eye minimised=${JSON.stringify(sampleTile(asChip.value) ?? asChip.value)}`)
  if (!asChip.ok) return `main tiles: while sample is minimised, its eye is not unpressed with the label Open Sample: ${JSON.stringify(sampleTile(asChip.value) ?? asChip.value)}`
  return undefined
}

/**
 * A pointer click on the eye of minimised sample calls Show, which sets minimised to false: the window opens, the chip
 * goes, and the eye is pressed again. Gives the failure text, or undefined.
 * @param {EyeHelpers} helpers
 * @param {string} after - the step that made the chip, for the failure text.
 */
async function openFromChip(helpers, after) {
  const { target, deadline, wmMain, pollTiles, note } = helpers
  const clicked = await pointerClick(helpers, SAMPLE_EYE)
  if (clicked.failed !== undefined) return `main tiles: a pointer click on the eye of minimised sample after ${after}: ${clicked.failed}`
  const opened = await wmMain(deadline, 'return until((wm) => wm.visible && wm.chip === null && wm.pending === null && wm.host?.minimised === false, 5000)')
  const openTile = await pollTiles(target, soonOf(deadline)(), eyeIs('shown', 'hide', 'true', 'Hide Sample'))
  note(`main tiles eye open after ${after}=${JSON.stringify({ window: opened?.ok, host: opened?.value?.host ?? opened, tile: sampleTile(openTile.value) })}`)
  if (opened?.ok !== true || !openTile.ok) {
    return `main tiles: after ${after}, a pointer click on the eye of minimised sample does not open its window, or the eye is not pressed with the label Hide Sample: ${JSON.stringify({ window: opened?.value ?? opened, tile: sampleTile(openTile.value) ?? openTile.value })}`
  }
  return undefined
}

/**
 * Show all keeps the minimised form: after a Minimise, Hide all hides the chip, and Show all shows the chip again, not
 * the window. Electron main keeps minimised true. Then the eye opens the window for the later steps. Gives the failure
 * text, or undefined.
 * @param {EyeHelpers} helpers
 */
async function checkShowAllChip(helpers) {
  const { target, deadline, wmMain, pollTiles, note } = helpers
  const failed = await minimise(helpers)
  if (failed !== undefined) return failed
  const bulk = [['hide-all', '!wm.visible && wm.chip?.shown !== true', 'hidden'], ['show-all', '!wm.visible && wm.chip?.shown === true', 'shown']]
  for (const [button, test, face] of bulk) {
    const clicked = await pointerClick(helpers, `[data-brne=${button}]`)
    if (clicked.failed !== undefined) return `main tiles: a pointer click on ${button} with sample minimised: ${clicked.failed}`
    const state = await wmMain(deadline, face === 'shown' ? settledChip(`${test} && wm.pending === null && wm.host?.minimised === true`)
      : `return until((wm) => ${test} && wm.pending === null && wm.host?.minimised === true, 5000)`)
    const tile = await pollTiles(target, soonOf(deadline)(), eyeIs(face, 'show', 'false', face === 'shown' ? 'Open Sample' : 'Show Sample'))
    note(`main tiles ${button} minimised=${JSON.stringify({ ok: state?.ok, chip: state?.value?.chip, host: state?.value?.host, tile: sampleTile(tile.value) })}`)
    if (state?.ok !== true || !tile.ok) {
      return `main tiles: after ${button} with sample minimised, the chip ${face === 'shown' ? 'does not show' : 'still shows'}, minimised is not true, or the tile is not ${face}: ${JSON.stringify({ window: state?.value ?? state, tile: sampleTile(tile.value) ?? tile.value })}`
    }
  }
  return openFromChip(helpers, 'Show all')
}
