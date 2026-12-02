#!/usr/bin/env node
/**
 * The one-React check of the unit react19.move (spec react19). Each build runs with its real Vite config and one more
 * plugin that records each module with code in an output chunk:
 * - The shell build: the config deepwidgets/shell/vite.config.ts, with the pages index.html and main.html.
 * - A page build of the page template: the folder page/ of deepwidgets/mcp/widget/template in a staging folder, next
 *   to a node_modules folder with links to the 10 core packages of the app (kit.core), as the gate page-build stages
 *   a page. buildPage of page-build-child.js builds it with the config of that gate.
 * - A page with kit extras: a CLI host with a new DSH_HOME (tools/fixtures/kit-cli.mjs) adds `recharts@^3` and
 *   `prop-types` to its kit, and the chart page of tools/fixtures/chart-page.mjs, which imports both, builds next to the
 *   core and the extras that `folders()` of the kit gives (kit.gates).
 * - A page build of the page template on the core in app.asar.unpacked of a built deepWidgets.app, which the packaged
 *   kit links (packaged_app). The app is DEEPWIDGETS_SMOKE_APP, else the output of package:mac:arm64:unsigned.
 * In each build, the modules of react must come from exactly one package folder, and the modules of react-dom too. Both
 * packages must have version 19. The check finds the package of a module from the nearest package.json with a name. In
 * the page with kit extras, react-is must also come from one folder, the react-is of the app (kit.folder). In
 * app.asar.unpacked, exactly one folder must hold each of react, react-dom, and react-is, each with version 19.
 * Prints `react-copies: pass` and exits 0 only when each check passes.
 * Needs `corepack pnpm run build:artifacts` and `package:mac:arm64:unsigned` first, and the npm registry. A run starts a
 * host: take the machine lock of the smoke checks. It writes only in a new folder in $TMPDIR, and removes that folder at
 * the end.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { buildStaged, stageWith, writeChartPage } from './fixtures/chart-page.mjs'
import { startKitHost } from './fixtures/kit-cli.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SHELL = join(ROOT, 'deepwidgets/shell')
const TEMPLATE = join(ROOT, 'deepwidgets/mcp/widget/template')
const APP = process.env.DEEPWIDGETS_SMOKE_APP ?? join(ROOT, 'apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/mac-arm64/deepWidgets.app')
// The real path, as the gate stages a page: on macOS, $TMPDIR is under /var, a link to /private/var.
const work = realpathSync(await mkdtemp(join(tmpdir(), 'deepwidgets-react-copies-')))
const results = []

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${detail}`}`)
}

/** A plugin that adds the id of each module with rendered code in an output chunk to `modules`. */
function recorder(modules) {
  return {
    name: 'react-copies-recorder',
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue
        for (const [id, info] of Object.entries(item.modules)) if (info.renderedLength > 0) modules.add(id)
      }
    },
  }
}

/** The name, the version, and the real folder of the package of a file: the nearest package.json with a name. */
function packageOf(file) {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    const manifest = join(dir, 'package.json')
    if (existsSync(manifest)) {
      const json = JSON.parse(readFileSync(manifest, 'utf8'))
      if (typeof json.name === 'string') return { name: json.name, version: String(json.version), dir: realpathSync(dir) }
    }
    if (dirname(dir) === dir) return undefined
  }
}

/** Each folder of the package `name` that a module of the build comes from, with its version. */
function copies(modules, name) {
  const found = new Map()
  for (const raw of modules) {
    // A plugin marks a virtual module with \0, and a query names a part of a file, such as ?commonjs-exports.
    const file = (raw.startsWith('\0') ? raw.slice(1) : raw).split('?')[0] ?? raw
    if (!isAbsolute(file) || !existsSync(file)) continue
    const owner = packageOf(file)
    if (owner?.name === name) found.set(owner.dir, owner.version)
  }
  return [...found].map(([dir, version]) => ({ version, dir }))
}

/** Exactly one copy of react and one of react-dom, version 19, each in a folder that `where` accepts. */
function checkCopies(build, modules, where = () => true) {
  for (const name of ['react', 'react-dom']) {
    const found = copies(modules, name)
    check(`${build}: exactly one copy of ${name}, version 19`, found.length === 1 && /^19\./.test(found[0].version) && where(found[0].dir), JSON.stringify(found))
  }
}

/** The real folder of the package `name` that the package folder `from` resolves. */
function folder(from, name) {
  const found = (createRequire(join(from, 'package.json')).resolve.paths(name) ?? []).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`no ${name} from ${from}`)
  return realpathSync(found)
}

/**
 * The real folder of each core package, as `appCoreFolders()` of the kit resolves them from `kit`, the folder of
 * @deepwidgets/widget-kit, and `shell`, the folder of @deepwidgets/shell (kit.core).
 */
function coreFrom(kit, shell) {
  const lang = folder(kit, '@openuidev/react-lang')
  return {
    'react': folder(kit, 'react'),
    'react-dom': folder(kit, 'react-dom'),
    '@types/react': folder(kit, '@types/react'),
    '@types/react-dom': folder(kit, '@types/react-dom'),
    '@openuidev/react-lang': lang,
    'zod': folder(lang, 'zod'),
    '@deepwidgets/widget-kit': realpathSync(kit),
    '@deepwidgets/shell': realpathSync(shell),
    '@quickdrawjs/core': folder(kit, '@quickdrawjs/core'),
    '@quickdrawjs/react': folder(kit, '@quickdrawjs/react'),
  }
}

async function shellBuild() {
  const { build } = await import(pathToFileURL(createRequire(join(SHELL, 'package.json')).resolve('vite')).href)
  const modules = new Set()
  await build({
    root: SHELL,
    configFile: join(SHELL, 'vite.config.ts'),
    logLevel: 'warn',
    plugins: [recorder(modules)],
    build: { outDir: join(work, 'shell'), emptyOutDir: true },
  })
  return modules
}

/** Build the page of `dir` next to the core and the extras of `folders`, and give its modules. */
async function pageBuild(name, dir, folders) {
  const staging = join(work, name, 'staging')
  mkdirSync(staging, { recursive: true })
  stageWith(staging, dir, folders)
  const modules = new Set()
  await buildStaged(ROOT, staging, join(work, name, 'out'), [recorder(modules)])
  return modules
}

/** A page with the kit extras recharts and prop-types: one react, one react-dom, and the react-is of the app. */
async function kitPage() {
  const build = 'a page with kit extras'
  const host = await startKitHost(join(work, 'kit'))
  try {
    for (const spec of ['recharts@^3', 'prop-types']) {
      const answer = await host.kit('add', spec)
      if (!answer.ok) { check(`${build}: kit.add('${spec}') passes`, false, JSON.stringify(answer)); return }
    }
    const answer = await host.kit('folders')
    if (!answer.ok) { check(`${build}: kit.folders() passes`, false, JSON.stringify(answer)); return }
    const dir = join(work, 'kit-page')
    writeChartPage(dir, ['prop-types'])
    const modules = await pageBuild('kit-page', dir, answer.value)
    console.log(`${build} (${Object.keys(answer.value.extras).join(', ')}): ${String(modules.size)} modules`)
    checkCopies(build, modules)
    const reactIs = copies(modules, 'react-is')
    check(`${build}: exactly one copy of react-is, version 19, the react-is of the app`,
      reactIs.length === 1 && /^19\./.test(reactIs[0].version) && reactIs[0].dir === realpathSync(answer.value.reactIs),
      JSON.stringify({ found: reactIs, app: answer.value.reactIs }))
  } finally {
    await host.stop()
  }
}

/** Each folder of the packages `names` in the node_modules folder `modules`, at any depth, with its version. */
function installed(modules, names) {
  const found = Object.fromEntries(names.map((name) => [name, []]))
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const path = join(dir, entry.name)
      if (entry.name.startsWith('@')) { walk(path); continue }
      const manifest = join(path, 'package.json')
      if (existsSync(manifest)) {
        const json = JSON.parse(readFileSync(manifest, 'utf8'))
        if (names.includes(json.name)) found[json.name].push({ version: String(json.version), dir: path })
      }
      if (existsSync(join(path, 'node_modules'))) walk(join(path, 'node_modules'))
    }
  }
  walk(modules)
  return found
}

/** The core in app.asar.unpacked: one react, react-dom, and react-is on disk, and one react in a page build on it. */
async function packagedCore() {
  const build = 'the core in app.asar.unpacked'
  const modules = join(APP, 'Contents', 'Resources', 'app.asar.unpacked', 'dsh', 'node_modules')
  if (!existsSync(modules)) {
    check(`${build}: the app exists`, false, `no ${modules}: build the app with corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned, or set DEEPWIDGETS_SMOKE_APP`)
    return
  }
  const found = installed(modules, ['react', 'react-dom', 'react-is'])
  for (const [name, list] of Object.entries(found)) {
    check(`${build}: exactly one folder of ${name}, version 19`, list.length === 1 && /^19\./.test(list[0].version), JSON.stringify(list))
  }
  const core = coreFrom(join(modules, '@deepwidgets', 'widget-kit'), join(modules, '@deepwidgets', 'shell'))
  const unpacked = realpathSync(modules) + sep
  const page = await pageBuild('packaged', TEMPLATE, { core, extras: {} })
  console.log(`a page build of the page template on ${build}: ${String(page.size)} modules`)
  checkCopies(`a page build of the page template on ${build}`, page, (dir) => dir.startsWith(unpacked))
}

try {
  const shell = await shellBuild()
  console.log(`the shell build: ${String(shell.size)} modules`)
  checkCopies('the shell build', shell)
  const page = await pageBuild('template', TEMPLATE, { core: coreFrom(join(ROOT, 'deepwidgets/widget-kit'), SHELL), extras: {} })
  console.log(`a page build of the page template: ${String(page.size)} modules`)
  checkCopies('a page build of the page template', page)
  await kitPage()
  await packagedCore()
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
} finally {
  rmSync(work, { recursive: true, force: true })
}
const failed = results.filter((result) => !result.ok)
console.log(failed.length === 0 ? 'react-copies: pass' : `react-copies: ${String(failed.length)} of ${String(results.length)} failed`)
process.exit(failed.length === 0 ? 0 : 1)
