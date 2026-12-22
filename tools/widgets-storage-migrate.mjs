#!/usr/bin/env node
/**
 * Check of the pre-startup widgets migrator (`perf_storage.migrate`). It does not start a host.
 * Run `corepack pnpm run build:artifacts` first. Checks:
 * 1. all four tables (valid widgetsDomain rows), marker, and no-overwrite backup publish;
 * 2. idempotent second run and lock release;
 * 3. corrupt JSON and invalid domain rows fail without creating/stamping widgets.db or renaming;
 * 4. 3-table legacy v1 fixture (no `windows` table) migrates cleanly;
 *    A database with no table `notes` opens with the tables of widgetsDomain, keeps its rows, and stores a note (`contract.notes`);
 * 5. backup collision preserves both `widgets.json.migrated` and `widgets.json` original bytes;
 * 6. interruption before COMMIT rolls back and retries; after COMMIT keeps later SQLite writes;
 * 7. live holder refusal, same-process re-entry refusal, and 6-way simultaneous recovery after SIGKILL.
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
import { runStorageEdgeChecks } from './fixtures/storage-edge-checks.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SCRIPT = fileURLToPath(import.meta.url)
const WORK = join(tmpdir(), 'berberine-perf-storage-migrate')
const TABLES = ['state', 'program', 'requests', 'windows']

const mod = await import(pathToFileURL(join(ROOT, 'berberine/widgets/lib/types/storage-migrate.js')).href)
const bundled = await import(pathToFileURL(join(ROOT, 'berberine/widgets/lib/index.js')).href)
const { SqliteStorageBackend } = await import(pathToFileURL(join(ROOT, 'packages/storage/storage-sqlite/lib/index.js')).href)
const { MigrateInterrupted, WidgetsStorageError, acquireWidgetsWriter, migrateWidgetsStorage } = mod

if (process.argv[2] === '--hold' || process.argv[2] === '--race') {
  const mode = process.argv[2]
  const home = process.argv[3]
  if (typeof home !== 'string' || home.length === 0) process.exit(2)
  try {
    const writer = await acquireWidgetsWriter(home)
    process.stdout.write(`held:${process.pid}\n`)
    await waitHold(mode === '--race' ? 1_200 : 60_000)
    await writer.release()
    process.exit(0)
  } catch (error) {
    if (mode === '--race' && error instanceof WidgetsStorageError && error.code === 'writer-held') {
      process.stdout.write(`refused:${process.pid}\n`)
      process.exit(0)
    }
    console.error(error)
    process.exit(1)
  }
}

function waitHold(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    process.stdin.once('end', () => { clearTimeout(timer); resolve(undefined) })
    process.stdin.resume()
  })
}

const failedLines = []
function record(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail !== '' ? `: ${detail}` : ''}`)
  if (!ok) failedLines.push(name)
}

const deadline = setTimeout(() => {
  console.log('widgets-storage-migrate: fail: time limit')
  process.exit(1)
}, 45_000)

const legacy = (tables) => `${JSON.stringify({ unit: { name: 'widgets', version: 1 }, global: null, tables }, null, 2)}\n`

const sample = () => ({
  state: { alpha: { rev: 1, data: { n: 1 }, requests: { 'alpha:one': { hash: 'abc', at: 5, rev: 1 } } } },
  program: { alpha: { rev: 1, text: 'root = Card([])', updatedAt: 5, seed: 'seed-1' } },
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
  return {
    dbPath: join(home, 'storages', 'widgets.db'),
    jsonPath: join(home, 'storages', 'widgets.json'),
    backupPath: join(home, 'storages', 'widgets.json.migrated'),
    ownerPath: join(home, 'storages', 'widgets.writer.owner'),
  }
}

async function readUnit(dbPath, tables = TABLES, then = async () => undefined) {
  const backend = new SqliteStorageBackend({ path: dbPath, journalMode: 'wal' })
  try {
    const unit = await backend.kv.open({ name: 'widgets', version: 1, tables, hasGlobal: false })
    try {
      const loaded = await unit.loadAll()
      await then(unit)
      return loaded
    } finally { await unit.close() }
  } finally {
    await backend.close()
  }
}

function markerOf(dbPath) {
  if (!existsSync(dbPath)) return undefined
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const t = db.prepare(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'widgets_migration'`).get()
    if (t === undefined) return undefined
    return db.prepare(`SELECT source_sha256, source_mtime_ms FROM widgets_migration WHERE id = 1`).get()
  } finally {
    db.close()
  }
}

function countRows(dbPath, table) {
  if (!existsSync(dbPath)) return 0
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const p = `u_widgets_${table}`
    if (db.prepare(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?`).get(p) === undefined) return 0
    return Number(db.prepare(`SELECT COUNT(*) AS n FROM "${p}"`).get()?.n ?? 0)
  } finally {
    db.close()
  }
}

function validateLoadedAgainstDomain(loaded) {
  for (const table of TABLES) {
    const schema = bundled.widgetsDomain.tables[table].valueSchema
    for (const [key, value] of Object.entries(loaded.tables[table] ?? {})) {
      if (!schema.safeParse(value).success) return `${table}:${key}`
    }
  }
  return undefined
}

async function throws(line, fn, accept) {
  try {
    const result = await fn()
    record(line, false, `returned ${JSON.stringify(result)}`)
  } catch (error) {
    const ok = accept(error)
    record(line, ok, ok ? '' : error instanceof Error ? `${error.name} ${error.code ?? ''} ${error.message}` : String(error))
  }
}

function noDatabase(home, line) {
  const { dbPath } = dbPaths(home)
  for (const suffix of ['', '-wal', '-shm']) record(`${line}: no widgets.db${suffix}`, !existsSync(dbPath + suffix))
}

async function assertLockReleased(home, line) {
  const { ownerPath } = dbPaths(home)
  let ok = !existsSync(ownerPath)
  try {
    const w = await acquireWidgetsWriter(home)
    await w.release()
  } catch {
    ok = false
  }
  record(`${line}: writer lock is released and re-acquirable`, ok)
}

async function testHappyAndIdempotent(full) {
  const home = await homeOf('import')
  const written = await writeLegacy(home, full)
  const hash = createHash('sha256').update(written.bytes).digest('hex')
  const mtimeMs = Math.round((await stat(written.path)).mtimeMs)
  const first = await migrateWidgetsStorage(home)
  const paths = dbPaths(home)
  record('import: status is migrated', first.status === 'migrated', first.status)
  record('import: widgets.json published to widgets.json.migrated', !existsSync(paths.jsonPath) && existsSync(paths.backupPath))
  record('import: backup holds original bytes', same(await readFile(paths.backupPath, 'utf8'), written.text))
  const loaded = await readUnit(paths.dbPath)
  record('import: SqliteStorageBackend reads all four tables', same(loaded.tables, full), JSON.stringify(stable(loaded.tables)))
  const badRow = validateLoadedAgainstDomain(loaded)
  record('import: all loaded rows satisfy widgetsDomain schemas', badRow === undefined, badRow ?? '')
  const marker = markerOf(paths.dbPath)
  record('import: marker records source hash and mtime', marker?.source_sha256 === hash && marker?.source_mtime_ms === mtimeMs, JSON.stringify(marker))
  const second = await migrateWidgetsStorage(home)
  record('idempotent: second run skips and writes nothing', second.status === 'skipped-no-json' && same((await readUnit(paths.dbPath)).tables, full))
  await assertLockReleased(home, 'import')
}

async function testValidationAndLegacyThreeTable(full) {
  const bad = await homeOf('corrupt-json')
  const badFile = await writeLegacy(bad, full)
  await writeFile(badFile.path, '{')
  await throws('corrupt JSON fails', () => migrateWidgetsStorage(bad), (e) => e instanceof WidgetsStorageError && e.code === 'invalid-json')
  noDatabase(bad, 'corrupt JSON')
  record('corrupt JSON: file untouched', (await readFile(badFile.path, 'utf8')) === '{' && !existsSync(dbPaths(bad).backupPath))
  await assertLockReleased(bad, 'corrupt JSON')

  const invalidRow = await homeOf('invalid-row')
  const invalidTables = { ...full, state: { alpha: { n: 1 } } }
  const invalidFile = await writeLegacy(invalidRow, invalidTables)
  await throws('invalid state row fails widgetsDomain validation before touching SQLite', () => migrateWidgetsStorage(invalidRow), (e) =>
    e instanceof WidgetsStorageError && e.code === 'invalid-json' && e.message.includes('state') && e.message.includes('alpha'))
  noDatabase(invalidRow, 'invalid state row')
  record('invalid state row: widgets.json untouched', (await readFile(invalidFile.path, 'utf8')) === invalidFile.text && !existsSync(dbPaths(invalidRow).backupPath))

  const three = await homeOf('legacy-three-table')
  const { windows: _omitted, ...threeTables } = full
  const threeFile = await writeLegacy(three, threeTables)
  const threeRes = await migrateWidgetsStorage(three)
  const threeLoaded = await readUnit(dbPaths(three).dbPath)
  record('3-table legacy v1 profile (no windows): migrates cleanly',
    threeRes.status === 'migrated' && same(threeLoaded.tables, { ...threeTables, windows: {} }) && !existsSync(dbPaths(three).jsonPath) && existsSync(dbPaths(three).backupPath),
    JSON.stringify({ status: threeRes.status, tables: threeLoaded.tables }))
  const hasNotes = () => {
    const db = new DatabaseSync(dbPaths(three).dbPath, { readOnly: true })
    try { return db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'u_widgets_notes'`).get() !== undefined } finally { db.close() }
  }
  const before = hasNotes()
  const domainTables = Object.keys(bundled.widgetsDomain.tables)
  const opened = await readUnit(dbPaths(three).dbPath, domainTables, async (unit) => { await unit.putRecord('notes', 'alpha', { notes: [{ id: 'n1', text: 'a note', by: 'agent', at: 1 }] }) })
  const withNote = await readUnit(dbPaths(three).dbPath, domainTables)
  record('a database with no table notes opens, keeps each row, and stores a note',
    !before && hasNotes() && same(opened.tables, { ...threeTables, windows: {}, notes: {} }) && withNote.tables.notes?.alpha?.notes?.[0]?.text === 'a note'
      && bundled.widgetsDomain.tables.notes.valueSchema.safeParse(withNote.tables.notes.alpha).success && same({ ...withNote.tables, notes: {} }, opened.tables),
    JSON.stringify({ before, opened: opened.tables, notes: withNote.tables.notes }))
  record('3-table legacy v1 profile: backup preserves original bytes', (await readFile(dbPaths(three).backupPath, 'utf8')) === threeFile.text)
}

async function testBackupCollision(full) {
  const col = await homeOf('backup-collision')
  const src = await writeLegacy(col, full)
  const paths = dbPaths(col)
  const existingBackup = '{"sentinel":"prior-backup"}\n'
  await writeFile(paths.backupPath, existingBackup)
  await throws('backup collision refuses overwrite with backup-exists', () => migrateWidgetsStorage(col), (e) =>
    e instanceof WidgetsStorageError && e.code === 'backup-exists')
  record('backup collision: existing widgets.json.migrated bytes survive untouched',
    (await readFile(paths.backupPath, 'utf8')) === existingBackup)
  record('backup collision: source widgets.json bytes survive untouched',
    existsSync(paths.jsonPath) && (await readFile(paths.jsonPath, 'utf8')) === src.text)
  record('backup collision: committed rows are intact in widgets.db',
    same((await readUnit(paths.dbPath)).tables, full))
  await assertLockReleased(col, 'backup collision')
}

async function testInterruptions(full) {
  const rolled = await homeOf('before-commit')
  await writeLegacy(rolled, full)
  const rp = dbPaths(rolled)
  await throws('interruption before COMMIT throws', () => migrateWidgetsStorage(rolled, { interrupt: 'before-commit' }), (e) =>
    e instanceof MigrateInterrupted && e.at === 'before-commit')
  record('before COMMIT: JSON stays, marker & rows absent', existsSync(rp.jsonPath) && !existsSync(rp.backupPath) && markerOf(rp.dbPath) === undefined && countRows(rp.dbPath, 'windows') === 0)
  const retried = await migrateWidgetsStorage(rolled)
  record('before COMMIT: retry imports and publishes backup', retried.status === 'migrated' && same((await readUnit(rp.dbPath)).tables, full) && !existsSync(rp.jsonPath) && existsSync(rp.backupPath))

  const torn = await homeOf('after-commit')
  await writeLegacy(torn, full)
  const tp = dbPaths(torn)
  await throws('interruption after COMMIT throws', () => migrateWidgetsStorage(torn, { interrupt: 'after-commit' }), (e) =>
    e instanceof MigrateInterrupted && e.at === 'after-commit')
  record('after COMMIT: rows committed, JSON still in place', existsSync(tp.jsonPath) && !existsSync(tp.backupPath) && same((await readUnit(tp.dbPath)).tables, full))
  const live = new DatabaseSync(tp.dbPath)
  live.prepare(`UPDATE "u_widgets_state" SET value = ? WHERE key = 'alpha'`).run(JSON.stringify({ rev: 2, data: { n: 99 } }))
  live.prepare(`INSERT INTO "u_widgets_state" (key, value) VALUES ('beta', ?)`).run(JSON.stringify({ rev: 1, data: { n: 2 } }))
  live.close()
  await writeFile(tp.jsonPath, legacy({ ...full, state: { ...full.state, gamma: { rev: 1, data: { n: 3 } } } }))
  const recovered = await migrateWidgetsStorage(torn)
  const kept = await readUnit(tp.dbPath)
  record('after COMMIT: restart skips via marker and keeps later SQLite writes',
    recovered.status === 'skipped-marked' && same(kept.tables.state, { alpha: { rev: 2, data: { n: 99 } }, beta: { rev: 1, data: { n: 2 } } }) && kept.tables.state.gamma === undefined)
}

function spawnHolder(home) {
  const child = spawn(process.execPath, [SCRIPT, '--hold', home], { stdio: ['pipe', 'pipe', 'pipe'] })
  let err = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (c) => { err += c })
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`holder did not start: ${err}`)), 10_000)
    const onExit = (code) => { clearTimeout(t); reject(new Error(`holder exited ${code}: ${err}`)) }
    child.once('exit', onExit)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (c) => {
      if (!String(c).includes('held:')) return
      clearTimeout(t); child.off('exit', onExit); resolve(undefined)
    })
  })
  return { child, ready }
}

async function runContenderRace(home, count) {
  const kids = Array.from({ length: count }, () => spawn(process.execPath, [SCRIPT, '--race', home], { stdio: ['pipe', 'pipe', 'pipe'] }))
  return Promise.all(kids.map((kid) => new Promise((resolve) => {
    let out = ''
    let err = ''
    kid.stdout.setEncoding('utf8'); kid.stderr.setEncoding('utf8')
    kid.stdout.on('data', (c) => { out += c })
    kid.stderr.on('data', (c) => { err += c })
    kid.once('exit', (code) => resolve({ code, out: out.trim(), err: err.trim() }))
  })))
}

async function testWriterLockAndRecovery(full) {
  const sameProc = await homeOf('same-proc')
  const held = await acquireWidgetsWriter(sameProc)
  await throws('same-process second acquire throws writer-held', () => acquireWidgetsWriter(sameProc), (e) =>
    e instanceof WidgetsStorageError && e.code === 'writer-held' && e.message.includes('this process'))
  await held.release()
  await assertLockReleased(sameProc, 'same-process')

  const shared = await homeOf('writer')
  await writeLegacy(shared, full)
  const { child, ready } = spawnHolder(shared)
  try {
    await ready
    record('second writer: live holder started', true)
    await throws('second writer: live holder is refused', () => migrateWidgetsStorage(shared), (e) =>
      e instanceof WidgetsStorageError && e.code === 'writer-held' && e.message.includes(`pid ${child.pid}`))
    noDatabase(shared, 'second writer')
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  }
  await new Promise((resolve) => child.exitCode !== null || child.signalCode !== null ? resolve(undefined) : child.once('exit', resolve))
  const outcomes = await runContenderRace(shared, 6)
  const winners = outcomes.filter((o) => o.code === 0 && o.out.startsWith('held:'))
  const refused = outcomes.filter((o) => o.code === 0 && o.out.startsWith('refused:'))
  record('simultaneous recovery: exactly 1 of 6 contenders wins after SIGKILL while winner stays alive',
    winners.length === 1 && refused.length === 5, JSON.stringify(outcomes))
  const reclaimed = await migrateWidgetsStorage(shared)
  record('simultaneous recovery: migration commits cleanly after winner exits',
    reclaimed.status === 'migrated' && same((await readUnit(dbPaths(shared).dbPath)).tables, full))
  await assertLockReleased(shared, 'simultaneous recovery')
}

async function main() {
  record('exports exist on built module and widget bundle',
    typeof migrateWidgetsStorage === 'function' && typeof acquireWidgetsWriter === 'function'
    && typeof bundled.migrateWidgetsStorage === 'function' && typeof bundled.acquireWidgetsWriter === 'function'
    && MigrateInterrupted instanceof Function && WidgetsStorageError instanceof Function)
  const full = sample()
  await testHappyAndIdempotent(full)
  await testValidationAndLegacyThreeTable(full)
  await testBackupCollision(full)
  await testInterruptions(full)
  await testWriterLockAndRecovery(full)
  await runStorageEdgeChecks({ homeOf, record, throws, assertLockReleased, readUnit, dbPaths, writeLegacy, sample })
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
