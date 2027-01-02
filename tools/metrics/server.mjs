import { execFile } from 'node:child_process'
import { chmod, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { DAY_MS } from './numbers.mjs'

const ACCOUNT = '1c15bfcab527aac50bf021fb61300730'
const DATABASE = '7d5f8a6e-08f7-4687-8403-67c9e0f1939e'
const QUERY_URL = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/d1/database/${DATABASE}/query`
export const KEY_ITEM = 'berberine-stats'
const NO_SUCH_ITEM = 44
const ANSWER_LIMIT_MS = 30_000
const PAGE_ROWS = 5_000
const LATE_ROWS_MS = 10 * 60_000
const KEEP_MS = 400 * DAY_MS

const NEW_ROWS = `SELECT received, install, id, line FROM lines WHERE (received, install, id) > (CAST(?1 AS INTEGER), ?2, ?3) AND install <> ?4 ORDER BY received, install, id LIMIT ${String(PAGE_ROWS)}`
const INSTALLS = 'WITH RECURSIVE ids(install) AS (SELECT min(install) FROM lines UNION ALL SELECT (SELECT min(install) FROM lines WHERE install > ids.install) FROM ids WHERE ids.install IS NOT NULL) SELECT install FROM ids WHERE install IS NOT NULL'
const COPY_TABLE = 'CREATE TABLE IF NOT EXISTS lines (received INTEGER NOT NULL, install TEXT NOT NULL, id TEXT NOT NULL, line TEXT NOT NULL, PRIMARY KEY (install, id)) WITHOUT ROWID; CREATE INDEX IF NOT EXISTS lines_received ON lines (received)'

export class ServerError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

export async function readKey(run = promisify(execFile)) {
  try {
    const { stdout } = await run('/usr/bin/security', ['find-generic-password', '-s', KEY_ITEM, '-w'])
    return stdout.trim()
  } catch (error) {
    if (error.code === NO_SUCH_ITEM) throw new ServerError('no-key', `the keychain has no key with the name ${KEY_ITEM}`)
    throw new ServerError('keychain', 'the keychain did not give the key')
  }
}

export function serverQuery(key, fetchIt = fetch) {
  return async (sql, params = []) => {
    const response = await fetchIt(QUERY_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ sql, params }),
      signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
    }).catch(() => { throw new ServerError('offline', 'Cloudflare did not answer') })
    if (response.status === 401 || response.status === 403) throw new ServerError('bad-key', 'Cloudflare refused the key')
    if (!response.ok) throw new ServerError('server', `Cloudflare answered with the status ${String(response.status)}`)
    const { result } = await response.json().catch(() => { throw new ServerError('offline', 'the answer of Cloudflare stopped in the middle') })
    return result[0].results
  }
}

async function* pagesAfter(query, place, leaveOut) {
  for (let after = place; after !== undefined;) {
    const rows = await query(NEW_ROWS, [String(after.received), after.install, after.id, leaveOut])
    yield rows
    after = rows.length === PAGE_ROWS ? rows.at(-1) : undefined
  }
}

const startAt = (received) => ({ received, install: '', id: '' })

export async function readAllRows(query) {
  const rows = []
  for await (const page of pagesAfter(query, startAt(0), '')) rows.push(...page)
  return rows
}

async function openCopy(file) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const copy = new DatabaseSync(file, { timeout: ANSWER_LIMIT_MS })
  await chmod(file, 0o600)
  copy.exec(COPY_TABLE)
  return copy
}

function change(copy, work) {
  copy.exec('BEGIN IMMEDIATE')
  try {
    work()
    copy.exec('COMMIT')
  } catch (error) {
    copy.exec('ROLLBACK')
    throw error
  }
}

export async function readOtherRows({ query, file, own, now = Date.now() }) {
  const leaveOut = own ?? ''
  const copy = await openCopy(file)
  try {
    const { newest } = copy.prepare('SELECT max(received) AS newest FROM lines').get()
    const add = copy.prepare('INSERT OR IGNORE INTO lines (received, install, id, line) VALUES (?, ?, ?, ?)')
    for await (const page of pagesAfter(query, startAt(Math.max(0, (newest ?? 0) - LATE_ROWS_MS)), leaveOut)) {
      change(copy, () => { for (const { received, install, id, line } of page) add.run(received, install, id, line) })
    }
    const onServer = JSON.stringify((await query(INSTALLS)).map(({ install }) => install).filter((install) => install !== leaveOut))
    copy.prepare('DELETE FROM lines WHERE received < ? OR install NOT IN (SELECT value FROM json_each(?))').run(now - KEEP_MS, onServer)
    return copy.prepare('SELECT install, id, line FROM lines').all()
  } finally {
    copy.close()
  }
}
