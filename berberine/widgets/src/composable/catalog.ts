import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { createParser, type Parser } from '@openuidev/lang-core'
import { SlotRefusal } from './types.ts'

export const SLOT_CATALOG_ENV = 'BERBERINE_SLOT_CATALOG'

export const LANG_CORE = '1.0.1'

export const UNAVAILABLE = 'slot-catalog-unavailable'

export type PortRef =
  | { kind: 'prop', key: string }
  | { kind: 'arrayField', key: string, field: string }
  | { kind: 'recordKeys', key: string }

export interface ReadyCatalog {
  readonly ok: true
  readonly parser: Parser
  readonly ports: Readonly<Record<string, readonly PortRef[]>>
  readonly partsGuide: string
}

export type SlotCatalog = ReadyCatalog | { readonly ok: false, readonly reason: string }

export function slotCatalogFile(): string {
  const chosen = process.env[SLOT_CATALOG_ENV]
  if (chosen !== undefined && chosen !== '') return chosen
  return join(dirname(createRequire(import.meta.url).resolve('@berberine/shell/package.json')), 'dist', 'slot-catalog.json')
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const isPortRef = (value: unknown): value is PortRef => isRecord(value) && typeof value.key === 'string'
  && (value.kind === 'prop' || value.kind === 'recordKeys' || (value.kind === 'arrayField' && typeof value.field === 'string'))

function portTable(value: unknown): Record<string, PortRef[]> | undefined {
  if (!isRecord(value)) return undefined
  const entries = Object.entries(value)
  return entries.every(([, refs]) => Array.isArray(refs) && refs.every(isPortRef)) ? Object.fromEntries(entries) as Record<string, PortRef[]> : undefined
}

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
    return { ok: true, parser: createParser(found.schema, found.root), ports, partsGuide: found.partsGuide }
  } catch (error) {
    return { ok: false, reason: `the parser of ${path} did not compile (${error instanceof Error ? error.message : String(error)})` }
  }
}

export const unavailableText = (reason: string): string =>
  `${UNAVAILABLE}: ${reason}. Nothing changed. The host checks drawings with this file, so try again after a build of the shell writes it.`

export function readyCatalog(catalog: SlotCatalog): ReadyCatalog {
  if (!catalog.ok) throw new SlotRefusal(unavailableText(catalog.reason))
  return catalog
}
