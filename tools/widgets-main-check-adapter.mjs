/**
 * The host part of `tools/widgets-main.mjs` for the sturdy rows of the Connect tab (spec `first_run`, parts
 * `first_run.connect.drift` and `first_run.connect.check`, unit first_run.check). A CLI host does not write the fixed
 * path, so this part writes its own files there.
 * - first_run.connect.drift: connectApps gives the command of the entry of Cursor and the fixed path. An entry of
 *   another home gives that command, and connectApp (Repair) writes the fixed path in its place.
 * - first_run.connect.check: checkAdapter answers at once with the check that runs, and connectApps gives its end. A
 *   missing fixed path gives adapter-missing, a file with mode 0644 gives adapter-not-executable, the real adapter gives
 *   ok, and a stub that never answers gives no-answer in at most 16 s. While that check runs, a mutation of main
 *   answers in at most 1 s. The check of the real adapter gives no row of connectApps a call time, because the check
 *   starts the adapter with --app berberine-check (check_agent_not_asserted).
 * This module is not a check by itself: `tools/widgets-main.mjs` calls it with the helpers of its host, after the host
 * of `connectPart` started with the temporary HOME `osHome`.
 * @module tools/widgets-main-check-adapter
 */
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const ADAPTER = join(ROOT, 'berberine/mcp/lib/adapter.js')

/**
 * The helpers of the host of `tools/widgets-main.mjs` that this part uses.
 * @typedef {object} HostHelpers
 * @property {(slug: string, action: string, args?: object) => Promise<{ status: number, body: any }>} route - calls an
 *   action of a widget, as the page of main does.
 * @property {(name: string, ok: boolean, detail?: string) => void} check - records one check.
 * @property {string} home - the DSH_HOME of the host.
 * @property {string} osHome - the HOME of the host.
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** @param {HostHelpers} host */
export async function checkAdapterPart({ route, check, home, osHome }) {
  const fixedPath = join(home, 'bin', 'berberine-mcp')
  const cursorRow = async () => (await route('main', 'connectApps')).body?.result?.apps?.find((app) => app.id === 'cursor')

  // first_run.connect.drift
  const config = join(osHome, '.cursor', 'mcp.json')
  const other = join(osHome, '.other-home', 'bin', 'berberine-mcp')
  mkdirSync(dirname(config), { recursive: true })
  writeFileSync(config, JSON.stringify({ mcpServers: { berberine: { command: other, args: ['--app', 'cursor'] } } }))
  const drifted = await cursorRow()
  check('first_run.connect.drift: connectApps gives the command of an entry of another home, and the fixed path',
    drifted?.entry === true && drifted.command === other && drifted.adapterPath === fixedPath, JSON.stringify(drifted))
  await route('main', 'connectApp', { app: 'cursor' })
  let repaired
  for (const until = Date.now() + 15_000; Date.now() < until; await sleep(100)) {
    repaired = await cursorRow()
    if (repaired?.change?.state === 'done') break
  }
  const written = JSON.parse(readFileSync(config, 'utf8'))
  check('first_run.connect.drift: connectApp (Repair) writes the fixed path in place of the other command',
    repaired?.change?.outcome?.ok === true && repaired.command === fixedPath && written.mcpServers?.berberine?.command === fixedPath, JSON.stringify({ repaired, written }))
  rmSync(config, { force: true })

  // first_run.connect.check
  /** Start a check, and read its end in connectApps. */
  async function runCheck() {
    const started = Date.now()
    const answer = await route('main', 'checkAdapter')
    const answerMs = Date.now() - started
    let end
    for (const until = started + 20_000; Date.now() < until; await sleep(100)) {
      const row = await cursorRow()
      if (row?.check?.state === 'done' && row.check.startedAt === answer.body?.result?.check?.startedAt) { end = row.check; break }
    }
    return { answer, answerMs, end, ms: Date.now() - started }
  }
  rmSync(fixedPath, { force: true })
  const missing = await runCheck()
  check('first_run.connect.check: checkAdapter answers at once with the check that runs',
    missing.answerMs <= 1_000 && missing.answer.body?.result?.ok === true && missing.answer.body.result.check?.state === 'running', JSON.stringify({ ms: missing.answerMs, body: missing.answer.body }))
  check('first_run.connect.check: a missing fixed path gives adapter-missing', missing.end?.result?.ok === false && missing.end.result.code === 'adapter-missing', JSON.stringify(missing.end))

  mkdirSync(dirname(fixedPath), { recursive: true })
  writeFileSync(fixedPath, '#!/bin/sh\nexit 0\n', { mode: 0o644 })
  chmodSync(fixedPath, 0o644)
  const plain = await runCheck()
  check('first_run.connect.check: a fixed path with mode 0644 gives adapter-not-executable', plain.end?.result?.ok === false && plain.end.result.code === 'adapter-not-executable', JSON.stringify(plain.end))

  writeFileSync(fixedPath, `#!/bin/sh\nBERBERINE_HOME=${JSON.stringify(home)} DSH_HOME=${JSON.stringify(home)} exec ${JSON.stringify(process.execPath)} ${JSON.stringify(ADAPTER)} "$@"\n`)
  chmodSync(fixedPath, 0o755)
  const real = await runCheck()
  check('first_run.connect.check: the real adapter through the fixed path gives ok', real.end?.result?.ok === true, JSON.stringify(real.end))
  const timed = (await route('main', 'connectApps')).body?.result?.apps?.filter((app) => app.lastRequestAt !== undefined)
  check('first_run.connect.check: the check of the real adapter gives no row a call time (--app berberine-check)',
    Array.isArray(timed) && timed.length === 0, JSON.stringify(timed))

  writeFileSync(fixedPath, '#!/bin/sh\nexec sleep 60\n')
  chmodSync(fixedPath, 0o755)
  const silentStart = Date.now()
  const silent = runCheck()
  await sleep(1_000)
  const loginAt = Date.now()
  const login = await route('main', 'setLoginItem', { open: false })
  const loginMs = Date.now() - loginAt
  check('first_run.connect.check: a mutation of main answers in at most 1 s while a check runs',
    loginMs <= 1_000 && login.body?.ok === true, JSON.stringify({ ms: loginMs, body: login.body }))
  const never = await silent
  const neverMs = never.end === undefined ? undefined : never.end.endedAt - never.end.startedAt
  check('first_run.connect.check: a stub that never answers gives no-answer in at most 16 s',
    never.end?.result?.ok === false && never.end.result.code === 'no-answer' && neverMs !== undefined && neverMs <= 16_000 && Date.now() - silentStart <= 20_000,
    JSON.stringify({ end: never.end, ms: neverMs }))
  rmSync(fixedPath, { force: true })
}
