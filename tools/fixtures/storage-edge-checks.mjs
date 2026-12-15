/**
 * Regression checks for PR #387 storage edge cases (invoked by `tools/widgets-storage-migrate.mjs`):
 * 1. Paused first-use `open('wx')` same-process lock race (POSIX fcntl drop guard).
 * 2. Duplicate backend registration failure cleanup + same-process remount + external lock probe.
 * 3. Overlapping legacy `JsonStorageBackend` writes before and after staging rename (`legacy-conflict`).
 * 4. Malformed leftover `widgets.json` beside an already-marked DB (`skipped-marked`).
 * 5. A known divergence at `widgets.json` refuses each restart until it is moved aside.
 * 6. A cutover that stops after the staging rename: matching, divergent, and uncommitted stages.
 * 7. Corrupt `widgets.db` startup readiness failure, lock release, and recovery after repair.
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const local = (rel) => import(pathToFileURL(resolve(ROOT, rel)).href)
const requireWidget = createRequire(resolve(ROOT, 'berberine/widgets/package.json'))
const { Context } = await local(requireWidget.resolve('@deepseek-ai/cordis'))
const { default: Storage } = await local(requireWidget.resolve('@deepseek-ai/dsh-storage'))
const route = await local('berberine/widgets/lib/storage-sqlite.js')
const { WidgetsStorageError, acquireWidgetsWriter, migrateWidgetsStorage } = await local('berberine/widgets/lib/index.js')
const { JsonStorageBackend } = await local('packages/storage/storage-json/lib/index.js')

function probeExternalContender(home) {
  const widgetLib = pathToFileURL(resolve(ROOT, 'berberine/widgets/lib/index.js')).href
  const script = `
    import { acquireWidgetsWriter } from ${JSON.stringify(widgetLib)}
    try {
      const w = await acquireWidgetsWriter(process.argv[1])
      await w.release()
      console.log('acquired')
    } catch (error) {
      if (error?.code !== 'writer-held') throw error
      console.log('writer-held')
    }`
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script, home], {
    encoding: 'utf8',
    timeout: 10_000,
  })
  if (child.error) throw child.error
  if (child.status !== 0) throw new Error(`contender failed (${child.status}): ${child.stderr}`)
  return child.stdout.trim()
}

async function withFsHook(method, wrap, work) {
  const original = fs[method]
  try {
    fs[method] = wrap(original)
    syncBuiltinESMExports()
    return await work()
  } finally {
    fs[method] = original
    syncBuiltinESMExports()
  }
}

async function testPausedFirstOpenRace(ctx) {
  const home = await ctx.homeOf('paused-first-open')
  const lockPath = join(home, 'storages', 'widgets.writer')
  const entered = Promise.withResolvers()
  const resume = Promise.withResolvers()
  const attempt = () => acquireWidgetsWriter(home).catch((error) => {
    if (error instanceof WidgetsStorageError && error.code === 'writer-held') return null
    throw error
  })
  let first = null
  let second = null
  let during = ''
  await withFsHook('open', (original) => async (...args) => {
    const handle = await original(...args)
    if (args[0] === lockPath && args[1] === 'wx') {
      entered.resolve()
      await resume.promise
    }
    return handle
  }, async () => {
    const a = attempt()
    try {
      await Promise.race([entered.promise, a.then(() => { throw new Error('first-open hook was not reached') })])
      second = await attempt()
      resume.resolve()
      first = await a
      during = probeExternalContender(home)
    } finally {
      resume.resolve()
      first ??= await a
      await first?.release()
      await second?.release()
    }
  })
  const after = probeExternalContender(home)
  ctx.record(
    'edge/first-open-race: synchronous reservation blocks overlapping same-process open and preserves OS lock',
    first !== null && second === null && during === 'writer-held' && after === 'acquired',
    JSON.stringify({ first: Boolean(first), second: Boolean(second), during, after }),
  )
}

async function testDuplicateRegistrationCleanup(ctx) {
  const home = await ctx.homeOf('dup-register')
  const dbPath = join(home, 'storages', 'widgets.db')
  const cordis = new Context()
  const hub = cordis.plugin(Storage)
  await hub
  try {
    const mountOnce = async () => {
      const fiber = cordis.plugin(route, { path: dbPath })
      try { await fiber.await() } finally { await fiber.dispose() }
    }
    await mountOnce()
    const unregister = cordis.storage.backend.register('sqlite', {})
    let dupErr
    try {
      try { await mountOnce() } catch (error) { dupErr = error }
    } finally {
      unregister()
    }
    const probeAfterFailure = probeExternalContender(home)
    let remountErr
    try { await mountOnce() } catch (error) { remountErr = error }
    const probeAfterRemount = probeExternalContender(home)
    ctx.record(
      'edge/dup-register: duplicate-backend failure releases writer lock and allows immediate remount',
      dupErr?.code === 'duplicate-backend' && probeAfterFailure === 'acquired' && remountErr === undefined && probeAfterRemount === 'acquired',
      JSON.stringify({ dupCode: dupErr?.code, probeAfterFailure, remountErr: remountErr?.message, probeAfterRemount }),
    )
  } finally {
    await hub.dispose()
  }
}

async function testOverlappingLegacyBeforeRename(ctx) {
  const home = await ctx.homeOf('overlap-before-rename')
  const dir = join(home, 'storages')
  await fs.mkdir(dir, { recursive: true })
  const jsonPath = join(dir, 'widgets.json')
  const old = new JsonStorageBackend(dir)
  let err
  try {
    const unit = await old.kv.open({ name: 'widgets', version: 1, tables: ['state', 'program', 'requests', 'windows'], hasGlobal: false, layout: 'single' })
    const put = (n) => unit.putRecord('state', 'sample', { rev: n, data: { count: n } })
    await put(1)
    await withFsHook('rename', (original) => async (from, to) => {
      if (from === jsonPath) await put(2)
      return original(from, to)
    }, async () => {
      try { await migrateWidgetsStorage(home) } catch (error) { err = error }
    })
  } finally {
    await old.close()
  }
  const files = await fs.readdir(dir)
  const conflict = files.find((name) => name.startsWith('widgets.json.conflict-'))
  const conflictRev = conflict === undefined ? null : JSON.parse(await fs.readFile(join(dir, conflict), 'utf8')).tables.state.sample.rev
  let restartErr
  try { await migrateWidgetsStorage(home) } catch (error) { restartErr = error }
  ctx.record(
    'edge/overlap-before-rename: replacement rev 2 is preserved in conflict file and blocks restart until resolved',
    err instanceof WidgetsStorageError && err.code === 'legacy-conflict' && conflictRev === 2
      && restartErr instanceof WidgetsStorageError && restartErr.code === 'legacy-conflict',
    JSON.stringify({ errCode: err?.code, conflict, conflictRev, restartCode: restartErr?.code }),
  )
}

async function testOverlappingLegacyAfterRename(ctx) {
  const home = await ctx.homeOf('overlap-after-rename')
  const dir = join(home, 'storages')
  await fs.mkdir(dir, { recursive: true })
  const jsonPath = join(dir, 'widgets.json')
  const backupPath = `${jsonPath}.migrated`
  const old = new JsonStorageBackend(dir)
  let err
  try {
    const unit = await old.kv.open({ name: 'widgets', version: 1, tables: ['state', 'program', 'requests', 'windows'], hasGlobal: false, layout: 'single' })
    const put = (n) => unit.putRecord('state', 'sample', { rev: n, data: { count: n } })
    await put(1)
    await withFsHook('link', (original) => async (from, to) => {
      if (to === backupPath) await put(2)
      return original(from, to)
    }, async () => {
      try { await migrateWidgetsStorage(home) } catch (error) { err = error }
    })
  } finally {
    await old.close()
  }
  const sourceRev = await jsonRev(jsonPath)
  const backupRev = await jsonRev(backupPath)
  ctx.record(
    'edge/overlap-after-rename: new rev 2 written after staging rename stays intact at widgets.json and raises legacy-conflict',
    err instanceof WidgetsStorageError && err.code === 'legacy-conflict' && sourceRev === 2 && backupRev === 1,
    JSON.stringify({ errCode: err?.code, sourceRev, backupRev }),
  )
  const restarts = [await migrateOutcome(home), await migrateOutcome(home)]
  const kept = { json: await jsonRev(jsonPath), backup: await jsonRev(backupPath), db: await dbRev(ctx, home) }
  ctx.record(
    'edge/overlap-after-rename: each restart refuses with legacy-conflict and changes no revision until widgets.json is reconciled',
    restarts.every((outcome) => outcome === 'legacy-conflict') && kept.json === 2 && kept.backup === 1 && kept.db === 1,
    JSON.stringify({ restarts, kept }),
  )
  await fs.rename(jsonPath, join(home, 'reconciled.json'))
  const reconciled = await migrateOutcome(home)
  await fs.writeFile(jsonPath, '{')
  const malformed = await migrateOutcome(home)
  const settled = { backup: await jsonRev(backupPath), db: await dbRev(ctx, home), stages: await stagesIn(dir) }
  ctx.record(
    'edge/overlap-after-rename: after widgets.json is moved aside a restart settles the cutover, and a later malformed leftover passes',
    reconciled === 'skipped-no-json' && malformed === 'skipped-marked' && settled.backup === 1 && settled.db === 1 && settled.stages.length === 0,
    JSON.stringify({ reconciled, malformed, settled }),
  )
}

const stagesIn = async (dir) => (await fs.readdir(dir)).filter((name) => name.startsWith('widgets.json.migrating-'))

async function jsonRev(path) {
  return existsSync(path) ? JSON.parse(await fs.readFile(path, 'utf8')).tables.state.sample.rev : null
}

async function dbRev(ctx, home) {
  return (await ctx.readUnit(ctx.dbPaths(home).dbPath)).tables.state.sample?.rev ?? null
}

async function migrateOutcome(home) {
  try {
    return (await migrateWidgetsStorage(home)).status
  } catch (error) {
    if (error instanceof WidgetsStorageError) return error.code
    throw error
  }
}

/** Publish rev 1, then stop the first migration in `method` with a thrown error, as a killed host would. */
async function interruptedCutover(ctx, name, method, stop) {
  const home = await ctx.homeOf(name)
  const dir = join(home, 'storages')
  await fs.mkdir(dir, { recursive: true })
  const { jsonPath, backupPath, dbPath } = ctx.dbPaths(home)
  const old = new JsonStorageBackend(dir)
  let stopped
  try {
    const unit = await old.kv.open({ name: 'widgets', version: 1, tables: ['state', 'program', 'requests', 'windows'], hasGlobal: false, layout: 'single' })
    const put = (n) => unit.putRecord('state', 'sample', { rev: n, data: { count: n } })
    await put(1)
    await withFsHook(method, (original) => async (from, to) => {
      const hit = await stop({ from, to, jsonPath, backupPath, put, run: () => original(from, to) })
      if (hit) throw new Error('interrupted')
      return original(from, to)
    }, async () => {
      try { await migrateWidgetsStorage(home) } catch (error) { stopped = error.message }
    })
  } finally {
    await old.close()
  }
  return { home, dir, jsonPath, backupPath, dbPath, stopped, staged: (await stagesIn(dir)).length }
}

const stopAfterStaging = (publishRev2) => async ({ from, jsonPath, put, run }) => {
  if (from !== jsonPath) return false
  if (publishRev2) await put(2)
  await run()
  return true
}

async function testAbandonedMatchingStage(ctx) {
  const staged = await interruptedCutover(ctx, 'stage-matching', 'rename', stopAfterStaging(false))
  const linked = await interruptedCutover(ctx, 'stage-linked', 'link', async ({ to, backupPath, run }) => {
    if (to !== backupPath) return false
    await run()
    return true
  })
  for (const [label, cut] of [['after the staging rename', staged], ['after the backup link', linked]]) {
    const restart = await migrateOutcome(cut.home)
    const after = { backup: await jsonRev(cut.backupPath), db: await dbRev(ctx, cut.home), json: existsSync(cut.jsonPath), stages: await stagesIn(cut.dir) }
    ctx.record(
      `edge/abandoned-stage: a stop ${label} with matching bytes finishes the backup on restart`,
      cut.stopped === 'interrupted' && cut.staged === 1 && restart === 'skipped-no-json'
        && after.backup === 1 && after.db === 1 && !after.json && after.stages.length === 0,
      JSON.stringify({ stopped: cut.stopped, staged: cut.staged, restart, after }),
    )
  }
}

async function testAbandonedDivergentStage(ctx) {
  const cut = await interruptedCutover(ctx, 'stage-divergent', 'rename', stopAfterStaging(true))
  const db = new DatabaseSync(cut.dbPath)
  db.prepare(`UPDATE "u_widgets_state" SET value = ? WHERE key = 'sample'`).run(JSON.stringify({ rev: 9, data: { count: 9 } }))
  db.close()
  const restarts = [await migrateOutcome(cut.home), await migrateOutcome(cut.home)]
  const conflicts = (await fs.readdir(cut.dir)).filter((name) => name.startsWith('widgets.json.conflict-'))
  const kept = { conflict: conflicts.length === 1 ? await jsonRev(join(cut.dir, conflicts[0])) : null, db: await dbRev(ctx, cut.home), stages: await stagesIn(cut.dir) }
  ctx.record(
    'edge/abandoned-stage: a divergent stage becomes a conflict file that refuses each restart and leaves newer SQLite rows alone',
    cut.stopped === 'interrupted' && cut.staged === 1 && restarts.every((outcome) => outcome === 'legacy-conflict')
      && kept.conflict === 2 && kept.db === 9 && kept.stages.length === 0,
    JSON.stringify({ stopped: cut.stopped, staged: cut.staged, restarts, kept }),
  )
  for (const name of conflicts) await fs.rename(join(cut.dir, name), join(cut.home, name))
  const reconciled = await migrateOutcome(cut.home)
  ctx.record(
    'edge/abandoned-stage: after the conflict file is moved aside a restart passes with the SQLite rows',
    conflicts.length === 1 && reconciled === 'skipped-no-json' && await dbRev(ctx, cut.home) === 9,
    JSON.stringify({ reconciled }),
  )
}

async function testAbandonedUncommittedStage(ctx) {
  const lost = await interruptedCutover(ctx, 'stage-uncommitted', 'rename', stopAfterStaging(false))
  for (const suffix of ['', '-wal', '-shm']) await fs.rm(lost.dbPath + suffix, { force: true })
  // A put-back that stopped after its link leaves the same bytes at both names.
  for (const name of await stagesIn(lost.dir)) await fs.link(join(lost.dir, name), lost.jsonPath)
  const halfway = await migrateOutcome(lost.home)
  await fs.rename(lost.backupPath, join(lost.dir, 'widgets.json.migrating-1-lost'))
  for (const suffix of ['', '-wal', '-shm']) await fs.rm(lost.dbPath + suffix, { force: true })
  const restart = await migrateOutcome(lost.home)
  const after = { db: await dbRev(ctx, lost.home), backup: await jsonRev(lost.backupPath), stages: await stagesIn(lost.dir) }
  ctx.record(
    'edge/abandoned-stage: a stage with no committed import goes back to widgets.json and is imported',
    lost.staged === 1 && halfway === 'migrated' && restart === 'migrated' && after.db === 1 && after.backup === 1 && after.stages.length === 0,
    JSON.stringify({ staged: lost.staged, halfway, restart, after }),
  )
}

async function testMalformedLeftoverAndCorruptDbReadiness(ctx) {
  const home = await ctx.homeOf('malformed-leftover')
  await ctx.writeLegacy(home, ctx.sample())
  const first = await migrateWidgetsStorage(home)
  const paths = ctx.dbPaths(home)
  await fs.writeFile(paths.jsonPath, '{')
  const second = await migrateWidgetsStorage(home)
  const preserved = await fs.readFile(paths.jsonPath, 'utf8')
  ctx.record(
    'edge/malformed-leftover: committed migration takes precedence over malformed leftover widgets.json',
    first.status === 'migrated' && second.status === 'skipped-marked' && preserved === '{',
    JSON.stringify({ first: first.status, second: second.status, preserved }),
  )

  const badHome = await ctx.homeOf('corrupt-db-readiness')
  await fs.mkdir(join(badHome, 'storages'), { recursive: true })
  const badDbPath = join(badHome, 'storages', 'widgets.db')
  await fs.writeFile(badDbPath, 'not a sqlite database')
  const cordis = new Context()
  const hub = cordis.plugin(Storage)
  await hub
  try {
    let startErr
    const failedFiber = cordis.plugin(route, { path: badDbPath })
    try { await failedFiber.await() } catch (error) { startErr = error } finally { await failedFiber.dispose() }
    let publishedWhileCorrupt = false
    try {
      cordis.storage.backend.get('sqlite')
      publishedWhileCorrupt = true
    } catch (error) {
      if (error?.code !== 'backend-not-found') throw error
    }
    const lockReleasedAfterCorrupt = probeExternalContender(badHome)
    await fs.rm(badDbPath, { force: true })
    const repairedFiber = cordis.plugin(route, { path: badDbPath })
    let repairErr
    let walMode = ''
    try {
      await repairedFiber.await()
      const db = new DatabaseSync(badDbPath, { readOnly: true })
      try { walMode = String(db.prepare('PRAGMA journal_mode').get()?.journal_mode ?? '') } finally { db.close() }
    } catch (error) {
      repairErr = error
    } finally {
      await repairedFiber.dispose()
    }
    ctx.record(
      'edge/corrupt-db-readiness: corrupt widgets.db fails startup before publishing sqlite, releases lock, and recovers after repair',
      startErr !== undefined && !publishedWhileCorrupt && lockReleasedAfterCorrupt === 'acquired'
        && repairErr === undefined && walMode.toLowerCase() === 'wal',
      JSON.stringify({ startErr: startErr?.message, publishedWhileCorrupt, lockReleasedAfterCorrupt, repairErr: repairErr?.message, walMode }),
    )
  } finally {
    await hub.dispose()
  }
}

export async function runStorageEdgeChecks(ctx) {
  await testPausedFirstOpenRace(ctx)
  await testDuplicateRegistrationCleanup(ctx)
  await testOverlappingLegacyBeforeRename(ctx)
  await testOverlappingLegacyAfterRename(ctx)
  await testAbandonedMatchingStage(ctx)
  await testAbandonedDivergentStage(ctx)
  await testAbandonedUncommittedStage(ctx)
  await testMalformedLeftoverAndCorruptDbReadiness(ctx)
}
