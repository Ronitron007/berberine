#!/usr/bin/env node
/**
 * Check of the pre-startup widgets migrator (`perf_storage.migrate`). It does not start a host.
 * Run `corepack pnpm run build:artifacts` first. The script loads the built migrator and
 * `SqliteStorageBackend`, and checks six cases in a temporary data home:
 * 1. all four tables, the migration marker, and the rename to `widgets.json.migrated` are readable back;
 * 2. a second run changes nothing;
 * 3. a corrupt `widgets.json` fails without creating or stamping `widgets.db` and without renaming;
 * 4. an interruption before `COMMIT` rolls back, and the next run imports;
 * 5. an interruption after `COMMIT` and before the rename keeps later SQLite writes and does not import again;
 * 6. a second live process is refused, and a dead holder is replaced.
 * Prints `widgets-storage-migrate: pass` and exits 0 only when every check passes.
 */
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SCRIPT = fileURLToPath(import.meta.url)
const WORK = join(tmpdir(), 'berberine-perf-storage-migrate')
const TABLES = ['state', 'program', 'requests', 'windows']

const mod = await import(pathToFileURL(join(ROOT, 'berberine/widgets/lib/types/storage-migrate.js')).href)
const bundled = await import(pathToFileURL(join(ROOT, 'berberine/widgets/lib/index.js')).href)
const { SqliteStorageBackend } = await import(pathToFileURL(join(ROOT, 'packages/storage/storage-sqlite/lib/index.js')).href)
const { MigrateInterrupted, WidgetsStorageError, acquireWidgetsWriter, migrateWidgetsStorage } = mod

if (process.argv[2] === '--hold') {
  const home = process.argv[3]
  if (typeof home !== 'string' || home.length === 0) {
    console.error('widgets-storage-migrate: --hold needs a data home')
    process.exit(2)
  }
  const writer = await acquireWidgetsWriter(home)
  process.stdout.write('held\n')
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 60_000)
    process.stdin.once('end', () => {
      clearTimeout(timer)
      resolve(undefined)
    })
    process.stdin.resume()
  })
  await writer.release()
  process.exit(0)
}

const failedLines = []
function record(name, ok, detail = '') {
  const mark = ok ? 'PASS' : 'FAIL'
  const extra = !ok && detail !== '' ? `: ${detail}` : ''
  console.log(`${mark} ${name}${extra}`)
  if (!ok) failedLines.push(name)
}
function armDeadline(limitMs) {
  return setTimeout(() => {
    console.log('widgets-storage-migrate: fail: time limit')
    process.exit(1)
  }, limitMs)
}
const deadline = armDeadline(30_000)

const legacy = (tables) => `${JSON.stringify({
  unit: { name: 'widgets', version: 1 },
  global: null,
  tables,
}, null, 2)}\n`

const sample = () => ({
  state: { alpha: { n: 1 } },
  program: { alpha: { rev: 1, text: 'root = Card([])' } },
  requests: { 'alpha:one': { hash: 'abc', at: 5, outcome: { ok: true, result: null, rev: 1 } } },
  windows: { alpha: { shown: true, updatedAt: 5, x: 12, y: 40 } },
})

const stable = (value) => {
  if (Array.isArray(value)) return value.map(stable)
  if (value !== null && typeof value === 'object') {
    const out = {}
    for (const key of Object.keys(value).sort()) out[key] = stable(value[key])
    return out
  }
  return value
}

const same = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b))

async function homeOf(name) {
  await mkdir(WORK, { recursive: true })
  return mkdtemp(join(WORK, `${name}-`))
}

async function writeLegacy(home, tables) {
  const dir = join(home, 'storages')
  await mkdir(dir, { recursive: true })
  const path = join(dir, 'widgets.json')
  const text = legacy(tables)
  await writeFile(path, text)
  return { path, text, bytes: Buffer.from(text) }
}

function dbPaths(home) {
  const dbPath = join(home, 'storages', 'widgets.db')
  return {
    dbPath,
    jsonPath: join(home, 'storages', 'widgets.json'),
    backupPath: join(home, 'storages', 'widgets.json.migrated'),
    lockPath: join(home, 'storages', 'widgets.writer'),
  }
}

async function readUnit(dbPath) {
  const backend = new SqliteStorageBackend({ path: dbPath, journalMode: 'wal' })
  try {
    const unit = await backend.kv.open({
      name: 'widgets',
      version: 1,
      tables: TABLES,
      hasGlobal: false,
    })
    try {
      return await unit.loadAll()
    } finally {
      await unit.close()
    }
  } finally {
    await backend.close()
  }
}

function markerOf(dbPath) {
  if (!existsSync(dbPath)) return undefined
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const table = db.prepare(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'widgets_migration'`).get()
    if (table === undefined) return undefined
    return db.prepare(`SELECT source_sha256, source_mtime_ms FROM widgets_migration WHERE id = 1`).get()
  } finally {
    db.close()
  }
}

function countRows(dbPath, table) {
  if (!existsSync(dbPath)) return 0
  const physical = `u_widgets_${table}`
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const present = db.prepare(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?`).get(physical)
    if (present === undefined) return 0
    const row = db.prepare(`SELECT COUNT(*) AS n FROM "${physical}"`).get()
    return typeof row?.n === 'number' ? row.n : Number(row?.n ?? 0)
  } finally {
    db.close()
  }
}

async function throws(line, fn, accept) {
  try {
    const result = await fn()
    record(line, false, `returned ${JSON.stringify(result)}`)
    return undefined
  } catch (error) {
    const ok = accept(error)
    const detail = error instanceof Error ? `${error.name} ${error.code ?? ''} ${error.message}` : String(error)
    record(line, ok, ok ? '' : detail)
    return error
  }
}

function noDatabase(home, line) {
  const { dbPath } = dbPaths(home)
  for (const suffix of ['', '-wal', '-shm']) {
    record(`${line}: no widgets.db${suffix}`, !existsSync(dbPath + suffix))
  }
}

async function main() {
  record('the built module exports the migrator and the writer lock',
    typeof migrateWidgetsStorage === 'function'
    && typeof acquireWidgetsWriter === 'function'
    && MigrateInterrupted instanceof Function
    && WidgetsStorageError instanceof Function)
  record('the widget bundle exports the migrator and the writer lock',
    typeof bundled.migrateWidgetsStorage === 'function'
    && typeof bundled.acquireWidgetsWriter === 'function'
    && bundled.MigrateInterrupted instanceof Function
    && bundled.WidgetsStorageError instanceof Function)

  const full = sample()
  const home = await homeOf('import')
  const written = await writeLegacy(home, full)
  const hash = createHash('sha256').update(written.bytes).digest('hex')
  const mtimeMs = Math.round((await stat(written.path)).mtimeMs)
  const first = await migrateWidgetsStorage(home)
  const paths = dbPaths(home)
  record('import: status is migrated', first.status === 'migrated', first.status)
  record('import: widgets.json was renamed to widgets.json.migrated',
    !existsSync(paths.jsonPath) && existsSync(paths.backupPath))
  record('import: the backup is the original bytes',
    same(await readFile(paths.backupPath, 'utf8'), written.text))
  const loaded = await readUnit(paths.dbPath)
  record('import: SqliteStorageBackend reads all four tables',
    same(loaded.tables, full), JSON.stringify(stable(loaded.tables)))
  const marker = markerOf(paths.dbPath)
  record('import: the marker records the source hash and mtime',
    marker?.source_sha256 === hash && marker?.source_mtime_ms === mtimeMs,
    JSON.stringify(marker))
  const beforeSecond = await readUnit(paths.dbPath)
  const second = await migrateWidgetsStorage(home)
  const afterSecond = await readUnit(paths.dbPath)
  record('idempotent: the second run finds no widgets.json and writes nothing',
    second.status === 'skipped-no-json' && same(beforeSecond.tables, afterSecond.tables) && same(markerOf(paths.dbPath), marker),
    second.status)
  record('import: the writer lock is released', !existsSync(paths.lockPath))

  const bad = await homeOf('corrupt-json')
  const badFile = await writeLegacy(bad, full)
  await writeFile(badFile.path, '{')
  const badPaths = dbPaths(bad)
  await throws('corrupt JSON fails', () => migrateWidgetsStorage(bad), (error) =>
    error instanceof WidgetsStorageError && error.code === 'invalid-json' && error.message.includes('not valid JSON'))
  noDatabase(bad, 'corrupt JSON')
  record('corrupt JSON: widgets.json is unchanged and was not renamed',
    (await readFile(badFile.path, 'utf8')) === '{' && !existsSync(badPaths.backupPath))
  record('corrupt JSON: the writer lock is released', !existsSync(badPaths.lockPath))

  const missing = await homeOf('missing-table')
  const missingFile = await writeLegacy(missing, full)
  const missingText = legacy({ state: {}, program: {}, requests: {} })
  await writeFile(missingFile.path, missingText)
  await throws('a widgets.json without the windows table fails', () => migrateWidgetsStorage(missing), (error) =>
    error instanceof WidgetsStorageError && error.code === 'invalid-json' && error.message.includes('windows'))
  noDatabase(missing, 'missing windows')
  record('missing windows: widgets.json is unchanged', (await readFile(missingFile.path, 'utf8')) === missingText)

  const rolled = await homeOf('before-commit')
  await writeLegacy(rolled, full)
  const rolledPaths = dbPaths(rolled)
  await throws('interruption before COMMIT throws', () => migrateWidgetsStorage(rolled, { interrupt: 'before-commit' }), (error) =>
    error instanceof MigrateInterrupted && error.at === 'before-commit')
  record('before COMMIT: widgets.json is still in place',
    existsSync(rolledPaths.jsonPath) && !existsSync(rolledPaths.backupPath))
  record('before COMMIT: the marker and the imported rows are absent',
    markerOf(rolledPaths.dbPath) === undefined && countRows(rolledPaths.dbPath, 'windows') === 0)
  const empty = await readUnit(rolledPaths.dbPath)
  record('before COMMIT: SqliteStorageBackend reads no imported rows',
    TABLES.every((table) => Object.keys(empty.tables[table] ?? {}).length === 0),
    JSON.stringify(stable(empty.tables)))
  const retried = await migrateWidgetsStorage(rolled)
  record('before COMMIT: the retry imports and renames',
    retried.status === 'migrated' && !existsSync(rolledPaths.jsonPath) && existsSync(rolledPaths.backupPath))
  const retriedRows = await readUnit(rolledPaths.dbPath)
  record('before COMMIT: the retry is readable through SqliteStorageBackend', same(retriedRows.tables, full))

  const torn = await homeOf('after-commit')
  const tornFile = await writeLegacy(torn, full)
  const tornPaths = dbPaths(torn)
  await throws('interruption after COMMIT throws', () => migrateWidgetsStorage(torn, { interrupt: 'after-commit' }), (error) =>
    error instanceof MigrateInterrupted && error.at === 'after-commit')
  record('after COMMIT: widgets.json is still in place and the marker is present',
    existsSync(tornPaths.jsonPath) && !existsSync(tornPaths.backupPath) && markerOf(tornPaths.dbPath)?.source_sha256 === createHash('sha256').update(tornFile.bytes).digest('hex'))
  const committed = await readUnit(tornPaths.dbPath)
  record('after COMMIT: the four tables are already committed', same(committed.tables, full))
  const live = new DatabaseSync(tornPaths.dbPath)
  live.prepare(`UPDATE "u_widgets_state" SET value = ? WHERE key = 'alpha'`).run(JSON.stringify({ n: 99 }))
  live.prepare(`INSERT INTO "u_widgets_state" (key, value) VALUES ('beta', ?)`).run(JSON.stringify({ n: 2 }))
  live.close()
  const edited = {
    ...full,
    state: { alpha: { n: 1 }, gamma: { n: 3 } },
  }
  await writeFile(tornPaths.jsonPath, legacy(edited))
  const recovered = await migrateWidgetsStorage(torn)
  const kept = await readUnit(tornPaths.dbPath)
  record('after COMMIT: the restart sees the marker and does not import again', recovered.status === 'skipped-marked', recovered.status)
  record('after COMMIT: a later SQLite write stays, and a key added only to the leftover JSON does not appear',
    same(kept.tables.state, { alpha: { n: 99 }, beta: { n: 2 } })
    && same(kept.tables.windows, full.windows)
    && kept.tables.state.gamma === undefined,
    JSON.stringify(stable(kept.tables.state)))
  record('after COMMIT: the leftover widgets.json is untouched',
    existsSync(tornPaths.jsonPath) && !existsSync(tornPaths.backupPath) && (await readFile(tornPaths.jsonPath, 'utf8')).includes('gamma'))

  const shared = await homeOf('writer')
  await writeLegacy(shared, full)
  const sharedPaths = dbPaths(shared)
  const child = spawn(process.execPath, [SCRIPT, '--hold', shared], { stdio: ['pipe', 'pipe', 'pipe'] })
  let childErr = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => { childErr += chunk })
  try {
    const ready = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`holder did not start: ${childErr}`)), 10_000)
      const onExit = (code) => {
        clearTimeout(timer)
        reject(new Error(`holder exited ${code}: ${childErr}`))
      }
      child.once('exit', onExit)
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk) => {
        if (!String(chunk).includes('held')) return
        clearTimeout(timer)
        child.off('exit', onExit)
        resolve(undefined)
      })
    })
    record('second writer: the holder started', ready === undefined)
    await throws('second writer: a live holder is refused', () => migrateWidgetsStorage(shared), (error) =>
      error instanceof WidgetsStorageError
      && error.code === 'writer-held'
      && error.message.includes(`pid ${child.pid}`))
    noDatabase(shared, 'second writer')
    record('second writer: widgets.json is unchanged while the holder is alive', existsSync(sharedPaths.jsonPath))
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  }
  const exitCode = await new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) resolve(child.exitCode)
    else child.once('exit', resolve)
  })
  record('second writer: the holder is dead', exitCode === null || child.signalCode === 'SIGKILL', String(child.signalCode ?? exitCode))
  const reclaimed = await migrateWidgetsStorage(shared)
  const reclaimedRows = await readUnit(sharedPaths.dbPath)
  record('second writer: a dead holder is replaced and the import commits',
    reclaimed.status === 'migrated' && same(reclaimedRows.tables, full), reclaimed.status)
  record('second writer: the replacement releases the lock', !existsSync(sharedPaths.lockPath))
}

try {
  await main()
} catch (error) {
  console.error(error)
  failedLines.push('threw')
} finally {
  clearTimeout(deadline)
  if (failedLines.length > 0) {
    console.log(`widgets-storage-migrate: fail (${failedLines.length})`)
    process.exit(1)
  }
  await rm(WORK, { recursive: true, force: true })
  console.log('widgets-storage-migrate: pass')
}
