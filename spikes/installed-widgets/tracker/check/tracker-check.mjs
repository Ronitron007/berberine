#!/usr/bin/env node
/**
 * Host check of the tracker agent widget. It ports the checks of the old `tools/tracker.mjs` of deepWidgets to the
 * agent bundle in this folder. It needs a deepWidgets checkout with the built `lib/` folders (`build:artifacts`, and the
 * shell build for the page gates). Set `TRACKER_DSH_ROOT` to that checkout. It only reads the checkout.
 *
 * It makes the fixture of `fixture.mjs` (a bare origin and a clone with docs/map.yml, three specs, two plans, and one
 * task file, and a stub gh first on the PATH), writes the events file into a new BERBERINE_HOME, and boots the CLI host (web
 * profile) with the pnpm of the app, as `tools/fixtures/kit-host.mjs` does. Then it:
 * - installs this folder over MCP with `widget_install`, as an agent does, and reports each gate;
 * - sets the folder with the mutation `setRepo` through the call route, as the page does;
 * - reads the query `view` through the call route, and checks the tree, the states, the roll-ups, the chip, the join,
 *   the links, the plain sentences, the collector (no new revision with no change; a failed gh keeps the last PRs),
 *   the rotation of the events file, `open` (only a target that the state names), `setRepo` (a relative path is
 *   refused; an empty folder clears the state and the collector reads nothing), the repo file of the hook, the local
 *   map file when origin/main has no docs/map.yml, and a host start that keeps the stored merged PRs and writes nothing;
 * - runs the hook `hooks/claude-hook.mjs` with no host, with the repo file in place of `tracker.repo`.
 * Prints `tracker-check: pass` and exits 0 only when every check passes.
 */
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { appendFileSync, chmodSync, createWriteStream, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { git, makeTrackerFixture, writeFixtureEvents } from './fixture.mjs'
import { shownChildren } from '../page/order.ts'
import { buildKanban } from '../page/kanban.ts'
import { highlightParts, searchTree } from '../page/search.ts'

const BUNDLE = fileURLToPath(new URL('../', import.meta.url)).replace(/\/$/, '')
const ROOT = process.env.TRACKER_DSH_ROOT ?? '/Users/rohanmalik/deepWidgets/.worktrees/build-c5452dba7e'
const KIT_HOST = join(ROOT, 'tools/fixtures/kit-host.mjs')
const HOOK = join(BUNDLE, 'hooks/claude-hook.mjs')
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)
const work = await mkdtemp(join(process.env.TRACKER_TMP ?? tmpdir(), 'tracker-check-'))
const home = join(work, 'home')
const logPath = join(work, 'host.log')
const results = []
let child
let cookie = ''
let base = ''

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || detail === '' ? '' : `: ${String(detail).slice(0, 900)}`}`)
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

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

async function stopHost() {
  if (child === undefined || child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGTERM')
  const timer = setTimeout(() => child.kill('SIGKILL'), 10_000)
  await exited
  clearTimeout(timer)
}

async function startHost(port, env) {
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(logPath, { flags: 'a' })
  child = spawn(process.execPath, [KIT_HOST, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'DSH_HOME')), BERBERINE_HOME: home, ...env },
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

/** One action of the widget `slug` through its call route, as a page calls it. */
async function route(slug, action, args = {}) {
  const answer = await fetch(`${base}/api/widgets/${slug}/call`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ action, args }) })
  return { status: answer.status, body: await answer.json().catch(() => null) }
}

/** An MCP client with a token, after the handshake of mcp_readme.handshake. */
async function connect() {
  let answer
  for (let i = 0; i < 120; i += 1) {
    const challenge = randomBytes(16).toString('base64url')
    answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Tracker Check', challenge }) }).catch(() => undefined)
    if (answer?.status === 200) {
      const issued = await answer.json()
      const { nonce } = JSON.parse(readFileSync(join(home, 'berberine', 'mcp.json'), 'utf8'))
      if (createHmac('sha256', nonce).update(challenge).digest('hex') !== issued.proof) throw new Error('the server did not prove the nonce of mcp.json')
      const client = new Client({ name: 'tracker-check', version: '0.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
      return client
    }
    await delay(500)
  }
  throw new Error(`no MCP token: ${String(answer?.status)}`)
}

async function tools() {
  const client = await connect()
  const call = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    let body
    try { body = answer.structuredContent ?? JSON.parse(answer.content?.[0]?.text ?? 'null') } catch { body = null }
    return { isError: answer.isError === true, body }
  }
  return { client, call }
}

async function view() {
  const answer = await route('tracker', 'view')
  return answer.body?.result?.view
}

/** The view, when `test` takes it, within `ms`. */
async function waitView(test, ms = 30_000) {
  let last
  for (const until = Date.now() + ms; Date.now() < until; await delay(250)) {
    last = await view().catch(() => undefined)
    if (last !== undefined && test(last)) return last
  }
  return last
}

/** The rev of the state of `tracker`, from the list route of the runtime. */
async function trackerRev() {
  const answer = await fetch(`${base}/api/widgets`, { headers: { cookie } })
  const body = await answer.json()
  return body.widgets.find((item) => item.slug === 'tracker')?.rev
}

function find(node, id) {
  if (node.id === id) return node
  for (const child of node.children) {
    const found = find(child, id)
    if (found !== undefined) return found
  }
  return undefined
}

function all(node, out = []) {
  out.push(node)
  for (const child of node.children) all(child, out)
  return out
}

const names = (node) => node?.children.map((child) => child.name)
const repoFileOf = (dataHome) => join(dataHome, 'berberine', 'tracker', 'repo.json')

// ---- the hook, with no host ----
async function runHook(input, env) {
  const started = Date.now()
  const hook = spawn(process.execPath, [HOOK], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = ''
  hook.stdout.on('data', (chunk) => { stdout += chunk })
  hook.stdin.end(JSON.stringify(input))
  const code = await new Promise((resolve) => hook.once('exit', (exitCode) => resolve(exitCode)))
  return { code, ms: Date.now() - started, stdout }
}

async function checkHook(repo) {
  const hookHome = join(work, 'hook-home')
  const file = join(hookHome, 'berberine', 'tracker', 'events.jsonl')
  const transcript = join(work, 'transcript.jsonl')
  writeFileSync(transcript, [
    { type: 'user', message: { role: 'user', content: 'SECRET USER TEXT' } },
    { type: 'assistant', message: { id: 'm1', role: 'assistant', content: [{ type: 'text', text: 'An older message.' }] } },
    { type: 'assistant', message: { id: 'm2', role: 'assistant', content: [{ type: 'text', text: 'The hook test is half done.\nSECRET MIDDLE LINE' }] } },
    { type: 'assistant', message: { id: 'm2', role: 'assistant', content: [{ type: 'tool_use', name: 'Bash', input: {} }] } },
    { type: 'assistant', message: { id: 'm2', role: 'assistant', content: [{ type: 'text', text: 'More SECRET text.\nNEEDS YOU: Merge now or wait?' }] } },
  ].map((line) => JSON.stringify(line)).join('\n') + '\n')
  const env = { BERBERINE_HOME: hookHome, DSH_HOME: join(work, 'not-this-home') }
  const lines = () => { try { return readFileSync(file, 'utf8').split('\n').filter((line) => line !== '') } catch { return [] } }
  const outside = join(work, 'other-project')
  mkdirSync(outside, { recursive: true })
  const noRepo = await runHook({ session_id: 'hook-0', hook_event_name: 'SessionStart', cwd: repo }, env)
  check('hook: with no repo file, no line and no output', noRepo.code === 0 && noRepo.stdout === '' && lines().length === 0, JSON.stringify({ code: noRepo.code, stdout: noRepo.stdout, lines: lines().length }))
  mkdirSync(dirname(repoFileOf(hookHome)), { recursive: true })
  writeFileSync(repoFileOf(hookHome), `${JSON.stringify({ repo })}\n`)
  for (const event of ['SessionStart', 'Stop']) {
    const other = await runHook({ session_id: 'hook-0', hook_event_name: event, cwd: outside, transcript_path: transcript }, env)
    check(`hook ${event}: in a folder outside the repo, no line and no output`, other.code === 0 && other.stdout === '' && lines().length === 0, JSON.stringify({ code: other.code, stdout: other.stdout, lines: lines().length }))
  }
  const events = ['SessionStart', 'UserPromptSubmit', 'Notification', 'Stop', 'SessionEnd']
  for (const [at, event] of events.entries()) {
    const input = { session_id: 'hook-1', hook_event_name: event, cwd: repo, transcript_path: transcript, ...(event === 'Notification' ? { message: 'SECRET notification', notification_type: 'permission_prompt' } : {}), ...(event === 'UserPromptSubmit' ? { prompt: 'SECRET PROMPT' } : {}) }
    const result = await runHook(input, env)
    const now = lines()
    check(`hook ${event}: exit 0 in at most 1 s, and one more line`, result.code === 0 && result.ms <= 1000 && now.length === at + 1, JSON.stringify({ code: result.code, ms: result.ms, lines: now.length }))
    const line = JSON.parse(now.at(-1) ?? '{}')
    const extra = Object.keys(line).filter((key) => !['session', 'event', 'at', 'cwd', 'branch', 'status', 'needsYou', 'notificationType'].includes(key))
    check(`hook ${event}: the line has the session, the event, the time, the folder, and the branch, and no other text`, line.session === 'hook-1' && line.event === event && typeof line.at === 'number' && line.cwd === repo && line.branch === 'main' && extra.length === 0 && !JSON.stringify(line).includes('SECRET'), JSON.stringify(line))
    if (event === 'Notification') check('hook Notification: the line has the notification type', line.notificationType === 'permission_prompt', JSON.stringify(line))
    if (event === 'Stop') check('hook Stop: the status line and the needs-you line of the last message', line.status === 'The hook test is half done.' && line.needsYou === 'Merge now or wait?', JSON.stringify(line))
    if (event === 'SessionStart') {
      const rules = result.stdout.split('\n').filter((text) => text.startsWith('- When you'))
      check('hook SessionStart: it prints the four rules', rules.length === 4 && /rohan\/<unit name>/.test(result.stdout) && /Chats: <link of this chat>/.test(result.stdout) && /first line of your last message/.test(result.stdout) && /NEEDS YOU: <question>/.test(result.stdout), result.stdout)
    }
  }
  chmodSync(file, 0o444)
  chmodSync(join(hookHome, 'berberine', 'tracker'), 0o555)
  try {
    const result = await runHook({ session_id: 'hook-1', hook_event_name: 'Stop', cwd: repo, transcript_path: transcript }, env)
    check('hook: with a read-only events folder, exit 0 in at most 1 s', result.code === 0 && result.ms <= 1000 && lines().length === events.length, JSON.stringify({ code: result.code, ms: result.ms }))
  } finally {
    chmodSync(join(hookHome, 'berberine', 'tracker'), 0o755)
    chmodSync(file, 0o644)
  }
  // After the migration of the app, ~/.deepwidgets is a stop file. A hook that still resolves to it must write nothing
  // there, print nothing, and exit 0 within 1 s. With no variable, the home is ~/.berberine.
  const fakeHome = join(work, 'fake-home')
  mkdirSync(fakeHome, { recursive: true })
  writeFileSync(join(fakeHome, '.deepwidgets'), 'stop\n')
  const stopFile = await runHook({ session_id: 'hook-2', hook_event_name: 'SessionStart', cwd: repo }, { HOME: fakeHome, BERBERINE_HOME: '', DSH_HOME: join(fakeHome, '.deepwidgets') })
  check('hook: a home at the stop file ~/.deepwidgets writes nothing, prints nothing, and exits 0 in at most 1 s', stopFile.code === 0 && stopFile.ms <= 1000 && stopFile.stdout === '' && readFileSync(join(fakeHome, '.deepwidgets'), 'utf8') === 'stop\n', JSON.stringify(stopFile))
  mkdirSync(join(fakeHome, '.berberine', 'berberine', 'tracker'), { recursive: true })
  writeFileSync(repoFileOf(join(fakeHome, '.berberine')), `${JSON.stringify({ repo })}\n`)
  const defaultHome = await runHook({ session_id: 'hook-3', hook_event_name: 'UserPromptSubmit', cwd: repo }, { HOME: fakeHome, BERBERINE_HOME: '', DSH_HOME: '' })
  const defaultLines = (() => { try { return readFileSync(join(fakeHome, '.berberine', 'berberine', 'tracker', 'events.jsonl'), 'utf8').split('\n').filter((line) => line !== '') } catch { return [] } })()
  check('hook: with no variable, the home is ~/.berberine', defaultHome.code === 0 && defaultLines.length === 1 && defaultLines[0].includes('hook-3'), JSON.stringify({ defaultHome, defaultLines }))
}

try {
  const fixture = makeTrackerFixture(join(work, 'fixture'))
  await checkHook(fixture.repo)

  writeFixtureEvents(home, fixture.events)
  // events_file_unbounded: 5000 lines of 9 days ago make the file pass 1 MiB, and the rotated file has old lines too.
  const eventsFolder = join(home, 'berberine', 'tracker')
  const staleAt = Date.now() - 9 * 86_400_000
  const stale = (index) => `${JSON.stringify({ session: `stale-${String(index)}`, event: 'Stop', at: staleAt, cwd: fixture.repo, branch: `rohan/stale-${String(index)}`, status: 'An old line. '.repeat(8) })}\n`
  appendFileSync(join(eventsFolder, 'events.jsonl'), Array.from({ length: 5000 }, (_, index) => stale(index)).join(''))
  writeFileSync(join(eventsFolder, 'events.old.jsonl'), Array.from({ length: 50 }, (_, index) => stale(10_000 + index)).join(''))
  const sizeBefore = statSync(join(eventsFolder, 'events.jsonl')).size
  // The machine lock of the check is a folder of its own: the real lock of the Mac changes while other checks run.
  const machineLock = join(work, 'machine.lock')
  const hostEnv = { PATH: `${fixture.bin}:${process.env.PATH ?? ''}`, TRACKER_CLAUDE_SESSIONS: fixture.sessions, TRACKER_CLAUDE_PROJECTS: fixture.projects, TRACKER_BOARD_FILE: fixture.board, TRACKER_MACHINE_LOCK: machineLock }
  const port = await freePort()
  base = `http://127.0.0.1:${String(port)}`
  await startHost(port, hostEnv)

  // ---- the install over MCP, as an agent does ----
  let mcp = await tools()
  const installed = await mcp.call('widget_install', { dir: BUNDLE })
  const gates = installed.body?.gates ?? installed.body?.error?.gates ?? []
  for (const gate of gates) console.log(`  gate ${gate.gate}: ${gate.ok ? 'ok' : 'FAILED'} ${gate.ms ?? ''} ms${gate.diagnostics?.length ? ` diagnostics ${JSON.stringify(gate.diagnostics)}` : ''}${gate.warnings?.length ? ` warnings ${JSON.stringify(gate.warnings)}` : ''}`)
  check('widget_install: the bundle passes each gate and installs as the slug tracker', !installed.isError && installed.body?.slug === 'tracker', JSON.stringify(installed.body).slice(0, 2000))
  if (installed.isError) throw new Error('the install failed')
  const listed = await mcp.call('widget_list', {})
  check('widget_list has tracker', listed.body?.widgets?.some((widget) => widget.slug === 'tracker'), JSON.stringify(listed.body))

  // ---- unset: the page says where to set the folder, and the collector reads nothing ----
  const unset = await waitView((value) => value.repo === null, 20_000)
  check('a new install has no folder, no tree, and reads nothing', unset?.repo === null && unset.root === null && Object.keys(unset.readAt ?? {}).length === 0, JSON.stringify(unset))
  const ghCallsAt = () => { try { return readFileSync(fixture.ghLog, 'utf8').split('\n').filter((line) => line !== '').length } catch { return 0 } }
  check('with no folder, gh never ran', ghCallsAt() === 0, String(ghCallsAt()))

  // ---- setRepo, as the page calls it ----
  const relative = await route('tracker', 'setRepo', { repo: 'relative/folder' })
  check('setRepo refuses a relative path', relative.body?.result?.ok === false && relative.body.result.code === 'bad-path', JSON.stringify(relative.body))
  const missing = await route('tracker', 'setRepo', { repo: join(work, 'no-such-folder') })
  check('setRepo refuses a folder that does not exist', missing.body?.result?.ok === false && missing.body.result.code === 'bad-path', JSON.stringify(missing.body))
  const set = await route('tracker', 'setRepo', { repo: fixture.repo })
  check('setRepo sets the folder', set.body?.result?.ok === true && set.body.result.repo === fixture.repo, JSON.stringify(set.body))
  const repoFile = JSON.parse(readFileSync(repoFileOf(home), 'utf8'))
  check('setRepo writes the repo file of the hook', repoFile.repo === fixture.repo, JSON.stringify(repoFile))

  const first = await waitView((value) => value.root !== null && value.readAt?.docs !== undefined && value.readAt?.prs !== undefined && value.readAt?.issues !== undefined && value.readAt?.sessions !== undefined && value.readAt?.board !== undefined && value.chats.some((chat) => chat.id === 'claude:s1') && value.root.children.length > 1, 60_000)
  check('the view has the tree, the PRs, and the chats', first?.root != null && first.readAt?.prs !== undefined, JSON.stringify(first)?.slice(0, 600))
  if (first?.root == null) throw new Error('no tree')
  const root = first.root

  // events_file_unbounded
  const oldLines = readFileSync(join(eventsFolder, 'events.old.jsonl'), 'utf8').split('\n').filter((line) => line !== '')
  const hookFile = (() => { try { return statSync(join(eventsFolder, 'events.jsonl')).size } catch { return 0 } })()
  check('events file: a file over 1 MiB rotates, and only the lines of the last 7 days stay', sizeBefore > 1024 * 1024 && hookFile < 1024 && oldLines.length === fixture.events.length && !oldLines.some((line) => line.includes('stale-')) && !first.chats.some((chat) => chat.id.startsWith('claude:stale-')), JSON.stringify({ sizeBefore, hookFile, oldLines: oldLines.length, want: fixture.events.length }))

  // tracker.tree
  check('tree: the facets of the map in order, then Loose ends', JSON.stringify(names(root)) === JSON.stringify(['Alpha facet', 'Other facet', 'Loose ends']), JSON.stringify(names(root)))
  const alphaFacet = find(root, 'facet:/Alpha facet')
  check('tree: the specs and the facets of a facet in order', JSON.stringify(names(alphaFacet)) === JSON.stringify(['alpha', 'Inner']) && JSON.stringify(names(find(root, 'facet:/Alpha facet/Inner'))) === JSON.stringify(['beta']), JSON.stringify(names(alphaFacet)))
  const alpha = find(root, 'spec:alpha')
  check('tree: the units of a plan in order, and no unit of another table', JSON.stringify(alpha?.children.filter((node) => node.kind === 'unit').map((node) => node.name)) === JSON.stringify(['alpha.one', 'alpha.two', 'alpha.three', 'alpha.four']) && find(root, 'unit:alpha.later') === undefined && JSON.stringify(names(find(root, 'spec:beta')).filter((name) => name.startsWith('beta'))) === JSON.stringify(['beta.one']), JSON.stringify(names(alpha)))
  check('tree: the facet icons of the map, and folder for a facet with none', alphaFacet?.icon === 'cpu' && find(root, 'facet:/Alpha facet/Inner')?.icon === 'folder', `${alphaFacet?.icon} ${find(root, 'facet:/Alpha facet/Inner')?.icon}`)

  // tracker.states
  const stateOf = (id) => find(root, id)?.state
  const want = { 'unit:alpha:alpha.one': 'done', 'unit:alpha.two': 'needs-you', 'unit:alpha.three': 'active', 'unit:alpha.four': 'todo', 'unit:beta.one': 'blocked', 'spec:beta': 'blocked', 'pr:2': 'needs-you' }
  const got = Object.fromEntries(Object.keys(want).map((id) => [id, stateOf(id)]))
  check('states: each node has the state of the fixture', JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got))
  const shown = new Set(all(root).map((node) => node.state).filter((state) => state !== undefined))
  check('states: each of the five states shows on a node', ['done', 'active', 'needs-you', 'blocked', 'todo'].every((state) => shown.has(state)), JSON.stringify([...shown]))
  const ids = all(root).map((node) => node.id)
  const twice = ids.filter((id, index) => ids.indexOf(id) !== index)
  check('a unit row in two plans: two nodes, each with its own id and the state done, and no id twice in the tree', stateOf('unit:alpha:alpha.one') === 'done' && stateOf('unit:gamma:alpha.one') === 'done' && stateOf('spec:gamma') === 'done' && find(root, 'unit:alpha.one') === undefined && twice.length === 0, JSON.stringify({ alpha: stateOf('unit:alpha:alpha.one'), gamma: stateOf('unit:gamma:alpha.one'), twice }))
  check('states: a merged PR of 40 days ago, on the second page of the merged PRs, makes its unit done', stateOf('unit:gamma.one') === 'done' && find(root, 'pr:5') !== undefined && first.prs.some((pr) => pr.number === 5 && pr.state === 'merged') && readFileSync(fixture.ghLog, 'utf8').includes('after=page2'), JSON.stringify({ state: stateOf('unit:gamma.one'), prs: first.prs.map((pr) => pr.number) }))

  // roll-ups
  const rollup = alphaFacet?.rollup
  check('roll-up of Alpha facet: 1/5 done, 1 node needs you (alpha.two, with seven chats that need you), 12 chats', rollup?.done === 1 && rollup?.units === 5 && rollup?.needsYou === 1 && rollup?.chats === 12 && find(root, 'chat:unit:alpha.two:claude:s6')?.state === 'needs-you', JSON.stringify(rollup))
  const sA = find(root, 'chat:pr:1:app:local_sA')
  const sAChat = first.chats.find((chat) => chat.id === 'app:local_sA')
  check('sessions: the chat of a session of the app goes under its PR, done, with its link, resume, and status line', sA?.state === 'done' && sA.where === 'Alpha one merged.' && sAChat?.link === 'claude://claude.ai/epitaxy/local_sA' && sAChat.resume === 'claude --resume cli-sA' && sA.links.some((link) => link.url === 'claude://claude.ai/epitaxy/local_sA'), JSON.stringify({ sA, sAChat }))
  check('sessions: a blocked session with only a merged PR goes into Loose ends with its question, not under the done unit', find(root, 'chat:loose:app:local_sG')?.state === 'needs-you' && find(root, 'chat:pr:1:app:local_sG') === undefined && find(root, 'unit:alpha:alpha.one')?.state === 'done' && first.chats.find((chat) => chat.id === 'app:local_sG')?.needsYou === 'Plan A or B?', JSON.stringify(names(find(root, 'loose'))))
  check('sessions: a session with no PR and a branch that matches nothing goes into Loose ends', find(root, 'chat:loose:app:local_sB')?.state === 'active', JSON.stringify(names(find(root, 'loose'))))
  const sB = first.chats.find((chat) => chat.id === 'app:local_sB')
  check('fix review_ready: a review_ready summary with no question does not need you', sB?.state === 'active' && sB.status !== 'needs-you' && sB.statusLine === 'The research on beta.one is ready to read.', JSON.stringify(sB))
  const sG = first.chats.find((chat) => chat.id === 'app:local_sG')
  const sM = first.chats.find((chat) => chat.id === 'app:local_sM')
  check('fix real_ask: review_ready with no summary ask, whose last message ends with a call of the operator, needs you', sM?.state === 'needs-you' && sM.needsYou === 'Still open: your call on first_start_on_error_page.' && find(root, 'chat:pr:2:app:local_sM') !== undefined, JSON.stringify(sM))
  check('fix mention_only: a chat that only mentions a unit stays in Loose ends and does not change the unit', find(root, 'chat:loose:app:local_sB') !== undefined && find(root, 'chat:unit:beta.one:app:local_sB') === undefined && find(root, 'unit:beta.one')?.state === 'blocked', JSON.stringify({ beta: find(root, 'unit:beta.one')?.state, loose: names(find(root, 'loose')) }))
  const sN = first.chats.find((chat) => chat.id === 'app:local_sN')
  check('fix blocked_action: a blocked chat with no question shows the action line of its summary', sN?.state === 'needs-you' && sN.needsYou === 'operator allows runs (smoke-queue allowed=false)', JSON.stringify(sN))
  const sO = first.chats.find((chat) => chat.id === 'app:local_sO')
  check('fix answered_question: a question that the same line answers is not an ask', sO !== undefined && sO.state !== 'needs-you' && sO.needsYou === undefined, JSON.stringify(sO))
  const sQ = first.chats.find((chat) => chat.id === 'app:local_sQ')
  check('fix bracket_choice: a question that ends with its choices in brackets is an ask', sQ?.state === 'needs-you' && sQ.needsYou === 'Proceed? (y/n)', JSON.stringify(sQ))
  const sP = first.chats.find((chat) => chat.id === 'app:local_sP')
  check('fix wait_choice: an ask to wait for a choice before a merge is not stale after the merge', sP?.state === 'needs-you' && sP.needsYou === 'Do not merge #7 until you choose.', JSON.stringify(sP))
  const sL = first.chats.find((chat) => chat.id === 'app:local_sL')
  check('fix mixed_ask: an ask with a merge that happened and an open choice still needs you', sL?.state === 'needs-you' && sL.needsYou === 'Merge PR #6? Also pick plan A or plan B.' && first.chats.find((chat) => chat.id === 'app:local_sH')?.state === 'stale', JSON.stringify(sL))
  check('fix stale_merge: a question asked before its PR merged, and not about the merge, still needs you', sG?.state === 'needs-you' && sG.lastAt < Date.parse(first.prs.find((pr) => pr.number === 1)?.mergedAt ?? ''), JSON.stringify(sG))
  const appIds = first.chats.filter((chat) => chat.id.startsWith('app:')).map((chat) => chat.id).sort()
  check('sessions: an archived record, a side chat, another folder, and a record of 8 days ago do not count, and no other field of a record is kept', JSON.stringify(appIds) === JSON.stringify(['app:local_sA', 'app:local_sB', 'app:local_sG', 'app:local_sH', 'app:local_sL', 'app:local_sM', 'app:local_sN', 'app:local_sO', 'app:local_sP', 'app:local_sQ']) && !JSON.stringify(first).includes('secret') && typeof first.readAt?.sessions === 'number', JSON.stringify({ appIds, readAt: first.readAt }))
  // The order button of the page: the same function as the page, on the tree of the view.
  const alphaSpec = find(root, 'spec:alpha')
  const unitNames = (list) => list.filter((node) => node.kind === 'unit').map((node) => node.name)
  const byRecency = unitNames(shownChildren(alphaSpec, false, true))
  const mapOrder = unitNames(shownChildren(alphaSpec, false, false))
  const at = (id) => find(root, id)?.updatedAt
  check('order: by the last update, the unit with the newest PR (alpha.two, open PR #2 of 1 h ago) comes first, and a unit with only 10-day-old docs comes last', JSON.stringify(byRecency) === JSON.stringify(['alpha.two', 'alpha.three', 'alpha.one', 'alpha.four']) && at('unit:alpha.two') > at('unit:alpha:alpha.one') && at('unit:alpha:alpha.one') > at('unit:alpha.four') && at('unit:alpha.four') > 0, JSON.stringify({ byRecency, times: ['unit:alpha:alpha.one', 'unit:alpha.two', 'unit:alpha.three', 'unit:alpha.four'].map(at) }))
  check('order: off again, the units are in the order of the map, and a parent has the newest time of its children', JSON.stringify(mapOrder) === JSON.stringify(['alpha.one', 'alpha.two', 'alpha.three', 'alpha.four']) && alphaSpec?.updatedAt === Math.max(...alphaSpec.children.map((node) => node.updatedAt ?? 0)) && find(root, 'facet:/Alpha facet')?.updatedAt >= alphaSpec.updatedAt, JSON.stringify({ mapOrder, spec: alphaSpec?.updatedAt }))
  const setRecent = await route('tracker', 'setOrder', { order: 'recent' })
  const inRecent = await view()
  const setMap = await route('tracker', 'setOrder', { order: 'map' })
  const inMap = await view()
  const badOrder = await route('tracker', 'setOrder', { order: 'age' })
  check('setOrder keeps the order in the widget state: recent, then map again (no order field), and refuses another value', setRecent.body?.result?.ok === true && inRecent?.order === 'recent' && setMap.body?.result?.ok === true && inMap !== undefined && inMap.order === undefined && inMap.root !== null && badOrder.body?.result?.ok !== true, JSON.stringify({ setRecent: setRecent.body, recent: inRecent?.order, setMap: setMap.body, map: inMap?.order, badOrder: badOrder.body }))
  // search: the pure filter of the page, on the tree of the view
  const searchChats = new Map((inMap?.chats ?? []).map((chat) => [chat.id, chat]))
  const byName = searchTree(inMap.root, searchChats, '  ALPHA.TWO ')
  const shownIds = (result, node = inMap.root) => shownChildren(node, true, false, result).flatMap((child) => [child.id, ...shownIds(result, child)])
  const byNumber = searchTree(inMap.root, searchChats, '#5')
  const bare = searchTree(inMap.root, searchChats, '5')
  const branchChat = inMap.chats.find((chat) => chat.branches.includes('rohan/alpha.three'))
  const byBranch = searchTree(inMap.root, searchChats, 'rohan/alpha.three')
  check('search: no case, a match keeps its path open, a node with no match under it does not show, and an empty text is no search', byName?.matched.has('unit:alpha.two') && byName.open.has('spec:alpha') && byName.open.has('facet:/Alpha facet') && byName.open.has('root') && !byName.shown.has('unit:alpha.three') && shownIds(byName).includes('unit:alpha.two') && !shownIds(byName).includes('spec:beta') && searchTree(inMap.root, searchChats, '   ') === undefined && JSON.stringify(highlightParts('Alpha.Two and alpha.two', 'alpha.two')) === JSON.stringify([{ text: 'Alpha.Two', hit: true }, { text: ' and ', hit: false }, { text: 'alpha.two', hit: true }]), JSON.stringify({ matched: [...(byName?.matched ?? [])], shown: shownIds(byName ?? { shown: new Set() }) }))
  check('search: a done node that matches shows in Hide done mode (merged PR #5 of gamma.one, by #5 and by 5), and a chat matches by its branch', byNumber?.matched.has('pr:5') && shownIds(byNumber).includes('pr:5') && shownIds(byNumber).includes('unit:gamma.one') && find(inMap.root, 'unit:gamma.one')?.state === 'done' && bare?.matched.has('pr:5') && branchChat !== undefined && [...(byBranch?.matched ?? [])].some((id) => id.startsWith('chat:') && id.endsWith(branchChat.id)), JSON.stringify({ byNumber: [...(byNumber?.matched ?? [])], branchChat: branchChat?.id, byBranch: [...(byBranch?.matched ?? [])] }))
  // status filter & kanban: pure page helpers on the tree of the view
  const alphaOpen = unitNames(shownChildren(alphaSpec, 'open', false))
  const alphaDone = unitNames(shownChildren(alphaSpec, 'done', false))
  const looseOpen = shownChildren(find(inMap.root, 'loose'), 'open', false).map((node) => node.id)
  const looseDone = shownChildren(find(inMap.root, 'loose'), 'done', false).map((node) => node.id)
  check('filter: open shows only not-done items, done shows only done items, and all shows both', JSON.stringify(alphaOpen) === JSON.stringify(['alpha.two', 'alpha.three', 'alpha.four']) && JSON.stringify(alphaDone) === JSON.stringify(['alpha.one']) && !looseOpen.includes('spec:gamma') && looseDone.includes('spec:gamma'), JSON.stringify({ alphaOpen, alphaDone, looseOpen, looseDone }))
  const kanbanOpen = buildKanban(inMap.root, 'open', false)
  const kanbanDone = buildKanban(inMap.root, 'done', false)
  const kanbanAll = buildKanban(inMap.root, 'all', false)
  const kanbanSearch = buildKanban(inMap.root, 'open', false, byNumber)
  const colIds = (cols, id) => (cols.find((col) => col.id === id)?.cards ?? []).map((card) => card.node.id)
  check('kanban: open mode shows Needs you, Active, Todo, Blocked with expected cards and no done cards', JSON.stringify(kanbanOpen.map((col) => col.id)) === JSON.stringify(['needs-you', 'active', 'todo', 'blocked']) && colIds(kanbanOpen, 'needs-you').includes('unit:alpha.two') && colIds(kanbanOpen, 'needs-you').includes('spec:epsilon') && colIds(kanbanOpen, 'active').includes('unit:alpha.three') && colIds(kanbanOpen, 'todo').includes('unit:alpha.four') && colIds(kanbanOpen, 'blocked').includes('unit:beta.one') && !kanbanOpen.flatMap((col) => col.cards).some((card) => card.node.state === 'done'), JSON.stringify(kanbanOpen.map((col) => [col.id, col.cards.map((card) => card.node.id)])))
  check('kanban: done mode shows only Done column, all mode shows Done too, and search surfaces matching done cards', JSON.stringify(kanbanDone.map((col) => col.id)) === JSON.stringify(['done']) && colIds(kanbanDone, 'done').includes('unit:alpha:alpha.one') && colIds(kanbanDone, 'done').includes('unit:gamma.one') && JSON.stringify(kanbanAll.map((col) => col.id)) === JSON.stringify(['needs-you', 'active', 'todo', 'blocked', 'done']) && colIds(kanbanSearch, 'done').includes('unit:gamma.one'), JSON.stringify({ done: kanbanDone.map((col) => col.id), all: kanbanAll.map((col) => col.id), search: kanbanSearch.map((col) => [col.id, col.cards.map((card) => card.node.id)]) }))
  // assignee & last-actor visibility across GitHub, chats, and Message Board
  const i41Actor = find(inMap.root, 'issue:41')
  const i42Actor = find(inMap.root, 'issue:42')
  const u3Actor = find(inMap.root, 'unit:alpha.three')
  const u4Actor = find(inMap.root, 'unit:alpha.four')
  const pr3Actor = find(inMap.root, 'pr:3')
  const byCodex = searchTree(inMap.root, searchChats, 'codex')
  check('actors: GitHub issue assignee and latest commenter resolve on issue:41, and PR author resolves on pr:3', i41Actor?.assignee === 'bob' && i41Actor.lastActor === 'carol' && typeof i41Actor.lastActedAt === 'number' && pr3Actor?.assignee === 'dave' && pr3Actor.lastActor === 'dave', JSON.stringify({ i41: { a: i41Actor?.assignee, l: i41Actor?.lastActor }, pr3: { a: pr3Actor?.assignee, l: pr3Actor?.lastActor } }))
  check('actors: board handoffs/claims assign issue:42 to claude (last: gemini) and unit:alpha.four to codex (last: codex), active chat assigns alpha.three to claude, unrelated board posts are filtered out, and search matches actor names', i42Actor?.assignee === 'claude' && i42Actor.lastActor === 'gemini' && u4Actor?.assignee === 'codex' && u4Actor.lastActor === 'codex' && u3Actor?.assignee === 'claude' && u3Actor.lastActor === 'claude' && inMap.boardActivity?.some((p) => p.id === 101 && p.nodes.includes('issue:42')) && inMap.boardActivity?.some((p) => p.id === 102 && p.nodes.includes('unit:alpha.four')) && !inMap.boardActivity?.some((p) => p.id === 103) && byCodex?.matched.has('unit:alpha.four'), JSON.stringify({ i42: { a: i42Actor?.assignee, l: i42Actor?.lastActor }, u4: { a: u4Actor?.assignee, l: u4Actor?.lastActor }, u3: { a: u3Actor?.assignee, l: u3Actor?.lastActor }, board: inMap.boardActivity?.map((p) => ({ id: p.id, nodes: p.nodes })), byCodex: [...(byCodex?.matched ?? [])] }))
  const setSearch = await route('tracker', 'setSearch', { search: ' #5 ' })
  const withSearch = await view()
  await route('tracker', 'setSearch', { search: '' })
  const searchCleared = await view()
  check('setSearch puts an agent search text in the state, trimmed, and an empty text takes it away', setSearch.body?.result?.ok === true && withSearch?.search === '#5' && searchCleared?.search === undefined, JSON.stringify({ set: setSearch.body, with: withSearch?.search, cleared: searchCleared?.search }))
  check('roll-up of the root: the chats of Loose ends count too', root.rollup?.chats === 17 && root.rollup?.needsYou === 3 && root.rollup?.units === 9 && root.rollup?.done === 4, JSON.stringify(root.rollup))
  check('the chip: needs you and working chats (the blocked session sG needs you too, the stale session sH does not)', first.chip === '3 need you · 1 working', first.chip)

  // partial specs, stale data, and the buttons
  const delta = find(root, 'spec:delta')
  check('a spec with a merged unit and a unit not started is in progress, and its next step names the next unit', delta?.state === 'progress' && delta.next === 'Start delta.two on the branch rohan/delta.two.' && delta.where === '1 of 2 units done.', JSON.stringify({ state: delta?.state, next: delta?.next, where: delta?.where }))
  const alphaNext = find(root, 'spec:alpha')?.next ?? ''
  check('no spec with a plan says "Write the plan"', !all(root).some((node) => node.kind === 'spec' && node.children.some((child) => child.kind === 'unit') && /Write the plan/.test(node.next ?? '')), alphaNext)
  const epsilon = find(root, 'spec:epsilon')
  check('a spec with no plan and a merged PR of one of its units is stale, with its PR, and no map button while the map is in the repository', epsilon?.state === 'stale' && epsilon.actions?.some((action) => action.kind === 'open' && action.target.endsWith('/pull/7')) && !epsilon.actions?.some((action) => action.kind === 'mark'), JSON.stringify(epsilon))
  const sH = first.chats.find((chat) => chat.id === 'app:local_sH')
  check('a session that asked before its PR merged is stale, not needs you, with Mark done', sH?.state === 'stale' && sH.actions?.some((action) => action.kind === 'dismiss' && action.label === 'Mark done') && find(root, 'unit:delta.one')?.state === 'done', JSON.stringify(sH))
  const two = find(root, 'unit:alpha.two')
  const twoKinds = (two?.actions ?? []).map((action) => `${action.kind}:${action.target ?? action.chats?.join('+') ?? ''}`)
  check('a unit that needs you has the exact action and its buttons: open the chat, open the PR, and dismiss', /^Answer the chat "/.test(two?.next ?? '') && twoKinds.includes('open:https://github.com/fixture/repo/pull/2') && twoKinds.some((kind) => kind.startsWith('open:claude://')) && twoKinds.some((kind) => kind.startsWith('dismiss:') && kind.includes('claude:s1') && kind.includes('claude:s6')), JSON.stringify({ next: two?.next, twoKinds }))
  const notLocal = await route('tracker', 'setSpecState', { spec: 'delta', state: 'done' })
  check('setSpecState refuses while the map is docs/map.yml of origin/main', notLocal.body?.result?.ok === false && notLocal.body.result.code === 'map-not-local', JSON.stringify(notLocal.body))
  const dismissed = await route('tracker', 'dismiss', { chats: ['claude:s4'] })
  const afterDismiss = await view()
  check('dismiss takes a chat out of needs you in the tracker only, and the chip counts one less', dismissed.body?.result?.ok === true && afterDismiss?.chats.find((chat) => chat.id === 'claude:s4')?.state === 'done' && afterDismiss.chip === '2 need you · 1 working' && typeof afterDismiss.dismissed?.['claude:s4'] === 'number', JSON.stringify({ body: dismissed.body, chip: afterDismiss?.chip, dismissed: afterDismiss?.dismissed }))
  const unknownChat = await route('tracker', 'dismiss', { chats: ['claude:no-such-chat'] })
  check('dismiss refuses a chat that the tracker does not name', unknownChat.body?.result?.code === 'not-in-state', JSON.stringify(unknownChat.body))

  // fix idle_prompt: a dismissal holds through the idle_prompt that comes after a Stop
  const s1Before = afterDismiss?.chats.find((chat) => chat.id === 'claude:s1')
  const dismissS1 = await route('tracker', 'dismiss', { chats: ['claude:s1'] })
  appendFileSync(join(eventsFolder, 'events.jsonl'), `${JSON.stringify({ session: 's1', event: 'Notification', at: Date.now(), cwd: join(fixture.repo, '.worktrees', 'rohan-odd-name'), branch: 'rohan/odd-name', notificationType: 'idle_prompt' })}\n`)
  const idled = await waitView((value) => (value.chats.find((chat) => chat.id === 'claude:s1')?.lastAt ?? 0) > (s1Before?.lastAt ?? Infinity), 30_000)
  check('fix idle_prompt: a dismissed hook chat stays out of needs you after its idle_prompt', dismissS1.body?.result?.ok === true && idled !== undefined && idled.chats.find((chat) => chat.id === 'claude:s1')?.state === 'done', JSON.stringify({ body: dismissS1.body, s1: idled?.chats.find((chat) => chat.id === 'claude:s1') }))

  // fix names_unit: a chat of Loose ends that names a unit goes under that unit, and the unit needs you
  const recordAt = Date.now() - 60_000
  writeFileSync(join(fixture.sessions, 'account', 'org', 'local_sK.json'), JSON.stringify({
    sessionId: 'local_sK', cliSessionId: 'cli-sK', cwd: join(fixture.repo, '.claude', 'worktrees', 'sK'), title: 'A paid run', lastActivityAt: recordAt, lastTurnEdgeAt: recordAt, latestUserFrameAt: recordAt - 60_000,
    isArchived: false, workedBranches: ['rohan/zzz-paid'], postTurnSummary: { status_category: 'blocked', status_detail: 'alpha.four waits for your yes to a paid run.', needs_action: 'Run the paid check of alpha.four?', asks_user: true },
  }))
  const paid = await waitView((value) => value.chats.some((chat) => chat.id === 'app:local_sK'), 40_000)
  const four = find(paid?.root, 'unit:alpha.four')
  check('fix names_unit: a chat that names a unit goes under it, and the unit needs you, with Open the chat', four?.state === 'needs-you' && find(paid.root, 'chat:unit:alpha.four:app:local_sK') !== undefined && find(paid.root, 'chat:loose:app:local_sK') === undefined && four.actions?.some((action) => action.kind === 'open' && action.target === 'claude://claude.ai/epitaxy/local_sK'), JSON.stringify({ state: four?.state, actions: four?.actions }))
  await route('tracker', 'dismiss', { chats: ['app:local_sK'] })

  // tracker.chats.join
  check('join step 1: the chat on rohan/odd-name goes under PR #2, not the unit', find(root, 'chat:pr:2:claude:s1') !== undefined && find(root, 'chat:unit:alpha.two:claude:s1') === undefined && find(root, 'chat:loose:claude:s1') === undefined, JSON.stringify(names(find(root, 'pr:2'))))
  check('join step 2: the last part -first of rohan/beta-first goes, so the chat goes under the spec beta', find(root, 'chat:spec:beta:claude:s5') !== undefined && find(root, 'chat:loose:claude:s5') === undefined, JSON.stringify(names(find(root, 'spec:beta'))))
  check('join step 2: the chat on rohan/alpha.three with no PR goes under the unit', find(root, 'chat:unit:alpha.three:claude:s2') !== undefined, JSON.stringify(names(find(root, 'unit:alpha.three'))))
  const loose = find(root, 'loose')
  const looseIds = loose?.children.map((node) => node.id) ?? []
  check('Loose ends: the spec gamma, the map name nothere, PR #3, and the chats on random branches', ['spec:gamma', 'missing:nothere', 'pr:3', 'chat:loose:claude:s3', 'chat:loose:claude:s4'].every((id) => looseIds.includes(id)) && loose?.icon === 'unlink', JSON.stringify(looseIds))
  const chatState = (id) => first.chats.find((chat) => chat.id === id)?.state
  check('notification: an idle_prompt does not make a chat wait for you, a permission_prompt does', chatState('claude:s2') === 'active' && chatState('claude:s4') === 'needs-you', JSON.stringify({ s2: chatState('claude:s2'), s4: chatState('claude:s4') }))
  check('a chat in another folder is not a chat of the repository', !first.chats.some((chat) => chat.id === 'claude:s9'), JSON.stringify(first.chats.map((chat) => chat.id)))
  const s1 = first.chats.find((chat) => chat.id === 'claude:s1')
  check('links: the Claude Code link of Chats: goes to the hook chat', s1?.link === 'claude://claude.ai/epitaxy/local_fixture1' && s1?.needsYou === 'Use plan A or plan B?', JSON.stringify(s1))
  const cursor = first.chats.find((chat) => chat.tool === 'cursor')
  check('links: the Cursor link is a chat under PR #2', cursor?.link === 'https://cursor.com/agents/bc-fixture-2' && find(root, `chat:pr:2:${cursor.id}`) !== undefined, JSON.stringify(cursor))
  check('links: a Claude Code chat with no link has the resume command', first.chats.find((chat) => chat.id === 'claude:s2')?.resume === 'claude --resume s2')

  // tracker.summary
  const noSentence = all(root).filter((node) => typeof node.what !== 'string' || node.what === '')
  check('summary: each node has a plain sentence', noSentence.length === 0, JSON.stringify(noSentence.map((node) => node.id)))
  const sentences = {
    'facet:/Alpha facet': 'The first part of the fixture.',
    'spec:alpha': 'Alpha builds the first part of the fixture.',
    'spec:beta': 'Beta builds on alpha with one unit.',
    'unit:alpha:alpha.one': 'Build the first part.',
    'unit:alpha.two': 'Build the second part with a | b.',
    'pr:2': 'alpha.two: the second part',
  }
  const gotSentences = Object.fromEntries(Object.keys(sentences).map((id) => [id, find(root, id)?.what]))
  check('summary: the sentence of each kind of node', JSON.stringify(gotSentences) === JSON.stringify(sentences), JSON.stringify(gotSentences))
  check('summary: where a unit stands is the status line of its last chat', find(root, 'unit:alpha.three')?.where === 'Alpha three is half done.' && find(root, 'pr:2')?.where === 'Open, waits for a review, checks pass, can merge.', `${find(root, 'unit:alpha.three')?.where} | ${find(root, 'pr:2')?.where}`)
  check('card links: the task file of a unit', find(root, 'unit:alpha:alpha.one')?.links.some((link) => link.path === 'docs/tasks/alpha-one.md'), JSON.stringify(find(root, 'unit:alpha:alpha.one')?.links))

  // tracker.collector: no new revision on a read with no change
  const rev = await trackerRev()
  const readBefore = first.readAt.prs
  await route('tracker', 'refresh')
  const again = await waitView((value) => (value.readAt?.prs ?? 0) > readBefore && (value.readAt?.docs ?? 0) > first.readAt.docs, 30_000)
  const revAfter = await trackerRev()
  check('a second read with no change writes no new state revision', again !== undefined && (again.readAt?.prs ?? 0) > readBefore && typeof rev === 'number' && revAfter === rev, JSON.stringify({ rev, revAfter, readBefore, readAfter: again?.readAt }))

  // fix machine_lock: the lock of the state is the lock that TRACKER_MACHINE_LOCK names, not the lock of the Mac
  mkdirSync(machineLock)
  await route('tracker', 'refresh')
  const locked = await waitView((value) => value.lock === true, 15_000)
  rmSync(machineLock, { recursive: true })
  await route('tracker', 'refresh')
  const unlocked = await waitView((value) => value.lock === false, 15_000)
  check('fix machine_lock: the state lock follows the lock folder of TRACKER_MACHINE_LOCK, on and off', locked?.lock === true && unlocked?.lock === false, JSON.stringify({ locked: locked?.lock, unlocked: unlocked?.lock }))

  // tracker.collector: a failed source keeps its last good data
  writeFileSync(fixture.ghMode, 'fail\n')
  await route('tracker', 'refresh')
  const broken = await waitView((value) => value.errors?.prs !== undefined, 30_000)
  check('gh fails: the PRs of the last good read stay', broken?.prs?.some((pr) => pr.number === 2 && pr.state === 'open') && find(broken.root, 'pr:2') !== undefined, JSON.stringify(broken?.prs?.map((pr) => pr.number)))
  check('gh fails: the source prs has the error and its time', typeof broken?.errors?.prs?.since === 'number' && /stub fails|exited with code 1/.test(broken.errors.prs.error), JSON.stringify(broken?.errors))
  writeFileSync(fixture.ghMode, 'ok\n')
  await route('tracker', 'refresh')
  const healed = await waitView((value) => value.errors?.prs === undefined, 30_000)
  check('gh works again: the error goes', healed?.errors?.prs === undefined, JSON.stringify(healed?.errors))
  check('a failure that is not of the network gives no offline line', broken?.offline === undefined, JSON.stringify(broken?.offline))

  // GitHub unreachable: one quiet line with the time of the data, and the last good data stays
  const goodPrs = healed?.readAt?.prs
  writeFileSync(fixture.ghMode, 'dns\n')
  await route('tracker', 'refresh')
  const offline = await waitView((value) => value.offline !== undefined, 30_000)
  check('a DNS failure of gh: view.offline names the source and the time of the last good read, and the PRs stay', offline?.offline?.sources.includes('prs') && typeof goodPrs === 'number' && offline.offline.dataFrom <= Date.now() && offline.errors?.prs?.goodAt !== undefined && offline.prs.some((pr) => pr.number === 2 && pr.state === 'open'), JSON.stringify({ offline: offline?.offline, goodAt: offline?.errors?.prs?.goodAt, goodPrs }))
  writeFileSync(fixture.ghMode, 'ok\n')
  await route('tracker', 'refresh')
  const online = await waitView((value) => value.offline === undefined && value.errors?.prs === undefined, 30_000)
  check('gh works again: the offline line goes', online !== undefined && online.offline === undefined, JSON.stringify(online?.offline))

  // fix spec_open_pr: an open PR of a spec whose units are all done keeps the spec visible and not done
  const openFile = join(fixture.dir, 'open.json')
  const openText = readFileSync(openFile, 'utf8')
  const withGamma = JSON.parse(openText)
  const three = withGamma.data.repository.pullRequests.nodes.find((node) => node.number === 3)
  withGamma.data.repository.pullRequests.nodes.push({ ...three, number: 8, title: 'gamma: fix the spec', headRefName: 'rohan/gamma-fix', url: 'https://github.com/fixture/repo/pull/8' })
  writeFileSync(openFile, JSON.stringify(withGamma))
  await route('tracker', 'refresh')
  const gammaOpen = await waitView((value) => value.prs.some((pr) => pr.number === 8), 30_000)
  const gammaNode = find(gammaOpen?.root, 'spec:gamma')
  check('fix spec_open_pr: a spec with each unit done and an open PR of its own is active, with the PR under it', gammaNode?.state === 'active' && gammaNode.children.some((node) => node.id === 'pr:8' && node.state === 'active'), JSON.stringify({ state: gammaNode?.state, children: gammaNode?.children.map((node) => node.id) }))
  writeFileSync(openFile, openText)
  await route('tracker', 'refresh')
  await waitView((value) => !value.prs.some((pr) => pr.number === 8), 30_000)

  // issues: placed by the name that starts the title, as the PRs
  const withIssues = await view()
  const i41 = find(withIssues?.root, 'issue:41')
  const deltaSpec = find(withIssues?.root, 'spec:delta')
  const deltaRecent = shownChildren(deltaSpec, false, true).filter((node) => node.kind === 'unit').map((node) => node.name)
  check('issues: an open issue named delta.two goes under its unit, to do, with its labels, its first line, an Open button, and its link', find(withIssues?.root, 'unit:delta.two')?.children.some((node) => node.id === 'issue:41') && i41?.state === 'todo' && i41.icon === 'circle-dot' && i41.where === 'Open issue. Labels: bug. The second half fails on a cold start.' && i41.actions?.some((action) => action.kind === 'open' && action.label === 'Open' && action.target === 'https://github.com/fixture/repo/issues/41') && withIssues.readAt.issues !== undefined, JSON.stringify(i41))
  check('issues: an open issue with no name goes into Loose ends; a closed issue shows under its unit as done, and a closed issue with no name shows nowhere', find(withIssues?.root, 'loose')?.children.some((node) => node.id === 'issue:42') && find(withIssues?.root, 'unit:gamma.one')?.children.some((node) => node.id === 'issue:43' && node.state === 'done') && find(withIssues?.root, 'issue:44') === undefined && withIssues.issues?.length === 4, JSON.stringify({ issues: withIssues?.issues?.map((issue) => issue.number) }))
  check('issues: the recency order puts delta.two (issue of 10 min ago) above delta.one (PR of 1 h ago), and the map order is back when it is off', JSON.stringify(deltaRecent) === JSON.stringify(['delta.two', 'delta.one']) && JSON.stringify(shownChildren(deltaSpec, false, false).filter((node) => node.kind === 'unit').map((node) => node.name)) === JSON.stringify(['delta.one', 'delta.two']) && find(withIssues?.root, 'unit:delta.two')?.updatedAt === Date.parse(withIssues.issues.find((issue) => issue.number === 41).updatedAt) && deltaSpec.updatedAt >= find(withIssues?.root, 'unit:delta.two').updatedAt, JSON.stringify({ deltaRecent }))
  // An open issue keeps a done unit from done: gamma.one has a merged PR, and now an open issue too.
  const issuesFile = join(fixture.dir, 'issues-open.json')
  const issuesText = readFileSync(issuesFile, 'utf8')
  const withRegression = JSON.parse(issuesText)
  withRegression.data.repository.issues.nodes.push({ ...withRegression.data.repository.issues.nodes[1], number: 45, title: 'gamma.one: it broke again', url: 'https://github.com/fixture/repo/issues/45' })
  writeFileSync(issuesFile, JSON.stringify(withRegression))
  await route('tracker', 'refresh')
  const regression = await waitView((value) => value.issues?.some((issue) => issue.number === 45) === true, 30_000)
  check('issues: an open issue of a unit with a merged PR keeps the unit and its spec from done', find(regression?.root, 'unit:gamma.one') !== undefined && find(regression?.root, 'unit:gamma.one').state !== 'done' && find(regression?.root, 'unit:gamma.one').children.some((node) => node.id === 'issue:45') && find(regression?.root, 'spec:gamma')?.state !== 'done', JSON.stringify({ unit: find(regression?.root, 'unit:gamma.one')?.state, spec: find(regression?.root, 'spec:gamma')?.state }))
  writeFileSync(issuesFile, issuesText)
  await route('tracker', 'refresh')
  const back = await waitView((value) => value.issues?.find((issue) => issue.number === 45)?.state !== 'open', 30_000)
  check('issues: when the issue is gone from the open list, the unit is done again', find(back?.root, 'unit:gamma.one')?.state === 'done', JSON.stringify({ unit: find(back?.root, 'unit:gamma.one')?.state }))

  // open: only a target that the state names. The runtime has no page-only action for an agent widget, so an agent
  // sees open and setRepo too (port finding), and the in-state rule is the guard.
  const described = await mcp.call('widget_describe', { slug: 'tracker' })
  const actionNames = described.body?.actions?.map((action) => action.name) ?? []
  const agentOpen = await mcp.call('widget_call', { slug: 'tracker', action: 'open', args: { target: 'https://example.com/not-in-the-tracker' }, requestId: 'open-1' })
  const pageOpen = await route('tracker', 'open', { target: 'https://example.com/not-in-the-tracker' })
  const pageOutside = await route('tracker', 'open', { target: '../outside.md' })
  check('open: an agent call and a page call of a target that the state does not name get not-in-state', JSON.stringify(actionNames) === JSON.stringify(['view', 'refresh', 'setRepo', 'setSpecState', 'setOrder', 'setSearch', 'dropPr', 'dismiss', 'open']) && JSON.stringify(agentOpen.body).includes('not-in-state') && pageOpen.body?.result?.code === 'not-in-state' && pageOutside.body?.result?.code === 'not-in-state', JSON.stringify({ actionNames, agentOpen: agentOpen.body, pageOpen: pageOpen.body, pageOutside: pageOutside.body }))
  await mcp.client.close()

  // a host start keeps the stored merged PRs and writes nothing: PR #1 leaves the merged answer of the stub, as a PR
  // that merged before the 30 days of the query.
  const merged = JSON.parse(readFileSync(join(fixture.dir, 'merged.json'), 'utf8'))
  merged.data.repository.pullRequests.nodes = merged.data.repository.pullRequests.nodes.filter((node) => node.number !== 1)
  writeFileSync(join(fixture.dir, 'merged.json'), JSON.stringify(merged))
  const storedRev = await trackerRev()
  await stopHost()
  const port2 = await freePort()
  base = `http://127.0.0.1:${String(port2)}`
  await startHost(port2, hostEnv)
  const restarted = await waitView((value) => value.readAt?.prs !== undefined && value.readAt?.docs !== undefined && value.readAt?.events !== undefined, 60_000)
  await delay(3000)
  const restartRev = await trackerRev()
  check('host start: the folder, the tree, and the stored merged PR #1 stay, and a start with no change writes no revision', restarted?.repo === fixture.repo && restarted.prs.some((pr) => pr.number === 1 && pr.state === 'merged') && find(restarted.root, 'unit:alpha:alpha.one')?.state === 'done' && restartRev === storedRev, JSON.stringify({ repo: restarted?.repo, prs: restarted?.prs?.map((pr) => `${pr.number}:${pr.state}`), rev: [storedRev, restartRev] }))
  check('host start: a dismissed chat stays out of needs you', restarted?.chats.find((chat) => chat.id === 'claude:s4')?.state === 'done', JSON.stringify(restarted?.chats.find((chat) => chat.id === 'claude:s4')))

  // fix start_offline: a host start while GitHub is unreachable keeps the open PRs of the last good read
  writeFileSync(fixture.ghMode, 'dns\n')
  await stopHost()
  const port3 = await freePort()
  base = `http://127.0.0.1:${String(port3)}`
  await startHost(port3, hostEnv)
  const offStart = await waitView((value) => value.errors?.prs !== undefined && value.readAt?.docs !== undefined && value.readAt?.events !== undefined, 60_000)
  check('fix start_offline: a start with gh unreachable keeps open PR #2 and its unit is not done', offStart?.prs?.some((pr) => pr.number === 2 && pr.state === 'open') && find(offStart.root, 'pr:2') !== undefined && find(offStart.root, 'unit:alpha.two')?.state !== 'done' && offStart.offline !== undefined, JSON.stringify({ prs: offStart?.prs?.map((pr) => `${pr.number}:${pr.state}`), errors: offStart?.errors }))
  writeFileSync(fixture.ghMode, 'ok\n')
  await route('tracker', 'refresh')
  // Wait for the docs read of this refresh too. The collector drops a refresh of a source that it reads now, so a docs
  // read still in flight at the push below takes the next refresh and gives the tree with the map.
  const backOnline = await waitView((value) => value.errors?.prs === undefined && value.readAt?.prs !== undefined && (value.readAt?.docs ?? 0) > (offStart?.readAt?.docs ?? 0), 30_000)

  // the local map file: origin/main with no docs/map.yml
  git(fixture.repo, 'rm', '--quiet', 'docs/map.yml')
  git(fixture.repo, 'commit', '--quiet', '-m', 'no map')
  git(fixture.repo, 'push', '--quiet', 'origin', 'main')
  const docsBefore = backOnline?.readAt?.docs ?? Date.now()
  await route('tracker', 'refresh')
  const noMap = await waitView((value) => (value.readAt?.docs ?? 0) > docsBefore, 30_000)
  check('no map in origin/main and no local map: Loose ends only, and the docs source names both files', JSON.stringify(names(noMap?.root)) === JSON.stringify(['Loose ends']) && /has no docs\/map\.yml, and .*map\.yml does not exist/.test(noMap?.errors?.docs?.error ?? ''), JSON.stringify({ names: names(noMap?.root), errors: noMap?.errors }))
  const localMapFile = join(eventsFolder, 'map.yml')
  // The map file is a link to a file with mode 600, as a map kept in another folder.
  const mapTarget = join(work, 'map-target.yml')
  symlinkSync(mapTarget, localMapFile)
  writeFileSync(mapTarget, fixture.map.replace('Other facet', 'Local facet').replace('waits: alpha', 'state: done').replace('    - spec: alpha\n', '    - spec: alpha\n      state: done\n'))
  await route('tracker', 'refresh')
  const localMap = await waitView((value) => JSON.stringify(names(value.root)) === JSON.stringify(['Alpha facet', 'Local facet', 'Loose ends']) && value.errors?.docs === undefined, 30_000)
  check('no map in origin/main: the local map file of the data folder gives the facets', localMap !== undefined && JSON.stringify(names(localMap.root)) === JSON.stringify(['Alpha facet', 'Local facet', 'Loose ends']) && localMap.errors?.docs === undefined, JSON.stringify({ names: names(localMap?.root), errors: localMap?.errors }))
  check('state: done in the map: the spec beta and its unit beta.one are done', localMap !== undefined && find(localMap.root, 'spec:beta')?.state === 'done' && find(localMap.root, 'unit:beta.one')?.state === 'done', JSON.stringify(localMap === undefined ? null : { spec: find(localMap.root, 'spec:beta')?.state, unit: find(localMap.root, 'unit:beta.one')?.state }))
  const doneAlpha = localMap === undefined ? {} : Object.fromEntries(['spec:alpha', 'unit:alpha.two', 'unit:alpha.three', 'unit:alpha.four'].map((id) => [id, find(localMap.root, id)?.state]))
  check('a map done never hides a unit with an open PR or a chat that works now', doneAlpha['spec:alpha'] === 'needs-you' && doneAlpha['unit:alpha.two'] === 'needs-you' && doneAlpha['unit:alpha.three'] === 'active' && doneAlpha['unit:alpha.four'] === 'done' && find(localMap.root, 'unit:alpha.two')?.where?.startsWith('PR #2: ') === true, JSON.stringify(doneAlpha))
  check('a spec that the local map names gets Mark done, Defer, and Drop', JSON.stringify(find(localMap?.root, 'spec:epsilon')?.actions?.filter((action) => action.kind === 'mark').map((action) => action.state)) === JSON.stringify(['done', 'deferred', 'dropped']), JSON.stringify(find(localMap?.root, 'spec:epsilon')?.actions))
  chmodSync(mapTarget, 0o600)
  const markDone = await route('tracker', 'setSpecState', { spec: 'epsilon', state: 'done' })
  const mapAfterDone = readFileSync(localMapFile, 'utf8')
  const epsilonDone = await view()
  check('Mark done writes state: done in the map file, keeps its comment, and the spec is done', markDone.body?.result?.ok === true && /- spec: epsilon\n {6}state: done\n {6}# This comment stays after a write of the state\./.test(mapAfterDone) && find(epsilonDone?.root, 'spec:epsilon')?.state === 'done', JSON.stringify({ body: markDone.body, map: mapAfterDone.slice(-200), state: find(epsilonDone?.root, 'spec:epsilon')?.state }))
  const temps = [...readdirSync(eventsFolder), ...readdirSync(work)].filter((name) => name.endsWith('.tmp'))
  check('fix map_write: a map write goes through the link, keeps mode 600, and leaves no temp file', lstatSync(localMapFile).isSymbolicLink() && (statSync(mapTarget).mode & 0o777) === 0o600 && readFileSync(mapTarget, 'utf8').includes('- spec: epsilon\n      state: done') && temps.length === 0, JSON.stringify({ link: lstatSync(localMapFile).isSymbolicLink(), mode: (statSync(mapTarget).mode & 0o777).toString(8), temps }))
  const noWhy = await route('tracker', 'setSpecState', { spec: 'delta', state: 'dropped' })
  check('Drop with no why is refused', noWhy.body?.result?.ok !== true && !readFileSync(localMapFile, 'utf8').includes('dropped'), JSON.stringify(noWhy.body))
  const defer = await route('tracker', 'setSpecState', { spec: 'delta', state: 'deferred', why: 'later: after alpha' })
  const deferredView = await view()
  const parkedGroup = find(deferredView?.root, 'parked')
  check('Defer writes the state and the why, and the spec shows in the quiet group, out of the progress counts', defer.body?.result?.ok === true && readFileSync(localMapFile, 'utf8').includes('      state: deferred\n      why: "later: after alpha"') && parkedGroup?.children.some((node) => node.id === 'spec:delta' && node.state === 'deferred' && node.where === 'later: after alpha') && find(deferredView.root, 'unit:delta.two')?.state === 'deferred' && deferredView.root.rollup?.units === 7 && names(deferredView.root).at(-1) === 'Deferred and dropped', JSON.stringify({ body: defer.body, parked: parkedGroup?.children.map((node) => `${node.id}:${node.state}`), units: deferredView?.root?.rollup }))
  const notInMap = await route('tracker', 'setSpecState', { spec: 'gamma', state: 'done' })
  check('setSpecState refuses a spec that the map does not name', notInMap.body?.result?.code === 'not-in-map', JSON.stringify(notInMap.body))
  const quoted = await route('tracker', 'setSpecState', { spec: 'beta', state: 'dropped', why: '"x" # y' })
  const quotedView = await view()
  check('fix why_quote: a why with quotes and a # is written and read back whole', quoted.body?.result?.ok === true && find(quotedView?.root, 'spec:beta')?.where === '"x" # y' && quotedView.errors?.docs === undefined, JSON.stringify({ body: quoted.body, where: find(quotedView?.root, 'spec:beta')?.where }))

  // fix drop_pr: a PR of Loose ends has Drop, which records it in the map; the PR stays open
  const pr3 = find(quotedView?.root, 'pr:3')
  const dropPr = await route('tracker', 'dropPr', { pr: 3, why: 'replaced by alpha.two' })
  const droppedView = await view()
  const droppedNode = find(droppedView?.root, 'pr:3')
  check('fix drop_pr: Drop of a loose PR writes it into the map as dropped with its why, and the PR leaves Loose ends', pr3?.actions?.some((action) => action.kind === 'drop-pr' && action.pr === 3) && dropPr.body?.result?.ok === true && readFileSync(mapTarget, 'utf8').includes('- pr: 3\n  state: dropped\n  why: "replaced by alpha.two"') && droppedNode?.state === 'dropped' && find(droppedView.root, 'parked')?.children.some((node) => node.id === 'pr:3') && !find(droppedView.root, 'loose')?.children.some((node) => node.id === 'pr:3') && droppedView.prs.some((pr) => pr.number === 3 && pr.state === 'open'), JSON.stringify({ actions: pr3?.actions, body: dropPr.body, state: droppedNode?.state }))
  writeFileSync(join(eventsFolder, 'map.yml'), '- facet: Bad\n  parts: [a, b]\n')
  await route('tracker', 'refresh')
  const badMap = await waitView((value) => value.errors?.docs !== undefined, 30_000)
  check('a map in a form that the parser does not read: the docs source has an error with the line', /line 2/.test(badMap?.errors?.docs?.error ?? ''), JSON.stringify(badMap?.errors))
  rmSync(join(eventsFolder, 'map.yml'))

  // With no folder, the collector reads nothing: a refresh runs no gh and no read of the events.
  const cleared = await route('tracker', 'setRepo', { repo: '' })
  const empty = await waitView((value) => value.root === null && value.repo === null, 15_000)
  const callsBefore = ghCallsAt()
  await route('tracker', 'refresh')
  await delay(4000)
  const after = await view()
  const clearedFile = JSON.parse(readFileSync(repoFileOf(home), 'utf8'))
  check('setRepo with an empty folder: an empty state, the repo file says null, and a refresh reads nothing', cleared.body?.result?.ok === true && empty !== undefined && after.root === null && after.chats.length === 0 && ghCallsAt() === callsBefore && after.readAt?.events === undefined && clearedFile.repo === null, JSON.stringify({ cleared: cleared.body, root: after.root, chats: after.chats.length, gh: [callsBefore, ghCallsAt()], readAt: after.readAt, clearedFile }))
} catch (error) {
  check('the run ended with no error', false, error instanceof Error ? error.stack : String(error))
} finally {
  await stopHost()
}

const failed = results.filter((result) => !result.ok)
console.log(`tracker-check: ${failed.length === 0 ? 'pass' : `${String(failed.length)} failed`} (${String(results.length)} checks, work folder ${work}, host log ${logPath})`)
process.exit(failed.length === 0 ? 0 : 1)
