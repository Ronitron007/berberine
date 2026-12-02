/**
 * The seed install (`canvas.ship`): the desktop app installs each widget folder of `widget/seed/` one time for each
 * profile, through the path of `widget_install`, with all the gates and the render check. The record
 * `<profile>/deepwidgets-seed-widgets.json` names each slug that the app installed, so a widget that the operator removed
 * stays removed. A failed install is not recorded, so the next host start tries again.
 * @module @deepwidgets/mcp/seed
 */
import { randomBytes } from 'node:crypto'
import { readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { InstallOutcome } from './creation.ts'

/** The name of the seed record in the profile folder. */
export const SEED_RECORD = 'deepwidgets-seed-widgets.json'
/** A seed folder name, which is also the slug of its widget. */
const SEED_SLUG = /^[a-z][a-z0-9-]{0,62}$/

export interface SeedDeps {
  /** The install of `widget_install`, for the app. */
  install(dir: string): Promise<InstallOutcome>
  /** True when the plugin manager has an agent bundle of `slug`, as `source` of the installer gives it. */
  installed(slug: string): Promise<boolean>
  profileDir: string
  seedRoot: string
  logger: { info(message: string): void, warn(message: string, error?: unknown): void }
}

export interface SeedOutcome {
  installed: string[]
  /** The slugs in the record: the app installed them before, and the operator may have removed them since. */
  recorded: string[]
  failed: string[]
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
  const outcome: SeedOutcome = { installed: [], recorded: [], failed: [] }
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
    if (seeded.has(slug)) { outcome.recorded.push(slug); continue }
    try {
      // The bundle list, not the files of the slug folder: a host that died during an install leaves the files.
      if (!(await deps.installed(slug))) {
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
  deps.logger.info(`mcp: seed: installed ${outcome.installed.join(', ') || 'none'}; in the record before: ${outcome.recorded.join(', ') || 'none'}; failed: ${outcome.failed.join(', ') || 'none'}`)
  return outcome
}
