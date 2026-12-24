import { mergeStatements } from '@openuidev/lang-core'
import type { ReadyCatalog } from './catalog.ts'
import { SlotRefusal } from './types.ts'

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
