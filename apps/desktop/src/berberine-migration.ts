import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join } from 'node:path'

const OLD = {
  home: '.deepwidgets', // name-check: old-name
  data: 'deepwidgets', // name-check: old-name
  widgets: 'deepwidgets-widgets', // name-check: old-name
  meta: 'deepwidgets-widget.json', // name-check: old-name
  adapter: 'deepwidgets-mcp', // name-check: old-name
  records: ['deepwidgets-template-bundles.json', 'deepwidgets-seed-widgets.json'], // name-check: old-name
} as const

const NEW = {
  home: '.berberine',
  data: 'berberine',
  widgets: 'berberine-widgets',
  meta: 'berberine-widget.json',
  records: ['berberine-template-bundles.json', 'berberine-seed-widgets.json'],
} as const

export const MOVE_RECORD = '.berberine-home-move.json'

const TOMBSTONE = [
  'berberine moved this data home to ~/.berberine.',
  'This file stops the app before the rename to berberine, so that app does not start with a new empty home.',
  'Remove that app and its login item. Keep this file while that app is on this computer.',
  '',
].join('\n')

const SOURCES_PENDING = '.berberine-sources-pending'

export const AGENTS_RECORD = 'rename-agents.json'

const TOKENS: readonly [RegExp, string][] = [
  [/@deepwidgets\//g, '@berberine/'], // name-check: old-name
  [/deepwidgets-agent-/g, 'berberine-agent-'], // name-check: old-name
  [/deepwidgets-widgets/g, 'berberine-widgets'], // name-check: old-name
  [/deepwidgets-widget-/g, 'berberine-widget-'], // name-check: old-name
  [/deepwidgets-kit/g, 'berberine-kit'], // name-check: old-name
  [/deepWidgets widget /g, 'berberine widget '], // name-check: old-name
]

const SOURCE_TOKENS: readonly [RegExp, string][] = [
  [/@deepwidgets\/(shell|widget-kit)\b/g, '@berberine/$1'], // name-check: old-name
  [/deepwidgets:widget\b/g, 'berberine:widget'], // name-check: old-name
  [/(?<![A-Za-z0-9_-])data-dw(?![A-Za-z0-9_-])/g, 'data-brne'], // name-check: old-name
  [/(?<![A-Za-z0-9_$])dataset\.dw(?![A-Za-z0-9_$])/g, 'dataset.brne'], // name-check: old-name
  [/(?<![A-Za-z0-9_-])dwm-(?=[a-z])/g, 'brnem-'], // name-check: old-name
  [/(?<![A-Za-z0-9_-])dw-(core|surface|state|skeleton|notice)(?![A-Za-z0-9_])/g, 'brne-$1'], // name-check: old-name
]

const PROFILE_FILES = ['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml', 'cordis.yml', NEW.records[0], NEW.records[1],
  join('node_modules', '.modules.yaml'), join('node_modules', '.pnpm', 'lock.yaml'), join('node_modules', '.pnpm-workspace-state-v1.json')]

const KIT_FILES = ['package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml']

const SOURCE_TYPES = new Set(['.ts', '.tsx', '.mts', '.css', '.html'])

interface PathMove { from: string; to: string }

export interface MigrationResult {
  home: string
  lines: string[]
}

const isDir = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true
const set = (value: string | undefined): value is string => value !== undefined && value.trim() !== ''
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function rewrite(text: string, moves: readonly PathMove[], tokens: readonly [RegExp, string][] = TOKENS): string {
  const kept: string[] = []
  let out = text
  for (const move of moves) {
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

function rewriteFile(path: string, moves: readonly PathMove[], tokens?: readonly [RegExp, string][]): boolean {
  if (lstatSync(path, { throwIfNoEntry: false })?.isFile() !== true) return false
  const text = readFileSync(path, 'utf8')
  const next = rewrite(text, moves, tokens)
  if (next === text) return false
  writeAtomic(path, next, lstatSync(path).mode & 0o777)
  return true
}

function writeAtomic(path: string, text: string, mode = 0o600): void {
  const temp = `${path}.berberine-rename.tmp`
  writeFileSync(temp, text, { mode })
  renameSync(temp, path)
}

function moveIfNew(from: string, to: string): boolean {
  if (lstatSync(from, { throwIfNoEntry: false }) === undefined || lstatSync(to, { throwIfNoEntry: false }) !== undefined) return false
  renameSync(from, to)
  return true
}

function pathMoves(from: string, realFrom: string, to: string): PathMove[] {
  const moves = [{ from, to }]
  if (realFrom !== from) moves.push({ from: realFrom, to: join(dirname(realFrom), basename(to)) })
  return moves.sort((a, b) => b.from.length - a.from.length)
}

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
    const temp = `${to}.berberine-rename.tmp`
    if (lstatSync(temp, { throwIfNoEntry: false }) !== undefined) unlinkSync(temp)
    symlinkSync(next, temp)
    renameSync(temp, to)
    if (to !== path) unlinkSync(path)
    lines.push(`relinked ${join(basename(folder), name)}`)
  }
}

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

function migrateProfile(profile: string, moves: readonly PathMove[], lines: string[]): void {
  if (moveIfNew(join(profile, OLD.widgets), join(profile, NEW.widgets))) lines.push(`moved ${basename(profile)}/${NEW.widgets}`)
  OLD.records.forEach((name, index) => { moveIfNew(join(profile, name), join(profile, NEW.records[index] ?? name)) })
  for (const file of PROFILE_FILES) if (rewriteFile(join(profile, file), moves)) lines.push(`rewrote ${basename(profile)}/${file}`)
  const widgets = join(profile, NEW.widgets)
  if (isDir(widgets)) {
    for (const slug of readdirSync(widgets)) {
      const folder = join(widgets, slug)
      if (slug.startsWith('.') || !isDir(folder)) continue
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

function migrateKit(kit: string, lines: string[]): void {
  const current = readlinkSync(join(kit, 'current'), { encoding: 'utf8' })
  if (!/^versions\/[1-9]\d*$/.test(current)) return
  const version = join(kit, current)
  const oldCore = join(version, 'core', `@${OLD.data}`)
  const changed = KIT_FILES.map(file => rewriteFile(join(version, file), [])).some(Boolean)
  if (!changed && lstatSync(oldCore, { throwIfNoEntry: false }) === undefined) return
  rmSync(join(version, 'node_modules'), { recursive: true, force: true })
  rmSync(oldCore, { recursive: true, force: true })
  lines.push(`kit: ${current} names the new core; the kit start installs it again offline`)
}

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
      const homes = [...new Set([home, realpathSync(home), ...moves.map(move => move.from)])]
      const adapters = homes.map(path => join(path, 'bin', OLD.adapter))
      writeAtomic(join(oldData, AGENTS_RECORD), `${JSON.stringify({ entry: OLD.data, adapters })}\n`)
      renameSync(oldData, data)
      lines.push(`moved ${oldData} to ${data}`)
    }
    if (isDir(data)) {
      for (const file of readdirSync(data)) if (file.endsWith('.json') && file !== AGENTS_RECORD && rewriteFile(join(data, file), moves)) lines.push(`rewrote ${NEW.data}/${file}`)
      if (lstatSync(join(data, 'kit', 'current'), { throwIfNoEntry: false })?.isSymbolicLink() === true) migrateKit(join(data, 'kit'), lines)
    }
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
