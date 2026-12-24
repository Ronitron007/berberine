#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { buildStaged, stageWith } from './fixtures/chart-page.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SHELL = join(ROOT, 'berberine/shell')
const TEMPLATE = join(ROOT, 'berberine/mcp/widget/template')
const PINNED = JSON.parse(readFileSync(join(SHELL, 'package.json'), 'utf8')).dependencies
const UI_SDK = ['@ui-sdk/core', '@ui-sdk/react']
const CODE_MIRROR = /^@(?:codemirror|lezer)\//u
const CONTROL_PARTS = ['select', 'combobox', 'slider', 'dialog', 'popover']
const PAGE_ONLY = [/\/berberine\/shell\/src\/ui\/image-upload(?:\.tsx|\/)/u, /\/@ui-sdk\/(?:core|react)\/dist\/(?:.*\/)?file-input/u]
const work = realpathSync(await mkdtemp(join(tmpdir(), 'berberine-ui-sdk-load-')))
const results = []

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 1200)}`}`)
}

function recorder(chunks) {
  return {
    name: 'ui-sdk-load-recorder',
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue
        const modules = Object.entries(item.modules).filter(([, info]) => info.renderedLength > 0).map(([id]) => id)
        chunks.push({ file: item.fileName, imports: item.imports, modules })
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

function ownerOf(raw) {
  const file = (raw.startsWith('\0') ? raw.slice(1) : raw).split('?')[0] ?? raw
  if (!isAbsolute(file) || !existsSync(file)) return undefined
  return packageOf(file)
}

function copies(chunks, name) {
  const found = new Map()
  for (const chunk of chunks) {
    for (const id of chunk.modules) {
      const owner = ownerOf(id)
      if (owner?.name === name) found.set(owner.dir, owner.version)
    }
  }
  return [...found].map(([dir, version]) => ({ version, dir }))
}

function startLoad(chunks, outDir, html, base) {
  const text = readFileSync(join(outDir, html), 'utf8')
  const named = [...text.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]).filter((ref) => ref.startsWith(base)).map((ref) => ref.slice(base.length))
  const byFile = new Map(chunks.map((chunk) => [chunk.file, chunk]))
  const files = new Set()
  const walk = (file) => {
    if (files.has(file)) return
    files.add(file)
    for (const next of byFile.get(file)?.imports ?? []) walk(next)
  }
  for (const file of named) walk(file)
  return [...files]
}

function sizeOf(outDir, files) {
  const all = files.map((file) => readFileSync(join(outDir, file)))
  return { raw: all.reduce((sum, bytes) => sum + bytes.length, 0), gzip: all.reduce((sum, bytes) => sum + gzipSync(bytes, { level: 9 }).length, 0) }
}
const kb = ({ raw, gzip }) => `${(raw / 1024).toFixed(1)} KB (${(gzip / 1024).toFixed(1)} KB gzip)`

function codeMirror(chunks) {
  const found = new Map()
  for (const chunk of chunks) {
    for (const id of chunk.modules) {
      const owner = ownerOf(id)
      if (owner === undefined || !CODE_MIRROR.test(owner.name)) continue
      if (!found.has(owner.dir)) found.set(owner.dir, { name: owner.name, version: owner.version, files: new Set() })
      found.get(owner.dir).files.add(chunk.file)
    }
  }
  return [...found.values()]
}

function checkBuild(build, chunks, outDir, pages, base) {
  for (const name of UI_SDK) {
    const found = copies(chunks, name)
    check(`${build}: exactly one copy of ${name}, version ${String(PINNED[name])}`, found.length === 1 && found[0].version === PINNED[name], JSON.stringify(found))
  }
  const carried = codeMirror(chunks).map(({ name }) => name)
  check(`${build}: no module of CodeMirror, also in no lazy chunk`, carried.length === 0, JSON.stringify(carried))
  const unasked = [...new Set(chunks.flatMap((chunk) => chunk.modules).filter((id) => PAGE_ONLY.some((pattern) => pattern.test(id))))]
  check(`${build}: no module of ImageUpload, which the page does not use, also in no lazy chunk`, unasked.length === 0, JSON.stringify(unasked))
  const byFile = new Map(chunks.map((chunk) => [chunk.file, chunk]))
  const starts = new Set(pages.flatMap((html) => startLoad(chunks, outDir, html, base)))
  const partChunks = CONTROL_PARTS.map((name) => {
    const suffix = `/berberine/shell/src/ui/${name}.tsx`
    return { name, files: chunks.filter((chunk) => chunk.modules.some((id) => id.split('?')[0].endsWith(suffix))).map((chunk) => chunk.file) }
  })
  for (const { name, files } of partChunks) {
    check(`${build}: the part ui/${name}.tsx is in exactly one chunk, out of the start load`, files.length === 1 && !starts.has(files[0]), JSON.stringify(files))
  }
  const distinct = new Set(partChunks.map(({ files }) => files[0]))
  check(`${build}: each control part has its own lazy chunk`, distinct.size === CONTROL_PARTS.length && !distinct.has(undefined), JSON.stringify(partChunks))
  for (const html of pages) {
    const files = startLoad(chunks, outDir, html, base)
    const scripts = files.filter((file) => byFile.has(file))
    const loaded = new Set()
    for (const file of scripts) {
      for (const id of byFile.get(file).modules) {
        const owner = ownerOf(id)
        if (owner?.name.startsWith('@ui-sdk/') === true) loaded.add(`${owner.name}@${owner.version} in ${file}`)
      }
    }
    console.log(`${build}, ${html}: start load ${String(files.length)} files, ${kb(sizeOf(outDir, files))}: ${files.join(', ')}`)
    check(`${build}, ${html}: the start load has no module of @ui-sdk/*`, scripts.length > 0 && loaded.size === 0,
      scripts.length === 0 ? `the html names no chunk under ${base}` : JSON.stringify([...loaded]))
  }
}

function folder(from, name) {
  const found = (createRequire(join(from, 'package.json')).resolve.paths(name) ?? []).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`no ${name} from ${from}`)
  return realpathSync(found)
}

function coreFrom(kit, shell) {
  const lang = folder(kit, '@openuidev/react-lang')
  return {
    'react': folder(kit, 'react'),
    'react-dom': folder(kit, 'react-dom'),
    '@types/react': folder(kit, '@types/react'),
    '@types/react-dom': folder(kit, '@types/react-dom'),
    '@openuidev/react-lang': lang,
    'zod': folder(lang, 'zod'),
    '@berberine/widget-kit': realpathSync(kit),
    '@berberine/shell': realpathSync(shell),
  }
}

async function shellBuild() {
  const { build } = await import(pathToFileURL(createRequire(join(SHELL, 'package.json')).resolve('vite')).href)
  const chunks = []
  const outDir = join(work, 'shell')
  await build({
    root: SHELL,
    configFile: join(SHELL, 'vite.config.ts'),
    logLevel: 'warn',
    plugins: [recorder(chunks)],
    build: { outDir, emptyOutDir: true },
  })
  checkBuild('the shell build', chunks, outDir, ['index.html', 'main.html'], '/widget/')
  checkLooks(chunks, outDir)
}

const LOOK_LAZY = [
  ['the icon set (dynamicIconImports and DynamicIcon of lucide-react)', /\/lucide-react\/dist\/esm\/(?:dynamicIconImports|DynamicIcon)\.js$/u],
  ['react-colorful', /\/react-colorful\//u],
  ['the pickers (main-widget/look-pickers.tsx)', /\/berberine\/shell\/src\/main-widget\/look-pickers\.tsx$/u],
]

function checkLooks(chunks, outDir) {
  const starts = new Set(startLoad(chunks, outDir, 'main.html', '/widget/'))
  for (const [name, pattern] of LOOK_LAZY) {
    const files = chunks.filter((chunk) => chunk.modules.some((id) => pattern.test(id.split('?')[0]))).map((chunk) => chunk.file)
    check(`the shell build, main.html: ${name} is in a lazy chunk, out of the start load`, files.length > 0 && files.every((file) => !starts.has(file)), JSON.stringify(files))
  }
}

const PAGE_BASE = '/widget/chart-check/'

async function buildTemplate(name, change = () => {}) {
  const staging = join(work, name, 'staging')
  mkdirSync(staging, { recursive: true })
  stageWith(staging, TEMPLATE, { core: coreFrom(join(ROOT, 'berberine/widget-kit'), SHELL), extras: {} })
  change(join(staging, 'page'))
  const chunks = []
  const outDir = join(work, name, 'out')
  await buildStaged(ROOT, staging, outDir, [recorder(chunks)])
  return { chunks, outDir, start: startLoad(chunks, outDir, 'index.html', PAGE_BASE) }
}

async function templateBuild() {
  const built = await buildTemplate('template')
  checkBuild('a page build of the page template', built.chunks, built.outDir, ['index.html'], PAGE_BASE)
  return built
}

async function codeBuild(plain) {
  const build = 'a page build with a CodeEditor'
  const { chunks, outDir, start } = await buildTemplate('code', (page) => {
    const library = join(page, 'library.tsx')
    const before = readFileSync(library, 'utf8')
    const stat = `        <Stat label="Count" value={props.count?.toLocaleString() ?? '–'} note={refusal} />\n`
    const after = before.replace(stat, `${stat}        <CodeEditor label="Code" value={String(props.count)} language="ts" />\n`)
    if (after === before) throw new Error('the Counter of the page template changed')
    writeFileSync(library, `import { CodeEditor } from '@berberine/shell/ui/code-editor.tsx'\n${after}`)
  })
  const found = codeMirror(chunks)
  const twice = found.filter((one) => found.some((other) => other !== one && other.name === one.name))
  check(`${build}: exactly one copy of each CodeMirror package`, found.length > 0 && twice.length === 0, JSON.stringify(twice.map(({ name, version }) => `${name}@${version}`)))
  for (const name of Object.keys(PINNED).filter((one) => CODE_MIRROR.test(one))) {
    const version = found.find((one) => one.name === name)?.version
    check(`${build}: it has ${name}, the version that the shell pins`, /^\d+\.\d+\.\d+$/u.test(PINNED[name]) && version === PINNED[name], `${String(version)}, pinned ${String(PINNED[name])}`)
  }
  const languages = found.filter(({ name }) => /^@codemirror\/(?:lang-|legacy-modes$)/u.test(name))
  const early = languages.filter(({ files }) => [...files].some((file) => start.includes(file))).map(({ name }) => name)
  check(`${build}: each of the ${String(languages.length)} language packages is out of the start load`, languages.length > 0 && early.length === 0, JSON.stringify(early))
  const [with_, without] = [sizeOf(outDir, start), sizeOf(plain.outDir, plain.start)]
  const lazy = [...new Set(found.flatMap(({ files }) => [...files]))].filter((file) => !start.includes(file))
  console.log(`${build}: the CodeEditor adds ${kb({ raw: with_.raw - without.raw, gzip: with_.gzip - without.gzip })} to the start load, and ${String(lazy.length)} lazy chunks of ${kb(sizeOf(outDir, lazy))}, one or a few for each language`)
}

try {
  for (const name of UI_SDK) check(`berberine/shell/package.json pins ${name} to one exact version`, /^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(String(PINNED[name])), String(PINNED[name]))
  await shellBuild()
  await codeBuild(await templateBuild())
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
} finally {
  rmSync(work, { recursive: true, force: true })
}
const failed = results.filter((result) => !result.ok)
console.log(failed.length === 0 ? 'ui-sdk-load: pass' : `ui-sdk-load: ${String(failed.length)} of ${String(results.length)} failed`)
process.exit(failed.length === 0 ? 0 : 1)
