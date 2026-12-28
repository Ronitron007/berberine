#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { writePageWidget } from './fixtures/page-widget.mjs'
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))
const cliBin = join(repo, 'apps/cli/lib/bin.js')
const sdk = await import(pathToFileURL(createRequire(new URL('../berberine/mcp/package.json', import.meta.url)).resolve('@modelcontextprotocol/client')).href)
const { Client, StreamableHTTPClientTransport } = sdk

const LEAK = /\b(parts|brief|needs)\b/i
const NEEDS = ['file tabs with rename', 'audio scrubber', 'code editor', 'date picker', 'confirmation button']
const PARTS = ['closable-tabs', 'player-bar', 'code-editor', 'date-picker', 'confirm-button']
const GATES = ['compile', 'lint', 'output', 'test', 'page-files', 'page-types', 'page-build', 'page-render']
const RAW = 'export function Raw() {\n  return <select><option>One</option></select>\n}\n'
const work = await mkdtemp(join(tmpdir(), 'widgets-kit-matching-'))
const home = join(work, 'home')
const logPath = join(work, 'host.log')
const settingsFile = join(home, 'berberine', 'settings.json')
const metricsFile = join(home, 'berberine', 'kit-matching-metrics.jsonl')
const failures = []
let child

async function openPort() {
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  await new Promise((resolve) => server.close(resolve))
  return address.port
}

function check(name, ok, detail = '') {
  if (ok) console.log(`ok ${name}`)
  else { failures.push(name); console.error(`FAIL ${name} ${detail}`) }
}

function body(result) {
  if (result?.structuredContent !== undefined) return result.structuredContent
  try { return JSON.parse(result?.content?.[0]?.text ?? 'null') } catch { return null }
}

function writeSettings(kitMatching) {
  mkdirSync(join(home, 'berberine'), { recursive: true })
  writeFileSync(settingsFile, JSON.stringify({ kitMatching }))
}

function writeFiles(dir, files) {
  for (const file of files ?? []) {
    const path = join(dir, file.path)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, file.text)
  }
}

function pageWithRawSelect(slug) {
  const dir = join(work, slug)
  writePageWidget(dir, slug, { 'page/raw.tsx': RAW })
  return dir
}

function metricLines() {
  if (!existsSync(metricsFile)) return []
  return readFileSync(metricsFile, 'utf8').trim().split('\n').filter((line) => line !== '').map((line) => JSON.parse(line))
}

function partsText() {
  const { index, parts } = JSON.parse(readFileSync(join(repo, 'berberine/shell/dist/parts.json'), 'utf8'))
  return { index, names: Object.keys(parts).sort().join(', ') }
}

const hintsSelect = (answer) => answer?.error === undefined && answer?.kitHints?.some((hint) => hint.use === 'select.tsx') === true

async function startHost(port) {
  mkdirSync(home, { recursive: true })
  const out = []
  child = spawn(process.execPath, [cliBin, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home, BERBERINE_SEED: 'off' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (chunk) => out.push(chunk))
  child.stderr.on('data', (chunk) => out.push(chunk))
  const timer = setTimeout(() => child.kill('SIGKILL'), 90_000)
  await new Promise((resolve, reject) => {
    child.stdout.on('data', () => { if (out.join('').includes('http://127.0.0.1:')) { clearTimeout(timer); resolve() } })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the host exited with ${String(code)}`)) })
  })
  writeFileSync(logPath, out.join(''))
  child.stdout.on('data', (chunk) => appendFileSync(logPath, chunk))
  child.stderr.on('data', (chunk) => appendFileSync(logPath, chunk))
}

async function connect(base) {
  let tokenAnswer
  for (let i = 0; i < 60; i += 1) {
    tokenAnswer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Kit Matching', challenge: randomBytes(16).toString('hex') }) })
    if (tokenAnswer.status !== 404) break
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  const issued = await tokenAnswer.json()
  const client = new Client({ name: 'widgets-kit-matching', version: '0.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${String(issued.token)}` } } }))
  return client
}

async function main() {
  const port = await openPort()
  const base = `http://127.0.0.1:${String(port)}`
  console.log(`widgets-kit-matching: work folder ${work}`)
  await startHost(port)
  const client = await connect(base)
  const call = async (name, args) => body(await client.callTool({ name, arguments: args }, { timeout: 600_000 }))
  const listed = async () => (await client.listTools()).tools
  const toolJson = (tools, name) => JSON.stringify(tools.find((tool) => tool.name === name) ?? null)

  const absentTools = await listed()
  const { index, names } = partsText()
  const absentGuide = await call('widget_guide', { mode: 'create' })
  check('absent key: the create guide lists the parts by name only', typeof absentGuide?.guide === 'string' && absentGuide.guide.includes('## Build from the widget kit') && absentGuide.guide.includes('@@NAMES@@') === false && absentGuide.guide.includes(names) && !absentGuide.guide.includes(index), absentGuide?.guide?.slice(0, 200) ?? JSON.stringify(absentGuide))
  check('absent key: widget_guide still takes parts', toolJson(absentTools, 'widget_guide').includes('"parts"'), toolJson(absentTools, 'widget_guide'))
  const plainFiles = await call('widget_template', { slug: 'kit-plain', title: 'Kit plain' })
  check('absent key: widget_template needs a brief and gives no files without it', plainFiles?.error?.code === 'brief-required' && plainFiles.files === undefined, JSON.stringify(plainFiles?.error ?? plainFiles?.files?.length))
  let indexAndLookups = JSON.stringify(index).length - JSON.stringify(names).length
  for (const part of PARTS) indexAndLookups += JSON.stringify(await call('widget_guide', { mode: 'create', parts: [part] })).length
  const noFile = await call('widget_install', { dir: pageWithRawSelect('kit-absent') })
  writeSettings(undefined)
  const noKey = await call('widget_reload', { slug: 'kit-absent' })
  const afterAbsent = metricLines()
  check('absent key: with no settings file and with no kitMatching, a page gives its hint and one metrics line with both switches on', hintsSelect(noFile) && hintsSelect(noKey) && afterAbsent.map((line) => line.action).join() === 'install,reload' && afterAbsent.every((line) => line.slug === 'kit-absent' && line.rawControls?.count >= 1 && line.switches?.askFirst === true && line.switches?.scanAtInstall === true), JSON.stringify({ errors: [noFile?.error, noKey?.error], hints: [noFile?.kitHints, noKey?.kitHints], lines: afterAbsent }))

  writeSettings({ askFirst: true, scanAtInstall: true })
  const guideA = await call('widget_guide', { mode: 'create' })
  const briefAnswer = await call('widget_template', { slug: 'kit-brief', title: 'Kit brief', brief: { summary: 'A board of today', needs: NEEDS } })
  const briefAdds = JSON.stringify({ matches: briefAnswer?.matches, sharedProps: briefAnswer?.sharedProps, recipes: briefAnswer?.recipes }).length
  check('version A: the create guide is the one of the absent key', guideA?.guide === absentGuide?.guide, String(guideA?.guide).slice(0, 200))
  check('version A: a 5-need brief adds less text than the full parts index plus 5 parts lookups', briefAnswer?.matches?.length === NEEDS.length && briefAdds < indexAndLookups, `${String(briefAdds)} < ${String(indexAndLookups)}`)
  const alternatives = (briefAnswer?.matches ?? []).flatMap((row) => row.alternatives ?? [])
  check('version A: the brief answer has matches and props only for the best part', Array.isArray(briefAnswer?.files) && briefAnswer.matches?.length === 5 && Object.keys(briefAnswer.sharedProps ?? {}).length >= 1 && alternatives.every((item) => item.props === undefined), JSON.stringify(briefAnswer?.error ?? briefAnswer?.matches?.length))
  const missing = await call('widget_template', { slug: 'kit-brief', title: 'Kit brief' })
  const emptyObj = await call('widget_template', { slug: 'kit-brief', title: 'Kit brief', brief: {} })
  const empty = await call('widget_template', { slug: 'kit-brief', title: 'Kit brief', brief: { summary: '  ', needs: ['  '] } })
  check('version A: a missing or empty brief is brief-required and gives no files', missing?.error?.code === 'brief-required' && missing.files === undefined && emptyObj?.error?.code === 'brief-required' && emptyObj.files === undefined && empty?.error?.code === 'brief-required' && empty.files === undefined, JSON.stringify([missing?.error, emptyObj?.error, empty?.error]))
  const created = await call('widget_guide', { mode: 'create', needs: ['a key number'] })
  const program = created?.programMatches?.[0]?.matches ?? []
  check('version A: a key number matches Stat and no none or later entry', program.some((item) => item.part === 'stat' && String(item.signature).includes('(')) && program.every((item) => !String(item.entry).includes('none:') && !String(item.entry).includes('later:')), JSON.stringify(created?.programMatches ?? created?.error))
  const scanned = await call('widget_install', { dir: pageWithRawSelect('kit-select') })
  const gateNames = (scanned?.gates ?? []).map((gate) => gate.gate)
  check('version A: a select page installs with kitHints, note, and the 7 gates', hintsSelect(scanned) && typeof scanned.kitHintsNote === 'string' && scanned.kitHintsNote.toLowerCase().includes('custom') && GATES.every((name) => gateNames.includes(name)) && !JSON.stringify(scanned.warnings ?? []).includes('select.tsx') && !JSON.stringify(scanned.warnings ?? []).includes('custom'), JSON.stringify(scanned?.error ?? { gates: gateNames, hints: scanned?.kitHints, note: scanned?.kitHintsNote, warnings: scanned?.warnings }))
  const afterA = metricLines().slice(afterAbsent.length)
  check('version A: the passing install writes one metrics line', afterA.length === 1 && afterA[0].slug === 'kit-select' && afterA[0].action === 'install' && afterA[0].switches?.askFirst === true && afterA[0].rawControls?.count >= 1, JSON.stringify(afterA))

  writeSettings({ askFirst: false, scanAtInstall: true })
  await call('widget_guide', { mode: 'create' })
  const versionB = await listed()
  const createText = await call('widget_guide', { mode: 'create' })
  const templateB = await call('widget_template', { slug: 'kit-b', title: 'Kit B' })
  const listedText = toolJson(versionB, 'widget_guide') + toolJson(versionB, 'widget_template')
  check('version B: the two tools and the create guide name no parts, brief, or needs', !LEAK.test(listedText) && !LEAK.test(createText?.guide ?? ''), listedText.slice(0, 400))
  check('version B: the create guide has no OpenUI text, and widget_template gives six files with no brief', !['@Run', '## Syntax Rules', 'OpenUI'].some((word) => String(createText?.guide).includes(word)) && templateB?.files?.length === 6 && templateB.files[0].path === 'src/index.ts', String(createText?.guide).slice(0, 300))
  const rejected = await call('widget_guide', { mode: 'create', parts: ['stat'] })
  check('version B: parts on widget_guide is invalid-args and the next step does not say parts', rejected?.error?.code === 'invalid-args' && !String(rejected.error.nextStep).includes('parts'), JSON.stringify(rejected?.error))
  const plainDir = join(work, 'kit-plain')
  writeFiles(plainDir, legacyTemplate('kit-plain', 'Kit plain').body.files)
  const installed = await call('widget_install', { dir: plainDir })
  appendFileSync(join(plainDir, 'src/index.ts'), '\n// edited for kit matching\n')
  const reloaded = await call('widget_reload', { slug: 'kit-plain' })
  const afterB = metricLines()
  const installB = afterB.find((line) => line.action === 'install' && line.switches?.askFirst === false)
  const reloadB = afterB.find((line) => line.action === 'reload' && line.slug === 'kit-plain')
  const startedA = Date.parse(afterA[0]?.ts) - Number(afterA[0]?.elapsedMs)
  check('version B: install then reload log a fresh elapsed time, separate from version A', installed?.error === undefined && reloaded?.error === undefined && installB !== undefined && reloadB !== undefined && installB.elapsedMs < Date.parse(installB.ts) - startedA, JSON.stringify(afterB.map((line) => [line.action, line.elapsedMs, line.switches])))

  writeSettings({ askFirst: false, scanAtInstall: false })
  const quiet = await call('widget_reload', { slug: 'kit-select' })
  const baseline = metricLines().at(-1)
  check('baseline: the reload has no kitHints and the metrics line still records rawControls', quiet?.error === undefined && quiet?.kitHints === undefined && baseline?.switches?.scanAtInstall === false && baseline?.rawControls?.count >= 1, JSON.stringify({ error: quiet?.error, hints: quiet?.kitHints, line: baseline }))

  const before = statSync(logPath).size
  rmSync(metricsFile)
  mkdirSync(metricsFile)
  const saved = await call('widget_install', { dir: plainDir })
  const warning = readFileSync(logPath, 'utf8').slice(before)
  check('a metrics path that is a folder still returns the passing install and logs one warning', saved?.error === undefined && warning.includes('kit matching metrics'), JSON.stringify(saved?.error ?? warning.slice(-400)))
  await client.close()
}

try {
  await main()
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error))
  console.error(error)
} finally {
  child?.kill('SIGKILL')
}
if (failures.length > 0) {
  console.error(`widgets-kit-matching: ${String(failures.length)} failed`)
  process.exit(1)
}
console.log('widgets-kit-matching: pass')
