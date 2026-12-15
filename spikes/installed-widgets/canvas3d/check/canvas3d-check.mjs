#!/usr/bin/env node
/**
 * Host check of the canvas3d agent widget. It needs a deepWidgets checkout with the built `lib/` folders of the old
 * package scope (`@deepwidgets/*`), and only reads it. Set `CANVAS3D_DSH_ROOT` to that checkout.
 *
 * It boots the CLI host (web profile, `tools/fixtures/kit-host.mjs`) with a new DSH_HOME in a temp folder, then:
 * - adds the kit extras of the app (three, @react-three/fiber, @types/three, @react-three/drei at the versions of
 *   `EXTRAS`) with the action kitAdd of `main` through its call route, as the Settings tab does (needs the npm registry);
 * - installs this folder over MCP with `widget_install`, and prints each gate and each warning. Each gate must pass.
 *   The gate page-render is skipped in a CLI host;
 * - calls each action with `widget_call` and checks the answers and the refusals.
 * Prints `canvas3d-check: pass` and exits 0 only when every check passes. It removes the temp folder at the end,
 * unless CANVAS3D_KEEP=1.
 */
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { createWriteStream, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const BUNDLE = fileURLToPath(new URL('../', import.meta.url)).replace(/\/$/, '')
const ROOT = process.env.CANVAS3D_DSH_ROOT ?? '/Users/rohanmalik/deepWidgets/.worktrees/build-3c52089c99'
const KIT_HOST = join(ROOT, 'tools/fixtures/kit-host.mjs')
const EXTRAS = ['three@0.187.0', '@types/three@0.187.0', '@react-three/fiber@9.8.2', '@react-three/drei@10.7.9']
const requireFromMcp = createRequire(join(ROOT, 'deepwidgets/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)
const work = await mkdtemp(join(process.env.CANVAS3D_TMP ?? tmpdir(), 'canvas3d-check-'))
const home = join(work, 'home')
const logPath = join(work, 'host.log')
const results = []
let child
let cookie = ''
let base = ''

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || detail === '' ? '' : `: ${String(detail).slice(0, 1500)}`}`)
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)) })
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

async function startHost(port) {
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(logPath, { flags: 'a' })
  child = spawn(process.execPath, [KIT_HOST, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, DSH_HOME: home, OPENUI_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stderr.pipe(out)
  const url = await new Promise((resolve, reject) => {
    let text = ''
    const timer = setTimeout(() => reject(new Error('the host did not print its URL in 90 s')), 90_000)
    child.stdout.on('data', (chunk) => {
      out.write(chunk)
      text += chunk
      const match = text.match(/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/)
      if (match) { clearTimeout(timer); resolve(match[1]) }
    })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the host exited with ${String(code)}`)) })
  })
  const login = await fetch(url, { redirect: 'manual' })
  cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
}

async function route(slug, action, args = {}) {
  const answer = await fetch(`${base}/api/widgets/${slug}/call`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ action, args }) })
  return { status: answer.status, body: await answer.json().catch(() => null) }
}

async function connect() {
  let answer
  for (let i = 0; i < 120; i += 1) {
    const challenge = randomBytes(16).toString('base64url')
    answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Canvas3d Check', challenge }) }).catch(() => undefined)
    if (answer?.status === 200) {
      const issued = await answer.json()
      const { nonce } = JSON.parse(readFileSync(join(home, 'deepwidgets', 'mcp.json'), 'utf8'))
      if (createHmac('sha256', nonce).update(challenge).digest('hex') !== issued.proof) throw new Error('the server did not prove the nonce of mcp.json')
      const client = new Client({ name: 'canvas3d-check', version: '0.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
      return client
    }
    await delay(500)
  }
  throw new Error(`no MCP token: ${String(answer?.status)}`)
}

async function kitPart() {
  const answer = await route('main', 'settings').catch((error) => ({ body: { error: String(error) } }))
  return answer.body?.ok === true ? answer.body.result?.kit : { queryError: answer.body }
}
async function waitKit(test, ms) {
  let kit = await kitPart()
  for (const until = Date.now() + ms; !test(kit) && Date.now() < until; await delay(500)) kit = await kitPart()
  return kit
}
const kitReady = (kit) => kit?.ok === true && kit.status === 'ready'

let requests = 0
async function main() {
  const port = await freePort()
  base = `http://127.0.0.1:${String(port)}`
  await startHost(port)
  const client = await connect()
  const call = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    let body
    try { body = answer.structuredContent ?? JSON.parse(answer.content?.[0]?.text ?? 'null') } catch { body = answer.content?.[0]?.text ?? null }
    return { isError: answer.isError === true, body }
  }
  const act = (action, args) => call('widget_call', { slug: 'canvas3d', action, ...(args === undefined ? {} : { args }), requestId: `c3d-${String(++requests)}` })
  const errorText = (answer) => JSON.stringify(answer.body?.error ?? answer.body)

  // ---- the kit extras of the app ----
  const first = await waitKit(kitReady, 180_000)
  check('the kit of the temp host is ready', kitReady(first), JSON.stringify(first))
  for (const spec of EXTRAS) {
    const name = spec.slice(0, spec.lastIndexOf('@'))
    const started = await route('main', 'kitAdd', { spec })
    const end = await waitKit((kit) => kitReady(kit) && kit.last?.spec === spec, 300_000)
    const extra = end?.extras?.find((item) => item.name === name)
    check(`kitAdd ${spec} ends with the extra at that version`, started.body?.result?.ok === true && end.last?.error === undefined && extra?.version === spec.slice(spec.lastIndexOf('@') + 1),
      JSON.stringify({ started: started.body, last: end?.last, extras: end?.extras }))
  }

  // ---- install over MCP ----
  const t0 = Date.now()
  const installed = await call('widget_install', { dir: BUNDLE })
  const gates = installed.body?.gates ?? installed.body?.error?.gates ?? []
  console.log(`install ${String(Date.now() - t0)} ms`)
  for (const gate of gates) console.log(`  gate ${gate.gate}: ${gate.ok ? 'ok' : 'FAILED'} ${String(gate.ms ?? '')} ms${(gate.diagnostics ?? []).length > 0 ? `\n    ${gate.diagnostics.join('\n    ')}` : ''}`)
  for (const line of installed.body?.warnings ?? []) console.log(`  warning: ${line}`)
  check('widget_install passes every gate and applies', !installed.isError && installed.body?.application === 'applied'
    && gates.map((gate) => gate.gate).join() === 'compile,lint,test,page-files,page-types,page-build,page-render' && gates.every((gate) => gate.ok), errorText(installed))
  // Expected: the skipped render check of a CLI host, and the test run that skips each action whose args refuse {}.
  const otherWarnings = (installed.body?.warnings ?? []).filter((line) => !(line.includes('render check') && line.includes('skipped')) && !line.includes('so the test run did not call it'))
  check('the install has no page-build fence warning and no other warning', otherWarnings.length === 0, JSON.stringify(otherWarnings))
  if (installed.isError) return

  // ---- actions ----
  const guide = await act('guide')
  check('guide gives the text with y-up, units, and an example', !guide.isError && /y is up/.test(guide.body?.result?.guide ?? '') && /metre/.test(guide.body.result.guide) && /Example/.test(guide.body.result.guide), errorText(guide))

  const empty = await act('get')
  check('get of a new scene: no element and the default camera', !empty.isError && empty.body?.result?.count === 0 && JSON.stringify(empty.body.result.camera) === JSON.stringify({ position: [6, 4.5, 8], target: [0, 1, 0] }), errorText(empty))

  const scene = [
    { type: 'sphere', id: 'head', position: [0, 2, 0], radius: 0.3, color: 'peachpuff' },
    { type: 'box', id: 'crate', position: [2, 0.5, 0], size: [1, 1, 1], corner: 0.1, color: '#8B5A2B' },
    { type: 'capsule', id: 'arm', a: [0.3, 1.6, 0], b: [0.8, 1.1, 0], radius: 0.08, color: 'peachpuff' },
    { type: 'cylinder', id: 'post', position: [-2, 1, 0], radius: 0.2, height: 2 },
    { type: 'cone', id: 'hat', position: [0, 2.45, 0], radius: 0.25, height: 0.4, color: 'red' },
    { type: 'torus', id: 'ring', position: [0, 0.1, 2], rotation: [90, 0, 0], radius: 0.6, tube: 0.1, color: 'gold' },
    { type: 'plane', id: 'rug', position: [0, 0.01, 0], size: [3, 2], color: '#3a6ea5' },
    { type: 'text', id: 'label', position: [0, 2.9, 0], text: 'Hello 3D' },
    { type: 'sphere', position: [1, 0.25, 1], radius: 0.25, color: 'teal' },
  ]
  const added = await act('add', { elements: scene })
  check('add of each primitive type gives the ids, with el1 for an element with no id', !added.isError && JSON.stringify(added.body?.result?.added) === JSON.stringify([...scene.slice(0, 8).map((e) => e.id), 'el1']) && added.body.result.count === 9, errorText(added))

  const badColor = await act('add', { elements: [{ type: 'sphere', color: 'not-a-color' }] })
  const dup = await act('add', { elements: [{ type: 'sphere', id: 'head' }] })
  const badTorus = await act('add', { elements: [{ type: 'torus', radius: 0.2, tube: 0.3 }] })
  const capsulePos = await act('add', { elements: [{ type: 'capsule', a: [0, 0, 0], b: [0, 1, 0], position: [1, 1, 1] }] })
  check('add refuses a bad color, a taken id, a tube wider than its torus, and a position on a capsule', [badColor, dup, badTorus, capsulePos].every((a) => a.isError),
    [badColor, dup, badTorus, capsulePos].map(errorText).join(' | '))
  const over = await act('add', { elements: Array.from({ length: 56 }, () => ({ type: 'sphere' })) })
  check('add refuses more than 64 elements in the scene', over.isError && /at most 64/.test(errorText(over)), errorText(over))

  const updated = await act('update', { changes: [{ id: 'head', position: [0, 2.1, 0], color: 'tomato' }, { id: 'arm', b: [0.9, 1.2, 0.1] }] })
  const afterUpdate = await act('get')
  const head = afterUpdate.body?.result?.elements?.find((e) => e.id === 'head')
  check('update changes the fields and keeps the rest', !updated.isError && JSON.stringify(head?.position) === '[0,2.1,0]' && head?.color === 'tomato' && head?.radius === 0.3, errorText(updated))
  const typeChange = await act('update', { changes: [{ id: 'head', type: 'box' }] })
  const unknown = await act('update', { changes: [{ id: 'nope', color: 'red' }] })
  const badField = await act('update', { changes: [{ id: 'head', size: [1, 1, 1] }] })
  check('update refuses a type change, an unknown id, and a field the type does not have', typeChange.isError && unknown.isError && badField.isError,
    [typeChange, unknown, badField].map(errorText).join(' | '))

  const tree = await act('tree')
  check('tree gives one line per element', !tree.isError && tree.body?.result?.lines?.length === 9 && tree.body.result.lines[0].startsWith('head sphere at=0,2.1,0'), errorText(tree))

  const cam = await act('camera', { position: [3, 2.5, 4], target: [0, 1.2, 0] })
  const camGet = await act('get')
  check('camera stores the view and bumps cameraRev', !cam.isError && JSON.stringify(camGet.body?.result?.camera) === JSON.stringify({ position: [3, 2.5, 4], target: [0, 1.2, 0] }) && camGet.body.result.cameraRev === 1, errorText(cam))
  const camSame = await act('camera', { position: [0, 1.2, 0] })
  check('camera refuses a position equal to the target', camSame.isError, errorText(camSame))

  const removed = await act('remove', { ids: ['crate', 'ghost'] })
  check('remove gives the removed and the unknown ids', !removed.isError && JSON.stringify(removed.body?.result?.removed) === '["crate"]' && JSON.stringify(removed.body.result.unknown) === '["ghost"]' && removed.body.result.count === 8, errorText(removed))

  const state = JSON.stringify((await act('get')).body?.result ?? {})
  check('the state of a 8-element scene is small (under 4 KB)', state.length < 4096, String(state.length))

  const cleared = await act('clear')
  const afterClear = await act('get')
  check('clear empties the scene and keeps the camera', !cleared.isError && afterClear.body?.result?.count === 0 && afterClear.body.result.camera.position[0] === 3, errorText(cleared))
  await client.close()
}

let failed = false
try {
  await main()
} catch (error) {
  failed = true
  console.log(`ERROR ${error instanceof Error ? error.stack : String(error)}`)
} finally {
  await stopHost()
  if (process.env.CANVAS3D_KEEP === '1') console.log(`kept ${work}`)
  else rmSync(work, { recursive: true, force: true })
}
const ok = !failed && results.length > 0 && results.every((result) => result.ok)
console.log(ok ? 'canvas3d-check: pass' : `canvas3d-check: FAIL (${String(results.filter((r) => !r.ok).length)} failed)${failed ? ', with an error' : ''}`)
process.exit(ok ? 0 : 1)
