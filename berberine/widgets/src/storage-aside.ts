import { DatabaseSync } from 'node:sqlite'
import { asideSchema, type AsideRecord } from './aside.ts'
import { widgetsDomain } from './index.ts'

type RecordTable = keyof typeof widgetsDomain.tables

const ASIDE = 'aside'
const TABLES = Object.keys(widgetsDomain.tables) as RecordTable[]
const physical = (table: string): string => `"u_${widgetsDomain.name}_${table}"`
const isRecordTable = (table: string): table is RecordTable => table !== ASIDE && (TABLES as string[]).includes(table)

export interface AsideMoves {
  moved: { table: string, key: string, reason: string }[]
  returned: { table: string, key: string }[]
}

interface Aside {
  id: string
  record: AsideRecord
}

interface Row {
  key: string
  value: string
}

function unreadable(table: RecordTable, text: string): string | undefined {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  const checked = widgetsDomain.tables[table].valueSchema.safeParse(value)
  if (checked.success) return undefined
  const issue = checked.error.issues[0]
  const at = issue === undefined || issue.path.length === 0 ? '' : `${issue.path.join('.')}: `
  return `${at}${issue?.message ?? 'it does not match its schema'}`
}

function presentTables(db: DatabaseSync): RecordTable[] {
  const names = new Set(db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((row) => row.name))
  if (!names.has('units')) return []
  const unit = db.prepare('SELECT version FROM units WHERE name = ?').get(widgetsDomain.name)
  if (unit?.version !== widgetsDomain.version) return []
  return TABLES.filter((table) => names.has(`u_${widgetsDomain.name}_${table}`))
}

function* rowsOf(db: DatabaseSync, table: string): Generator<Row> {
  for (const { key, value } of db.prepare(`SELECT key, value FROM ${physical(table)}`).iterate()) yield { key: String(key), value: String(value) }
}

function badRows(db: DatabaseSync, tables: readonly RecordTable[], at: number): AsideRecord[] {
  const bad: AsideRecord[] = []
  for (const table of tables) {
    for (const { key, value: text } of rowsOf(db, table)) {
      const reason = unreadable(table, text)
      if (reason !== undefined) bad.push({ table, key, text, reason, at })
    }
  }
  return bad
}

function readableAgain(db: DatabaseSync, tables: readonly RecordTable[], bad: readonly AsideRecord[]): Aside[] {
  if (!tables.includes(ASIDE)) return []
  const newest = new Map<string, Aside | undefined>(bad.map(({ table, key }) => [`${table}:${key}`, undefined]))
  for (const { key: id, value } of rowsOf(db, ASIDE)) {
    if (unreadable(ASIDE, value) !== undefined) continue
    const record = asideSchema.parse(JSON.parse(value))
    const name = `${record.table}:${record.key}`
    const known = newest.get(name)
    if (record.released !== undefined || (newest.has(name) && (known === undefined || known.record.at >= record.at))) continue
    newest.set(name, { id, record })
  }
  return [...newest.values()].filter((one): one is Aside => {
    if (one === undefined) return false
    const { table, text } = one.record
    return isRecordTable(table) && tables.includes(table) && unreadable(table, text) === undefined
  })
}

function applyMoves(db: DatabaseSync, bad: readonly AsideRecord[], back: readonly Aside[]): AsideMoves {
  const moves: AsideMoves = { moved: [], returned: [] }
  db.exec(`CREATE TABLE IF NOT EXISTS ${physical(ASIDE)} (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT`)
  for (const record of bad) {
    const { table, key, reason, at } = record
    db.prepare(`DELETE FROM ${physical(table)} WHERE key = ?`).run(key)
    db.prepare(`INSERT INTO ${physical(ASIDE)} (key, value) VALUES (?, ?)`).run(`${table}:${key}:${String(at)}`, JSON.stringify(record))
    moves.moved.push({ table, key, reason })
  }
  for (const { id, record: { table, key, text } } of back) {
    if (db.prepare(`INSERT OR IGNORE INTO ${physical(table)} (key, value) VALUES (?, ?)`).run(key, text).changes === 0) continue
    db.prepare(`DELETE FROM ${physical(ASIDE)} WHERE key = ?`).run(id)
    moves.returned.push({ table, key })
  }
  return moves
}

export function moveBadRowsAside(path: string, now: () => number = Date.now): AsideMoves {
  const db = new DatabaseSync(path)
  try {
    const tables = presentTables(db)
    const bad = badRows(db, tables, now())
    const back = readableAgain(db, tables, bad)
    if (bad.length === 0 && back.length === 0) return { moved: [], returned: [] }
    db.exec('BEGIN IMMEDIATE')
    try {
      const moves = applyMoves(db, bad, back)
      db.exec('COMMIT')
      return moves
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  } finally {
    db.close()
  }
}
