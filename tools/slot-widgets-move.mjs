#!/usr/bin/env node
/**
 * The data steps of unit `slot.widgets` (U6 of `docs/plans/composable-slot.md`): move Studio, Darkroom and Lab onto
 * `ctx.slot`. The code edits of those widgets are done by hand in their folders. This tool does the three steps around
 * them that must be exact:
 *
 * - `backup`: copies each folder to `<slug>.bak-YYYYMMDD`, and saves the `u_widgets_state` and `u_widgets_program`
 *   rows of each slug, read-only, to `$TMPDIR/berberine-slot-widgets/`. Those rows are also the oracle of `compare`.
 * - `compare <slug> <get.json>`: holds the answer of the action `get` (saved to a file) against the oracle: the same
 *   drawings in the same order, each with its name, its text (only `Toggle(` becomes `OnOff(`), its `before`, and
 *   `validated: true`, and the same `open`, `values` and `readings`. It also checks that the stored row is still flat.
 * - `restore <slug>`: puts back the saved state row and the `.bak` folder of one slug (the plan's recovery).
 *
 * `backup` and `restore` need the app stopped, so they run only with `BERBERINE_SMOKE_LOCK_HELD=1`
 * (`head.app_runs` of CLAUDE.md). `compare` only reads.
 *
 * Usage: node tools/slot-widgets-move.mjs backup | compare <slug> <get.json> | restore <slug> <YYYYMMDD>
 * Environment: BERBERINE_HOME (default ~/.berberine), BERBERINE_WIDGETS (default ~/berberine-widgets).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'

const SLUGS = ['studio', 'darkroom', 'lab']
const HOME = process.env.BERBERINE_HOME ?? join(homedir(), '.berberine')
const WIDGETS = process.env.BERBERINE_WIDGETS ?? join(homedir(), 'berberine-widgets')
const DB = join(HOME, 'storages', 'widgets.db')
const OUT = join(tmpdir(), 'berberine-slot-widgets')

function fail(message) {
  console.error(`slot-widgets-move: ${message}`)
  process.exit(1)
}

function needStoppedApp() {
  if (process.env.BERBERINE_SMOKE_LOCK_HELD !== '1') fail('the app must be stopped: follow head.app_runs of CLAUDE.md and set BERBERINE_SMOKE_LOCK_HELD=1')
}

/** The stored value text of one key of a widgets table, from a read-only connection. */
function readRow(table, slug) {
  const db = new DatabaseSync(DB, { readOnly: true })
  try {
    const row = db.prepare(`SELECT value FROM "${table}" WHERE key = ?`).get(slug)
    if (row === undefined) fail(`${table} has no row for ${slug}`)
    return String(row.value)
  } finally {
    db.close()
  }
}

function today() {
  const now = new Date()
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
}

function backup() {
  needStoppedApp()
  const stamp = today()
  mkdirSync(OUT, { recursive: true })
  for (const slug of SLUGS) {
    const folder = join(WIDGETS, slug)
    const copy = `${folder}.bak-${stamp}`
    if (!existsSync(folder)) fail(`no folder ${folder}`)
    if (existsSync(copy)) fail(`${copy} exists already: nothing was copied over it`)
    const state = readRow('u_widgets_state', slug)
    const program = readRow('u_widgets_program', slug)
    if (!Array.isArray(JSON.parse(state).data?.drawings)) fail(`the state of ${slug} is not the flat prototype shape: check it before going on`)
    cpSync(folder, copy, { recursive: true })
    writeFileSync(join(OUT, `state-${slug}.json`), state)
    writeFileSync(join(OUT, `program-${slug}.json`), program)
    console.log(`${slug}: folder ${copy}, rows in ${OUT}`)
  }
}

/** Each difference between the `get` answer of one slug and its oracle. An empty list is a pass. */
function differences(flat, got) {
  const view = got.slots?.main
  if (view === undefined) return ['get has no slots.main']
  const found = []
  if (view.drawings.length !== flat.drawings.length) found.push(`${String(view.drawings.length)} drawings, the oracle has ${String(flat.drawings.length)}`)
  flat.drawings.forEach((old, index) => {
    const now = view.drawings[index]
    if (now === undefined) return
    // The runtime's scanner skips `Toggle(` inside a string literal. A plain split would rename it there too, so such a
    // drawing shows here as a difference for a person to read, never as a silent pass.
    const text = old.text.split('Toggle(').join('OnOff(')
    if (now.name !== old.name) found.push(`drawing ${String(index)}: name ${now.name}, oracle ${old.name}`)
    if (now.text !== text) found.push(`drawing ${old.name}: the text differs by more than Toggle( to OnOff(`)
    if (!isDeepStrictEqual(now.before, old.before)) found.push(`drawing ${old.name}: before differs`)
    if (now.validated !== true) found.push(`drawing ${old.name}: validated is not true (${(now.validationErrors ?? []).join('; ')})`)
  })
  if (view.open !== flat.open) found.push(`open ${view.open}, oracle ${flat.open}`)
  if (!isDeepStrictEqual(got.values, flat.values)) found.push('values differ')
  if (!isDeepStrictEqual(got.readings, flat.readings)) found.push('readings differ')
  return found
}

function compare(slug, file) {
  if (!SLUGS.includes(slug) || file === undefined) fail('usage: compare <studio|darkroom|lab> <get.json>')
  const oracle = JSON.parse(readFileSync(join(OUT, `state-${slug}.json`), 'utf8')).data
  const found = differences(oracle, JSON.parse(readFileSync(file, 'utf8')))
  if (!Array.isArray(JSON.parse(readRow('u_widgets_state', slug)).data?.drawings)) found.push('the stored row is no longer flat: a write already happened')
  for (const line of found) console.log(`${slug}: ${line}`)
  console.log(`slot-widgets-move compare ${slug}: ${found.length === 0 ? 'pass' : 'fail'}`)
  process.exit(found.length === 0 ? 0 : 1)
}

function restore(slug, stamp) {
  needStoppedApp()
  if (!SLUGS.includes(slug) || stamp === undefined) fail('usage: restore <studio|darkroom|lab> <YYYYMMDD>')
  const folder = join(WIDGETS, slug)
  const copy = `${folder}.bak-${stamp}`
  const state = readFileSync(join(OUT, `state-${slug}.json`), 'utf8')
  if (!existsSync(copy)) fail(`no backup folder ${copy}`)
  const db = new DatabaseSync(DB)
  try {
    const changed = db.prepare('UPDATE "u_widgets_state" SET value = ? WHERE key = ?').run(state, slug).changes
    if (changed !== 1) fail(`no state row for ${slug} to restore`)
  } finally {
    db.close()
  }
  // The new folder is kept beside the backup, so nothing is lost by a restore either.
  renameSync(folder, `${folder}.moved-${today()}`)
  cpSync(copy, folder, { recursive: true })
  console.log(`${slug}: state row and folder restored. Reinstall it from ${folder} to put its old bundle back live.`)
}

const [command, ...rest] = process.argv.slice(2)
if (command === 'backup') backup()
else if (command === 'compare') compare(rest[0], rest[1])
else if (command === 'restore') restore(rest[0], rest[1])
else fail('usage: backup | compare <slug> <get.json> | restore <slug> <YYYYMMDD>')
