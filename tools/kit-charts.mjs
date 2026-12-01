#!/usr/bin/env node
/**
 * The kit chart check of the unit react19.move (spec `react19`, `kit.folder`). It starts a CLI host with a new DSH_HOME
 * and the pnpm of the app (tools/fixtures/kit-cli.mjs), and changes its widget kit:
 * - The kit adds the extras `recharts@^3` and `prop-types`. Each package of the kit that needs react-is must get the
 *   copy of the app, which `core/react-is` links. A chart page that imports both extras builds with the config of the
 *   gate page-build, and in jsdom each bar must have the fill of its Cell (tools/fixtures/chart-page.mjs).
 * - The kit removes both extras and adds `recharts@^2`. The same checks run on a chart page with that extra.
 * Without the link, `recharts` with `prop-types` got react-is 16.13.1 and its cells lost their fill, and `recharts` 2 got
 * 18.3.1 and drew no bar (the review of PR #180).
 * Prints `kit-charts: pass` and exits 0 only when each check passes. Needs `corepack pnpm run build:artifacts` first and
 * the npm registry. A run starts a host: take the machine lock of the smoke checks.
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildStaged, CHART_FILLS, renderedFills, stageWith, writeChartPage } from './fixtures/chart-page.mjs'
import { startKitHost } from './fixtures/kit-cli.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const work = realpathSync(await mkdtemp(join(tmpdir(), 'deepwidgets-kit-charts-')))
const results = []

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 1200)}`}`)
}

const versionOf = (folder) => JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).version

/** The real folder of the react-is that the installed package in `folder` resolves, or undefined. */
function reactIsOf(folder) {
  // pnpm puts the dependencies of a package next to it, in the node_modules folder of its store entry.
  const sibling = join(folder, '..', 'react-is')
  return existsSync(join(sibling, 'package.json')) ? realpathSync(sibling) : undefined
}

/**
 * Change the kit with `changes`, then check the extras of the kit and a chart page that imports `imports`. `label` names
 * the case in the output.
 */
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
  // recharts 2 needs react-is through react-smooth and prop-types too; each copy must be the copy of the app.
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
