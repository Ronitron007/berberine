import { randomBytes } from 'node:crypto'

export async function oldShownPart({ tool, check }) {
  const before = (await tool('window_get', { slug: 'sample' })).body?.window
  const refused = await tool('window_set', { slug: 'sample', shown: true, layer: 'normal' })
  const after = (await tool('window_get', { slug: 'sample' })).body?.window
  const error = refused.body?.error
  check('window_set refuses shown with invalid-args, its next step names minimised, and the window data has no shown and does not change',
    refused.isError && error?.code === 'invalid-args' && /minimised false opens the window, and minimised true puts it in the dock/.test(error.nextStep ?? '')
      && before !== undefined && !('shown' in before) && JSON.stringify(after) === JSON.stringify(before),
    JSON.stringify({ refused: refused.body, before, after }))
}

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

export async function minimisedShotPart({ inspector, toggle, base, Client, StreamableHTTPClientTransport, body, route, check }) {
  await toggle(false)
  await inspector.run(STAND_IN)
  await toggle(true)
  const forward = { 'x-berberine-forward': await inspector.run('return mc.secret') }
  const answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json', ...forward }, body: JSON.stringify({ agent: 'Minimised Check', challenge: randomBytes(16).toString('base64url') }) })
  const { token } = await answer.json()
  const client = new Client({ name: 'widgets-mcp-minimised', version: '0.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${String(token)}`, ...forward } } }))
  const tool = async (name, args) => {
    const result = await client.callTool({ name, arguments: args })
    return { isError: result.isError === true, body: body(result) }
  }
  try {
    const down = await route({ minimised: true })
    const image = await tool('widget_screenshot', { slug: 'sample' })
    const window = (await tool('window_get', { slug: 'sample' })).body?.window
    check('widget_screenshot of a minimised window gives its image, and the window stays minimised',
      down.body?.window?.minimised === true && !image.isError && window?.minimised === true, JSON.stringify({ down: down.body, image: image.body, window }))
  } finally {
    await client.close()
  }
}
