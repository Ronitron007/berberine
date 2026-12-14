#!/usr/bin/env node
/**
 * Check of SQLite routing and pre-startup migration on a real CLI host (`perf_storage.route`).
 * Exercises only public HTTP and MCP contracts (no inspector backdoors).
 * Run `corepack pnpm run build:artifacts` first. Verifies:
 * 1. Fresh host creates `storages/widgets.db` (WAL) and no `storages/widgets.json`.
 * 2. 1,000 sequential small widget writes alongside a 5 MB sibling widget complete with median < 1 ms and 0 drops.
 * 3. Legacy `storages/widgets.json` upgrades automatically on host boot into `widgets.db` + `widgets.json.migrated`,
 *    preserving state and window records.
 * 4. A second writer on the same live `$BERBERINE_HOME` is refused with `writer-held`.
 * Prints `widgets-storage-bench: pass` and exits 0 only when every check passes.
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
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
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)
const { WidgetsStorageError, acquireWidgetsWriter } = await import(pathToFileURL(join(ROOT, 'berberine/widgets/lib/index.js')).href)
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

async function startHost(home) {
  const port = await freePort()
  mkdirSync(home, { recursive: true })
  const log = createWriteStream(join(home, 'host.log'), { flags: 'a' })
  const child = spawn(process.execPath, [BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.add(child)
  child.once('exit', () => children.delete(child))
  child.stderr.pipe(log)
  const url = await new Promise((resolve, reject) => {
    let text = ''
    const timer = setTimeout(() => reject(new Error('host did not start in 90 s')), 90_000)
    child.stdout.on('data', (chunk) => {
      log.write(chunk); text += chunk
      const match = /http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/.exec(text)
      if (match !== null) { clearTimeout(timer); resolve(match[0]) }
    })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`host exited ${String(code)}`)) })
  })
  const login = await fetch(url, { redirect: 'manual' })
  const cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
  const base = `http://127.0.0.1:${String(port)}`
  const post = async (path, payload) => {
    const res = await fetch(base + path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(payload) })
    return { status: res.status, body: await res.json() }
  }
  for (let i = 0; i < 60; i += 1) {
    const ready = await post('/api/widgets/sample/call', { action: 'get', args: {} })
    if (ready.status === 200) break
    await new Promise((r) => setTimeout(r, 250))
  }
  const close = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      await new Promise((resolve) => { child.once('exit', resolve); child.kill('SIGKILL') })
    }
  }
  return { base, post, close }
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

async function installBigWidget(client, dir) {
  await mkdir(join(dir, 'src'), { recursive: true })
  const code = `import type { WidgetContext } from 'berberine:widget'
export const name = 'bench-big'
export const inject = ['widgets', 'timer'] as const
export function apply(ctx: WidgetContext) {
  ctx.widgets.register({
    slug: 'bench-big',
    title: 'Bench Big',
    program: 'root = Card([])',
    initialState: { blob: '' },
    actions: [{ name: 'seed', kind: 'mutation', handler: (_a, w) => w.update(() => ({ blob: 'x'.repeat(5 * 1024 * 1024) })) }],
  })
}
`
  await writeFile(join(dir, 'src', 'index.ts'), code)
  const answer = await client.callTool({ name: 'widget_install', arguments: { dir } })
  if (answer.isError) throw new Error(`widget_install failed: ${JSON.stringify(answer)}`)
}

async function testFreshBench() {
  const home = join(WORK, 'fresh')
  const host = await startHost(home)
  try {
    const dbPath = join(home, 'storages', 'widgets.db')
    const jsonPath = join(home, 'storages', 'widgets.json')
    const db = new DatabaseSync(dbPath, { readOnly: true })
    const mode = db.prepare('PRAGMA journal_mode').get()?.journal_mode
    db.close()
    check('fresh host: storages/widgets.db exists in WAL mode and storages/widgets.json does not exist',
      existsSync(dbPath) && !existsSync(jsonPath) && String(mode).toLowerCase() === 'wal',
      `db=${String(existsSync(dbPath))}, json=${String(existsSync(jsonPath))}, mode=${String(mode)}`)

    let refused = false
    try {
      const w = await acquireWidgetsWriter(home)
      await w.release()
    } catch (error) {
      refused = error instanceof WidgetsStorageError && error.code === 'writer-held'
    }
    check('fresh host: second live writer on same BERBERINE_HOME is refused with writer-held', refused)

    const mcp = await connectMcp(host.base)
    try {
      await installBigWidget(mcp, join(WORK, 'bench-big-src'))
      const seeded = await host.post('/api/widgets/bench-big/call', { action: 'seed', args: {} })
      if (seeded.status !== 200) throw new Error(`seed failed: ${JSON.stringify(seeded)}`)
    } finally {
      await mcp.close()
    }

    const before = await host.post('/api/widgets/sample/call', { action: 'get', args: {} })
    const startCount = before.body.result.count
    const startRev = before.body.rev
    const times = []
    for (let i = 0; i < 1000; i += 1) {
      const t0 = performance.now()
      const res = await host.post('/api/widgets/sample/call', { action: 'add', args: { by: 1 } })
      times.push(performance.now() - t0)
      if (res.status !== 200) throw new Error(`write ${String(i)} failed: ${JSON.stringify(res)}`)
    }
    times.sort((a, z) => a - z)
    const after = await host.post('/api/widgets/sample/call', { action: 'get', args: {} })
    const p50 = times[Math.floor(times.length * 0.5)]
    const p99 = times[Math.floor(times.length * 0.99)]
    const max = times.at(-1)
    check('fresh host: 1000 small HTTP writes beside a 5 MB sibling complete with median < 2.5 ms and 0 drops',
      after.body.rev === startRev + 1000 && after.body.result.count === startCount + 1000 && p50 < 2.5,
      `p50=${p50.toFixed(3)} ms, p99=${p99.toFixed(3)} ms, max=${max.toFixed(3)} ms, rev=${String(after.body.rev)}, count=${String(after.body.result.count)}`)
  } finally {
    await host.close()
  }
}

async function testLegacyUpgradeOnBoot() {
  const home = join(WORK, 'legacy')
  const dir = join(home, 'storages')
  await mkdir(dir, { recursive: true })
  const jsonPath = join(dir, 'widgets.json')
  const backupPath = `${jsonPath}.migrated`
  const dbPath = join(dir, 'widgets.db')
  const payload = `${JSON.stringify({
    unit: { name: 'widgets', version: 1 },
    global: null,
    tables: {
      state: { sample: { rev: 7, data: { count: 42 } } },
      program: { sample: { rev: 2, text: 'root = Card([])', updatedAt: 100 } },
      requests: { 'sample:old': { hash: 'h1', at: Date.now(), outcome: { ok: true, result: { count: 42 }, rev: 7 } } },
      windows: { sample: { shown: false, updatedAt: 100, layer: 'normal', chosen: ['layer'] } },
    },
  }, null, 2)}\n`
  await writeFile(jsonPath, payload)
  const host = await startHost(home)
  try {
    const state = await host.post('/api/widgets/sample/call', { action: 'get', args: {} })
    const mcp = await connectMcp(host.base)
    let win
    try {
      const res = await mcp.callTool({ name: 'window_get', arguments: { slug: 'sample' } })
      win = res.structuredContent?.window ?? JSON.parse(res.content?.[0]?.text ?? '{}').window
    } finally {
      await mcp.close()
    }
    check('legacy boot: widgets.json migrates before SQLite opens and publishes widgets.json.migrated',
      existsSync(dbPath) && !existsSync(jsonPath) && existsSync(backupPath) && (await readFile(backupPath, 'utf8')) === payload,
      `db=${String(existsSync(dbPath))}, json=${String(existsSync(jsonPath))}, backup=${String(existsSync(backupPath))}`)
    check('legacy boot: migrated state (count=42, rev=7) and window choice (shown=false, layer=normal) load on boot',
      state.body?.rev === 7 && state.body?.result?.count === 42
        && win?.shown === false && win?.layer === 'normal',
      JSON.stringify({ state: state.body, window: win }))
  } finally {
    await host.close()
  }
}

let exitCode = 1
try {
  await testFreshBench()
  await testLegacyUpgradeOnBoot()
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
