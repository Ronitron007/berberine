import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { readdir, readFile, realpath } from 'node:fs/promises'
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { build, type Plugin } from 'vite'

const require = createRequire(import.meta.url)

export interface PageBuildJob {
  root: string
  modules: string
  outDir: string
  base: string
  emptyDir: string
  cacheDir: string
  allowed: string[]
  allowedPrefixes: string[]
}

export interface PageBuildReport {
  ok: boolean
  diagnostics: string[]
  warnings: string[]
}

const MAX_DIAGNOSTICS = 20

export interface FenceFindings {
  warnings: string[]
  files: Set<string>
}

export const newFindings = (): FenceFindings => ({ warnings: [], files: new Set() })

const out = (report: PageBuildReport): void => { process.stdout.write(`RESULT ${JSON.stringify(report)}\n`) }

const isBare = (source: string): boolean => !source.startsWith('.') && !source.startsWith('/') && !isAbsolute(source)

export function importFence(job: Pick<PageBuildJob, 'root' | 'allowed' | 'allowedPrefixes'>, findings: FenceFindings): Plugin {
  const root = job.root.endsWith(sep) ? job.root : job.root + sep
  const modules = join(root, 'node_modules') + sep
  const inPage = (file: string): boolean => file.startsWith(root) && !file.startsWith(modules)
  const allowed = new Set(job.allowed)
  const list = [...job.allowed.filter((name) => !name.startsWith('vite/')), ...job.allowedPrefixes.map((prefix) => `${prefix}*`)].join(', ')
  const allow = (source: string): boolean => {
    if (allowed.has(source)) return true
    const segments = source.split('/')
    if (segments.some((segment) => segment === '..' || segment === '.' || segment === '')) return false
    return job.allowedPrefixes.some((prefix) => source.startsWith(prefix) && source.length > prefix.length)
  }
  const name = (file: string): string => `page/${relative(root, file)}`
  const warn = (text: string): void => {
    if (!findings.warnings.includes(text)) findings.warnings.push(text)
  }
  return {
    name: 'berberine-import-fence',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (importer === undefined || source.startsWith('\0')) return null
      const from = importer.split('?')[0] ?? importer
      if (!inPage(from)) return null
      if (isBare(source)) {
        if (allow(source)) return null
        warn(`${name(from)}: the import "${source}" is not on the list of allowed imports. A page may import only: ${list}, and files in page/.`)
        return null
      }
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
      if (resolved === null) return null
      const file = resolved.id.split('?')[0] ?? resolved.id
      if (resolved.external !== false || !inPage(file)) {
        const real = isAbsolute(file) ? await realpath(file).catch(() => file) : file
        findings.files.add(real)
        warn(`${name(from)}: the import "${source}" reaches ${real}, outside the page folder. A page may import only: ${list}, and files in page/.`)
      }
      return resolved
    },
  }
}

const CONFIG_READ = /^(?:package|tsconfig[^/]*|jsconfig[^/]*)\.json$/
const CONFIG_FILE = /^(?:\.postcssrc|postcss\.config|tailwind\.config)(?:\.[^/]*)?$/i
const STYLE_FILE = /\.(?:css|pcss|postcss|scss|sass|less|styl|stylus)$/i

async function pageFiles(dir: string): Promise<string[]> {
  const files: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...await pageFiles(path))
    else files.push(path)
  }
  return files
}

export async function stylesheetProblems(job: Pick<PageBuildJob, 'root'>): Promise<string[]> {
  const root = resolve(job.root)
  const name = (file: string): string => `page/${relative(root, file)}`
  const problems: string[] = []
  for (const file of await pageFiles(root)) {
    if (CONFIG_FILE.test(basename(file))) {
      problems.push(`${name(file)}: a page may not have a PostCSS or Tailwind config file. The build uses its own config.`)
      continue
    }
    if (!STYLE_FILE.test(file)) continue
    const text = (await readFile(file, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '')
    for (const match of text.matchAll(/@(plugin|config)\b/gi)) {
      problems.push(`${name(file)}: @${match[1] ?? ''} is not allowed in a page stylesheet. The build loads no plugin or config of the page.`)
    }
  }
  return problems
}

function packageFolder(from: string, name: string): string | undefined {
  const paths = createRequire(join(from, 'package.json')).resolve.paths(name) ?? []
  const found = paths.map((base) => join(base, name)).find((path) => existsSync(join(path, 'package.json')))
  return found === undefined ? undefined : realpathSync(found)
}

const DEV_FOLLOWED = new Set(['@berberine/shell', '@berberine/widget-kit'])

export function allowedFolders(modules: string): string[] {
  const roots: string[] = []
  for (const entry of readdirSync(modules)) {
    if (entry.startsWith('@')) for (const scoped of readdirSync(join(modules, entry))) roots.push(realpathSync(join(modules, entry, scoped)))
    else roots.push(realpathSync(join(modules, entry)))
  }
  const seen = new Set<string>()
  const walk = (folder: string): void => {
    if (seen.has(folder)) return
    seen.add(folder)
    let manifest: Record<string, unknown>
    try {
      manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as Record<string, unknown>
    } catch {
      return
    }
    const fields = ['dependencies', 'peerDependencies', 'optionalDependencies', ...DEV_FOLLOWED.has(String(manifest.name)) ? ['devDependencies'] : []]
    for (const field of fields) {
      const deps = manifest[field]
      if (typeof deps !== 'object' || deps === null) continue
      for (const name of Object.keys(deps)) {
        const found = packageFolder(folder, name)
        if (found !== undefined) walk(found)
      }
    }
  }
  for (const root of roots) walk(root)
  return [...seen]
}

export function recordReads(): Set<string> {
  const reads = new Set<string>()
  const keep = (path: unknown): void => {
    if (typeof path === 'string') reads.add(resolve(path))
    else if (path instanceof URL && path.protocol === 'file:') reads.add(fileURLToPath(path))
    else if (Buffer.isBuffer(path)) reads.add(resolve(path.toString()))
  }
  const fs = require('node:fs') as typeof import('node:fs')
  const wrap = (target: object, name: string): void => {
    const slots = target as Record<string, unknown>
    const original = slots[name] as (...args: unknown[]) => unknown
    slots[name] = (...args: unknown[]) => {
      keep(args[0])
      return original.apply(target, args)
    }
  }
  for (const name of ['readFile', 'readFileSync', 'createReadStream', 'open', 'openSync']) wrap(fs, name)
  for (const name of ['readFile', 'open']) wrap(fs.promises, name)
  syncBuiltinESMExports()
  return reads
}

export function outputFence(job: Pick<PageBuildJob, 'root'>, allowed: () => string[], reads: Set<string>, findings: FenceFindings): Plugin {
  const root = realpathSync(job.root)
  const staging = dirname(root)
  const inside = (path: string, folder: string): boolean => path === folder || path.startsWith(folder + sep)
  return {
    name: 'berberine-output-fence',
    async generateBundle(_options, bundle) {
      const files = new Set<string>()
      const add = (raw: string): void => {
        const id = (raw.startsWith('\0') ? raw.slice(1) : raw).split('?')[0] ?? raw
        if (isAbsolute(id)) files.add(id)
      }
      for (const id of this.getModuleIds()) add(id)
      for (const id of this.getWatchFiles()) add(id)
      for (const item of Object.values(bundle)) {
        if (item.type === 'asset') for (const name of item.originalFileNames) add(isAbsolute(name) ? name : resolve(root, name))
      }
      const used = new Set(files)
      for (const file of reads) add(file)
      const folders = allowed()
      const outside: string[] = []
      for (const file of files) {
        const real = await realpath(file).catch(() => undefined)
        if (real === undefined || inside(real, staging) || folders.some((folder) => inside(real, folder))) continue
        if (CONFIG_READ.test(basename(real)) && !used.has(file)) continue
        if (findings.files.has(real) || outside.includes(real)) continue
        outside.push(real)
      }
      for (const real of outside.slice(0, MAX_DIAGNOSTICS)) {
        findings.files.add(real)
        findings.warnings.push(`${real}: the page uses this file, outside the page folder. A page may use only files in page/ and the allowed packages.`)
      }
      if (outside.length > MAX_DIAGNOSTICS) {
        findings.warnings.push(`the page uses ${String(outside.length - MAX_DIAGNOSTICS)} more file(s) outside the page folder.`)
      }
    },
  }
}

function errorLines(error: unknown, root: string): string[] {
  const value = error as { message?: unknown, id?: unknown, loc?: { file?: string, line?: number, column?: number } | undefined, errors?: unknown[] }
  const message = typeof value.message === 'string' ? value.message : String(error)
  const text = message.replace(/\[plugin [^\]]+\]\s*/, '').replaceAll(root, 'page/')
  const file = value.loc?.file ?? (typeof value.id === 'string' ? value.id : undefined)
  const place = file === undefined ? '' : `${file.replaceAll(root, 'page/')}${value.loc?.line === undefined ? '' : `:${String(value.loc.line)}:${String((value.loc.column ?? 0) + 1)}`}: `
  return [`${place}${text.split('\n')[0] ?? text}`]
}

export async function buildPage(job: PageBuildJob, findings: FenceFindings, reads: Set<string>, extra: Plugin[] = []): Promise<void> {
  await build({
    configFile: false,
    root: job.root,
    base: job.base,
    mode: 'production',
    logLevel: 'silent',
    envDir: job.emptyDir,
    publicDir: false,
    cacheDir: job.cacheDir,
    plugins: [importFence(job, findings), react(), tailwindcss(), outputFence(job, () => allowedFolders(job.modules), reads, findings), ...extra],
    resolve: { dedupe: ['react', 'react-dom'] },
    css: { postcss: {} },
    build: { outDir: job.outDir, emptyOutDir: true, target: 'chrome140', reportCompressedSize: false },
  })
}

async function main(): Promise<void> {
  const file = process.argv[2]
  if (file === undefined) throw new Error('usage: page-build-child.js <job.json>')
  const job = JSON.parse(await readFile(file, 'utf8')) as PageBuildJob
  const root = job.root.endsWith(sep) ? job.root : job.root + sep
  const problems = await stylesheetProblems(job)
  if (problems.length > 0) {
    out({ ok: false, diagnostics: problems.slice(0, MAX_DIAGNOSTICS), warnings: [] })
    return
  }
  const reads = recordReads()
  const findings = newFindings()
  try {
    await buildPage(job, findings, reads)
    out({ ok: true, diagnostics: [], warnings: findings.warnings })
  } catch (error) {
    out({ ok: false, diagnostics: errorLines(error, root).slice(0, MAX_DIAGNOSTICS), warnings: findings.warnings })
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main().catch((error: unknown) => {
    process.stderr.write(`page-build-child: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
    process.exit(2)
  })
}
