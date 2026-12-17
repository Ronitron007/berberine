/**
 * Shared types for single-source widget kit metadata (`dist/parts.json`) consumed by
 * Ask-First BM25 search (`kit-search.ts`) and Scan-at-Install AST hints (`kit-scan.ts`).
 * @module @berberine/mcp/kit-types
 */

/** One tag or ARIA role selector used in `hasChild` and `notInside` rule clauses. */
export interface ElementSelector {
  kind: 'tag' | 'role'
  value: string
}

/** One compiled `@match-rule` clause from a kit component's JSDoc in `berberine/shell/src/ui/*.tsx`. */
export interface CompiledRule {
  tag?: string
  type?: { allow?: string[]; exclude?: string[] }
  role?: string[]
  attr?: { present?: string[]; absent?: string[] }
  hasChild?: ElementSelector[]
  notInside?: ElementSelector[]
}

/** One OpenUI program entry declared by `@program` on a kit part. */
export interface ProgramEntryMeta {
  entry: string
  signature: string
}

/** Compiled metadata for one exported part in `berberine/shell/dist/parts.json`. */
export interface PartMeta {
  name: string
  exports: string[]
  purpose: string
  matchWords: string[]
  rules: CompiledRule[]
  matchNone?: string
  program: ProgramEntryMeta[]
}

/** The parsed contents of `berberine/shell/dist/parts.json`. */
export interface PartsCatalog {
  index: string
  parts: Record<string, string>
  meta: Record<string, PartMeta>
}
