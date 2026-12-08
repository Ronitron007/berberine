/**
 * berberine: the migration of a data home of the old app name (`rename.migration` in `docs/specs/rename.md`).
 * Electron main runs it once per primary start, after the single-instance lock and before any code reads the home.
 * Each step checks the disk first, so a second run changes nothing, and a run that stopped goes on at the next start.
 *
 * - The home: with no `BERBERINE_HOME` and no `DSH_HOME`, the old default home becomes `~/.berberine` in one rename,
 *   when `~/.berberine` does not exist. A file with a note then takes its old place, so the app before the rename stops
 *   and does not make a new empty home. The file {@link MOVE_RECORD}, written in the old home before the move, keeps the
 *   old path until each profile has the new one, because the plugin manager writes absolute `link:` paths into each
 *   profile.
 * - The data folder `<home>/berberine/`, with its records, its settings, and the widget kit.
 * - Each profile: the folder of the widgets, the records, the bundle names, the row ids, the links in `node_modules`,
 *   and the page sources of each agent widget in the folder that the widget names.
 * - The agents: a moved data folder writes {@link AGENTS_RECORD} with the old adapter paths of the home. The main widget
 *   then moves each entry of a chat app that names one of them to the new name (`@berberine/widget-main`,
 *   `migrateConnectEntries`).
 *
 * The old names are only in this file, on lines with the marker of `tools/name-check.mjs`.
 * @module berberine-migration
 */
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join } from 'node:path'

/** The old names. Each line has the marker of the name check. */
const OLD = {
  home: '.deepwidgets', // name-check: old-name
  data: 'deepwidgets', // name-check: old-name
  widgets: 'deepwidgets-widgets', // name-check: old-name
  meta: 'deepwidgets-widget.json', // name-check: old-name
  adapter: 'deepwidgets-mcp', // name-check: old-name
  records: ['deepwidgets-template-bundles.json', 'deepwidgets-seed-widgets.json'], // name-check: old-name
} as const

/** The new names, in the same order. */
const NEW = {
  home: '.berberine',
  data: 'berberine',
  widgets: 'berberine-widgets',
  meta: 'berberine-widget.json',
  records: ['berberine-template-bundles.json', 'berberine-seed-widgets.json'],
} as const

/** The record of a home move, in the new home. The migration removes it when each profile has the new path. */
export const MOVE_RECORD = '.berberine-home-move.json'

/**
 * The text of the file that takes the place of a moved default home. The app before the rename makes its home folders
 * there at each start, and a file stops it with an error. Without the file, that app makes a new empty home, and a login
 * item of that app shows no widgets.
 */
const TOMBSTONE = [
  'berberine moved this data home to ~/.berberine.',
  'This file stops the app before the rename to berberine, so that app does not start with a new empty home.',
  'Remove that app and its login item. Keep this file while that app is on this computer.',
  '',
].join('\n')

/** The mark in a widget folder while the page sources of the widget wait for the rewrite. */
const SOURCES_PENDING = '.berberine-sources-pending'

/** The record that asks the main widget to move the entry of each chat app, in `<home>/berberine/`. */
export const AGENTS_RECORD = 'rename-agents.json'

/** The names in the metadata of a profile, of a widget folder, and of the kit, in the order of the rewrite. */
const TOKENS: readonly [RegExp, string][] = [
  [/@deepwidgets\//g, '@berberine/'], // name-check: old-name
  [/deepwidgets-agent-/g, 'berberine-agent-'], // name-check: old-name
  [/deepwidgets-widgets/g, 'berberine-widgets'], // name-check: old-name
  [/deepwidgets-widget-/g, 'berberine-widget-'], // name-check: old-name
  [/deepwidgets-kit/g, 'berberine-kit'], // name-check: old-name
  [/deepWidgets widget /g, 'berberine widget '], // name-check: old-name
]

/** The names in the page sources of an agent widget: the imports, the virtual module, and the `dw` prefix of the core. */
const SOURCE_TOKENS: readonly [RegExp, string][] = [
  [/@deepwidgets\/(shell|widget-kit)\b/g, '@berberine/$1'], // name-check: old-name
  [/deepwidgets:widget\b/g, 'berberine:widget'], // name-check: old-name
  [/(?<![A-Za-z0-9_-])data-dw(?![A-Za-z0-9_-])/g, 'data-brne'], // name-check: old-name
  [/(?<![A-Za-z0-9_$])dataset\.dw(?![A-Za-z0-9_$])/g, 'dataset.brne'], // name-check: old-name
  [/(?<![A-Za-z0-9_-])dwm-(?=[a-z])/g, 'brnem-'], // name-check: old-name
  // Only the names of the core: a page can have other text with `dw-`.
  [/(?<![A-Za-z0-9_-])dw-(core|surface|state|skeleton|notice)(?![A-Za-z0-9_])/g, 'brne-$1'], // name-check: old-name
]

/** The text files of a profile that hold bundle names, row ids, or absolute paths of the home. */
const PROFILE_FILES = ['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml', 'cordis.yml', NEW.records[0], NEW.records[1],
  join('node_modules', '.modules.yaml'), join('node_modules', '.pnpm', 'lock.yaml'), join('node_modules', '.pnpm-workspace-state-v1.json')]

/** The text files of one kit version that name the core. `.pnpmfile.cjs` stays: its checksum is in the lockfile. */
const KIT_FILES = ['package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml']

/** The file types of the page sources that the migration rewrites. */
const SOURCE_TYPES = new Set(['.ts', '.tsx', '.mts', '.css', '.html'])

/** An old path of the home and the new path that takes its place. */
interface PathMove { from: string; to: string }

/** What one run did. Each line is for the log. */
export interface MigrationResult {
  /** The data home after the run. */
  home: string
  lines: string[]
}

const isDir = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true
const set = (value: string | undefined): value is string => value !== undefined && value.trim() !== ''
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Rewrite the old paths of the home, then the old names. A path matches only as a whole folder name, so a sibling such as
 * `<old home>-bridge` stays. The new home path is kept out of the name rewrite.
 */
function rewrite(text: string, moves: readonly PathMove[], tokens: readonly [RegExp, string][] = TOKENS): string {
  const kept: string[] = []
  let out = text
  for (const move of moves) {
    // Also the form with no leading separator: pnpm writes `link:../../../<path>` relative to the file system root.
    for (const [from, to] of [[move.from, move.to], [move.from.slice(1), move.to.slice(1)]] as const) {
      out = out.replace(new RegExp(`${escape(from)}(?=[\\\\/"'\\s]|$)`, 'gm'), () => {
        kept.push(to)
        return `\u0000${String(kept.length - 1)}\u0000`
      })
    }
  }
  for (const [pattern, replacement] of tokens) out = out.replace(pattern, replacement)
  return out.replace(/\u0000(\d+)\u0000/g, (_, index: string) => kept[Number(index)] ?? '')
}

/** Rewrite one file in place. Gives true when it changed. A missing file changes nothing. */
function rewriteFile(path: string, moves: readonly PathMove[], tokens?: readonly [RegExp, string][]): boolean {
  if (lstatSync(path, { throwIfNoEntry: false })?.isFile() !== true) return false
  const text = readFileSync(path, 'utf8')
  const next = rewrite(text, moves, tokens)
  if (next === text) return false
  writeAtomic(path, next, lstatSync(path).mode & 0o777)
  return true
}

/**
 * Write a file through a temporary file and one rename, so a stop leaves the old text or the new text. The temporary
 * name is fixed: a run that stopped before the rename writes it again.
 */
function writeAtomic(path: string, text: string, mode = 0o600): void {
  const temp = `${path}.berberine-rename.tmp`
  writeFileSync(temp, text, { mode })
  renameSync(temp, path)
}

/** Rename `from` to `to` when `from` exists and `to` does not. Gives true when it renamed. */
function moveIfNew(from: string, to: string): boolean {
  if (lstatSync(from, { throwIfNoEntry: false }) === undefined || lstatSync(to, { throwIfNoEntry: false }) !== undefined) return false
  renameSync(from, to)
  return true
}

/** The moves of a home folder: its path, and its real path when another link names it (on macOS, `/var` is `/private/var`). */
function pathMoves(from: string, realFrom: string, to: string): PathMove[] {
  const moves = [{ from, to }]
  if (realFrom !== from) moves.push({ from: realFrom, to: join(dirname(realFrom), basename(to)) })
  return moves.sort((a, b) => b.from.length - a.from.length)
}

/** Point each link of `node_modules` (and of each scope folder) at the new path and the new name. */
function relinkModules(folder: string, moves: readonly PathMove[], lines: string[]): void {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isDirectory() && entry.name.startsWith('@')) {
      relinkModules(path, moves, lines)
      continue
    }
    if (!entry.isSymbolicLink() || entry.name.endsWith('.berberine-rename.tmp')) continue
    const target = readlinkSync(path)
    const name = rewrite(entry.name, [])
    const next = rewrite(target, moves)
    if (name === entry.name && next === target) continue
    const to = join(folder, name)
    if (to !== path && lstatSync(to, { throwIfNoEntry: false }) !== undefined) {
      unlinkSync(path)
      continue
    }
    // The new link takes its place in one rename before the old link goes, so a stop never leaves the name with no link.
    const temp = `${to}.berberine-rename.tmp`
    if (lstatSync(temp, { throwIfNoEntry: false }) !== undefined) unlinkSync(temp)
    symlinkSync(next, temp)
    renameSync(temp, to)
    if (to !== path) unlinkSync(path)
    lines.push(`relinked ${join(basename(folder), name)}`)
  }
}

/** Rewrite the page sources of one agent widget, in the folder that its install named. */
function migrateSources(source: unknown, lines: string[]): void {
  if (typeof source !== 'string' || !isAbsolute(source) || !isDir(source)) return
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
      const path = join(folder, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile() && SOURCE_TYPES.has(extname(entry.name)) && rewriteFile(path, [], SOURCE_TOKENS)) lines.push(`rewrote ${path}`)
    }
  }
  for (const part of ['src', 'page']) if (isDir(join(source, part))) walk(join(source, part))
}

/** The migration of one profile folder. */
function migrateProfile(profile: string, moves: readonly PathMove[], lines: string[]): void {
  if (moveIfNew(join(profile, OLD.widgets), join(profile, NEW.widgets))) lines.push(`moved ${basename(profile)}/${NEW.widgets}`)
  OLD.records.forEach((name, index) => { moveIfNew(join(profile, name), join(profile, NEW.records[index] ?? name)) })
  for (const file of PROFILE_FILES) if (rewriteFile(join(profile, file), moves)) lines.push(`rewrote ${basename(profile)}/${file}`)
  const widgets = join(profile, NEW.widgets)
  if (isDir(widgets)) {
    for (const slug of readdirSync(widgets)) {
      const folder = join(widgets, slug)
      if (slug.startsWith('.') || !isDir(folder)) continue
      // The mark goes before the move of the meta file and stays until the sources are done, so a run that stopped
      // between the two goes on at the next start.
      const pending = join(folder, SOURCES_PENDING)
      if (existsSync(join(folder, OLD.meta)) && !existsSync(join(folder, NEW.meta))) writeFileSync(pending, '')
      moveIfNew(join(folder, OLD.meta), join(folder, NEW.meta))
      rewriteFile(join(folder, 'package.json'), moves)
      rewriteFile(join(folder, 'cordis.patch.yml'), moves)
      if (!existsSync(pending)) continue
      try {
        migrateSources((JSON.parse(readFileSync(join(folder, NEW.meta), 'utf8')) as { source?: unknown }).source, lines)
      } catch (error) {
        lines.push(`the page sources of ${slug} were not rewritten: ${error instanceof Error ? error.message : String(error)}`)
      }
      rmSync(pending, { force: true })
    }
  }
  if (isDir(join(profile, 'node_modules'))) relinkModules(join(profile, 'node_modules'), moves, lines)
}

/**
 * The widget kit: the current version names the core under the new scope. Its `node_modules` goes, so the kit start
 * installs it again offline from the store of the kit (`kit.service.start`). The extras stay in the lockfile.
 */
function migrateKit(kit: string, lines: string[]): void {
  const current = readlinkSync(join(kit, 'current'), { encoding: 'utf8' })
  if (!/^versions\/[1-9]\d*$/.test(current)) return
  const version = join(kit, current)
  const oldCore = join(version, 'core', `@${OLD.data}`)
  const changed = KIT_FILES.map(file => rewriteFile(join(version, file), [])).some(Boolean)
  // The old core goes last, so a run that stopped after the rewrite finds it and goes on.
  if (!changed && lstatSync(oldCore, { throwIfNoEntry: false }) === undefined) return
  rmSync(join(version, 'node_modules'), { recursive: true, force: true })
  rmSync(oldCore, { recursive: true, force: true })
  lines.push(`kit: ${current} names the new core; the kit start installs it again offline`)
}

/**
 * Migrate the data home of the old name. It never throws: a failed step goes into the lines, and the next start tries
 * again.
 * @param osHome - the home folder of the operator.
 * @param env - the environment of Electron main.
 * @param home - the data home that `resolveDshHome` gives for `env`.
 * @returns the home and one line for each change.
 */
export function migrateDataHome(osHome: string, env: Readonly<Record<string, string | undefined>>, home: string): MigrationResult {
  const lines: string[] = []
  const result = { home, lines }
  try {
    const explicit = set(env.BERBERINE_HOME) || set(env.DSH_HOME)
    const oldHome = join(osHome, OLD.home)
    if (!explicit && home === join(osHome, NEW.home) && isDir(oldHome)) {
      if (existsSync(home)) {
        lines.push(`both ${oldHome} and ${home} exist; the app uses ${home} and leaves ${oldHome} as it is`)
      } else {
        // The record goes into the old home before the move, so it moves with the home. A stop before the move writes it
        // again, and a stop after the move finds it.
        writeAtomic(join(oldHome, MOVE_RECORD), `${JSON.stringify({ from: oldHome, realFrom: realpathSync(oldHome) })}\n`)
        renameSync(oldHome, home)
        lines.push(`moved ${oldHome} to ${home}`)
      }
    }
    if (!isDir(home)) return result
    let moves: PathMove[] = []
    const recordPath = join(home, MOVE_RECORD)
    if (existsSync(recordPath)) {
      const record = JSON.parse(readFileSync(recordPath, 'utf8')) as { from: string; realFrom: string }
      moves = pathMoves(record.from, record.realFrom, home)
      // The file goes while the record exists, so a stop after the move writes it at the next start.
      if (lstatSync(oldHome, { throwIfNoEntry: false }) === undefined) {
        writeAtomic(oldHome, TOMBSTONE, 0o644)
        lines.push(`wrote ${oldHome}: a file that stops the app before the rename`)
      } else if (isDir(oldHome)) {
        lines.push(`${oldHome} is a folder again; the app before the rename made it after the move`)
      }
    }
    const data = join(home, NEW.data)
    const oldData = join(home, OLD.data)
    if (isDir(oldData) && !existsSync(data)) {
      // The record goes into the old folder before the move, so it moves with the folder. Electron main writes only the
      // new adapter path (`connect.path`), so the entries of the chat apps that name an old path of this home move too.
      const homes = [...new Set([home, realpathSync(home), ...moves.map(move => move.from)])]
      const adapters = homes.map(path => join(path, 'bin', OLD.adapter))
      writeAtomic(join(oldData, AGENTS_RECORD), `${JSON.stringify({ entry: OLD.data, adapters })}\n`)
      renameSync(oldData, data)
      lines.push(`moved ${oldData} to ${data}`)
    }
    if (isDir(data)) {
      // The agents record keeps the old paths.
      for (const file of readdirSync(data)) if (file.endsWith('.json') && file !== AGENTS_RECORD && rewriteFile(join(data, file), moves)) lines.push(`rewrote ${NEW.data}/${file}`)
      if (lstatSync(join(data, 'kit', 'current'), { throwIfNoEntry: false })?.isSymbolicLink() === true) migrateKit(join(data, 'kit'), lines)
    }
    // Electron main writes the new fixed path of the adapter at each start (`connect.path`).
    rmSync(join(home, 'bin', OLD.adapter), { force: true })
    const profiles = join(home, 'profiles')
    if (isDir(profiles)) {
      for (const name of readdirSync(profiles)) if (isDir(join(profiles, name))) migrateProfile(join(profiles, name), moves, lines)
    }
    if (moves.length > 0) rmSync(recordPath, { force: true })
  } catch (error) {
    lines.push(`the migration stopped, and the next start goes on: ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
  }
  return result
}
