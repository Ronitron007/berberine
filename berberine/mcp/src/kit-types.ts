/**
 * The shape of `dist/parts.json` of `@berberine/shell` with the match data of each part (spec `kit_matching`). The
 * search (`kit-search.ts`) and the scan (`kit-scan.ts`) read only this data, so no rule or word of a part lives in this
 * package.
 * @module @berberine/mcp/kit-types
 */

/** One element of a rule condition that names a tag, or a role as `role:<name>`. */
export interface ElementRef { kind: 'tag' | 'role'; value: string }

/**
 * One `@match-rule` of a part, compiled. Each set field is a condition, and all conditions must hold.
 * - `tag`: the lowercase tag of the element.
 * - `type`: the literal `type` is in `allow`, or is not in `exclude`.
 * - `role`: the literal `role` is in the list.
 * - `attr`: each name of `present` is on the element, and no name of `absent`.
 * - `hasChild`: each ref matches an element inside this one.
 * - `notInside`: no element around this one matches a ref.
 */
export interface CompiledRule {
  tag?: string
  type?: { allow?: string[]; exclude?: string[] }
  role?: string[]
  attr?: { present?: string[]; absent?: string[] }
  hasChild?: ElementRef[]
  notInside?: ElementRef[]
}

/** One entry of the OpenUI catalog that shows a part, with its positional arguments, such as `Stat(label, value)`. */
export interface ProgramEntryMeta { entry: string; signature: string }

/** The match data of one part. */
export interface PartMeta {
  /** The file name without `.tsx`, such as `closable-tabs`. */
  name: string
  exports: string[]
  /** The first sentence of the comment of the part. */
  purpose: string
  matchWords: string[]
  /** Empty when the part has `matchNone`. */
  rules: CompiledRule[]
  /** The reason of `@match-none`: no rule can find the part. */
  matchNone?: string
  /** Empty for `@program none:` and `@program later:`. */
  program: ProgramEntryMeta[]
}

/** `dist/parts.json`: the index and the types of each part, and the match data. */
export interface PartsCatalog {
  index: string
  parts: Record<string, string>
  meta: Record<string, PartMeta>
}
