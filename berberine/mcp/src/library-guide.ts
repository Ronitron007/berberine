/**
 * The parts of the widget kit for the guide of the mode `create` (`agent_library.guide.one_way`): their file names, and
 * the props of the parts that an agent names (`kit_components.guide`). `berberine/shell/scripts/parts.ts` makes
 * `dist/parts.json` from the parts.
 * @module @berberine/mcp/library-guide
 */
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import type { PartMeta, PartsCatalog } from './kit-types.ts'

/** A file that the build of the shell generated in its folder `dist/`. */
export function shellFile(name: string): Promise<string> {
  const require = createRequire(import.meta.url)
  return readFile(join(dirname(require.resolve('@berberine/shell/package.json')), 'dist', name), 'utf8')
}

/** The argument `parts` of `widget_guide`. */
export const PARTS_INPUT = z.array(z.string()).min(1).max(20).optional().describe('Only with mode create: the files of the parts of the widget kit whose props you need, for example ["stat", "list"].')

/** The parts of the widget kit, from `berberine/shell/scripts/parts.ts`: the list, and the types of each part by the name of its file. */
const partsSchema = z.object({ index: z.string(), parts: z.record(z.string(), z.string()) })

/** The file names of the parts of the widget kit, without `.tsx`. */
export async function partNames(): Promise<string[]> {
  return Object.keys(partsSchema.parse(JSON.parse(await shellFile('parts.json'))).parts)
}

/** The props of the parts that an agent names (`kit_components.guide`), and the names that no part has. */
export async function partsProps(names: string[]): Promise<Record<string, unknown>> {
  const { parts } = partsSchema.parse(JSON.parse(await shellFile('parts.json')))
  const asked = [...new Set(names.map((name) => name.replace(/^@berberine\/shell\/ui\//u, '').replace(/\.tsx$/u, '')))]
  const found = asked.filter((name) => Object.hasOwn(parts, name))
  const unknown = asked.filter((name) => !Object.hasOwn(parts, name))
  return {
    parts: Object.fromEntries(found.map((name) => [`@berberine/shell/ui/${name}.tsx`, parts[name]])),
    ...(unknown.length === 0 ? {} : { unknown, nextStep: `There is no part ${unknown.join(', ')}. Name a part by its file. The parts are: ${Object.keys(parts).join(', ')}.` }),
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string')

/** True when `value` has the fields of one part in `dist/parts.json`. */
function isPartMeta(value: unknown): value is PartMeta {
  if (!isRecord(value) || typeof value.name !== 'string' || typeof value.purpose !== 'string') return false
  if (!strings(value.exports) || !strings(value.matchWords) || !Array.isArray(value.rules) || !Array.isArray(value.program)) return false
  if (value.matchNone !== undefined && typeof value.matchNone !== 'string') return false
  return value.rules.every((rule) => isRecord(rule)) && value.program.every((entry) => isRecord(entry) && typeof entry.entry === 'string' && typeof entry.signature === 'string')
}

/** `dist/parts.json` with its match data. Ask-first search and the install scan both read it. */
export async function loadPartsCatalog(): Promise<PartsCatalog> {
  const value: unknown = JSON.parse(await shellFile('parts.json'))
  const { index, parts } = partsSchema.parse(value)
  if (!isRecord(value) || !isRecord(value.meta)) throw new Error('parts.json has no meta')
  const meta: Record<string, PartMeta> = {}
  for (const [name, item] of Object.entries(value.meta)) {
    if (!isPartMeta(item)) throw new Error(`parts.json meta of ${name} does not match`)
    meta[name] = item
  }
  return { index, parts, meta }
}
