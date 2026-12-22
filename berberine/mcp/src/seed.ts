/**
 * The seed install (`canvas.ship`): the desktop app installs each widget folder of `widget/seed/` one time for each
 * profile, through the path of `widget_install`, with all the gates and the render check. The record
 * `<profile>/berberine-seed-widgets.json` names each slug that the app installed, so a widget that the operator removed
 * stays removed. A failed install is not recorded, so the next host start tries again.
 *
 * skins.old_pages: at each host start, a seed widget in the record whose page is a stale page installs again from its
 * seed folder, when the source folder of the installed widget is a seed folder (`widget/seed/<slug>`). A widget that an
 * agent installed from another folder stays. A seed widget that the operator removed stays removed. A failed install
 * keeps the old page live, and the next host start tries again. The record keeps its form.
 *
 * contract.existing: a seed widget with no stored output types is from before the contract. It installs again with the same
 * rules, one time: each install stores them.
 * @module @berberine/mcp/seed
 */
import { randomBytes } from 'node:crypto'
import { readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { InstallOutcome } from './creation.ts'

/** The name of the seed record in the profile folder. */
export const SEED_RECORD = 'berberine-seed-widgets.json'
/** A seed folder name, which is also the slug of its widget. */
const SEED_SLUG = /^[a-z][a-z0-9-]{0,62}$/

export interface SeedDeps {
  /** The install of `widget_install`, for the app. */
  install(dir: string): Promise<InstallOutcome>
  /**
   * The source folder of the agent bundle of `slug`, as `source` of the installer gives it, or undefined when the plugin
   * manager has no agent bundle of the slug.
   */
  source(slug: string): Promise<string | undefined>
  /** True when the installed widget `slug` has a stale page (`skins.old_pages`), as `stalePages` of the installer gives it. */
  stale(slug: string): Promise<boolean>
  /** True when the installed bundle of `slug` has its output types (`contract.returns`), as `hasReturns` of the installer gives it. */
  hasReturns(slug: string): Promise<boolean>
  profileDir: string
  seedRoot: string
  logger: { info(message: string): void, warn(message: string, error?: unknown): void }
}

export interface SeedOutcome {
  installed: string[]
  /** The slugs in the record: the app installed them before, and the operator may have removed them since. */
  recorded: string[]
  /** The slugs in the record that the app installed again: a stale page (`skins.old_pages`), or no output types. */
  rebuilt: string[]
  failed: string[]
}

/** True when `source` is the seed folder of `slug`: a path that ends in `widget/seed/<slug>` (`skins.old_pages`). */
export function isSeedFolder(source: string, slug: string): boolean {
  const parts = source.split(/[\\/]+/).filter((part) => part !== '')
  return parts.length >= 3 && parts.at(-3) === 'widget' && parts.at(-2) === 'seed' && parts.at(-1) === slug
}

async function readRecord(path: string): Promise<Set<string>> {
  const text = await readFile(path, 'utf8').catch(() => undefined)
  if (text === undefined) return new Set()
  const parsed = JSON.parse(text) as { seeded?: unknown }
  return new Set(Array.isArray(parsed.seeded) ? parsed.seeded.filter((slug): slug is string => typeof slug === 'string') : [])
}

/** Write the record in one rename, so a reader sees the old record or the new one. */
async function writeRecord(path: string, seeded: ReadonlySet<string>): Promise<void> {
  const temp = `${path}.${randomBytes(6).toString('hex')}.tmp`
  await writeFile(temp, `${JSON.stringify({ seeded: [...seeded].sort() }, null, 2)}\n`)
  await rename(temp, path)
}

/**
 * Install each seed widget that the record does not name. A slug that an agent installed before keeps its bundle, and
 * the record takes it. It never throws: each failure is one log line.
 */
export async function seedWidgets(deps: SeedDeps): Promise<SeedOutcome> {
  const recordPath = join(deps.profileDir, SEED_RECORD)
  const outcome: SeedOutcome = { installed: [], recorded: [], rebuilt: [], failed: [] }
  let seeded: Set<string>
  try {
    seeded = await readRecord(recordPath)
  } catch (error) {
    // A record that does not parse could hide a removal of the operator, so the app installs nothing.
    deps.logger.warn(`mcp: seed: the record ${recordPath} does not parse, so the app installs no seed widget`, error)
    return outcome
  }
  const folders = (await readdir(deps.seedRoot, { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isDirectory() && SEED_SLUG.test(entry.name))
    .map((entry) => entry.name)
    .sort()
  for (const slug of folders) {
    if (seeded.has(slug)) {
      outcome.recorded.push(slug)
      try {
        // skins.old_pages: a removed seed widget has no source, so it stays removed. A widget of another folder stays.
        const source = await deps.source(slug)
        if (source !== undefined && isSeedFolder(source, slug) && (await deps.stale(slug) || !await deps.hasReturns(slug))) {
          const installed = await deps.install(join(deps.seedRoot, slug))
          if (installed.slug !== slug) throw new Error(`the folder ${slug} holds the widget ${installed.slug}; a seed folder must have the name of its slug`)
          outcome.rebuilt.push(slug)
        }
      } catch (error) {
        outcome.failed.push(slug)
        deps.logger.warn(`mcp: seed: the new install of the old version of ${slug} failed; the old version stays, and the next host start tries again`, error)
      }
      continue
    }
    try {
      // The bundle list, not the files of the slug folder: a host that died during an install leaves the files.
      if ((await deps.source(slug)) === undefined) {
        const installed = await deps.install(join(deps.seedRoot, slug))
        if (installed.slug !== slug) throw new Error(`the folder ${slug} holds the widget ${installed.slug}; a seed folder must have the name of its slug`)
        outcome.installed.push(slug)
      }
      seeded.add(slug)
      await writeRecord(recordPath, seeded)
    } catch (error) {
      outcome.failed.push(slug)
      deps.logger.warn(`mcp: seed: the install of ${slug} failed; the next host start tries again`, error)
    }
  }
  deps.logger.info(`mcp: seed: installed ${outcome.installed.join(', ') || 'none'}; in the record before: ${outcome.recorded.join(', ') || 'none'}; stale pages built again: ${outcome.rebuilt.join(', ') || 'none'}; failed: ${outcome.failed.join(', ') || 'none'}`)
  return outcome
}
