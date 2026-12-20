/**
 * The change of an `edit` (composable slot, unit `slot.host`, spec S4): a fragment of statements that replaces the
 * statements of the same names in the open drawing. `mergeStatements` of lang-core merges it, the merge of the page
 * library, and drops each statement that the root no longer reaches. The fragment may name statements of the drawing, and
 * it may leave out the root, so `no-root` and unresolved names pass here. The merged program then takes the whole check.
 * @module @berberine/widgets/composable/patch
 */
import { mergeStatements } from '@openuidev/lang-core'
import type { ReadyCatalog } from './catalog.ts'
import { SlotRefusal } from './types.ts'

/**
 * Merge `change` into `base`.
 * @returns the merged text.
 * @throws {SlotRefusal} for a change with no statement, a change that is not complete, a change with an error of the
 *   parser, and a change that replaced nothing: `mergeStatements` gives back the base for a text that it can not read.
 */
export function mergeChange(catalog: ReadyCatalog, base: string, change: string): string {
  const fragment = catalog.parser.parse(change)
  if (fragment.meta.incomplete) throw new SlotRefusal('the change is not complete: a bracket, a quote, or a call is not closed. Nothing changed.')
  if (fragment.meta.statementCount < 1) throw new SlotRefusal('the change has no statement. Send whole statements, such as: a = Knob("cutoff"). Nothing changed.')
  const errors = fragment.meta.errors.filter((error) => error.code !== 'no-root' && error.severity !== 'warning')
  if (errors.length > 0) throw new SlotRefusal(`the change has errors. Nothing changed. Fix these and send it again:\n- ${errors.map((error) => `${error.code}: ${error.message}`).join('\n- ')}`)
  const merged = mergeStatements(base, change)
  if (merged === base) throw new SlotRefusal('the change replaced nothing: the open drawing already has these statements. Nothing changed.')
  return merged
}
