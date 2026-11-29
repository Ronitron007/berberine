#!/usr/bin/env node
/**
 * The one-React check of the unit react19.move (spec react19). Two builds run with their real Vite config and one more
 * plugin that records each module with code in an output chunk:
 * - The shell build: the config deepwidgets/shell/vite.config.ts, with the pages index.html and main.html.
 * - A page build of the page template: the folder page/ of deepwidgets/mcp/widget/template in a staging folder, next
 *   to a node_modules folder with links to the 8 core packages of the app (kit.core), as the gate page-build stages
 *   a page. buildPage of page-build-child.js builds it with the config of that gate.
 * In each build, the modules of react must come from exactly one package folder, and the modules of react-dom too.
 * Both packages must have version 19. The check finds the package of a module from the nearest package.json with a
 * name. Prints `react-copies: pass` and exits 0 only when each check passes.
 * Needs `corepack pnpm run build:artifacts` first. It starts no host and no app. It writes only in a new folder in
 * $TMPDIR, and removes that folder at the end.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SHELL = join(ROOT, 'deepwidgets/shell')
const TEMPLATE = join(ROOT, 'deepwidgets/mcp/widget/template')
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

function checkCopies(build, modules) {
  for (const name of ['react', 'react-dom']) {
    const found = copies(modules, name)
    check(`${build}: exactly one copy of ${name}, version 19`, found.length === 1 && /^19\./.test(found[0].version), JSON.stringify(found))
  }
}

/** The real folder of each core package in the app, as the kit links them (kit.core, appCoreFolders of the kit). */
function appCore() {
  const kit = realpathSync(join(ROOT, 'deepwidgets/widget-kit'))
  const folder = (from, name) => {
    const found = (createRequire(join(from, 'package.json')).resolve.paths(name) ?? []).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')))
    if (found === undefined) throw new Error(`no ${name} from ${from}`)
    return realpathSync(found)
  }
  const lang = folder(kit, '@openuidev/react-lang')
  return {
    'react': folder(kit, 'react'),
    'react-dom': folder(kit, 'react-dom'),
    '@types/react': folder(kit, '@types/react'),
    '@types/react-dom': folder(kit, '@types/react-dom'),
    '@openuidev/react-lang': lang,
    'zod': folder(lang, 'zod'),
    '@deepwidgets/widget-kit': kit,
    '@deepwidgets/shell': realpathSync(SHELL),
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

async function pageBuild() {
  const staging = join(work, 'staging')
  cpSync(join(TEMPLATE, 'page'), join(staging, 'page'), { recursive: true })
  for (const [name, folder] of Object.entries(appCore())) {
    const link = join(staging, 'node_modules', name)
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(folder, link, 'dir')
  }
  mkdirSync(join(staging, 'env'))
  const { buildPage, newFindings } = await import(pathToFileURL(join(ROOT, 'deepwidgets/mcp/lib/page-build-child.js')).href)
  // The fences only give warnings, so the lists of allowed imports do not change the build.
  const job = {
    root: join(staging, 'page'),
    modules: join(staging, 'node_modules'),
    outDir: join(work, 'page'),
    base: '/widget/react-copies/',
    emptyDir: join(staging, 'env'),
    cacheDir: join(staging, 'vite-cache'),
    allowed: [],
    allowedPrefixes: [],
  }
  const modules = new Set()
  await buildPage(job, newFindings(), new Set(), [recorder(modules)])
  return modules
}

try {
  const shell = await shellBuild()
  console.log(`the shell build: ${String(shell.size)} modules`)
  checkCopies('the shell build', shell)
  const page = await pageBuild()
  console.log(`a page build of the page template: ${String(page.size)} modules`)
  checkCopies('a page build of the page template', page)
} finally {
  rmSync(work, { recursive: true, force: true })
}
const failed = results.filter((result) => !result.ok)
console.log(failed.length === 0 ? 'react-copies: pass' : `react-copies: ${String(failed.length)} of ${String(results.length)} failed`)
process.exit(failed.length === 0 ? 0 : 1)
