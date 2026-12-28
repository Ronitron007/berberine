#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { createWriteStream, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const SEEDS = join(ROOT, 'berberine/mcp/widget/seed')
const START_LIMIT_MS = 120_000
const NEW_TEXT = 'A shared drawing board'
const OLD_TEXT = 'An older drawing board'

const work = mkdtempSync(join(tmpdir(), 'berberine-seed-update-'))
const home = join(work, 'home')
const profile = join(home, 'profiles', 'web')
const results = []

function check(name, ok, detail = '') {
  results.push(Boolean(ok))
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 900)}`}`)
}

function installedCanvas() {
  const root = join(profile, 'berberine-widgets')
  for (const name of readdirSync(root)) {
    const file = join(root, name, 'berberine-widget.json')
    try {
      const record = JSON.parse(readFileSync(file, 'utf8'))
      if (record.slug === 'canvas') return { file, code: join(root, name, 'index.js'), record }
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error
    }
  }
  throw new Error(`no canvas in ${root}`)
}

async function withHost(use) {
  const log = createWriteStream(join(work, 'host.log'), { flags: 'a' })
  const host = spawn(process.execPath, [BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', '0', '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home, BERBERINE_SEED: 'on', BERBERINE_MCP_FORWARDED: '1' },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  })
  const exited = new Promise((resolve) => { host.once('exit', resolve) })
  host.on('message', (message) => {
    if (message?.type === 'berberine-render-check') host.send({ type: 'berberine-render-check', checkId: message.checkId, result: { ok: true, diagnostics: [], warnings: [] } })
  })
  try {
    const { url, seed } = await new Promise((resolve, reject) => {
      let text = ''
      const timer = setTimeout(() => { reject(new Error(`no URL and seed line in ${String(START_LIMIT_MS)} ms`)) }, START_LIMIT_MS)
      const read = (chunk) => {
        log.write(chunk)
        text += chunk
        const found = { url: /http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/.exec(text)?.[0], seed: /mcp: seed: installed [^\n]*/.exec(text)?.[0] }
        if (found.url !== undefined && found.seed !== undefined) { clearTimeout(timer); resolve(found) }
      }
      host.stdout.on('data', read)
      host.stderr.on('data', read)
      void exited.then((code) => { clearTimeout(timer); reject(new Error(`the host exited with ${String(code)}`)) })
    })
    const login = await fetch(url, { redirect: 'manual' })
    const cookie = login.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
    const act = async (action, args = {}, slug = 'canvas') => (await fetch(new URL(`/api/widgets/${slug}/call`, url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ action, args }),
    })).json()
    return await use({ seed, act })
  } finally {
    host.kill('SIGTERM')
    const timer = setTimeout(() => { host.kill('SIGKILL') }, 10_000)
    await exited
    clearTimeout(timer)
    log.end()
  }
}

const shapes = async (act) => ((await act('get')).result?.records ?? []).map((record) => record.id).sort()

function makeOld(hash) {
  const { file, code, record } = installedCanvas()
  const text = readFileSync(code, 'utf8')
  if (!text.includes(NEW_TEXT)) throw new Error(`${code} has no "${NEW_TEXT}"`)
  writeFileSync(code, text.replaceAll(NEW_TEXT, OLD_TEXT))
  const { sourceHash: _, ...rest } = record
  writeFileSync(file, JSON.stringify(hash === undefined ? rest : { ...rest, sourceHash: hash }))
}

async function updates(name, hash) {
  makeOld(hash)
  await withHost(async ({ seed, act }) => {
    const { code, record } = installedCanvas()
    const text = readFileSync(code, 'utf8')
    check(`${name}: the start installs the version of the app`, text.includes(NEW_TEXT) && !text.includes(OLD_TEXT) && /^[0-9a-f]{64}$/.test(record.sourceHash ?? ''), seed)
    check(`${name}: the board keeps its shape`, (await shapes(act)).includes('kept'), JSON.stringify(await shapes(act)))
  })
}

try {
  mkdirSync(profile, { recursive: true })
  const others = readdirSync(SEEDS).filter((slug) => slug !== 'canvas' && !slug.startsWith('.'))
  writeFileSync(join(profile, 'berberine-seed-widgets.json'), JSON.stringify({ seeded: others }))
  await withHost(async ({ seed, act }) => {
    check('the first start installs the canvas', seed.includes('installed canvas;'), seed)
    const rows = (await act('widgets', {}, 'main')).result?.widgets?.map(({ slug, windowData }) => ({ slug, minimised: windowData?.minimised }))
    check('the first start gives only the canvas, in the dock', JSON.stringify(rows) === '[{"slug":"canvas","minimised":true}]', JSON.stringify(rows))
    await act('add', { elements: [{ type: 'rectangle', id: 'kept', x: 0, y: 0, width: 80, height: 40 }] })
    check('the board has a shape', (await shapes(act)).includes('kept'), JSON.stringify(await shapes(act)))
  })
  await updates('a record of an older version', 'f'.repeat(64))
  await updates('a record with no hash', undefined)
  const before = installedCanvas().record.installedAt
  await withHost(({ seed }) => { check('a start with the same version installs nothing', installedCanvas().record.installedAt === before, seed) })
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack : String(error))
}
const failed = results.filter((ok) => !ok).length
if (failed === 0) rmSync(work, { recursive: true, force: true })
else console.log(`seed-update: the files of the run are in ${work}`)
console.log(failed === 0 ? 'seed-update: pass' : `seed-update: fail (${String(failed)} of ${String(results.length)})`)
process.exit(failed === 0 ? 0 : 1)
