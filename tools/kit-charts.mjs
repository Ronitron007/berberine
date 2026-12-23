#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildStaged, CHART_FILLS, renderedFills, stageWith, writeChartPage } from './fixtures/chart-page.mjs'
import { startKitHost } from './fixtures/kit-cli.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const work = realpathSync(await mkdtemp(join(tmpdir(), 'berberine-kit-charts-')))
const results = []

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 1200)}`}`)
}

const versionOf = (folder) => JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).version

function reactIsOf(folder) {
  const sibling = join(folder, '..', 'react-is')
  return existsSync(join(sibling, 'package.json')) ? realpathSync(sibling) : undefined
}

async function chartCase(host, label, changes, imports, expectRecharts) {
  for (const [method, arg] of changes) {
    const answer = await host.kit(method, arg)
    check(`${label}: kit.${method}('${arg}') passes`, answer.ok, answer.ok ? `kit version ${String(answer.value.version)}` : JSON.stringify(answer))
    if (!answer.ok) return
  }
  const answer = await host.kit('folders')
  if (!answer.ok) { check(`${label}: kit.folders() passes`, false, JSON.stringify(answer)); return }
  const folders = answer.value
  const reactIs = folders.reactIs
  const recharts = folders.extras.recharts
  check(`${label}: the kit has recharts ${expectRecharts}.x, and react-is of the app is version 19`,
    recharts !== undefined && versionOf(recharts).startsWith(`${expectRecharts}.`) && /^19\./.test(versionOf(reactIs)),
    JSON.stringify({ recharts: recharts === undefined ? null : versionOf(recharts), reactIs: versionOf(reactIs), extras: Object.keys(folders.extras) }))
  const needers = Object.entries(folders.extras).map(([name, folder]) => ({ name, got: reactIsOf(folder) })).filter((item) => item.got !== undefined)
  check(`${label}: each extra that needs react-is gets the copy of the app (core/react-is)`,
    needers.length > 0 && needers.every((item) => item.got === realpathSync(reactIs)),
    JSON.stringify({ app: reactIs, extras: needers }))
  const dir = join(work, label)
  writeChartPage(dir, imports)
  const staging = join(dir, 'staging')
  mkdirSync(staging, { recursive: true })
  stageWith(staging, dir, folders)
  const outDir = join(dir, 'out')
  try {
    await buildStaged(ROOT, staging, outDir)
  } catch (error) {
    check(`${label}: the chart page builds with the config of the gate page-build`, false, error instanceof Error ? error.message : String(error))
    return
  }
  const fills = await renderedFills(outDir)
  check(`${label}: the chart page draws each bar with the fill of its Cell`, JSON.stringify(fills) === JSON.stringify(CHART_FILLS), JSON.stringify(fills))
}

let host
try {
  host = await startKitHost(work)
  const ready = await host.kit('read')
  check('the kit of the new DSH_HOME is ready', ready.ok && ready.value.available === true, JSON.stringify(ready.ok ? { version: ready.value.version, status: ready.value.status } : ready))
  await chartCase(host, 'recharts 3 with prop-types', [['add', 'recharts@^3'], ['add', 'prop-types']], ['prop-types'], 3)
  await chartCase(host, 'recharts 2', [['remove', 'recharts'], ['remove', 'prop-types'], ['add', 'recharts@^2']], [], 2)
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
} finally {
  await host?.stop()
}
const failed = results.filter((result) => !result.ok)
if (failed.length === 0) rmSync(work, { recursive: true, force: true })
console.log(failed.length === 0 ? 'kit-charts: pass' : `kit-charts: ${String(failed.length)} of ${String(results.length)} failed (work ${work})`)
process.exit(failed.length === 0 ? 0 : 1)
