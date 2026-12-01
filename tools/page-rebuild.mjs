#!/usr/bin/env node
/**
 * The rebuild check of the unit react19.move (`kit.gates`): the name of a page build hashes the version of each core
 * package and of react-is. It runs the page gates of @deepwidgets/mcp with no host (`runPageGates` of lib/index.js) on one
 * page bundle (tools/fixtures/page-widget.mjs). Its render check passes and records the folder that it loads.
 * 1. The first install builds the page, keeps the build, and the render check loads that build.
 * 2. An install of the same sources with the same core keeps the same build.
 * 3. One core package changes its version: the core folder of `react` is a copy of the app's `react` with another
 *    version, as after an app update. An install of the same sources builds the page again: a new build name, not a
 *    reused build, and the render check loads the build that the install keeps, the build that is served.
 * Before this rule, step 3 kept the old build, and the render check loaded a new build that the install then removed
 * (the review of PR #180). Prints `page-rebuild: pass` and exits 0 only when each check passes.
 * Needs `corepack pnpm run build:artifacts` first. It starts no host and no app, and writes only in a new folder in
 * $TMPDIR, which it removes when each check passes.
 */
import { cpSync, existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PAGE_CATALOG, writePageWidget } from './fixtures/page-widget.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SLUG = 'page-rebuild'
const work = realpathSync(await mkdtemp(join(tmpdir(), 'deepwidgets-page-rebuild-')))
const results = []

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 1200)}`}`)
}

/** The real folder of the package `name` that the package folder `from` resolves. */
function folder(from, name) {
  const found = (createRequire(join(from, 'package.json')).resolve.paths(name) ?? []).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`no ${name} from ${from}`)
  return realpathSync(found)
}

/** The kit of the page gates as `folders()` of the service `kit` gives it: the core and react-is of the app, no extra. */
function appKit() {
  const kit = realpathSync(join(ROOT, 'deepwidgets/widget-kit'))
  const shell = realpathSync(join(ROOT, 'deepwidgets/shell'))
  const lang = folder(kit, '@openuidev/react-lang')
  return {
    version: 1,
    core: {
      'react': folder(kit, 'react'),
      'react-dom': folder(kit, 'react-dom'),
      '@types/react': folder(kit, '@types/react'),
      '@types/react-dom': folder(kit, '@types/react-dom'),
      '@openuidev/react-lang': lang,
      'zod': folder(lang, 'zod'),
      '@deepwidgets/widget-kit': kit,
      '@deepwidgets/shell': shell,
    },
    extras: {},
    reactIs: folder(shell, 'react-is'),
  }
}

/** The oxlint and tsgolint of @deepwidgets/mcp, as the host gates resolve them. */
function gateTools() {
  const mcp = createRequire(join(ROOT, 'deepwidgets/mcp/package.json'))
  const tsgolint = createRequire(mcp.resolve('oxlint-tsgolint/package.json'))
  return {
    oxlint: join(dirname(mcp.resolve('oxlint/package.json')), 'bin', 'oxlint'),
    tsgolint: tsgolint.resolve(`@oxlint-tsgolint/${process.platform}-${process.arch}/tsgolint${process.platform === 'win32' ? '.exe' : ''}`),
  }
}

try {
  const { runPageGates } = await import(pathToFileURL(join(ROOT, 'deepwidgets/mcp/lib/index.js')).href)
  const bundle = writePageWidget(join(work, 'bundle'), SLUG)
  const folders = { slugDir: join(work, 'profile', SLUG), stagingRoot: join(work, 'profile', '.page-staging') }
  const loaded = []
  const renderCheck = async (request) => {
    loaded.push(request.pageDir)
    return { ok: true, diagnostics: [], warnings: [] }
  }
  const input = { slug: SLUG, program: '', catalog: PAGE_CATALOG, answers: {} }
  const install = async (kit) => {
    const before = loaded.length
    const outcome = await runPageGates(bundle, input, gateTools(), renderCheck, folders, kit)
    const failed = outcome.gates.find((gate) => !gate.ok)
    return { build: outcome.build, failed, loaded: loaded.slice(before) }
  }
  const slugDir = () => realpathSync(folders.slugDir)
  const kit = appKit()

  const first = await install(kit)
  check('the first install passes the page gates, keeps a new build, and the render check loads that build',
    first.failed === undefined && first.build !== undefined && !first.build.reused && existsSync(join(slugDir(), first.build.name))
      && first.loaded.length === 1 && first.loaded[0] === join(slugDir(), `${first.build.name}.tmp`),
    JSON.stringify(first))

  const same = await install(kit)
  check('an install of the same sources with the same core keeps the same build',
    same.failed === undefined && same.build?.name === first.build?.name && same.build?.reused === true, JSON.stringify(same))

  // An app update: the core folder of react is a copy with another version. Vite reads CommonJS only in node_modules.
  const react = join(work, 'app-update', 'node_modules', 'react')
  cpSync(kit.core.react, react, { recursive: true, dereference: true })
  const manifest = JSON.parse(readFileSync(join(react, 'package.json'), 'utf8'))
  writeFileSync(join(react, 'package.json'), `${JSON.stringify({ ...manifest, version: `${String(manifest.version)}-update.1` }, null, 2)}\n`)
  const updated = await install({ ...kit, core: { ...kit.core, react } })
  check('after a change of the version of a core package, an install of the same sources builds the page again, keeps the new build, and the render check loads the build that is served',
    updated.failed === undefined && updated.build !== undefined && updated.build.name !== first.build?.name && !updated.build.reused
      && existsSync(join(slugDir(), updated.build.name)) && updated.loaded.length === 1 && updated.loaded[0] === join(slugDir(), `${updated.build.name}.tmp`),
    JSON.stringify({ first: first.build, updated }))
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
}
const failed = results.filter((result) => !result.ok)
if (failed.length === 0) rmSync(work, { recursive: true, force: true })
console.log(failed.length === 0 ? 'page-rebuild: pass' : `page-rebuild: ${String(failed.length)} of ${String(results.length)} failed (work ${work})`)
process.exit(failed.length === 0 ? 0 : 1)
