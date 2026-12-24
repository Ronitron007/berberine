import { createHash, randomBytes } from 'node:crypto'
import { lstat, readdir, readFile, readlink, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { physicalPath } from './creation.ts'
import { PAGE_BUILD } from './page-gate.ts'

const require = createRequire(import.meta.url)

export async function walkFiles(dir: string, options: { skipHidden: boolean }): Promise<string[]> {
  const files: string[] = []
  const walk = async (folder: string): Promise<void> => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || (options.skipHidden && entry.name.startsWith('.'))) continue
      const path = join(folder, entry.name)
      if (entry.isDirectory()) await walk(path)
      else if (entry.isFile()) files.push(path)
    }
  }
  await walk(dir)
  return files
}

const CSS_COMMENT = /\/\*[\s\S]*?\*\//g
const CSS_REFERENCE = /@(import|source)\s+(?:not\s+)?(?:url\(\s*)?["']([^"']+)["']/g
const RELATIVE_IMPORT = /(?:\bfrom|\bimport|@import)\s*\(?\s*(?:url\(\s*)?["'](\.\.?\/[^"']+)["']/g
const IMPORTER = /\.(?:[cm]?[jt]sx?|css)$/
const IMPORT_ENDINGS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '/index.ts', '/index.tsx', '/index.js']

async function importedFile(from: string, spec: string): Promise<string | undefined> {
  const base = resolve(dirname(from), spec)
  for (const ending of IMPORT_ENDINGS) {
    if ((await stat(`${base}${ending}`).catch(() => undefined))?.isFile() === true) return `${base}${ending}` // ignore-error: a missing ending is the next candidate
  }
  return undefined
}

async function computeShellHash(shellDir: string, kitDir: string): Promise<string> {
  const shell = await realpath(shellDir)
  const kit = await realpath(kitDir)
  const found = new Map<string, string | undefined>()
  const label = (path: string): string => {
    const inKit = relative(kit, path)
    return !inKit.startsWith('..') && !isAbsolute(inKit) ? `widget-kit/${inKit}` : relative(shell, path)
  }
  const inPackages = (path: string): boolean => [shell, kit].some((root) => { const rel = relative(root, path); return !rel.startsWith('..') && !isAbsolute(rel) })
  const addPath = async (path: string, name?: string): Promise<void> => {
    const real = await realpath(path).catch(() => undefined) // ignore-error: a missing path counts as missing in the hash
    const info = real === undefined ? undefined : await stat(real).catch(() => undefined) // ignore-error: a missing path counts as missing in the hash
    if (real === undefined || info === undefined) {
      const missing = name ?? label(path)
      if (!found.has(missing)) found.set(missing, undefined)
      return
    }
    if (info.isFile()) { found.set(name ?? label(real), real); return }
    if (info.isDirectory()) for (const file of await walkFiles(real, { skipHidden: true })) found.set(label(file), file)
  }

  const pageCss = join(shell, 'page.css')
  await addPath(pageCss)
  const css = (await readFile(pageCss, 'utf8')).replace(CSS_COMMENT, '')
  const shellRequire = createRequire(join(shell, 'package.json'))
  for (const [, , spec] of css.matchAll(CSS_REFERENCE)) {
    if (spec === undefined) continue
    if (spec.startsWith('.')) { await addPath(resolve(shell, spec)); continue }
    let file: string | undefined
    try { file = shellRequire.resolve(spec) } catch { file = undefined }
    if (file === undefined) found.set(`import:${spec}`, undefined)
    else await addPath(file, `import:${spec}`)
  }

  await followImports(found, inPackages, label)
  return hashFound(found)
}

async function followImports(found: Map<string, string | undefined>, inPackages: (path: string) => boolean, label: (path: string) => string): Promise<void> {
  const queue = [...found.values()].filter((path): path is string => path !== undefined)
  const seen = new Set(queue)
  for (let path = queue.pop(); path !== undefined; path = queue.pop()) {
    if (!IMPORTER.test(path)) continue
    const text = await readFile(path, 'utf8')
    for (const [, spec] of text.matchAll(RELATIVE_IMPORT)) {
      const file = spec === undefined ? undefined : await importedFile(path, spec)
      if (file === undefined || !inPackages(file) || seen.has(file)) continue
      seen.add(file)
      found.set(label(file), file)
      queue.push(file)
    }
  }
}

async function hashFound(found: Map<string, string | undefined>): Promise<string> {
  const hash = createHash('sha256')
  for (const name of [...found.keys()].sort()) {
    const path = found.get(name)
    hash.update(name).update('\0')
    if (path === undefined) hash.update('missing')
    else hash.update(await readFile(path))
    hash.update('\0')
  }
  return hash.digest('hex')
}

export async function sourceHash(dir: string): Promise<string> {
  const files = await Promise.all(['src', 'page'].map((part) => walkFiles(join(dir, part), { skipHidden: true }).catch((): string[] => []))) // ignore-error: a widget with no page has no page folder, and the compile gate refuses a missing src
  return hashFound(new Map(files.flat().map((file) => [relative(dir, file), file])))
}

const shellHashes = new Map<string, Promise<string>>()

export function shellHash(shell: string, kit: string): Promise<string> {
  const key = `${shell}\0${kit}`
  const known = shellHashes.get(key)
  if (known !== undefined) return known
  const value = computeShellHash(shell, kit)
  shellHashes.set(key, value)
  value.catch(() => { if (shellHashes.get(key) === value) shellHashes.delete(key) })
  return value
}

export const appShellFolder = (): string => physicalPath(dirname(require.resolve('@berberine/shell/package.json')))
export const appKitFolder = (): string => physicalPath(dirname(require.resolve('@berberine/widget-kit/package.json')))

export function appShellHash(): Promise<string> {
  return shellHash(appShellFolder(), appKitFolder())
}

export const PAGE_RECORD = 'page-builds.json'
export const PAGE_RECORD_TMP = /^page-builds\.json\.[0-9a-f]{12}\.tmp$/

export async function readPageRecord(slugDir: string): Promise<Record<string, string>> {
  const text = await readFile(join(slugDir, PAGE_RECORD), 'utf8').catch(() => undefined) // ignore-error: no record: no build has an entry
  if (text === undefined) return {}
  try {
    const builds = (JSON.parse(text) as { builds?: unknown }).builds
    if (builds === null || typeof builds !== 'object') return {}
    return Object.fromEntries(Object.entries(builds).filter((entry): entry is [string, string] => PAGE_BUILD.test(entry[0]) && typeof entry[1] === 'string'))
  } catch {
    return {}
  }
}

async function writePageRecord(slugDir: string, builds: Record<string, string>): Promise<void> {
  const path = join(slugDir, PAGE_RECORD)
  if (Object.keys(builds).length === 0) {
    await rm(path, { force: true })
    return
  }
  const sorted = Object.fromEntries(Object.entries(builds).sort(([a], [b]) => a.localeCompare(b)))
  const temp = `${path}.${randomBytes(6).toString('hex')}.tmp`
  await writeFile(temp, `${JSON.stringify({ builds: sorted }, null, 2)}\n`)
  await rename(temp, path)
}

export async function prunePageRecord(slugDir: string): Promise<void> {
  const builds = await readPageRecord(slugDir)
  const kept: Record<string, string> = {}
  for (const [name, shell] of Object.entries(builds)) {
    if ((await stat(join(slugDir, name)).catch(() => undefined))?.isDirectory() === true) kept[name] = shell // ignore-error: a missing build loses its entry
  }
  if (Object.keys(kept).length !== Object.keys(builds).length) await writePageRecord(slugDir, kept)
}

export async function recordPageBuild(slugDir: string, name: string, shell: string): Promise<void> {
  await writePageRecord(slugDir, { ...await readPageRecord(slugDir), [name]: shell })
}

export async function pageIsStale(slugDir: string, appShell: string): Promise<boolean | undefined> {
  const link = join(slugDir, 'page')
  const info = await lstat(link).catch(() => undefined) // ignore-error: no page link: the slug has no page
  if (info === undefined) return undefined
  const target = info.isSymbolicLink() ? await readlink(link).catch(() => undefined) : undefined // ignore-error: an unreadable link has no entry, so the page is stale
  if (target === undefined) return true
  return (await readPageRecord(slugDir))[basename(target)] !== appShell
}

const SLUG_DIR = /^[a-z0-9][a-z0-9-]{0,62}$/

export async function stalePages(root: string, slugs: readonly string[]): Promise<Set<string>> {
  const app = await appShellHash().catch(() => undefined) // ignore-error: no hash of the app gives no stale mark
  const out = new Set<string>()
  if (app === undefined) return out
  await Promise.all(slugs.map(async (slug) => {
    if (SLUG_DIR.test(slug) && await pageIsStale(join(root, slug), app).catch(() => false) === true) out.add(slug) // ignore-error: an unreadable slug folder gives no mark
  }))
  return out
}
