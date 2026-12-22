#!/usr/bin/env node
/**
 * Check of SQLite routing and pre-startup migration on a real Electron 44.7.0 host (`perf_storage.route`).
 * Exercises only public HTTP and MCP contracts (no inspector backdoors).
 * Run `corepack pnpm run build:artifacts` first. Verifies:
 * 1. Fresh Electron host creates `storages/widgets.db` (WAL) and no `storages/widgets.json`.
 * 2. 1,000 sequential small widget writes alongside a 5 MB sibling complete with median < 1 ms and 0 drops.
 * 3. A second Electron host started on the same `$BERBERINE_HOME` logs `writer-held`, does not serve
 *    widget routes with 200, and leaves the first host able to write cleanly.
 * 4. Legacy `storages/widgets.json` upgrades automatically on host boot into `widgets.db` + `widgets.json.migrated`,
 *    preserving state and window records.
 * 5. A `widgets.db` with no table `notes` opens on a host, and a note stays through a host start (`contract.notes`).
 * Prints `widgets-storage-bench: pass` and exits 0 only when every check passes.
 */
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const WORK = await mkdtemp(join(tmpdir(), 'widgets-storage-bench-'))
const requireFromDesktop = createRequire(join(ROOT, 'apps/desktop/package.json'))
const ELECTRON_BIN = requireFromDesktop('electron')
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)
const { SqliteStorageBackend } = await import(pathToFileURL(join(ROOT, 'packages/storage/storage-sqlite/lib/index.js')).href)
const hashOf = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const sha256Text = (text) => createHash('sha256').update(text).digest('hex')
const results = []
const children = new Set()

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${detail}`}`)
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)) })
  })
}

async function startHost(home, { logName = 'host.log', waitWidgets = true } = {}) {
  const port = await freePort()
  mkdirSync(home, { recursive: true })
  const logPath = join(home, logName)
  const log = createWriteStream(logPath, { flags: 'a' })
  const child = spawn(ELECTRON_BIN, [BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', BERBERINE_HOME: home, DSH_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.add(child)
  child.once('exit', () => children.delete(child))
  let combined = ''
  child.stderr.on('data', (chunk) => { log.write(chunk); combined += chunk })
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`host did not start in 90 s:\n${combined.slice(-1000)}`)), 90_000)
    child.stdout.on('data', (chunk) => {
      log.write(chunk); combined += chunk
      const match = /http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/.exec(combined)
      if (match !== null) { clearTimeout(timer); resolve(match[0]) }
    })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`host exited ${String(code)}`)) })
  })
  const login = await fetch(url, { redirect: 'manual' })
  const cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
  const base = `http://127.0.0.1:${String(port)}`
  const post = async (path, payload) => {
    const res = await fetch(base + path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(payload) })
    const raw = await res.text()
    try { return { status: res.status, body: JSON.parse(raw) } } catch { return { status: res.status, body: raw } }
  }
  const get = async (path) => {
    const res = await fetch(base + path, { headers: { cookie } })
    const raw = await res.text()
    try { return { status: res.status, body: JSON.parse(raw) } } catch { return { status: res.status, body: raw } }
  }
  if (waitWidgets) {
    for (let i = 0; i < 60; i += 1) {
      const ready = await post('/api/widgets/sample/call', { action: 'get', args: {} })
      if (ready.status === 200) break
      await new Promise((r) => setTimeout(r, 250))
    }
  }
  const close = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      await new Promise((resolve) => { child.once('exit', resolve); child.kill('SIGKILL') })
    }
  }
  return { base, get, post, close, logPath, getLog: () => combined }
}

async function connectMcp(base) {
  let tokenRes
  for (let i = 0; i < 60; i += 1) {
    tokenRes = await fetch(`${base}/mcp/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agent: 'Bench', challenge: randomBytes(16).toString('base64url') }),
    })
    if (tokenRes.status === 200) break
    await new Promise((r) => setTimeout(r, 250))
  }
  const { token } = await tokenRes.json()
  const client = new Client({ name: 'storage-bench', version: '0.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${String(token)}` } },
  }))
  return client
}

async function installBenchWidget(client, dir) {
  await mkdir(join(dir, 'src'), { recursive: true })
  const code = `import { z } from 'zod'
import type { WidgetContext } from 'berberine:widget'
export const name = 'bench-big'
export const inject = ['widgets', 'timer'] as const
export function apply(ctx: WidgetContext) {
  ctx.widgets.register({
    slug: 'bench-big',
    title: 'Bench Big',
    about: 'A widget for a check of berberine.',
    program: 'root = Card([])',
    initialState: { blob: '' },
    actions: [
      { name: 'seed', kind: 'mutation', description: 'Write a state of 5 MB.', handler: (_a, w) => w.update(() => ({ blob: 'x'.repeat(5 * 1024 * 1024) })) },
      {
        name: 'benchWrites',
        kind: 'query',
        description: 'Time the writes of sample.',
        timeoutMs: 30_000,
        args: z.object({ count: z.number().int().positive() }),
        handler: async (args) => {
          const times: number[] = []
          const allStart = performance.now()
          for (let i = 0; i < args.count; i += 1) {
            const t0 = performance.now()
            await ctx.widgets.update<{ count: number }>('sample', (s) => ({ count: s.count + 1 }))
            times.push(performance.now() - t0)
          }
          const totalMs = performance.now() - allStart
          times.sort((a, b) => a - b)
          return {
            p50: times[Math.floor(times.length * 0.5)],
            p99: times[Math.floor(times.length * 0.99)],
            max: times[times.length - 1],
            avgMs: totalMs / args.count,
            totalMs,
          }
        },
      },
    ],
  })
}
`
  await writeFile(join(dir, 'src', 'index.ts'), code)
  const answer = await client.callTool({ name: 'widget_install', arguments: { dir } })
  if (answer.isError) throw new Error(`widget_install failed: ${JSON.stringify(answer)}`)
}

async function readPersistedTables(dbPath) {
  const backend = new SqliteStorageBackend({ path: dbPath, journalMode: 'wal' })
  try {
    const unit = await backend.kv.open({ name: 'widgets', version: 1, tables: ['state', 'program', 'requests', 'windows'], hasGlobal: false })
    try { return (await unit.loadAll()).tables } finally { await unit.close() }
  } finally {
    await backend.close()
  }
}

async function testFreshBenchAndSecondHost() {
  const home = join(WORK, 'fresh')
  const dbPath = join(home, 'storages', 'widgets.db')
  const jsonPath = join(home, 'storages', 'widgets.json')
  let startCount = 0
  let startRev = 0
  let sampleDefaultProgram = ''
  const host = await startHost(home, { logName: 'host1.log' })
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true })
    const mode = db.prepare('PRAGMA journal_mode').get()?.journal_mode
    db.close()
    check('fresh Electron host: storages/widgets.db exists in WAL mode and storages/widgets.json does not exist',
      existsSync(dbPath) && !existsSync(jsonPath) && String(mode).toLowerCase() === 'wal',
      `db=${String(existsSync(dbPath))}, json=${String(existsSync(jsonPath))}, mode=${String(mode)}`)
    const progRes = await host.get('/api/widgets/sample/program')
    sampleDefaultProgram = String(progRes.body?.text ?? '')
    const mcp = await connectMcp(host.base)
    try {
      await installBenchWidget(mcp, join(WORK, 'bench-big-src'))
      const seeded = await host.post('/api/widgets/bench-big/call', { action: 'seed', args: {} })
      if (seeded.status !== 200) throw new Error(`seed failed: ${JSON.stringify(seeded)}`)
    } finally {
      await mcp.close()
    }
    const before = await host.post('/api/widgets/sample/call', { action: 'get', args: {} })
    startCount = before.body.result.count
    startRev = before.body.rev
    const ran = await host.post('/api/widgets/bench-big/call', { action: 'benchWrites', args: { count: 1000 } })
    const stats = ran.body?.result
    const after = await host.post('/api/widgets/sample/call', { action: 'get', args: {} })
    check('fresh Electron host: 1000 small writes beside a 5 MB sibling complete with high-res median < 1 ms and 0 drops',
      ran.status === 200 && after.body.rev === startRev + 1000 && after.body.result.count === startCount + 1000
        && stats?.p50 > 0 && stats?.p50 < 1 && stats?.avgMs < 1,
      `p50=${stats?.p50?.toFixed(4)} ms, avg=${stats?.avgMs?.toFixed(4)} ms, p99=${stats?.p99?.toFixed(4)} ms, max=${stats?.max?.toFixed(4)} ms, total=${stats?.totalMs?.toFixed(2)} ms, rev=${String(after.body.rev)}`)
    const host2 = await startHost(home, { logName: 'host2.log', waitWidgets: false })
    try {
      const h2Call = await host2.post('/api/widgets/sample/call', { action: 'get', args: {} })
      const h2Log = host2.getLog()
      const h1Add = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 1 } })
      const h1After = await host.post('/api/widgets/sample/call', { action: 'get', args: {} })
      check('second Electron host on same home logs storage-sqlite (writer-held), returns 404 on widget route, and first host keeps writing',
        h2Log.includes('storage-sqlite (writer-held):') && h2Call.status === 404 && h1Add.status === 200 && h1After.body?.result?.count === startCount + 1001,
        `h2Status=${String(h2Call.status)}, hasWriterHeld=${String(h2Log.includes('storage-sqlite (writer-held):'))}, h1Count=${String(h1After.body?.result?.count)}`)
    } finally {
      await host2.close()
    }
  } finally {
    await host.close()
  }
  const persisted = await readPersistedTables(dbPath)
  const diskSample = persisted.state?.sample
  const diskBlobLen = persisted.state?.['bench-big']?.data?.blob?.length ?? 0
  check('fresh Electron host: reopening widgets.db after SIGKILL confirms persisted rev 1001+ and 5 MB sibling on disk',
    diskSample?.rev === startRev + 1001 && diskSample?.data?.count === startCount + 1001 && diskBlobLen === 5 * 1024 * 1024,
    JSON.stringify({ diskRev: diskSample?.rev, expectedRev: startRev + 1001, diskCount: diskSample?.data?.count, diskBlobLen }))
  return sampleDefaultProgram
}

async function verifyMigratedHost(host, requestId, editedProgram, label) {
  const replay = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 3 }, requestId })
  const state = await host.post('/api/widgets/sample/call', { action: 'get', args: {} })
  const prog = await host.get('/api/widgets/sample/program')
  const mcp = await connectMcp(host.base)
  let win
  try {
    const res = await mcp.callTool({ name: 'window_get', arguments: { slug: 'sample' } })
    win = res.structuredContent?.window ?? JSON.parse(res.content?.[0]?.text ?? '{}').window
  } finally {
    await mcp.close()
  }
  check(`${label}: migrated requestId replays without double increment, edited program & window choice survive`,
    replay.status === 200 && replay.body?.replayed === true && replay.body?.rev === 7 && replay.body?.result?.count === 42
      && state.body?.rev === 7 && state.body?.result?.count === 42
      && prog.status === 200 && prog.body?.rev === 2 && prog.body?.text === editedProgram
      && win?.minimised === true && win?.layer === 'normal',
    JSON.stringify({ replay: replay.body, state: state.body, prog: prog.body, window: win }))
}

async function testLegacyUpgradeOnBoot(sampleDefaultProgram) {
  const home = join(WORK, 'legacy')
  const dir = join(home, 'storages')
  await mkdir(dir, { recursive: true })
  const jsonPath = join(dir, 'widgets.json')
  const backupPath = `${jsonPath}.migrated`
  const dbPath = join(dir, 'widgets.db')
  const requestId = 'legacy-req-1'
  const editedProgram = 'root = Stack([CardHeader("Sample", "migrated-program-ok"), TextContent(s.count)])\ns = Query("get", {}, {count: 0})\n'
  const payload = `${JSON.stringify({
    unit: { name: 'widgets', version: 1 },
    global: null,
    tables: {
      state: { sample: { rev: 7, data: { count: 42 } } },
      program: { sample: { rev: 2, text: editedProgram, updatedAt: 100, seed: sha256Text(sampleDefaultProgram) } },
      requests: { [hashOf(['page', requestId])]: { hash: hashOf(['sample', 'add', { by: 3 }]), at: Date.now(), outcome: { ok: true, result: { count: 42 }, rev: 7 } } },
      windows: { sample: { shown: false, updatedAt: 100, layer: 'normal', chosen: ['layer'] } },
    },
  }, null, 2)}\n`
  await writeFile(jsonPath, payload)
  const host1 = await startHost(home, { logName: 'legacy1.log' })
  try {
    check('legacy boot: widgets.json migrates before SQLite opens and publishes widgets.json.migrated',
      existsSync(dbPath) && !existsSync(jsonPath) && existsSync(backupPath) && (await readFile(backupPath, 'utf8')) === payload,
      `db=${String(existsSync(dbPath))}, json=${String(existsSync(jsonPath))}, backup=${String(existsSync(backupPath))}`)
    await verifyMigratedHost(host1, requestId, editedProgram, 'legacy boot')
  } finally {
    await host1.close()
  }
  const host2 = await startHost(home, { logName: 'legacy2.log' })
  try {
    await verifyMigratedHost(host2, requestId, editedProgram, 'legacy restart')
  } finally {
    await host2.close()
  }
  await testNoNotesTable(home, dbPath)
}

/** `widget_describe` of sample, after an optional `widget_memory` add. */
async function sampleNotes(host, text) {
  const mcp = await connectMcp(host.base)
  try {
    if (text !== undefined) await mcp.callTool({ name: 'widget_memory', arguments: { slug: 'sample', op: 'add', text } })
    return (await mcp.callTool({ name: 'widget_describe', arguments: { slug: 'sample' } })).structuredContent?.notes
  } finally {
    await mcp.close()
  }
}

/** contract.notes: a database from before the notes has no table `notes`. */
async function testNoNotesTable(home, dbPath) {
  const db = new DatabaseSync(dbPath)
  db.exec('DROP TABLE u_widgets_notes')
  db.close()
  const host1 = await startHost(home, { logName: 'notes1.log' })
  let first
  let added
  let state
  try {
    first = await sampleNotes(host1)
    added = await sampleNotes(host1, 'a note of the bench')
    state = await host1.post('/api/widgets/sample/call', { action: 'get', args: {} })
  } finally {
    await host1.close()
  }
  const host2 = await startHost(home, { logName: 'notes2.log' })
  try {
    const kept = await sampleNotes(host2)
    check('a widgets.db with no table notes opens with its rows, and a note stays through a host start',
      Array.isArray(first) && first.length === 0 && state.body?.result?.count === 42 && added?.length === 1 && added[0].text === 'a note of the bench' && JSON.stringify(kept) === JSON.stringify(added),
      JSON.stringify({ first, added, kept, state: state.body }))
  } finally {
    await host2.close()
  }
}

let exitCode = 1
try {
  const sampleDefaultProgram = await testFreshBenchAndSecondHost()
  await testLegacyUpgradeOnBoot(sampleDefaultProgram)
  const failed = results.filter((r) => !r.ok).length
  if (failed === 0 && results.length > 0) {
    console.log('widgets-storage-bench: pass')
    exitCode = 0
  } else {
    console.log(`widgets-storage-bench: fail (${String(failed)} of ${String(results.length)} failed)`)
  }
} catch (error) {
  console.log(`widgets-storage-bench: fail: ${error instanceof Error ? error.stack : String(error)}`)
} finally {
  for (const child of children) child.kill('SIGKILL')
  try {
    await rm(WORK, { recursive: true, force: true })
  } catch (cleanupError) {
    console.warn(`widgets-storage-bench: could not remove ${WORK}: ${String(cleanupError)}`)
  }
}
process.exit(exitCode)
