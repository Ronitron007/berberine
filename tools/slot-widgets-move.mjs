#!/usr/bin/env node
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

function differences(flat, got) {
  const view = got.slots?.main
  if (view === undefined) return ['get has no slots.main']
  const found = []
  if (view.drawings.length !== flat.drawings.length) found.push(`${String(view.drawings.length)} drawings, the oracle has ${String(flat.drawings.length)}`)
  flat.drawings.forEach((old, index) => {
    const now = view.drawings[index]
    if (now === undefined) return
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
  renameSync(folder, `${folder}.moved-${today()}`)
  cpSync(copy, folder, { recursive: true })
  console.log(`${slug}: state row and folder restored. Reinstall it from ${folder} to put its old bundle back live.`)
}

const [command, ...rest] = process.argv.slice(2)
if (command === 'backup') backup()
else if (command === 'compare') compare(rest[0], rest[1])
else if (command === 'restore') restore(rest[0], rest[1])
else fail('usage: backup | compare <slug> <get.json> | restore <slug> <YYYYMMDD>')
