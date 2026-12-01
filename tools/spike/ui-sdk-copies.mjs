#!/usr/bin/env node
/**
 * Spike `ui_sdk_spike.openui` (not a check): the copies and the sizes of three builds, with the recorder of
 * tools/react-copies.mjs. It needs no host.
 * - The shell build: deepwidgets/shell/vite.config.ts.
 * - The page template: the folder page/ of deepwidgets/mcp/widget/template, staged next to the 8 core packages
 *   (kit.core), built by buildPage of page-build-child.js with the config of the gate page-build.
 * - The agent page of tools/spike/ui-sdk-select.mjs: the template page with an agent library that extends the shell
 *   library and imports @deepwidgets/shell/ui/ui-sdk-select.tsx.
 * With SHELL=<folder>, the template page builds on that shell folder instead (a copy of the shell of main).
 * For each build it prints the folders of react, react-dom, @ui-sdk/core, and @ui-sdk/react, the size of each package
 * in the start load and in the lazy chunks, and the start load of the html (each file that it names, gzip level 9).
 * Usage: node tools/spike/ui-sdk-copies.mjs <output folder>
 */
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { buildStaged, stageWith } from '../fixtures/chart-page.mjs'
import { PAGE_LIBRARY } from './ui-sdk-select.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SHELL = process.env.SHELL_DIR ?? join(ROOT, 'deepwidgets/shell')
const TEMPLATE = join(ROOT, 'deepwidgets/mcp/widget/template')
if (process.argv[2] === undefined) throw new Error('usage: ui-sdk-copies.mjs <output folder>')
mkdirSync(process.argv[2], { recursive: true })
// The real path, as the gate stages a page: on macOS, $TMPDIR is under /var, a link to /private/var.
const work = realpathSync(process.argv[2])
const NAMES = ['react', 'react-dom', 'react-is', '@ui-sdk/core', '@ui-sdk/react', '@openuidev/react-lang', '@openuidev/lang-core', 'zod', '@radix-ui', 'recharts']

/** A recorder: for each chunk, its file, whether it is in the start load, and the rendered length of each module. */
function recorder(chunks) {
  return {
    name: 'ui-sdk-copies-recorder',
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue
        chunks.push({ file: item.fileName, isEntry: item.isEntry, imports: item.imports, modules: Object.entries(item.modules).map(([id, info]) => [id, info.renderedLength]) })
      }
    },
  }
}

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

/** The chunks of the start load of the entry `entryFile`: the entry and its static imports, at any depth. */
function startChunks(chunks, entryFile) {
  const byFile = new Map(chunks.map((chunk) => [chunk.file, chunk]))
  const seen = new Set()
  const walk = (file) => { if (seen.has(file)) return; seen.add(file); for (const next of byFile.get(file)?.imports ?? []) walk(next) }
  walk(entryFile)
  return seen
}

function census(name, chunks, entryFile) {
  const start = startChunks(chunks, entryFile)
  const copies = {}
  const sizes = {}
  for (const chunk of chunks) {
    for (const [raw, length] of chunk.modules) {
      if (length === 0) continue
      const file = (raw.startsWith('\0') ? raw.slice(1) : raw).split('?')[0] ?? raw
      if (!isAbsolute(file) || !existsSync(file)) continue
      const owner = packageOf(file)
      if (owner === undefined) continue
      const key = NAMES.find((item) => owner.name === item || owner.name.startsWith(`${item}/`)) ?? 'other'
      if (key !== 'other') {
        copies[key] ??= {}
        copies[key][owner.dir] = owner.version
      }
      sizes[key] ??= { start: 0, lazy: 0 }
      sizes[key][start.has(chunk.file) ? 'start' : 'lazy'] += length
    }
  }
  return { name, copies: Object.fromEntries(Object.entries(copies).map(([key, dirs]) => [key, Object.entries(dirs).map(([dir, version]) => `${version} ${dir.replace(ROOT, '')}`)])), sizes }
}

function startLoad(dir, html, base) {
  const text = readFileSync(join(dir, html), 'utf8')
  const refs = [...text.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]).filter((ref) => ref.startsWith(base))
  let raw = 0
  let gzip = 0
  for (const ref of refs) {
    const bytes = readFileSync(join(dir, ref.slice(base.length)))
    raw += bytes.length
    gzip += gzipSync(bytes, { level: 9 }).length
  }
  return { files: refs.length, raw, gzip }
}

function folder(from, name) {
  const found = (createRequire(join(from, 'package.json')).resolve.paths(name) ?? []).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`no ${name} from ${from}`)
  return realpathSync(found)
}

function core(shell) {
  const kit = join(ROOT, 'deepwidgets/widget-kit')
  const lang = folder(kit, '@openuidev/react-lang')
  return {
    'react': folder(kit, 'react'), 'react-dom': folder(kit, 'react-dom'), '@types/react': folder(kit, '@types/react'),
    '@types/react-dom': folder(kit, '@types/react-dom'), '@openuidev/react-lang': lang, 'zod': folder(lang, 'zod'),
    '@deepwidgets/widget-kit': realpathSync(kit), '@deepwidgets/shell': realpathSync(shell),
  }
}

async function shellBuild() {
  const { build } = await import(pathToFileURL(createRequire(join(SHELL, 'package.json')).resolve('vite')).href)
  const chunks = []
  const outDir = join(work, 'shell')
  await build({ root: SHELL, configFile: join(SHELL, 'vite.config.ts'), logLevel: 'warn', plugins: [recorder(chunks)], build: { outDir, emptyOutDir: true } })
  const entry = chunks.find((chunk) => chunk.isEntry && /^assets\/index-/.test(chunk.file))?.file
  return { ...census('the shell build (index.html)', chunks, entry), load: startLoad(outDir, 'index.html', '/widget/') }
}

async function pageBuild(name, dir) {
  const staging = join(work, name, 'staging')
  mkdirSync(staging, { recursive: true })
  stageWith(staging, dir, { core: core(SHELL), extras: {} })
  const chunks = []
  const outDir = join(work, name, 'out')
  await buildStaged(ROOT, staging, outDir, [recorder(chunks)])
  const entry = chunks.find((chunk) => chunk.isEntry)?.file
  return { ...census(`a page build of ${name}`, chunks, entry), load: startLoad(outDir, 'index.html', '/widget/chart-check/') }
}

function writeAgentPage(dir) {
  cpSync(join(TEMPLATE, 'page'), join(dir, 'page'), { recursive: true })
  writeFileSync(join(dir, 'page', 'child.tsx'), readFileSync(join(TEMPLATE, 'page', 'child.tsx'), 'utf8').replaceAll('__SLUG__', 'uisdk-page'))
  writeFileSync(join(dir, 'page', 'library.tsx'), PAGE_LIBRARY)
  return dir
}

const results = []
if (process.env.SHELL_DIR === undefined) results.push(await shellBuild())
results.push(await pageBuild('template', TEMPLATE))
if (process.env.SHELL_DIR === undefined) results.push(await pageBuild('agent-page', writeAgentPage(join(work, 'agent-src'))))
writeFileSync(join(work, 'copies.json'), `${JSON.stringify(results, null, 1)}\n`)
console.log(JSON.stringify(results, null, 1))
