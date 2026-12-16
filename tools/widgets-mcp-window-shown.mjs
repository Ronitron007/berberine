/**
 * The parts of `tools/widgets-mcp.mjs` for the shown state of a window (`main_widget.window_state`): `window_set` with
 * `shown`, and the next step of `window-hidden`.
 */
import { randomBytes } from 'node:crypto'

/**
 * window_set of shown on sample: it shows a window that the operator hid and hides it again, also while it is locked,
 * and chosen does not name shown. A Show opens a minimised window, as the Show of the panel does, unless the call also
 * sets minimised true: then the widget shows as its item in the dock.
 * @param openEvents - opens a new events stream. Its frames of sample come only from the window_set calls below.
 * @param route - one change of the window data of sample by the operator.
 */
export async function shownPart({ tool, openEvents, route, check }) {
  const set = async (change) => (await tool('window_set', { slug: 'sample', ...change })).body?.window
  const is = (window, shown, minimised, chosen) => window?.shown === shown && window.minimised === minimised && JSON.stringify(window.chosen) === JSON.stringify(chosen)
  await route({ locked: true })
  const closed = await route({ shown: false })
  const events = await openEvents()
  try {
    const frameOf = (shown) => events.next((item) => item.type === 'window' && item.slug === 'sample' && item.shown === shown)
    const shown = await set({ shown: true })
    const shownFrame = await frameOf(true)
    check('window_set of shown true shows the locked window that the operator closed: the frame gives it, and chosen does not name shown',
      is(closed.body?.window, false, false, ['locked']) && is(shown, true, false, ['locked']) && JSON.stringify(shownFrame?.window) === JSON.stringify(shown),
      JSON.stringify({ closed: closed.body, shown, shownFrame }))
    const hidden = await set({ shown: false })
    const hiddenFrame = await frameOf(false)
    check('window_set of shown false hides the window, and chosen does not name shown',
      is(hidden, false, false, ['locked']) && JSON.stringify(hiddenFrame?.window) === JSON.stringify(hidden), JSON.stringify({ hidden, hiddenFrame }))
  } finally {
    await events.close()
  }
  const both = await route({ minimised: true })
  const opened = await set({ shown: true })
  check('window_set of shown true opens a window that is hidden and minimised, and minimised leaves chosen',
    is(both.body?.window, false, true, ['locked', 'minimised']) && is(opened, true, false, ['locked']), JSON.stringify({ both: both.body, opened }))
  await set({ shown: false })
  const docked = await set({ shown: true, minimised: true })
  check('window_set of shown true with minimised true shows the widget as its item in the dock', is(docked, true, true, ['locked']), JSON.stringify(docked))
  await set({ shown: true, locked: false })
}

/** In the host: a stand-in of Electron main. It keeps the forward secret and answers each screenshot with a small image. */
const STAND_IN = `
  process.env.BERBERINE_MCP_FORWARDED = '1'
  process.env.BERBERINE_SEED = 'off'
  process.connected = true
  process.send = (message, done) => {
    if (message.type === 'berberine-mcp' && message.mcp !== null) mc.secret = message.mcp.secret
    const answer = { ok: true, png: 'aGk=', width: 1, height: 1 }
    if (message.type === 'berberine-screenshot') setImmediate(() => process.emit('message', { type: message.type, callId: message.callId, answer }))
    if (typeof done === 'function') done(null)
    return true
  }`

/**
 * widget_screenshot of a hidden sample. A CLI host has no Electron main, so the MCP row starts again with a stand-in.
 * The tool gives window-hidden, its next step names window_set with shown true, and that call brings the image back.
 * It is the last part: the host keeps the stand-in.
 * @param toggle - turns the MCP row of the host on or off.
 * @param body - parses the JSON body of one tool answer.
 */
export async function hiddenShotPart({ inspector, toggle, base, Client, StreamableHTTPClientTransport, body, route, check }) {
  await toggle(false)
  await inspector.run(STAND_IN)
  await toggle(true)
  const forward = { 'x-berberine-forward': await inspector.run('return mc.secret') }
  const answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json', ...forward }, body: JSON.stringify({ agent: 'Shown Check', challenge: randomBytes(16).toString('base64url') }) })
  const { token } = await answer.json()
  const client = new Client({ name: 'widgets-mcp-shown', version: '0.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${String(token)}`, ...forward } } }))
  const tool = async (name, args) => {
    const result = await client.callTool({ name, arguments: args })
    return { isError: result.isError === true, body: body(result) }
  }
  try {
    await route({ shown: false })
    const refused = await tool('widget_screenshot', { slug: 'sample' })
    const error = refused.body?.error
    check('widget_screenshot of a hidden window gives window-hidden, and its next step names window_set with shown true',
      refused.isError && error?.code === 'window-hidden' && /call window_set with shown true/.test(error.nextStep ?? ''), JSON.stringify(refused.body))
    const shown = await tool('window_set', { slug: 'sample', shown: true })
    const image = await tool('widget_screenshot', { slug: 'sample' })
    check('after that window_set, widget_screenshot gives an image', !shown.isError && !image.isError, JSON.stringify({ shown: shown.body, image: image.body }))
  } finally {
    await client.close()
  }
}
