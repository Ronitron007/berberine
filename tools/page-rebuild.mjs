#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PAGE_CATALOG, writePageWidget } from './fixtures/page-widget.mjs'
import { appKit, gateTools } from './fixtures/page-gates.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SLUG = 'page-rebuild'
const work = realpathSync(await mkdtemp(join(tmpdir(), 'berberine-page-rebuild-')))
const results = []

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 1200)}`}`)
}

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

  const react = join(work, 'app-update', 'node_modules', 'react')
  cpSync(kit.core.react, react, { recursive: true, dereference: true })
  const manifest = JSON.parse(readFileSync(join(react, 'package.json'), 'utf8'))
  writeFileSync(join(react, 'package.json'), `${JSON.stringify({ ...manifest, version: `${String(manifest.version)}-update.1` }, null, 2)}\n`)
  const updated = await install({ ...kit, core: { ...kit.core, react } })
  check('after a change of the version of a core package, an install of the same sources builds the page again, keeps the new build, and the render check loads the build that is served',
    updated.failed === undefined && updated.build !== undefined && updated.build.name !== first.build?.name && !updated.build.reused
      && existsSync(join(slugDir(), updated.build.name)) && updated.loaded.length === 1 && updated.loaded[0] === join(slugDir(), `${updated.build.name}.tmp`),
    JSON.stringify({ first: first.build, updated }))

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
