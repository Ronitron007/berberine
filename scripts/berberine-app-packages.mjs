import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import yaml from 'js-yaml'
import { berberineTypePackageNames } from './berberine-packages.mjs'

const REPOSITORY = fileURLToPath(new URL('../', import.meta.url))
const { build } = createRequire(join(REPOSITORY, 'berberine/mcp/package.json'))('esbuild')
const HOST = '@deepseek-ai/dsh-desktop-host'
const LOADED_BY_NAME = ['open', '@deepseek-ai/dsh-web-frontend', 'node-addon-require-builtin', '@sentry/node-native-stacktrace']
const OPTIONAL_IMPORTS = new Set(['bufferutil', 'source-map-support', 'utf-8-validate'])
const ASSETS = ['.css', '.html', '.md', '.mp3', '.node', '.png', '.svg', '.ttf', '.wasm', '.webp', '.woff', '.woff2', '.yml']
const ROW_SCHEMA = yaml.DEFAULT_SCHEMA.extend([
  new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: (source) => ({ source }) }),
])

const packageOfImport = (specifier) => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')

export function packageOfPath(path) {
  const parts = path.split(/[\\/]/u)
  return packageOfImport(parts.slice(parts.lastIndexOf('node_modules') + 1).join('/'))
}

export function installedPackages(modules) {
  const found = new Map()
  const visit = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const path = join(folder, entry.name)
      if (entry.name.startsWith('@')) {
        for (const name of readdirSync(path)) add(join(path, name), `${entry.name}/${name}`)
      } else add(path, entry.name)
    }
  }
  const add = (path, name) => {
    found.set(name, [...(found.get(name) ?? []), path])
    if (existsSync(join(path, 'node_modules'))) visit(join(path, 'node_modules'))
  }
  visit(modules)
  return found
}

function rowIds(file) {
  return readFileSync(join(REPOSITORY, 'berberine/trim', file), 'utf8').split('\n')
    .filter((line) => line !== '' && !line.startsWith('#')).map((line) => line.split(' ')[0])
}

function patchFiles(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : patchFiles(join(folder, entry.name))
    return entry.name.endsWith('.patch.yml') ? [join(folder, entry.name)] : []
  })
}

function rowModules(modules, bundles) {
  const names = new Map()
  const collect = (value) => {
    if (typeof value !== 'object' || value === null) return
    if (typeof value.id === 'string' && typeof value.name === 'string' && !names.has(value.id)) names.set(value.id, value.name)
    Object.values(value).forEach(collect)
  }
  for (const file of bundles.flatMap((name) => patchFiles(join(modules, name)))) collect(yaml.load(readFileSync(file, 'utf8'), { schema: ROW_SCHEMA }))
  return rowIds('rows.host.txt').map((id) => {
    const name = names.get(id)
    if (name === undefined) throw new Error(`app packages: no bundle names the module of the row ${id}`)
    return name
  })
}

async function trace(root, entryPoints, platform, missing) {
  const resolver = {
    name: 'record-missing-imports',
    setup({ onResolve, resolve }) {
      onResolve({ filter: /.*/ }, async ({ path, pluginData, ...args }) => {
        if (pluginData === 'resolved') return undefined
        const result = await resolve(path, { kind: args.kind, importer: args.importer, resolveDir: args.resolveDir, pluginData: 'resolved' })
        if (result.errors.length === 0) return result
        if (!OPTIONAL_IMPORTS.has(path)) missing.add(`${path} (from ${args.importer === '' ? 'the kept rows' : relative(root, args.importer)})`)
        return { path, external: true }
      })
    },
  }
  const { metafile } = await build({
    absWorkingDir: root, bundle: true, entryPoints, format: 'esm', loader: Object.fromEntries(ASSETS.map((extension) => [extension, 'empty'])),
    logLevel: 'silent', metafile: true, outdir: join(root, 'trace'), platform, plugins: [resolver], target: 'esnext', write: false,
  })
  return Object.keys(metafile.inputs)
}

export async function traceAppPackages(runtime, target) {
  const root = realpathSync(runtime)
  const modules = join(root, 'node_modules')
  const { PROFILE_TEMPLATES } = await import(pathToFileURL(join(modules, '@deepseek-ai/dsh-official-bundles/lib/index.js')).href)
  const { bundles } = PROFILE_TEMPLATES.web
  const installed = installedPackages(modules)
  const manifest = (name) => {
    const path = join(modules, name, 'package.json')
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined
  }
  const missing = new Set()
  const rows = rowModules(modules, bundles)
  const clients = rowIds('rows.client.txt')
  const clientFiles = clients.flatMap((name) => {
    const folder = join(modules, name, 'lib')
    return existsSync(folder) ? readdirSync(folder).filter((file) => /^client.*\.js$/u.test(file)).map((file) => join(folder, file)) : []
  })
  const inputs = (await Promise.all([
    trace(root, [...new Set(rows), ...['index', 'cli'].map((name) => join(modules, HOST, 'lib', `${name}.js`))], 'node', missing),
    trace(root, clientFiles, 'browser', missing),
  ])).flat()
  const kept = new Set([
    ...inputs.map((path) => packageOfPath(path.split(sep).join('/'))), ...await berberineTypePackageNames(root, target),
    ...bundles, ...rows.map(packageOfImport), ...clients,
  ])
  const keepWithDependencies = (name, seen = new Set()) => {
    const value = manifest(name)
    if (value === undefined || seen.has(name)) return
    seen.add(name)
    kept.add(name)
    for (const dependency of Object.keys({ ...value.dependencies, ...value.optionalDependencies })) keepWithDependencies(dependency, seen)
  }
  for (const name of LOADED_BY_NAME) {
    if (manifest(name) === undefined) missing.add(`${name} (loaded by name)`)
    keepWithDependencies(name)
  }
  for (const name of [...kept]) {
    for (const dependency of Object.keys(manifest(name)?.optionalDependencies ?? {})) {
      const value = manifest(dependency)
      if (value?.os !== undefined || value?.cpu !== undefined) kept.add(dependency)
    }
  }
  return { kept, missing: [...missing].sort(), unused: [...installed.keys()].filter((name) => !kept.has(name)).sort() }
}
