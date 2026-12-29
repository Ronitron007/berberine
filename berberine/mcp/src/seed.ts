import { randomBytes } from 'node:crypto'
import { readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isMissing } from './call-files.ts'
import type { InstallOutcome } from './creation.ts'
import { sourceHash } from './shell-hash.ts'

export const SEED_RECORD = 'berberine-seed-widgets.json'
const SEED_SLUG = /^[a-z][a-z0-9-]{0,62}$/

export interface SeedDeps {
  installWhen(wanted: () => Promise<boolean>, dir: string): Promise<InstallOutcome | undefined>
  source(slug: string): Promise<string | undefined>
  stale(slug: string): Promise<boolean>
  installedHash(slug: string): Promise<string | undefined>
  startMinimised(slug: string): Promise<void>
  profileDir: string
  seedRoot: string
  logger: { info(message: string): void, warn(message: string, error?: unknown): void }
}

export interface SeedOutcome {
  installed: string[]
  recorded: string[]
  rebuilt: string[]
  failed: string[]
}

export function isSeedFolder(source: string, slug: string): boolean {
  const parts = source.split(/[\\/]+/).filter((part) => part !== '')
  return parts.length >= 3 && parts.at(-3) === 'widget' && parts.at(-2) === 'seed' && parts.at(-1) === slug
}

async function readRecord(path: string): Promise<Set<string>> {
  const text = await readFile(path, 'utf8').catch((error: unknown) => {
    if (isMissing(error)) return undefined
    throw error
  })
  if (text === undefined) return new Set()
  const { seeded } = JSON.parse(text) as { seeded?: unknown }
  if (!Array.isArray(seeded)) throw new Error('it has no list "seeded"')
  return new Set(seeded.filter((slug): slug is string => typeof slug === 'string'))
}

async function writeRecord(path: string, seeded: ReadonlySet<string>): Promise<void> {
  const temp = `${path}.${randomBytes(6).toString('hex')}.tmp`
  await writeFile(temp, `${JSON.stringify({ seeded: [...seeded].sort() }, null, 2)}\n`)
  await rename(temp, path)
}

async function installSeed(deps: SeedDeps, slug: string, wanted: () => Promise<boolean>): Promise<boolean> {
  const installed = await deps.installWhen(wanted, join(deps.seedRoot, slug))
  if (installed !== undefined && installed.slug !== slug) throw new Error(`the folder ${slug} holds the widget ${installed.slug}; a seed folder must have the name of its slug`)
  return installed !== undefined
}

export async function seedWidgets(deps: SeedDeps): Promise<SeedOutcome> {
  const recordPath = join(deps.profileDir, SEED_RECORD)
  const outcome: SeedOutcome = { installed: [], recorded: [], rebuilt: [], failed: [] }
  let seeded: Set<string>
  try {
    seeded = await readRecord(recordPath)
  } catch (error) {
    deps.logger.warn(`mcp: seed: the app cannot read the record ${recordPath}, so it installs no seed widget`, error)
    return outcome
  }
  const folders = (await readdir(deps.seedRoot, { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isDirectory() && SEED_SLUG.test(entry.name))
    .map((entry) => entry.name)
    .sort()
  for (const slug of folders) {
    if (seeded.has(slug)) {
      outcome.recorded.push(slug)
      const isOldVersion = async (): Promise<boolean> => {
        const source = await deps.source(slug)
        if (source === undefined || !isSeedFolder(source, slug)) return false
        return await deps.stale(slug) || await deps.installedHash(slug) !== await sourceHash(join(deps.seedRoot, slug))
      }
      try {
        if (await installSeed(deps, slug, isOldVersion)) outcome.rebuilt.push(slug)
      } catch (error) {
        outcome.failed.push(slug)
        deps.logger.warn(`mcp: seed: the new install of the old version of ${slug} failed; the old version stays, and the next host start tries again`, error)
      }
      continue
    }
    const isNew = async (): Promise<boolean> => {
      if (await deps.source(slug) !== undefined) return false
      await deps.startMinimised(slug)
      return true
    }
    try {
      if (await installSeed(deps, slug, isNew)) outcome.installed.push(slug)
      seeded.add(slug)
      await writeRecord(recordPath, seeded)
    } catch (error) {
      outcome.failed.push(slug)
      deps.logger.warn(`mcp: seed: the install of ${slug} failed; the next host start tries again`, error)
    }
  }
  deps.logger.info(`mcp: seed: installed ${outcome.installed.join(', ') || 'none'}; in the record before: ${outcome.recorded.join(', ') || 'none'}; new versions installed: ${outcome.rebuilt.join(', ') || 'none'}; failed: ${outcome.failed.join(', ') || 'none'}`)
  return outcome
}
