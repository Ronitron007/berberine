/**
 * The author lines of the widget contract (`contract.about`, `contract.description`): one line that says what the
 * widget is for, and one line for each action. The runtime keeps a definition with a gap and names it in `describe()`
 * (`contract.existing`). The test run gate of an install refuses each gap.
 * @module @berberine/widgets/composable/contract
 */

/** The most characters of `about` and of a `description`. */
const CONTRACT_LINE_MAX = 300

/** The parts of a definition that hold the author lines. The values come from untyped widget code. */
interface ContractDef {
  readonly about?: unknown
  readonly actions: readonly { readonly name: string, readonly description?: unknown }[]
}

/** The author line, or null when it is missing, blank, or longer than {@link CONTRACT_LINE_MAX}. */
export const contractLine = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' && value.length <= CONTRACT_LINE_MAX ? value : null

/** Each author line that a definition does not have: `about`, or `<action>.description`. */
export function contractGaps(def: ContractDef): string[] {
  return [
    ...(contractLine(def.about) === null ? ['about'] : []),
    ...def.actions.filter((action) => contractLine(action.description) === null).map((action) => `${action.name}.description`),
  ]
}

/**
 * Refuse a definition with a gap, for the test run gate of an install (`contract.existing`). The runtime does not call it.
 * @throws {TypeError} The text names each gap.
 */
export function checkContract(slug: string, def: ContractDef): void {
  const gaps = contractGaps(def)
  if (gaps.length > 0) throw new TypeError(`widgets: ${slug}: contract gap: ${gaps.join(', ')} must be one line of 1 to ${String(CONTRACT_LINE_MAX)} characters`)
}
