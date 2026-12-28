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

interface Bad {
  rowid: number
  record: AsideRecord
}

interface Aside {
  id: string
  record: AsideRecord
}

interface Row {
  rowid: number
  key: string
  value: string
}

function unreadable(table: RecordTable, text: string): string | undefined {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return 'its text is not valid JSON'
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
  for (const { id, key, value } of db.prepare(`SELECT rowid AS id, key, value FROM ${physical(table)}`).iterate()) yield { rowid: Number(id), key: String(key), value: String(value) }
}

function bytesBeyond(db: DatabaseSync, table: string, rowid: number, text: string): Pick<AsideRecord, 'bytes'> {
  const raw = db.prepare(`SELECT CAST(value AS BLOB) AS raw FROM ${physical(table)} WHERE rowid = ?`).get(rowid)?.raw
  if (!(raw instanceof Uint8Array)) throw new Error(`the row ${String(rowid)} of ${table} has no bytes`)
  const bytes = Buffer.from(raw)
  return bytes.equals(Buffer.from(text)) ? {} : { bytes: bytes.toString('base64') }
}

const bytesOf = ({ text, bytes }: AsideRecord): Buffer => bytes === undefined ? Buffer.from(text) : Buffer.from(bytes, 'base64')

function badRows(db: DatabaseSync, tables: readonly RecordTable[], at: number): Bad[] {
  const bad: Bad[] = []
  for (const table of tables) {
    for (const { rowid, key, value: text } of rowsOf(db, table)) {
      const reason = unreadable(table, text)
      if (reason !== undefined) bad.push({ rowid, record: { table, key, text, ...bytesBeyond(db, table, rowid, text), reason, at } })
    }
  }
  return bad
}

function readableAgain(db: DatabaseSync, tables: readonly RecordTable[], bad: readonly Bad[]): Aside[] {
  if (!tables.includes(ASIDE)) return []
  const newest = new Map<string, Aside | undefined>(bad.map(({ record: { table, key } }) => [`${table}:${key}`, undefined]))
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

function applyMoves(db: DatabaseSync, bad: readonly Bad[], back: readonly Aside[]): AsideMoves {
  const moves: AsideMoves = { moved: [], returned: [] }
  db.exec(`CREATE TABLE IF NOT EXISTS ${physical(ASIDE)} (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT`)
  for (const { rowid, record } of bad) {
    const { table, key, reason, at } = record
    db.prepare(`DELETE FROM ${physical(table)} WHERE rowid = ?`).run(rowid)
    db.prepare(`INSERT INTO ${physical(ASIDE)} (key, value) VALUES (?, ?)`).run(`${table}:${key}:${String(at)}:${String(rowid)}`, JSON.stringify(record))
    moves.moved.push({ table, key, reason })
  }
  for (const { id, record } of back) {
    const { table, key } = record
    if (db.prepare(`INSERT OR IGNORE INTO ${physical(table)} (key, value) VALUES (?, CAST(? AS TEXT))`).run(key, bytesOf(record)).changes === 0) continue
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
