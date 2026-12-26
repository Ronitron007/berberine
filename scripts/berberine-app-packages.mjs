import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, join, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import yaml from 'js-yaml'
import { berberineTypePackageNames } from './berberine-packages.mjs'

const REPOSITORY = fileURLToPath(new URL('../', import.meta.url))
const { build } = createRequire(join(REPOSITORY, 'berberine/mcp/package.json'))('esbuild')
const HOST = '@deepseek-ai/dsh-desktop-host'
const LOADED_BY_NAME = ['open', '@deepseek-ai/dsh-web-frontend', 'node-addon-require-builtin', '@sentry/node-native-stacktrace']
const ASSETS = ['.html', '.md', '.mp3', '.node', '.png', '.svg', '.ttf', '.wasm', '.webp', '.woff', '.woff2', '.yml']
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
        for (const inner of readdirSync(path, { withFileTypes: true })) if (inner.isDirectory() && !inner.name.startsWith('.')) add(join(path, inner.name), `${entry.name}/${inner.name}`)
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

function isPlatformPackage(folders = []) {
  return folders.some((folder) => {
    const { os, cpu } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
    return os !== undefined || cpu !== undefined
  })
}

function rowIds(file) {
  return readFileSync(join(REPOSITORY, 'berberine/trim', file), 'utf8').split(/\r?\n/u)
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
    if (typeof value.id === 'string' && typeof value.name === 'string') names.set(value.id, new Set([...(names.get(value.id) ?? []), value.name]))
    Object.values(value).forEach(collect)
  }
  for (const file of bundles.flatMap((name) => patchFiles(join(modules, name)))) collect(yaml.load(readFileSync(file, 'utf8'), { schema: ROW_SCHEMA }))
  return rowIds('rows.host.txt').flatMap((id) => {
    const found = names.get(id)
    if (found === undefined) throw new Error(`app packages: no bundle names the module of the row ${id}`)
    return [...found]
  })
}

export async function traceImports(root, entryPoints, platform) {
  const absent = new Set()
  const resolver = {
    name: 'record-absent-packages',
    setup({ onResolve, resolve }) {
      onResolve({ filter: /.*/ }, async ({ path, pluginData, ...args }) => {
        if (pluginData === 'resolved') return undefined
        const result = await resolve(path, { kind: args.kind, importer: args.importer, resolveDir: args.resolveDir, pluginData: 'resolved' })
        const isInRuntime = result.external || result.path.startsWith(`${root}${sep}`)
        if (result.errors.length === 0 && isInRuntime) return result
        absent.add(packageOfImport(path))
        return { path, external: true }
      })
    },
  }
  const { metafile } = await build({
    absWorkingDir: root, bundle: true, entryPoints, format: 'esm', loader: Object.fromEntries(ASSETS.map((extension) => [extension, 'empty'])),
    logLevel: 'silent', metafile: true, outdir: join(root, 'trace'), platform, plugins: [resolver], target: 'esnext', write: false,
  })
  return new Set([...absent, ...Object.keys(metafile.inputs).map(packageOfPath)])
}

export async function traceAppPackages(runtime, target) {
  const root = realpathSync(runtime)
  const modules = join(root, 'node_modules')
  const { PROFILE_TEMPLATES } = await import(pathToFileURL(join(modules, '@deepseek-ai/dsh-official-bundles/lib/index.js')).href)
  const { bundles } = PROFILE_TEMPLATES.web
  const installed = installedPackages(modules)
  const dependencies = (name) => {
    const manifests = (installed.get(name) ?? []).map((folder) => JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')))
    const names = (field) => manifests.flatMap((manifest) => Object.keys(manifest[field] ?? {}))
    return { required: names('dependencies'), optional: names('optionalDependencies') }
  }
  const scripts = (name) => {
    const folder = join(modules, name, 'lib')
    return existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith('.js')).map((file) => join(folder, file)) : []
  }
  const isClient = (file) => /^client.*\.js$/u.test(basename(file))
  const rows = rowModules(modules, bundles)
  const clients = rowIds('rows.client.txt')
  const roots = [HOST, ...bundles, ...rows.map(packageOfImport), ...clients, ...LOADED_BY_NAME]
  const missing = roots.filter((name) => !installed.has(name))
  if (missing.length > 0) return { needed: new Set(roots), missing, unused: [] }
  const clientFiles = clients.map((name) => scripts(name).filter(isClient))
  const silent = clients.filter((_name, index) => clientFiles[index].length === 0)
  if (silent.length > 0) throw new Error(`app packages: no client file in ${silent.join(', ')}`)
  const ownFiles = [...installed.keys()].filter((name) => name.startsWith('@berberine/')).flatMap(scripts).filter((file) => !isClient(file))
  const hostFiles = ['index', 'cli'].map((name) => join(modules, HOST, 'lib', `${name}.js`))
  const [host, client, gates] = await Promise.all([
    traceImports(root, [...new Set(rows), ...ownFiles, ...hostFiles], 'node'),
    traceImports(root, clientFiles.flat(), 'browser'),
    berberineTypePackageNames(root, target),
  ])
  const needed = new Set([...host, ...client, ...gates, ...roots])
  const addWithDependencies = (name, seen) => {
    if (seen.has(name)) return
    seen.add(name)
    needed.add(name)
    const { required, optional } = dependencies(name)
    for (const dependency of [...required, ...optional]) addWithDependencies(dependency, seen)
  }
  const followed = new Set()
  for (const name of LOADED_BY_NAME) addWithDependencies(name, followed)
  for (const name of [...needed]) {
    for (const dependency of dependencies(name).optional) if (isPlatformPackage(installed.get(dependency))) addWithDependencies(dependency, followed)
  }
  return { needed, missing, unused: [...installed.keys()].filter((name) => !needed.has(name)).sort() }
}
