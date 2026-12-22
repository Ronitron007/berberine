/**
 * The next step for a refusal of each gate. The test run gate can name a field of the widget definition.
 * @module @berberine/mcp/gate-next-step
 */
import type { GateName } from './creation.ts'
import { OUTPUT_NEXT_STEP } from './output-gate.ts'
import { pageNextStep, type PageGateName } from './page-gate.ts'

/** The type error of a definition with no `about` or an action with no `description` (`contract.existing`). */
export const MISSING_LINE = /Property '(?:about|description)' is missing in type/

/** The refusal of the test run for the gaps of the author lines: `about`, or `<action>.description` for each action. */
export const CONTRACT_GAP = /widgets: [a-z0-9-]+: contract gap: (.+) must be one line/

/**
 * window_manager.defaults (gate_gap_misleads_agent): the next step when the test run refused the field `window` of the
 * definition. The limits are those of `window_manager.provisional`.
 */
const WINDOW_NEXT_STEP = 'Fix the field window of the widget definition in src/index.ts. layer is "top" or "normal". width and height are whole numbers of points from 80 to 4096. resizable is true or false. chip is the name of one key of the state, a non-empty string. icon is { lucide: "<name>" } with the name of a Lucide icon, such as "bell", or { glyph: "<text>" } with one or two characters of letters, digits, or marks, at most 8 code points in all, not an emoji. color is a hex colour "#RRGGBB", such as "#3A7BD5". window takes no other field. Then call widget_install again with the same folder. Nothing was installed.'

/** contract.existing: the next step for the author lines that the definition does not have. It names each field and action. */
function contractNextStep(gaps: string): string {
  const fields = gaps.split(', ').map((gap) => gap === 'about' ? 'about to the widget definition' : `description to the action ${gap.slice(0, gap.lastIndexOf('.'))}`)
  return `In src/index.ts, add ${fields.join(', and ')}. Each is one line of 1 to 300 characters. about says what the widget is for and when to use it. description says what the action does, and what makes it different from an action that looks alike. Then call widget_install again with the same folder. Nothing was installed.`
}

/** The next step of a refusal of the lint gate or the test run gate, or undefined for the default next step. */
export function testNextStep(diagnostics: readonly string[]): string | undefined {
  const gaps = diagnostics.map((line) => CONTRACT_GAP.exec(line)?.[1]).find((found) => found !== undefined)
  if (gaps !== undefined) return contractNextStep(gaps)
  return diagnostics.some((line) => /widgets: [a-z0-9-]+: window[ .]/.test(line)) ? WINDOW_NEXT_STEP : undefined
}

const isPageGate = (gate: GateName): gate is PageGateName => gate.startsWith('page-')

/** The next step of a refusal of `gate`, or undefined for the default next step. */
export function gateNextStep(gate: GateName, diagnostics: readonly string[]): string | undefined {
  if (isPageGate(gate)) return pageNextStep(gate, [...diagnostics])
  return gate === 'output' ? OUTPUT_NEXT_STEP : testNextStep(diagnostics)
}
