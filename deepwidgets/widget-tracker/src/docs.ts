/**
 * The source `docs` of the collector (`tracker.collector`): the map file, the specs, the plans, and the task files of
 * `origin/main` (`tracker.tree`). It runs `git fetch origin`, then reads each file with `git show origin/main:<path>`,
 * so a change in a worktree does not change the tree before it merges. The parsers are pure functions.
 * @module
 */
import { parse as parseYaml } from 'yaml'
import { z } from 'zod'
import type { DocsModel, MapPart, PlanDoc, SpecDoc, UnitRow } from './model.ts'
import { run } from './run.ts'

/** The ref that the tracker reads. */
const REF = 'origin/main'
/** The map file (`tracker.map`). */
export const MAP_FILE = 'docs/map.yml'

const mapSpecSchema = z.object({ spec: z.string().min(1), waits: z.string().min(1).optional(), state: z.literal('done').optional() }).strict()
type MapPartInput = z.infer<typeof mapSpecSchema> | { facet: string, icon?: string | undefined, about?: string | undefined, parts?: MapPartInput[] | undefined }
const mapPartSchema: z.ZodType<MapPartInput> = z.lazy(() => z.union([
  mapSpecSchema,
  z.object({ facet: z.string().min(1), icon: z.string().optional(), about: z.string().optional(), parts: z.array(mapPartSchema).optional() }).strict(),
]))
const mapSchema = z.array(mapPartSchema)

/** Give each optional field only when it has a value (`exactOptionalPropertyTypes`). */
function toPart(input: MapPartInput): MapPart {
  if ('spec' in input) {
    return { spec: input.spec, ...(input.waits === undefined ? {} : { waits: input.waits }), ...(input.state === undefined ? {} : { state: input.state }) }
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
export function parseMap(text: string): MapPart[] {
  const checked = mapSchema.safeParse(parseYaml(text) ?? [])
  if (!checked.success) throw new Error(`${MAP_FILE} does not have the form of tracker.map: ${z.prettifyError(checked.error)}`)
  return checked.data.map(toPart)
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
}

/**
 * Read `docs/` of `origin/main` in the repository `repo`.
 * @throws {Error} when `origin/main` can not be read at all.
 */
export async function readDocs(repo: string): Promise<DocsRead> {
  const problems: string[] = []
  try {
    // A fetch that needs a password fails at once: git asks no question, and a credential helper shows no window.
    await run('git', ['fetch', '--quiet', 'origin'], repo, { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' })
  } catch (error) {
    // The last fetched origin/main still gives a tree; the error shows with the source.
    problems.push(error instanceof Error ? error.message : String(error))
  }
  const listing = await run('git', ['ls-tree', '--name-only', REF, '--', 'docs/specs/', 'docs/plans/', 'docs/tasks/'], repo)
  const files = listing.split('\n').filter((file) => file.endsWith('.md'))
  const show = (file: string): Promise<string> => run('git', ['show', `${REF}:${file}`], repo)

  let map: MapPart[] = []
  try {
    map = parseMap(await show(MAP_FILE))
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
  return { docs: { map, specs, plans, tasks }, problems }
}
