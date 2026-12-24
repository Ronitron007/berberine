import type { GateName } from './creation.ts'
import { outputNextStep } from './output-gate.ts'
import { pageNextStep, type PageGateName } from './page-gate.ts'

export const TYPE_ERROR = /\(TS\d+\)\]/

export const CONTRACT_GAP = /widgets: [a-z0-9-]+: contract gap: (.+) must be one line/

const WINDOW_NEXT_STEP = 'Fix the field window of the widget definition in src/index.ts. layer is "top" or "normal". width and height are whole numbers of points from 80 to 4096. resizable is true or false. chip is the name of one key of the state, a non-empty string. icon is { lucide: "<name>" } with the name of a Lucide icon, such as "bell", or { glyph: "<text>" } with one or two characters of letters, digits, or marks, at most 8 code points in all, not an emoji. color is a hex colour "#RRGGBB", such as "#3A7BD5". window takes no other field. Then call widget_install again with the same folder. Nothing was installed.'

function contractNextStep(gaps: string): string {
  const fields = gaps.split(', ').map((gap) => gap === 'about' ? 'about to the widget definition' : `description to the action ${gap.slice(0, gap.lastIndexOf('.'))}`)
  return `In src/index.ts, add ${fields.join(', and ')}. Each is one line of 1 to 300 characters. about says what the widget is for and when to use it. description says what the action does, and what makes it different from an action that looks alike. Then call widget_install again with the same folder. Nothing was installed.`
}

export function testNextStep(diagnostics: readonly string[]): string | undefined {
  const gaps = diagnostics.map((line) => CONTRACT_GAP.exec(line)?.[1]).find((found) => found !== undefined)
  if (gaps !== undefined) return contractNextStep(gaps)
  return diagnostics.some((line) => /widgets: [a-z0-9-]+: window[ .]/.test(line)) ? WINDOW_NEXT_STEP : undefined
}

const isPageGate = (gate: GateName): gate is PageGateName => gate.startsWith('page-')

export function gateNextStep(gate: GateName, diagnostics: readonly string[]): string | undefined {
  if (isPageGate(gate)) return pageNextStep(gate, [...diagnostics])
  return gate === 'output' ? outputNextStep(diagnostics) : testNextStep(diagnostics)
}
