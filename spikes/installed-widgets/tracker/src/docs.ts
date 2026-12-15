/**
 * The source `docs` of the collector (`tracker.collector`): the map file, the specs, the plans, and the task files of
 * `origin/main` (`tracker.tree`). It runs `git fetch origin`, then reads each file with `git show origin/main:<path>`,
 * so a change in a worktree does not change the tree before it merges. The parsers are pure functions.
 *
 * Agent port: when `origin/main` has no `docs/map.yml`, the map comes from the local map file of the widget,
 * `<data home>/berberine/tracker/map.yml`. The repository of berberine keeps no file of the tracker.
 * @module
 */
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { parseBlockYaml } from './map-yaml'
import { MAP_STATES, type DocsModel, type MapPart, type MapPr, type MapSpec, type MapState, type PlanDoc, type SpecDoc, type UnitRow } from './model'
import { run } from './run'

/** The ref that the tracker reads. */
const REF = 'origin/main'
/** The map file (`tracker.map`). */
export const MAP_FILE = 'docs/map.yml'

const mapSpecSchema = z.object({ spec: z.string().min(1), waits: z.string().min(1).optional(), state: z.enum(MAP_STATES).optional(), why: z.string().min(1).optional() }).strict()
/** A dropped PR of Loose ends. The parser gives each scalar as text, so the number is text here. */
const mapPrSchema = z.object({ pr: z.string().regex(/^\d+$/), state: z.literal('dropped'), why: z.string().min(1).optional() }).strict()
type MapPartInput = z.infer<typeof mapSpecSchema> | z.infer<typeof mapPrSchema> | { facet: string, icon?: string | undefined, about?: string | undefined, parts?: MapPartInput[] | undefined }
const mapPartSchema: z.ZodType<MapPartInput> = z.lazy(() => z.union([
  mapSpecSchema,
  mapPrSchema,
  z.object({ facet: z.string().min(1), icon: z.string().optional(), about: z.string().optional(), parts: z.array(mapPartSchema).optional() }).strict(),
]))
const mapSchema = z.array(mapPartSchema)

/** Give each optional field only when it has a value (`exactOptionalPropertyTypes`). */
function toPart(input: MapPartInput): MapPart {
  if ('pr' in input) return { pr: Number(input.pr), state: input.state, ...(input.why === undefined ? {} : { why: input.why }) }
  if ('spec' in input) {
    return {
      spec: input.spec,
      ...(input.waits === undefined ? {} : { waits: input.waits }),
      ...(input.state === undefined ? {} : { state: input.state }),
      ...(input.why === undefined ? {} : { why: input.why }),
    }
  }
  return {
    facet: input.facet,
    ...(input.icon === undefined ? {} : { icon: input.icon }),
    ...(input.about === undefined ? {} : { about: input.about }),
    parts: (input.parts ?? []).map(toPart),
  }
}

/**
 * Parse the map file.
 * @throws {Error} when the text is not YAML or does not have the form of `tracker.map`.
 */
export function parseMap(text: string, source: string = MAP_FILE): MapPart[] {
  let parsed: unknown
  try { parsed = parseBlockYaml(text) } catch (error) { throw new Error(`${source}: ${error instanceof Error ? error.message : String(error)}`) }
  const checked = mapSchema.safeParse(parsed ?? [])
  if (!checked.success) throw new Error(`${source} does not have the form of tracker.map: ${z.prettifyError(checked.error)}`)
  return checked.data.map(toPart)
}

/** The spec entries of a map, by name. */
function mapSpecs(parts: readonly MapPart[], out = new Map<string, MapSpec>()): Map<string, MapSpec> {
  for (const part of parts) {
    if ('spec' in part) out.set(part.spec, part)
    else if ('facet' in part) mapSpecs(part.parts, out)
  }
  return out
}

/** The dropped PRs of a map, by number. */
export function mapPrs(parts: readonly MapPart[], out = new Map<number, MapPr>()): Map<number, MapPr> {
  for (const part of parts) {
    if ('pr' in part) out.set(part.pr, part)
    else if ('facet' in part) mapPrs(part.parts, out)
  }
  return out
}

/** A refusal of a map write: the map names no such spec. */
export class NotInMapError extends Error {}

/**
 * Give a spec, or a PR of Loose ends, the state `state` in the text of a map file, and give the new text. The edit
 * changes only the lines `state:` and `why:` of the item `- spec: <spec>` or `- pr: <number>`, so each comment and each
 * other line stays. A PR that the map does not name gets a new item at the end. A `why` replaces the old one; with no
 * `why`, the state `done` removes the old one. The `why` is a double-quoted YAML text. The new text must parse, and must
 * give the item the state.
 * @throws {NotInMapError} when no item of the map names the spec.
 * @throws {Error} when the new text does not parse.
 */
export function editMapState(text: string, target: { spec: string } | { pr: number }, state: MapState, why: string | undefined): string {
  const field = 'spec' in target ? 'spec' : 'pr'
  const spec = 'spec' in target ? target.spec : String(target.pr)
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(/\r?\n/)
  const keyOf = (line: string): { indent: number, key: string, value: string } | undefined => {
    const match = /^(\s*)(?:-\s+)?([A-Za-z_]+):\s*(.*)$/.exec(line)
    return match === null ? undefined : { indent: line.length - line.trimStart().replace(/^-\s+/, '').length, key: match[2] ?? '', value: match[3] ?? '' }
  }
  const unquote = (value: string): string => {
    const bare = value.replace(/\s+#.*$/, '').trim()
    if (bare.startsWith('"')) { try { return JSON.parse(bare) as string } catch { return bare } }
    if (bare.startsWith("'")) return bare.slice(1, -1).replaceAll("''", "'")
    return bare
  }
  const whyText = why === undefined ? undefined : JSON.stringify(why.replace(/\s+/g, ' ').trim())
  const start = lines.findIndex((line) => { const key = /^\s*-\s+/.test(line) ? keyOf(line) : undefined; return key?.key === field && unquote(key.value) === spec })
  if (start < 0 && 'pr' in target) {
    // A new item at the end of the top list: `- pr: <number>` with its state and why.
    const body = text.replace(/\s+$/, '')
    const item = [`- pr: ${spec}`, `  state: ${state}`, ...(whyText === undefined ? [] : [`  why: ${whyText}`])].join(eol)
    const next = `${body === '' ? '' : `${body}${eol}`}${item}${eol}`
    if (mapPrs(parseMap(next, 'the new map')).get(target.pr)?.state !== state) throw new Error(`the new map does not give PR #${spec} the state ${state}`)
    return next
  }
  if (start < 0) throw new NotInMapError(`the map names no spec ${spec}`)
  const dash = (lines[start] ?? '').length - (lines[start] ?? '').trimStart().length
  const indent = keyOf(lines[start] ?? '')?.indent ?? dash + 2
  // The lines of the item: each line after it with a larger indent. A blank line or a comment does not end it.
  let stateAt = -1
  let whyAt = -1
  for (let at = start + 1; at < lines.length; at += 1) {
    const line = lines[at] ?? ''
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    if (line.length - line.trimStart().length <= dash) break
    const key = keyOf(line)
    if (key?.indent !== indent) continue
    if (key.key === 'state') stateAt = at
    if (key.key === 'why') whyAt = at
  }
  const pad = ' '.repeat(indent)
  const whyLine = whyText === undefined ? undefined : `${pad}why: ${whyText}`
  if (whyAt >= 0) {
    if (whyLine !== undefined) lines[whyAt] = whyLine
    else if (state === 'done') { lines.splice(whyAt, 1); if (stateAt > whyAt) stateAt -= 1 }
  }
  if (stateAt >= 0) lines[stateAt] = `${pad}state: ${state}`
  else { lines.splice(start + 1, 0, `${pad}state: ${state}`); stateAt = start + 1; if (whyAt > start) whyAt += 1 }
  if (whyLine !== undefined && whyAt < 0) lines.splice(stateAt + 1, 0, whyLine)
  const next = lines.join(eol)
  const parsed = parseMap(next, 'the new map')
  const entry = 'spec' in target ? mapSpecs(parsed).get(target.spec) : mapPrs(parsed).get(target.pr)
  if (entry?.state !== state) throw new Error(`the new map does not give ${spec} the state ${state}`)
  return next
}

/** The backticked name in a heading line, such as `tracker` in "# Tracker of the repo work `tracker`". */
function headingName(line: string): string | undefined {
  const names = [...line.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? '')
  return names.at(-1)
}

/** Markdown as plain text: links as their text, and no backticks, bold, or italics. */
export function plain(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The first sentence of a text, as plain text. */
export function firstSentence(text: string): string | undefined {
  const flat = plain(text)
  if (flat === '') return undefined
  const match = /^(.+?[.!?])(?=\s|$)/.exec(flat)
  return match?.[1] ?? flat
}

/** The first heading line (`# ...`) of a Markdown text, and the lines after it. */
function splitHeading(text: string): { heading: string | undefined, rest: string[] } {
  const lines = text.split(/\r?\n/)
  const at = lines.findIndex((line) => /^#\s/.test(line))
  return at < 0 ? { heading: undefined, rest: lines } : { heading: lines[at], rest: lines.slice(at + 1) }
}

/** Parse a spec: the name of its first heading, and its first sentence (`tracker.summary`). */
export function parseSpec(file: string, text: string): SpecDoc | undefined {
  const { heading, rest } = splitHeading(text)
  const name = heading === undefined ? undefined : headingName(heading)
  if (name === undefined) return undefined
  const paragraph: string[] = []
  for (const line of rest) {
    const trimmed = line.trim()
    if (trimmed === '') { if (paragraph.length > 0) break; continue }
    if (/^(#|\||```|>|<)/.test(trimmed)) { if (paragraph.length > 0) break; continue }
    paragraph.push(trimmed.replace(/^[-*]\s+/, ''))
  }
  const first = firstSentence(paragraph.join(' '))
  return { name, file, ...(first === undefined ? {} : { first }) }
}

/** The cells of one Markdown table row. A `|` in backticks or after `\` does not split. */
export function tableCells(line: string): string[] {
  const cells: string[] = []
  let cell = ''
  let code = false
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index] ?? ''
    if (char === '\\' && body[index + 1] === '|') { cell += '|'; index += 1; continue }
    if (char === '`') code = !code
    if (char === '|' && !code) { cells.push(cell.trim()); cell = ''; continue }
    cell += char
  }
  cells.push(cell.trim())
  return cells
}

/** Parse a plan: the spec of its first heading (`<spec>.plan`), and the rows of its table `## Units`. */
export function parsePlan(file: string, text: string): PlanDoc | undefined {
  const { heading, rest } = splitHeading(text)
  const name = heading === undefined ? undefined : headingName(heading)
  if (name === undefined || !name.endsWith('.plan')) return undefined
  const units: UnitRow[] = []
  let inUnits = false
  let header: string[] | undefined
  for (const line of rest) {
    if (/^##\s/.test(line)) { inUnits = /^##\s+Units\b/.test(line); header = undefined; continue }
    if (!inUnits || !line.trim().startsWith('|')) continue
    const cells = tableCells(line)
    if (header === undefined) { header = cells.map((cell) => cell.toLowerCase()); continue }
    if (cells.every((cell) => /^:?-+:?$/.test(cell))) continue
    const unit = /^`([^`]+)`$/.exec(cells[0] ?? '')?.[1]
    if (unit === undefined) continue
    const column = (title: string): string => cells[header?.indexOf(title) ?? -1] ?? ''
    const change = firstSentence(column('change'))
    const needs = [...column('needs').matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? '').filter((need) => need !== '')
    units.push({ name: unit, ...(change === undefined ? {} : { change }), needs })
  }
  return { spec: name.slice(0, -'.plan'.length), file, units }
}

/** The unit name of a task file: the backticked name of its first heading, such as `tracker.first`. */
export function parseTask(text: string): string | undefined {
  const { heading } = splitHeading(text)
  return heading === undefined ? undefined : headingName(heading)
}

/** The result of one read of the source `docs`. */
export interface DocsRead {
  docs: DocsModel
  /** A part that failed and did not stop the read, such as `git fetch` or a missing map file. */
  problems: string[]
  /** The local map file, when the map came from it. A map of `origin/main` is not written by the tracker. */
  mapFile?: string
}

/**
 * Read `docs/` of `origin/main` in the repository `repo`. `localMap` is the map file to read when `origin/main` has no
 * `docs/map.yml`.
 * @throws {Error} when `origin/main` can not be read at all.
 */
export async function readDocs(repo: string, localMap?: string): Promise<DocsRead> {
  const problems: string[] = []
  try {
    // A fetch that needs a password fails at once: git asks no question, and a credential helper shows no window.
    await run('git', ['fetch', '--quiet', 'origin'], repo, { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' })
  } catch (error) {
    // The last fetched origin/main still gives a tree; the error shows with the source.
    problems.push(error instanceof Error ? error.message : String(error))
  }
  const listing = await run('git', ['ls-tree', '--name-only', REF, '--', 'docs/specs/', 'docs/plans/', 'docs/tasks/', MAP_FILE], repo)
  const names = listing.split('\n')
  const files = names.filter((file) => file.endsWith('.md'))
  const show = (file: string): Promise<string> => run('git', ['show', `${REF}:${file}`], repo)

  let map: MapPart[] = []
  let mapFile: string | undefined
  try {
    if (names.includes(MAP_FILE)) map = parseMap(await show(MAP_FILE))
    else if (localMap === undefined) throw new Error(`${REF} has no ${MAP_FILE}`)
    else {
      const text = await readFile(localMap, 'utf8').catch((error: unknown) => {
        if ((error as { code?: unknown } | null)?.code === 'ENOENT') throw new Error(`${REF} has no ${MAP_FILE}, and ${localMap} does not exist`)
        throw error
      })
      map = parseMap(text, localMap)
      mapFile = localMap
    }
  } catch (error) {
    problems.push(error instanceof Error ? error.message.split('\n')[0] ?? '' : String(error))
  }

  // A few git processes at a time, so a large docs folder does not start one process for each file at once.
  const texts = new Map<string, string>()
  const queue = [...files]
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let file = queue.shift(); file !== undefined; file = queue.shift()) texts.set(file, await show(file))
  }))

  const specs: SpecDoc[] = []
  const plans: PlanDoc[] = []
  const tasks: Record<string, string> = {}
  for (const file of files) {
    const text = texts.get(file) ?? ''
    if (file.startsWith('docs/specs/')) {
      const spec = parseSpec(file, text)
      if (spec !== undefined) specs.push(spec)
    } else if (file.startsWith('docs/plans/')) {
      const plan = parsePlan(file, text)
      if (plan !== undefined) plans.push(plan)
    } else if (!file.endsWith('/README.md')) {
      const unit = parseTask(text)
      if (unit !== undefined) tasks[unit] = file
    }
  }
  // One read of the history gives the last commit time of each docs file: the newest commit of a file comes first.
  const fileTimes: Record<string, number> = {}
  try {
    const log = await run('git', ['log', '--format=%x00%ct', '--name-only', REF, '--', 'docs/specs/', 'docs/plans/', 'docs/tasks/'], repo)
    for (const commit of log.split('\0')) {
      const [time, ...paths] = commit.split('\n')
      const at = Number(time) * 1000
      if (!Number.isFinite(at) || at <= 0) continue
      for (const path of paths) if (path !== '' && fileTimes[path] === undefined) fileTimes[path] = at
    }
  } catch (error) {
    problems.push(error instanceof Error ? error.message.split('\n')[0] ?? '' : String(error))
  }
  return { docs: { map, specs, plans, tasks, fileTimes }, problems, ...(mapFile === undefined ? {} : { mapFile }) }
}
