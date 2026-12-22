#!/usr/bin/env node
/**
 * Check of the widget `canvas` on a host (unit canvas.board, spec canvas).
 *
 * It boots the CLI host (web profile) with a new DSH_HOME on a free loopback port. An MCP client does the token
 * handshake with the proof check of mcp.json, then:
 * - widget_install of the seed folder berberine/mcp/widget/seed/canvas installs the slug canvas with its page. The CLI
 *   host has no Electron, so the only warning is the skipped render check;
 * - widget_describe gives each call of canvas.board;
 * - add makes the records of simple input at once: two shapes, a text, and an arrow with a label between the shapes;
 * - get and tree give those records, and guide gives the simple input;
 * - an update that moves a shape routes its arrow again and moves the label of the arrow;
 * - remove of a bound shape unbinds the arrow, an arrow to an unknown id is refused, and mode 3d is refused;
 * - set replaces the board, and clear empties it;
 * - widget_changes names the agent, not the page, for each call.
 * Each call must answer in at most 500 ms.
 * Prints `canvas: pass` and exits 0 only when every check passes. Needs `corepack pnpm run build:artifacts` first.
 */
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const SEED = join(ROOT, 'berberine/mcp/widget/seed/canvas')
const SLUG = 'canvas'
const CALL_LIMIT_MS = 500
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)

const work = await mkdtemp(join(process.env.CANVAS_CHECK_TMP ?? tmpdir(), 'berberine-canvas-'))
const home = join(work, 'home')
const results = []
let child

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 1200)}`}`)
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

async function startHost(port) {
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(join(work, 'host.log'), { flags: 'a' })
  child = spawn(process.execPath, [BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stderr.pipe(out)
  await new Promise((resolve, reject) => {
    let text = ''
    const timer = setTimeout(() => reject(new Error('the host did not print its URL in 90 s')), 90_000)
    child.stdout.on('data', (chunk) => {
      out.write(chunk)
      text += chunk
      if (/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/.test(text)) { clearTimeout(timer); resolve() }
    })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the host exited with ${String(code)}`)) })
  })
}

async function stopHost() {
  if (child === undefined || child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGTERM')
  const timer = setTimeout(() => child.kill('SIGKILL'), 10_000)
  await exited
  clearTimeout(timer)
}

/** The handshake of mcp_readme.handshake: a token only from a server that proves the nonce of mcp.json. */
async function connect(base) {
  let answer
  for (let i = 0; i < 120; i += 1) {
    const challenge = randomBytes(16).toString('base64url')
    answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Canvas Check', challenge }) }).catch(() => undefined)
    if (answer?.status === 200) {
      const issued = await answer.json()
      const { nonce } = JSON.parse(readFileSync(join(home, 'berberine', 'mcp.json'), 'utf8'))
      if (createHmac('sha256', nonce).update(challenge).digest('hex') !== issued.proof) throw new Error('the server did not prove the nonce of mcp.json')
      const client = new Client({ name: 'canvas-check', version: '0.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
      return client
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`no token: ${String(answer?.status)}`)
}

function body(result) {
  if (result.structuredContent !== undefined) return result.structuredContent
  try { return JSON.parse(result.content?.[0]?.text ?? 'null') } catch { return null }
}

async function main() {
  const port = await freePort()
  await startHost(port)
  const client = await connect(`http://127.0.0.1:${String(port)}`)
  const tool = async (name, args) => {
    const result = await client.callTool({ name, arguments: args })
    return { isError: result.isError === true, body: body(result) }
  }
  const timings = []
  /** Run one call of the canvas, and record how long it took. */
  const act = async (action, args = {}) => {
    const at = performance.now()
    const answer = await tool('widget_call', { slug: SLUG, action, args })
    timings.push({ action, ms: Math.round(performance.now() - at) })
    return answer
  }
  const records = async () => (await act('get', {})).body?.result?.records ?? []
  const byId = (list) => Object.fromEntries(list.map((record) => [record.id, record]))

  const start = await tool('widget_changes', {})
  const installed = await tool('widget_install', { dir: SEED })
  // The test gate calls each action once with {}, and notes each action whose args schema refuses {}.
  const warnings = (installed.body?.warnings ?? []).filter((line) => !/its args schema refuses \{\}/.test(line))
  check('widget_install installs the seed folder as canvas', !installed.isError && installed.body?.slug === SLUG, JSON.stringify(installed.body?.error ?? installed.body?.application))
  check('the page gates ran, and the page is built in the profile', typeof installed.body?.page === 'string' && existsSync(join(installed.body.page, 'index.html')), JSON.stringify(installed.body?.page))
  // The seed install reads this file: a canvas without it is from before the contract, and installs again (contract.existing).
  check('the bundle keeps the output types beside its code', existsSync(join(String(installed.body?.page), '..', 'returns.json')), JSON.stringify(installed.body?.page))
  check('the only warning is the skipped render check of a CLI host', warnings.length === 1 && warnings[0].includes('skipped'), JSON.stringify(warnings))

  const described = await tool('widget_describe', { slug: SLUG })
  const names = (described.body?.actions ?? []).map((action) => action.name).sort()
  const want = ['add', 'clear', 'get', 'guide', 'mode', 'remove', 'set', 'sync', 'tree', 'update']
  check('widget_describe gives each call of canvas.board', JSON.stringify(names) === JSON.stringify(want), JSON.stringify(names))

  const added = await act('add', { elements: [
    { type: 'rectangle', id: 'a', x: 100, y: 100, width: 160, height: 80, label: 'Start', fill: '#4263eb' },
    { type: 'ellipse', id: 'b', x: 500, y: 100, width: 120, height: 120, color: 'green' },
    { type: 'text', id: 't', x: 100, y: 400, text: 'A note from the agent' },
    { type: 'arrow', id: 'ab', from: 'a', to: 'b', label: 'next' },
  ] })
  check('add answers with the ids and the records it made', !added.isError && JSON.stringify(added.body?.result?.added) === JSON.stringify(['a', 'b', 't', 'ab']) && added.body?.result?.records?.length === 5, JSON.stringify(added.body))
  const first = byId(await records())
  check('get holds the records at once, with the label record of the arrow', ['a', 'b', 't', 'ab', 'ab.label'].every((id) => first[id] !== undefined), JSON.stringify(Object.keys(first)))
  check('the shapes are Quickdraw records', first.a?.typeName === 'shape' && first.a?.type === 'geo' && first.a?.props?.geo === 'rectangle' && first.a?.props?.label === 'Start' && first.b?.props?.color === 'green', JSON.stringify(first.a))
  check('the arrow is bound to its two shapes', first.ab?.type === 'arrow' && first.ab?.props?.from === 'a' && first.ab?.props?.to === 'b', JSON.stringify(first.ab))

  const tree = await act('tree', {})
  const lines = tree.body?.result?.lines ?? []
  check('tree gives one line for each record', lines.length === 5 && lines.some((line) => line.startsWith('ab arrow') && line.includes('a->b')), JSON.stringify(lines))
  const guide = await act('guide', {})
  check('guide gives the simple input', typeof guide.body?.result?.guide === 'string' && guide.body.result.guide.includes('add {elements') && guide.body.result.guide.includes('mode'), JSON.stringify(guide.body).slice(0, 200))

  const moved = await act('update', { changes: [{ id: 'a', x: 100, y: 320 }] })
  const second = byId(await records())
  check('an update that moves a shape routes its arrow again', !moved.isError && moved.body?.result?.rerouted?.includes('ab') && (second.ab?.x !== first.ab?.x || second.ab?.y !== first.ab?.y), JSON.stringify(moved.body?.result?.rerouted))
  check('the label of the arrow moves with the arrow', second['ab.label']?.y !== first['ab.label']?.y, JSON.stringify([first['ab.label']?.y, second['ab.label']?.y]))
  const relabel = await act('update', { changes: [{ id: 'a', label: 'Begin' }] })
  check('an update changes the label of a shape', !relabel.isError && byId(await records()).a?.props?.label === 'Begin', JSON.stringify(relabel.body))

  const removed = await act('remove', { ids: ['b'] })
  check('remove of a bound shape unbinds the arrow', !removed.isError && JSON.stringify(removed.body?.result?.removed) === '["b"]' && removed.body?.result?.unbound?.includes('ab'), JSON.stringify(removed.body))
  const unknown = await act('add', { elements: [{ type: 'arrow', from: 'a', to: 'missing' }] })
  check('an arrow to an unknown id is refused', unknown.isError && typeof unknown.body?.error?.code === 'string', JSON.stringify(unknown.body))
  const two = await act('mode', { mode: '2d' })
  const three = await act('mode', { mode: '3d' })
  check('mode 2d answers, and mode 3d is refused', !two.isError && two.body?.result?.mode === '2d' && three.isError, JSON.stringify([two.body, three.body]))

  const set = await act('set', { elements: [{ type: 'star', id: 's', x: 50, y: 50 }, { type: 'note', id: 'n', x: 300, y: 50, text: 'Set' }] })
  const afterSet = await records()
  check('set replaces the board', !set.isError && afterSet.length === 2 && afterSet.every((record) => ['s', 'n'].includes(record.id)), JSON.stringify(afterSet.map((record) => record.id)))
  const cleared = await act('clear', {})
  check('clear empties the board', !cleared.isError && (await records()).length === 0, JSON.stringify(cleared.body))

  // Full records: set takes a valid record, and refuses one that would blank the board, with the index and the id.
  const geo = { id: 'g', typeName: 'shape', type: 'geo', x: 10, y: 10, rot: 0, z: 1, props: { geo: 'rectangle', w: 100, h: 60, color: 'blue', size: 'm', dash: 'draw', fill: 'none', font: 'draw' } }
  const fullSet = await act('set', { elements: [geo, { type: 'ellipse', id: 'e', x: 300, y: 10 }] })
  check('set takes a full record beside simple input', !fullSet.isError && fullSet.body?.result?.count === 2, JSON.stringify(fullSet.body))
  const noProps = await act('set', { elements: [{ id: 'x', typeName: 'shape', type: 'geo', x: 0, y: 0 }] })
  const badColor = await act('set', { elements: [{ ...geo, props: { ...geo.props, color: 'pink' } }] })
  check('set refuses a record with no props, and a record with a color that Quickdraw does not have',
    noProps.isError && /record 0 \(id x\)/.test(noProps.body?.error?.message ?? '') && badColor.isError && (await records()).length === 2,
    JSON.stringify([noProps.body?.error?.message, badColor.body?.error?.message]))

  // Style fields go to the right prop.
  await act('add', { elements: [{ type: 'text', id: 'tx', x: 10, y: 200, text: 'Size' }] })
  const textStroke = await act('update', { changes: [{ id: 'tx', strokeWidth: 10 }] })
  const geoFont = await act('update', { changes: [{ id: 'g', fontSize: 48 }] })
  const afterStyle = byId(await records())
  check('strokeWidth is refused on a text, and fontSize on a shape sets the size of its label',
    textStroke.isError && !geoFont.isError && afterStyle.g?.props?.labelSize === 'xl' && afterStyle.g?.props?.size === 'm' && afterStyle.tx?.props?.size === 'm',
    JSON.stringify({ textStroke: textStroke.body?.error?.message, g: afterStyle.g?.props }))

  // An arrow with a label can not take the id of an existing label record.
  await act('add', { elements: [{ type: 'arrow', id: 'k', from: 'g', to: 'e', label: 'one' }] })
  await act('remove', { ids: ['k'] })
  await act('add', { elements: [{ type: 'note', id: 'k.label', x: 500, y: 300, text: 'not a label' }] })
  const collide = await act('add', { elements: [{ type: 'arrow', id: 'k', from: 'g', to: 'e', label: 'two' }] })
  check('an arrow with a label is refused when the id of its label exists', collide.isError && byId(await records())['k.label']?.type === 'note', JSON.stringify(collide.body))

  // A move of a bound arrow by an agent frees the arrow.
  await act('add', { elements: [{ type: 'arrow', id: 'ge', from: 'g', to: 'e' }] })
  const arrowMove = await act('update', { changes: [{ id: 'ge', x: 50, y: 400 }] })
  const freed = byId(await records()).ge
  check('an update that moves a bound arrow frees it, and does not route it back', !arrowMove.isError && freed?.x === 50 && freed?.props?.from === undefined && freed?.props?.to === undefined, JSON.stringify(freed))

  // sync: the edits of the operator. The page sends each record with the host version that the edit started from.
  await act('add', { elements: [{ type: 'arrow', id: 'ab2', from: 'g', to: 'e', label: 'flow' }] })
  const before = byId(await records())
  await act('update', { changes: [{ id: 'g', color: 'red' }] })
  const dragged = { ...before.g, x: before.g.x + 30 }
  const merge = await act('sync', { put: [dragged], removed: [], bases: { g: before.g } })
  const afterMerge = byId(await records())
  check('sync keeps the change of an agent that came during the edit of the operator, and takes the move of the operator',
    !merge.isError && merge.body?.result?.merged?.includes('g') && afterMerge.g?.props?.color === 'red' && afterMerge.g?.x === before.g.x + 30 && merge.body?.result?.rerouted?.includes('ab2'),
    JSON.stringify({ result: merge.body?.result, g: afterMerge.g }))
  const dropArrow = await act('sync', { put: [], removed: ['ab2'], bases: { ab2: before.ab2 } })
  check('sync of a removed arrow also removes its label', !dropArrow.isError && byId(await records())['ab2.label'] === undefined, JSON.stringify(dropArrow.body))
  const dropShape = await act('sync', { put: [], removed: ['e'], bases: {} })
  check('sync of a removed shape frees the arrows that named it', !dropShape.isError && dropShape.body?.result?.unbound?.length >= 0 && Object.values(byId(await records())).every((record) => record.props?.to !== 'e' && record.props?.from !== 'e'), JSON.stringify(dropShape.body))
  const image = { id: 'im', typeName: 'shape', type: 'image', x: 0, y: 500, rot: 0, z: 9, props: { w: 10, h: 10, assetId: 'asset:1' } }
  const asset = { id: 'asset:1', typeName: 'asset', src: 'data:image/png;base64,iVBORw0KGgo=', w: 10, h: 10 }
  await act('sync', { put: [asset, image], removed: [], bases: { 'asset:1': null, im: null } })
  const withImage = (await records()).some((record) => record.id === 'asset:1')
  await act('sync', { put: [], removed: ['im'], bases: { im: image } })
  check('the asset of a removed image goes too', withImage && !(await records()).some((record) => record.id === 'asset:1'), JSON.stringify((await records()).map((record) => record.id)))
  const badSync = await act('sync', { put: [{ id: 'y', typeName: 'shape', type: 'geo', x: 0, y: 0 }], removed: [] })
  check('sync refuses a record that would blank the board', badSync.isError && byId(await records()).y === undefined, JSON.stringify(badSync.body?.error?.message))
  await act('clear', {})

  const feed = await tool('widget_changes', { since: start.body?.cursor })
  const own = (feed.body?.changes ?? []).filter((change) => change.slug === SLUG && change.kind === 'state')
  check('widget_changes names this agent for each state change of the canvas', own.length >= 7 && own.every((change) => String(change.by).startsWith('canvas-check')), JSON.stringify(own.map((change) => [change.action, change.by])))

  const slow = timings.filter((timing) => timing.ms > CALL_LIMIT_MS)
  check(`each call answers in at most ${String(CALL_LIMIT_MS)} ms`, slow.length === 0, JSON.stringify(slow.length > 0 ? slow : timings.map((timing) => timing.ms)))
  await client.close().catch(() => {})
}

let fatal
try {
  await main()
} catch (error) {
  fatal = error instanceof Error ? error.stack ?? error.message : String(error)
  check('the check ran to its end', false, fatal)
} finally {
  await stopHost()
}
const failed = results.filter((result) => !result.ok)
if (failed.length === 0) rmSync(work, { recursive: true, force: true })
else console.log(`canvas: the files of the run are in ${work}`)
console.log(failed.length === 0 ? 'canvas: pass' : `canvas: fail (${String(failed.length)} of ${String(results.length)})`)
process.exit(failed.length === 0 ? 0 : 1)
