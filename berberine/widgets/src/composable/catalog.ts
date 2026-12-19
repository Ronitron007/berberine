/**
 * The slot catalog of the host (composable slot, unit `slot.host`, plan delta D2). The shell build writes
 * `@berberine/shell/dist/slot-catalog.json` (`scripts/slot-catalog.ts`): the JSON Schema of the slot library, the props of
 * each slot part that name ports, and the guide of the parts. The runtime loads it once, when it starts, and compiles the
 * parser of lang-core then, so a handler never pays for it. A catalog that is missing, that does not read, or that was made
 * for another lang-core is unavailable: a failure of the runtime that a later start can fix, never a verdict on a drawing.
 * @module @berberine/widgets/composable/catalog
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { createParser, type LibraryJSONSchema, type Parser } from '@openuidev/lang-core'
import { SlotRefusal } from './types.ts'

/** A test hook: the path of the slot catalog in place of the file of the shell build. The runtime reads it when it starts. */
export const SLOT_CATALOG_ENV = 'BERBERINE_SLOT_CATALOG'

/**
 * The version of `@openuidev/lang-core` that this module parses with: the exact pin in `package.json`. The runtime loads
 * the pinned copy, and the test run child of `@berberine/mcp` bundles the same copy, so both compare a catalog with this
 * version. `tests/slot-validate.spec.ts` checks that the pin and the installed copy have this version.
 */
export const LANG_CORE = '1.0.1'

/** The first word of each refusal for an unavailable catalog. */
export const UNAVAILABLE = 'slot-catalog-unavailable'

/** A prop of a slot part that names ports, as the catalog lists it (`PortRef` of `@berberine/shell/src/slot/parts.ts`). */
export type PortRef =
  | { kind: 'prop', key: string }
  | { kind: 'arrayField', key: string, field: string }
  | { kind: 'recordKeys', key: string }

/** A catalog that loaded, with its compiled parser. */
export interface ReadyCatalog {
  readonly ok: true
  readonly parser: Parser
  /** The props of each slot part that name ports, by part name. */
  readonly ports: Readonly<Record<string, readonly PortRef[]>>
  /** The guide of the slot parts. */
  readonly partsGuide: string
}

/** The slot catalog: loaded, or unavailable with the reason. */
export type SlotCatalog = ReadyCatalog | { readonly ok: false, readonly reason: string }

/** The path of the slot catalog: the test hook {@link SLOT_CATALOG_ENV}, else the file of the shell build. */
export function slotCatalogFile(): string {
  const chosen = process.env[SLOT_CATALOG_ENV]
  if (chosen !== undefined && chosen !== '') return chosen
  return join(dirname(createRequire(import.meta.url).resolve('@berberine/shell/package.json')), 'dist', 'slot-catalog.json')
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const isPortRef = (value: unknown): value is PortRef => isRecord(value) && typeof value.key === 'string'
  && (value.kind === 'prop' || value.kind === 'recordKeys' || (value.kind === 'arrayField' && typeof value.field === 'string'))

/** The port table of a catalog, or undefined when it has another shape. */
function portTable(value: unknown): Record<string, PortRef[]> | undefined {
  if (!isRecord(value)) return undefined
  const entries = Object.entries(value)
  return entries.every(([, refs]) => Array.isArray(refs) && refs.every(isPortRef)) ? Object.fromEntries(entries) as Record<string, PortRef[]> : undefined
}

/**
 * Load the slot catalog and compile its parser. It never throws: each failure gives an unavailable catalog.
 * @param file - gives the path of the catalog. A throw of it, such as a shell that does not resolve, is a failure too.
 * @param loaded - the version of lang-core that parses. A catalog of another version is unavailable, with both versions.
 */
export function loadCatalog(file: () => string, loaded: string = LANG_CORE): SlotCatalog {
  let path = 'the slot catalog'
  let found: unknown
  try {
    path = file()
    found = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    return { ok: false, reason: `${path} can not be read (${error instanceof Error ? error.message : String(error)})` }
  }
  if (!isRecord(found) || typeof found.langCore !== 'string' || typeof found.root !== 'string' || !isRecord(found.schema) || typeof found.partsGuide !== 'string') {
    return { ok: false, reason: `${path} is not a slot catalog: it needs langCore, root, schema, ports, and partsGuide` }
  }
  if (found.langCore !== loaded) return { ok: false, reason: `${path} was made for lang-core ${found.langCore}, and the host parses with lang-core ${loaded}` }
  const ports = portTable(found.ports)
  if (ports === undefined) return { ok: false, reason: `${path} has no table of the port props of each slot part` }
  try {
    return { ok: true, parser: createParser(found.schema as LibraryJSONSchema, found.root), ports, partsGuide: found.partsGuide }
  } catch (error) {
    return { ok: false, reason: `the parser of ${path} did not compile (${error instanceof Error ? error.message : String(error)})` }
  }
}

/** The text of the refusal for an unavailable catalog. It starts with {@link UNAVAILABLE}. */
export const unavailableText = (reason: string): string =>
  `${UNAVAILABLE}: ${reason}. Nothing changed. The host checks drawings with this file, so try again after a build of the shell writes it.`

/** The loaded catalog, or the refusal {@link UNAVAILABLE} for a catalog that did not load. */
export function readyCatalog(catalog: SlotCatalog): ReadyCatalog {
  if (!catalog.ok) throw new SlotRefusal(unavailableText(catalog.reason))
  return catalog
}
