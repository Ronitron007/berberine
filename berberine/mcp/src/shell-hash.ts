/**
 * The shell hash and the page record (`skins.foresight`, `skins.old_pages`). The shell hash is one hash of the files of
 * `@berberine/shell` and of `@berberine/widget-kit` that a page build reads. The name of a page build hashes it
 * (`page-gate.ts`), and the page gates write it for each build in the record `<slug>/page-builds.json`, outside the
 * served build. A page whose live build has another shell hash than the app, or no entry, is a stale page.
 * @module @berberine/mcp/shell-hash
 */
import { createHash, randomBytes } from 'node:crypto'
import { lstat, readdir, readFile, readlink, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { physicalPath } from './creation.ts'
import { PAGE_BUILD } from './page-gate.ts'

const require = createRequire(import.meta.url)

/**
 * Each file below `dir`, at any depth. A `node_modules` folder is not read. With `skipHidden`, a name that starts with a
 * dot is not read either, so a `.DS_Store` of Finder does not change a hash.
 */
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

/** A comment of a stylesheet. */
const CSS_COMMENT = /\/\*[\s\S]*?\*\//g
/** An `@import` or an `@source` line of a stylesheet, with the path or the package name that it names. */
const CSS_REFERENCE = /@(import|source)\s+(?:not\s+)?(?:url\(\s*)?["']([^"']+)["']/g
/** A relative import of a script or a stylesheet: `from './x'`, `import './x.css'`, `import('./x')`, `@import "./x"`. */
const RELATIVE_IMPORT = /(?:\bfrom|\bimport|@import)\s*\(?\s*(?:url\(\s*)?["'](\.\.?\/[^"']+)["']/g
/** The files whose relative imports the shell hash follows. */
const IMPORTER = /\.(?:[cm]?[jt]sx?|css)$/
/** The endings that a relative import can leave out. */
const IMPORT_ENDINGS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '/index.ts', '/index.tsx', '/index.js']

/** The file that the relative import `spec` of `from` names, or undefined. */
async function importedFile(from: string, spec: string): Promise<string | undefined> {
  const base = resolve(dirname(from), spec)
  for (const ending of IMPORT_ENDINGS) {
    if ((await stat(`${base}${ending}`).catch(() => undefined))?.isFile() === true) return `${base}${ending}` // ignore-error: a missing ending is the next candidate
  }
  return undefined
}

/** Each target path of an `exports` map: a string, or the strings of its nested condition objects. */
function exportTargets(map: unknown): string[] {
  if (typeof map === 'string') return [map]
  if (map === null || typeof map !== 'object') return []
  return Object.values(map).flatMap(exportTargets)
}

/**
 * The shell hash (`skins.foresight`): one hash of each file of `@berberine/shell` and of `@berberine/widget-kit` that a
 * page build reads. These are each file that `page.css` of the shell names with `@import` or `@source`, each file that
 * an entry of `exports` of the shell names, each file that `files` of `widget-kit` names, and the files that these
 * files import with a relative path inside the two packages. A path that is not there counts as missing. The hash uses
 * the path of each file relative to its package, so two folders with the same files give the same hash.
 */
async function computeShellHash(shellDir: string, kitDir: string): Promise<string> {
  const shell = await realpath(shellDir)
  const kit = await realpath(kitDir)
  /** By label: the path of a file, or undefined when the file is missing. */
  const found = new Map<string, string | undefined>()
  const label = (path: string): string => {
    const inKit = relative(kit, path)
    return !inKit.startsWith('..') && !isAbsolute(inKit) ? `widget-kit/${inKit}` : relative(shell, path)
  }
  const inPackages = (path: string): boolean => [shell, kit].some((root) => { const rel = relative(root, path); return !rel.startsWith('..') && !isAbsolute(rel) })
  /**
   * Add the file or each file of the folder at `path`, by its real path, so a link to widget-kit gets the label of a file
   * of widget-kit. `name` names a file that page.css names with a package name.
   */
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
    // A package name, such as `tailwindcss/theme.css`: its file, under the name that page.css gives it.
    let file: string | undefined
    try { file = shellRequire.resolve(spec) } catch { file = undefined }
    if (file === undefined) found.set(`import:${spec}`, undefined)
    else await addPath(file, `import:${spec}`)
  }

  const shellManifest = JSON.parse(await readFile(join(shell, 'package.json'), 'utf8')) as { exports?: unknown }
  for (const target of exportTargets(shellManifest.exports)) {
    const star = target.indexOf('*')
    if (star === -1) { await addPath(resolve(shell, target)); continue }
    // A subpath pattern names each file whose path starts with the part before `*` and ends with the part after it.
    const prefix = target.slice(0, star)
    const suffix = target.slice(star + 1)
    const folder = resolve(shell, prefix.endsWith('/') ? prefix : dirname(prefix))
    if ((await stat(folder).catch(() => undefined))?.isDirectory() !== true) { found.set(target, undefined); continue } // ignore-error: a missing folder counts as missing in the hash
    for (const file of await walkFiles(folder, { skipHidden: true })) {
      const rel = `./${relative(shell, file)}`
      if (rel.startsWith(prefix) && rel.endsWith(suffix)) found.set(label(file), file)
    }
  }

  const kitManifest = JSON.parse(await readFile(join(kit, 'package.json'), 'utf8')) as { files?: unknown }
  const kitFiles = Array.isArray(kitManifest.files) ? kitManifest.files.filter((entry): entry is string => typeof entry === 'string') : []
  for (const entry of kitFiles) await addPath(resolve(kit, entry))

  await followImports(found, inPackages, label)
  return hashFound(found)
}

/** Add to `found` the relative imports of its files, inside the two packages, until no new file comes. */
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

/** One hash of the label and the content of each file of `found`, sorted by label. A missing file counts as missing. */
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

/** The shell hash of each pair of folders, one time for each process: one time for each host start. */
const shellHashes = new Map<string, Promise<string>>()

/**
 * The shell hash of the shell folder `shell` and the `widget-kit` folder `kit` (`skins.foresight`). It is calculated one
 * time for each pair of folders in a process. A failed calculation is not kept.
 */
export function shellHash(shell: string, kit: string): Promise<string> {
  const key = `${shell}\0${kit}`
  const known = shellHashes.get(key)
  if (known !== undefined) return known
  const value = computeShellHash(shell, kit)
  shellHashes.set(key, value)
  value.catch(() => { if (shellHashes.get(key) === value) shellHashes.delete(key) })
  return value
}

/** The folder of `@berberine/shell` of the app, in `app.asar.unpacked` when packaged, as `appCoreFolders()` of the kit gives it. */
export const appShellFolder = (): string => physicalPath(dirname(require.resolve('@berberine/shell/package.json')))
/** The folder of `@berberine/widget-kit` of the app, in `app.asar.unpacked` when packaged. */
export const appKitFolder = (): string => physicalPath(dirname(require.resolve('@berberine/widget-kit/package.json')))

/** The shell hash of the app (`skins.old_pages`): one time for each host start. */
export function appShellHash(): Promise<string> {
  return shellHash(appShellFolder(), appKitFolder())
}

/** The record of the builds of a slug: the shell hash of each build, by build name. */
export const PAGE_RECORD = 'page-builds.json'
/** The record under its temporary name, before the rename. */
export const PAGE_RECORD_TMP = /^page-builds\.json\.[0-9a-f]{12}\.tmp$/

/** The shell hash of each build in the record of `slugDir`. A missing record, or one that does not parse, has none. */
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

/** Write the record of `slugDir` in one rename, so a reader sees the old record or the new one. With no build, the file goes. */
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

/** Keep only the entries of the record of `slugDir` whose build is there. When a build goes away, its entry goes away. */
export async function prunePageRecord(slugDir: string): Promise<void> {
  const builds = await readPageRecord(slugDir)
  const kept: Record<string, string> = {}
  for (const [name, shell] of Object.entries(builds)) {
    if ((await stat(join(slugDir, name)).catch(() => undefined))?.isDirectory() === true) kept[name] = shell // ignore-error: a missing build loses its entry
  }
  if (Object.keys(kept).length !== Object.keys(builds).length) await writePageRecord(slugDir, kept)
}

/** Set the entry of the build `name` of `slugDir` to `shell` (`skins.old_pages`). */
export async function recordPageBuild(slugDir: string, name: string, shell: string): Promise<void> {
  await writePageRecord(slugDir, { ...await readPageRecord(slugDir), [name]: shell })
}

/**
 * skins.old_pages: whether the live page of the slug folder `slugDir` is a stale page: the shell hash of the build of
 * the link `page` is not `appShell`, or the record has no entry for it. Undefined when the slug has no page link.
 */
export async function pageIsStale(slugDir: string, appShell: string): Promise<boolean | undefined> {
  const link = join(slugDir, 'page')
  const info = await lstat(link).catch(() => undefined) // ignore-error: no page link: the slug has no page
  if (info === undefined) return undefined
  // A page folder of an older install is not a link: it has no entry.
  const target = info.isSymbolicLink() ? await readlink(link).catch(() => undefined) : undefined // ignore-error: an unreadable link has no entry, so the page is stale
  if (target === undefined) return true
  return (await readPageRecord(slugDir))[basename(target)] !== appShell
}

/** The folder name of a slug under the widget root (the slug pattern of the widgets runtime). */
const SLUG_DIR = /^[a-z0-9][a-z0-9-]{0,62}$/

/**
 * skins.old_pages: the slugs of `slugs` whose live page in the widget root `root` is a stale page. A slug with no page
 * link is not stale. It reads only the page link and the record of each slug. When the shell hash of the app can not be
 * calculated, no slug is stale: the page gates then fail on the same files.
 */
export async function stalePages(root: string, slugs: readonly string[]): Promise<Set<string>> {
  const app = await appShellHash().catch(() => undefined) // ignore-error: no hash of the app gives no stale mark
  const out = new Set<string>()
  if (app === undefined) return out
  await Promise.all(slugs.map(async (slug) => {
    if (SLUG_DIR.test(slug) && await pageIsStale(join(root, slug), app).catch(() => false) === true) out.add(slug) // ignore-error: an unreadable slug folder gives no mark
  }))
  return out
}
