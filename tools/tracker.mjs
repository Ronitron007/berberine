#!/usr/bin/env node
/**
 * Host check of the tracker (unit tracker.first, spec tracker). It makes the fixture of `tools/fixtures/tracker-repo.mjs`
 * (a bare origin and a clone with docs/map.yml, three specs, two plans, and one task file, and a stub gh first on the
 * PATH), writes `tracker.repo` and the events file into a new DSH_HOME, and boots the CLI host (web profile). Then it
 * reads the query `view` of the widget `tracker` through its call route, as the page reads it, and checks:
 * - tracker.tree: the facets and the specs of the fixture map, in order, and the units of each plan, in order.
 * - tracker.states: each of the five states shows on at least one fixture node, each on the node that the fixture says.
 * - the roll-up of the facet `Alpha facet`: the done count, the unit count, the needs-you count, and the chat count.
 * - tracker.chats.join: the chat on `rohan/odd-name` goes under PR #2 (step 1), the chat on `rohan/alpha.three` goes
 *   under the unit (step 2), and Loose ends holds the spec `gamma`, the map name `nothere`, the PR with an unknown title,
 *   and the chat on a random branch. A chat in another folder is not a chat of the repository.
 * - tracker.chats.link: the Claude Code link of the `Chats:` line goes to the hook chat, and the Cursor link is a chat.
 * - tracker.summary: each node has its plain sentence.
 * - tracker.collector: a second read with no change writes no new state revision. When the stub gh fails, the PRs of
 *   the last good read stay, and the source `prs` has its error and its time.
 * - the Settings field of main: the query `settings` gives tracker.repo, and setTrackerRepo refuses a relative path.
 * - the hook `deepwidgets/widget-tracker/hooks/claude-hook.mjs`, with no host: the input of each of the five events adds
 *   one line, exits with code 0 in at most 1 s, and keeps only the status line and the needs-you line of the
 *   transcript. With a read-only events folder, it still exits with code 0. At SessionStart it prints the four rules.
 * Prints `tracker: pass` and exits 0 only when every check passes.
 * Needs `corepack pnpm run build:artifacts` first. A run starts a host: take the machine lock of the smoke checks.
 */
import { spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { appendFileSync, chmodSync, createWriteStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { makeTrackerFixture, writeFixtureEvents } from './fixtures/tracker-repo.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const HOOK = join(ROOT, 'deepwidgets/widget-tracker/hooks/claude-hook.mjs')
const requireFromMcp = createRequire(join(ROOT, 'deepwidgets/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)
const work = await mkdtemp(join(process.env.TRACKER_TMP ?? tmpdir(), 'tracker-'))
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
  const out = createWriteStream(logPath, { flags: 'a' })
  child = spawn(process.execPath, [BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, DSH_HOME: home, ...env },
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
      const { nonce } = JSON.parse(readFileSync(join(home, 'deepwidgets', 'mcp.json'), 'utf8'))
      if (createHmac('sha256', nonce).update(challenge).digest('hex') !== issued.proof) throw new Error('the server did not prove the nonce of mcp.json')
      const client = new Client({ name: 'tracker-check', version: '0.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
      return client
    }
    await delay(500)
  }
  throw new Error(`no MCP token: ${String(answer?.status)}`)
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
  const file = join(hookHome, 'deepwidgets', 'tracker', 'events.jsonl')
  const transcript = join(work, 'transcript.jsonl')
  writeFileSync(transcript, [
    { type: 'user', message: { role: 'user', content: 'SECRET USER TEXT' } },
    { type: 'assistant', message: { id: 'm1', role: 'assistant', content: [{ type: 'text', text: 'An older message.' }] } },
    { type: 'assistant', message: { id: 'm2', role: 'assistant', content: [{ type: 'text', text: 'The hook test is half done.\nSECRET MIDDLE LINE' }] } },
    { type: 'assistant', message: { id: 'm2', role: 'assistant', content: [{ type: 'tool_use', name: 'Bash', input: {} }] } },
    { type: 'assistant', message: { id: 'm2', role: 'assistant', content: [{ type: 'text', text: 'More SECRET text.\nNEEDS YOU: Merge now or wait?' }] } },
  ].map((line) => JSON.stringify(line)).join('\n') + '\n')
  const env = { DSH_HOME: hookHome }
  const lines = () => { try { return readFileSync(file, 'utf8').split('\n').filter((line) => line !== '') } catch { return [] } }
  // The hook is in the user settings, so it runs in each project. With no tracker.repo, and in a folder outside it, it
  // does nothing and prints nothing.
  const outside = join(work, 'other-project')
  mkdirSync(outside, { recursive: true })
  const noRepo = await runHook({ session_id: 'hook-0', hook_event_name: 'SessionStart', cwd: repo }, env)
  check('hook: with no tracker.repo, no line and no output', noRepo.code === 0 && noRepo.stdout === '' && lines().length === 0, JSON.stringify({ code: noRepo.code, stdout: noRepo.stdout, lines: lines().length }))
  mkdirSync(join(hookHome, 'deepwidgets'), { recursive: true })
  writeFileSync(join(hookHome, 'deepwidgets', 'settings.json'), `${JSON.stringify({ tracker: { repo } })}\n`)
  for (const event of ['SessionStart', 'Stop']) {
    const other = await runHook({ session_id: 'hook-0', hook_event_name: event, cwd: outside, transcript_path: transcript }, env)
    check(`hook ${event}: in a folder outside tracker.repo, no line and no output`, other.code === 0 && other.stdout === '' && lines().length === 0, JSON.stringify({ code: other.code, stdout: other.stdout, lines: lines().length }))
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
  // A read-only folder still lets a file in it grow, so the file is read-only too: the append must fail.
  chmodSync(file, 0o444)
  chmodSync(join(hookHome, 'deepwidgets', 'tracker'), 0o555)
  try {
    const result = await runHook({ session_id: 'hook-1', hook_event_name: 'Stop', cwd: repo, transcript_path: transcript }, env)
    check('hook: with a read-only events folder, exit 0 in at most 1 s', result.code === 0 && result.ms <= 1000 && lines().length === events.length, JSON.stringify({ code: result.code, ms: result.ms }))
  } finally {
    chmodSync(join(hookHome, 'deepwidgets', 'tracker'), 0o755)
    chmodSync(file, 0o644)
  }
}

try {
  const fixture = makeTrackerFixture(join(work, 'fixture'))
  await checkHook(fixture.repo)

  mkdirSync(join(home, 'deepwidgets'), { recursive: true })
  writeFileSync(join(home, 'deepwidgets', 'settings.json'), `${JSON.stringify({ tracker: { repo: fixture.repo } })}\n`)
  writeFixtureEvents(home, fixture.events)
  // events_file_unbounded: 5000 lines of 9 days ago make the file pass 1 MiB, and the rotated file has old lines too.
  // The reader must drop them, rotate the file, and keep only the lines of the last 7 days.
  const eventsFolder = join(home, 'deepwidgets', 'tracker')
  const staleAt = Date.now() - 9 * 86_400_000
  const stale = (index) => `${JSON.stringify({ session: `stale-${String(index)}`, event: 'Stop', at: staleAt, cwd: fixture.repo, branch: `rohan/stale-${String(index)}`, status: 'An old line. '.repeat(8) })}\n`
  appendFileSync(join(eventsFolder, 'events.jsonl'), Array.from({ length: 5000 }, (_, index) => stale(index)).join(''))
  writeFileSync(join(eventsFolder, 'events.old.jsonl'), Array.from({ length: 50 }, (_, index) => stale(10_000 + index)).join(''))
  const sizeBefore = statSync(join(eventsFolder, 'events.jsonl')).size
  const port = await freePort()
  base = `http://127.0.0.1:${String(port)}`
  await startHost(port, { PATH: `${fixture.bin}:${process.env.PATH ?? ''}` })

  const first = await waitView((value) => value.root !== null && value.readAt?.docs !== undefined && value.readAt?.prs !== undefined && value.chats.some((chat) => chat.id === 'claude:s1') && value.root.children.length > 1, 60_000)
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
  // The real docs have unit rows in two plans (widget.crash_records, mcp.agents_list).
  const ids = all(root).map((node) => node.id)
  const twice = ids.filter((id, index) => ids.indexOf(id) !== index)
  check('a unit row in two plans: two nodes, each with its own id and the state done, and no id twice in the tree', stateOf('unit:alpha:alpha.one') === 'done' && stateOf('unit:gamma:alpha.one') === 'done' && stateOf('spec:gamma') === 'done' && find(root, 'unit:alpha.one') === undefined && twice.length === 0, JSON.stringify({ alpha: stateOf('unit:alpha:alpha.one'), gamma: stateOf('unit:gamma:alpha.one'), twice }))
  check('states: a merged PR older than 30 days does not make a unit done', stateOf('unit:alpha.four') === 'todo' && find(root, 'pr:5') === undefined && !first.prs.some((pr) => pr.number === 5))

  // roll-ups
  const rollup = alphaFacet?.rollup
  check('roll-up of Alpha facet: 1/5 done, 1 node needs you (alpha.two, with two chats that need you), 5 chats', rollup?.done === 1 && rollup?.units === 5 && rollup?.needsYou === 1 && rollup?.chats === 5 && find(root, 'chat:unit:alpha.two:claude:s6')?.state === 'needs-you', JSON.stringify(rollup))
  check('roll-up of the root: the chats of Loose ends count too', root.rollup?.chats === 7 && root.rollup?.needsYou === 2 && root.rollup?.units === 6 && root.rollup?.done === 2, JSON.stringify(root.rollup))
  check('the chip: needs you and working chats', first.chip === '2 need you · 1 working', first.chip)

  // tracker.chats.join
  const underPr = find(root, 'chat:pr:2:claude:s1')
  check('join step 1: the chat on rohan/odd-name goes under PR #2, not the unit', underPr !== undefined && find(root, 'chat:unit:alpha.two:claude:s1') === undefined && find(root, 'chat:loose:claude:s1') === undefined, JSON.stringify(names(find(root, 'pr:2'))))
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

  // mcp_open_unattended: only the page calls open. The MCP tools do not show it, and an agent call gets unknown-action.
  const client = await connect()
  const tool = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    try { return answer.structuredContent ?? JSON.parse(answer.content?.[0]?.text ?? 'null') } catch { return null }
  }
  const described = await tool('widget_describe', { slug: 'tracker' })
  const agentOpen = await tool('widget_call', { slug: 'tracker', action: 'open', args: { target: 'https://github.com/fixture/repo/pull/2' } })
  const pageOpen = await route('tracker', 'open', { target: 'https://example.com/not-in-the-tracker' })
  check('open: the MCP tools do not show it, an agent call gets unknown-action, and the page still calls it', Array.isArray(described?.actions) && described.actions.some((action) => action.name === 'view') && !described.actions.some((action) => action.name === 'open') && JSON.stringify(agentOpen).includes('unknown-action') && pageOpen.body?.result?.code === 'not-in-state', JSON.stringify({ actions: described?.actions?.map((action) => action.name), agentOpen, pageOpen: pageOpen.body }))
  await client.close()

  // the Settings field of main
  const settings = await route('main', 'settings')
  check('main settings: the query gives tracker.repo', settings.body?.result?.tracker?.ok === true && settings.body.result.tracker.repo === fixture.repo, JSON.stringify(settings.body?.result?.tracker))
  const bad = await route('main', 'setTrackerRepo', { repo: 'relative/folder' })
  check('main settings: setTrackerRepo refuses a relative path', bad.body?.result?.ok === false && bad.body.result.code === 'bad-path', JSON.stringify(bad.body))
  const kept = JSON.parse(readFileSync(join(home, 'deepwidgets', 'settings.json'), 'utf8'))
  check('main settings: a refusal keeps the file', kept.tracker?.repo === fixture.repo, JSON.stringify(kept))

  // transient_null_wipes: the host stored a tree with the merged PR #1. A new host whose settings file does not parse
  // can not read tracker.repo. It must keep the stored state, with its merged PRs, and write nothing.
  const storedRev = await trackerRev()
  await stopHost()
  writeFileSync(join(home, 'deepwidgets', 'settings.json'), '{ "tracker": \n')
  const portBroken = await freePort()
  base = `http://127.0.0.1:${String(portBroken)}`
  await startHost(portBroken, { PATH: `${fixture.bin}:${process.env.PATH ?? ''}` })
  await delay(8000)
  const brokenStart = await view()
  const brokenRev = await trackerRev()
  check('unreadable settings at host start: the stored tree and its merged PRs stay, and no state is written', brokenStart?.repo === fixture.repo && brokenStart.root !== null && brokenStart.prs.some((pr) => pr.number === 1 && pr.state === 'merged') && brokenRev === storedRev, JSON.stringify({ repo: brokenStart?.repo, root: brokenStart?.root === null ? null : 'a tree', prs: brokenStart?.prs?.map((pr) => pr.number), rev: [storedRev, brokenRev] }))
  await stopHost()

  // unset_repo_stale_tree: the host stored a tree. A new host with tracker.repo unset must publish a state with no tree,
  // so the page shows the line that says where to set the folder.
  writeFileSync(join(home, 'deepwidgets', 'settings.json'), '{}\n')
  const port2 = await freePort()
  base = `http://127.0.0.1:${String(port2)}`
  await startHost(port2, { PATH: `${fixture.bin}:${process.env.PATH ?? ''}` })
  const unsetStart = await waitView((value) => value.root === null && value.repo === null, 20_000)
  check('unset at host start: the stored tree goes, and the state has no folder and no tree', storedRev > 0 && unsetStart?.root === null && unsetStart.repo === null && unsetStart.chats.length === 0, JSON.stringify({ storedRev, repo: unsetStart?.repo, root: unsetStart?.root === null ? null : 'a tree', now: unsetStart?.now, readAt: unsetStart?.readAt, errors: unsetStart?.errors, rev: await trackerRev() }))
  const setAgain = await route('main', 'setTrackerRepo', { repo: fixture.repo })
  const treeAgain = await waitView((value) => value.root !== null && value.repo === fixture.repo && value.readAt?.docs !== undefined, 60_000)
  check('set again: this host reads the folder, and the tree comes back', setAgain.body?.result?.ok === true && treeAgain?.root != null && treeAgain.readAt?.docs !== undefined, JSON.stringify(setAgain.body))

  // With no tracker.repo, the collector reads nothing: a refresh runs no gh and no read of the events.
  const cleared = await route('main', 'setTrackerRepo', { repo: '' })
  const empty = await waitView((value) => value.root === null && value.repo === null, 15_000)
  const ghCalls = () => { try { return readFileSync(fixture.ghLog, 'utf8').split('\n').filter((line) => line !== '').length } catch { return 0 } }
  const callsBefore = ghCalls()
  const eventsAt = empty?.readAt?.events
  await route('tracker', 'refresh')
  await new Promise((resolve) => { setTimeout(resolve, 4000) })
  const after = await view()
  check('unset tracker.repo: an empty state, and a refresh reads nothing', cleared.body?.result?.ok === true && empty !== undefined && after.root === null && after.chats.length === 0 && ghCalls() === callsBefore && after.readAt?.events === eventsAt, JSON.stringify({ cleared: cleared.body, root: after.root, chats: after.chats.length, gh: [callsBefore, ghCalls()], events: [eventsAt, after.readAt?.events] }))
} catch (error) {
  check('the run ended with no error', false, error instanceof Error ? error.stack : String(error))
} finally {
  await stopHost()
}

const failed = results.filter((result) => !result.ok)
console.log(`tracker: ${failed.length === 0 ? 'pass' : `${String(failed.length)} failed`} (${String(results.length)} checks, work folder ${work}, host log ${logPath})`)
process.exit(failed.length === 0 ? 0 : 1)
