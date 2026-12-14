#!/usr/bin/env node
/**
 * The rebuild check of the unit react19.move (`kit.gates`): the name of a page build hashes the version of each core
 * package and of react-is. It runs the page gates of @berberine/mcp with no host (`runPageGates` of lib/index.js) on one
 * page bundle (tools/fixtures/page-widget.mjs). Its render check passes and records the folder that it loads.
 * 1. The first install builds the page, keeps the build, and the render check loads that build.
 * 2. An install of the same sources with the same core keeps the same build.
 * 3. One core package changes its version: the core folder of `react` is a copy of the app's `react` with another
 *    version, as after an app update. An install of the same sources builds the page again: a new build name, not a
 *    reused build, and the render check loads the build that the install keeps, the build that is served.
 * Before this rule, step 3 kept the old build, and the render check loaded a new build that the install then removed
 * (the review of PR #180).
 * The shell hash (`skins.foresight`, unit skins.stale_pages): the name of a page build also hashes the files of
 * @berberine/shell and @berberine/widget-kit that a page build reads.
 * 4. The record page-builds.json of the slug folder gives each build its shell hash, the hash of the shell of its core.
 * 5. A copy of the shell with the same files gives the same build: the hash reads the files, not their folder.
 * 6. A copy of the shell with one other token value in dist/tokens/berberine-tokens.css builds the page again.
 * 7. A copy of the shell with one changed part, src/ui/button.tsx, builds the page again.
 * 8. A change of the panel only, src/main-widget/list-row.tsx and its build in dist/widget, keeps the shell hash. A change
 *    of src/ui changes it. The hash does not follow the `exports` of the shell (`skins.foresight`).
 * Prints `page-rebuild: pass` and exits 0 only when each check passes.
 * Needs `corepack pnpm run build:artifacts` first. It starts no host and no app, and writes only in a new folder in
 * $TMPDIR, which it removes when each check passes.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PAGE_CATALOG, writePageWidget } from './fixtures/page-widget.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SLUG = 'page-rebuild'
const work = realpathSync(await mkdtemp(join(tmpdir(), 'berberine-page-rebuild-')))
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
  const kit = realpathSync(join(ROOT, 'berberine/widget-kit'))
  const shell = realpathSync(join(ROOT, 'berberine/shell'))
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
      '@berberine/widget-kit': kit,
      '@berberine/shell': shell,
    },
    extras: {},
    reactIs: folder(shell, 'react-is'),
  }
}

/** The oxlint and tsgolint of @berberine/mcp, as the host gates resolve them. */
function gateTools() {
  const mcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
  const tsgolint = createRequire(mcp.resolve('oxlint-tsgolint/package.json'))
  return {
    oxlint: join(dirname(mcp.resolve('oxlint/package.json')), 'bin', 'oxlint'),
    tsgolint: tsgolint.resolve(`@oxlint-tsgolint/${process.platform}-${process.arch}/tsgolint${process.platform === 'win32' ? '.exe' : ''}`),
  }
}

/**
 * A copy of the shell of the repository in `work/<name>/shell`, with no node_modules and no tsconfig.json, as in the
 * packaged app: the tsconfig.json of the repository extends a file outside the shell. Its node_modules is a link to the
 * node_modules of the shell, and `work/<name>/widget-kit` is a link to widget-kit, so `@source "../widget-kit/src"` of
 * page.css resolves. `change` edits the copy. Gives the folder of the copy.
 */
function shellCopy(name, change) {
  const shell = realpathSync(join(ROOT, 'berberine/shell'))
  const copy = join(work, name, 'shell')
  mkdirSync(dirname(copy), { recursive: true })
  cpSync(shell, copy, { recursive: true, filter: (source) => {
    const parts = source.slice(shell.length).split(/[\\/]/)
    return !parts.includes('node_modules') && source !== join(shell, 'tsconfig.json')
  } })
  symlinkSync(realpathSync(join(shell, 'node_modules')), join(copy, 'node_modules'), 'dir')
  symlinkSync(realpathSync(join(ROOT, 'berberine/widget-kit')), join(work, name, 'widget-kit'), 'dir')
  change?.(copy)
  return copy
}

try {
  const { runPageGates, shellHash } = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/index.js')).href)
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

  // ---- skins.foresight: the shell hash ----
  const record = () => JSON.parse(readFileSync(join(slugDir(), 'page-builds.json'), 'utf8')).builds
  const appShell = await shellHash(kit.core['@berberine/shell'], kit.core['@berberine/widget-kit'])
  const written = record()
  check('the record page-builds.json gives each build the shell hash of its core, and the shell hash is in the name of the build',
    /^[0-9a-f]{64}$/.test(appShell) && written[first.build?.name] === appShell && written[updated.build?.name] === appShell,
    JSON.stringify({ appShell, written }))

  const sameCopy = shellCopy('same-shell')
  const sameShell = await install({ ...kit, core: { ...kit.core, '@berberine/shell': sameCopy } })
  check('a copy of the shell with the same files gives the same build',
    sameShell.failed === undefined && sameShell.build?.name === first.build?.name && sameShell.build.reused === true, JSON.stringify({ first: first.build, sameShell }))

  const token = shellCopy('token-shell', (copy) => {
    const file = join(copy, 'dist/tokens/berberine-tokens.css')
    const text = readFileSync(file, 'utf8')
    const value = /#[0-9A-Fa-f]{6}\b/.exec(text)?.[0]
    if (value === undefined) throw new Error('berberine-tokens.css has no colour value')
    writeFileSync(file, text.replace(value, value.toLowerCase() === '#010203' ? '#030201' : '#010203'))
  })
  const tokenBuild = await install({ ...kit, core: { ...kit.core, '@berberine/shell': token } })
  check('a change of one token value in the shell gives a new build',
    tokenBuild.failed === undefined && tokenBuild.build !== undefined && tokenBuild.build.name !== first.build?.name && !tokenBuild.build.reused
      && record()[tokenBuild.build.name] !== undefined && record()[tokenBuild.build.name] !== appShell,
    JSON.stringify({ first: first.build, tokenBuild, record: record() }))

  const part = shellCopy('part-shell', (copy) => {
    const file = join(copy, 'src/ui/button.tsx')
    writeFileSync(file, `${readFileSync(file, 'utf8')}\n// page-rebuild: a change of one part\n`)
  })
  const partBuild = await install({ ...kit, core: { ...kit.core, '@berberine/shell': part } })
  check('a change of one part of the shell gives a new build',
    partBuild.failed === undefined && partBuild.build !== undefined && ![first.build?.name, tokenBuild.build?.name].includes(partBuild.build.name) && !partBuild.build.reused,
    JSON.stringify({ first: first.build, token: tokenBuild.build, partBuild }))

  // A change of the panel only: its source and its build, as after `build:web`. No page build reads either file.
  const panel = shellCopy('panel-shell', (copy) => {
    const row = join(copy, 'src/main-widget/list-row.tsx')
    writeFileSync(row, `${readFileSync(row, 'utf8')}\n// page-rebuild: a change of the panel only\n`)
    mkdirSync(join(copy, 'dist/widget'), { recursive: true })
    writeFileSync(join(copy, 'dist/widget/page-rebuild-panel.js'), '// page-rebuild: a new build of the panel\n')
  })
  const panelHash = await shellHash(panel, join(work, 'panel-shell', 'widget-kit'))
  const partHash = await shellHash(part, join(work, 'part-shell', 'widget-kit'))
  check('a change of the panel only keeps the shell hash, and a change of src/ui changes it',
    panelHash === appShell && partHash !== appShell, JSON.stringify({ appShell, panelHash, partHash }))
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
}
const failed = results.filter((result) => !result.ok)
if (failed.length === 0) rmSync(work, { recursive: true, force: true })
console.log(failed.length === 0 ? 'page-rebuild: pass' : `page-rebuild: ${String(failed.length)} of ${String(results.length)} failed (work ${work})`)
process.exit(failed.length === 0 ? 0 : 1)
