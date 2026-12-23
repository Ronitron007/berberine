import { execFile } from 'node:child_process'
import { join } from 'node:path'
import type { CallOutcome } from '@berberine/widgets'
import type { GapRule } from './contract-gaps.ts'
import type { GateReport } from './creation.ts'
import type { OutputTypes, WidgetReturns } from './output-schema.ts'

export type { WidgetReturns } from './output-schema.ts'

const OUTPUT_LIMIT_MS = 60_000
const MAX_DIAGNOSTICS = 20

export const RETURNS_FILE = 'returns.json'

const OUTPUT_NEXT_STEP = 'The return type of a handler is the contract of its action, so it can not be or hold unknown or any. In each diagnostic, the path starts at the result of the action. Give that value a type that names its fields: write the type of the state, parse the data with zod, or annotate the return type of the handler. Then call widget_install again with the same folder. Nothing was installed.'

const NO_TYPES = 'the gate could not read the return types of the handlers'

const NO_TYPES_NEXT_STEP = 'The return types of the handlers are too large to read, or the reader failed: the diagnostic says why. Often a handler returns an object of a library with hundreds of fields, or a generic type that contains itself. Return a small object with only the fields that a caller needs, and annotate the return type of the handler. Then call widget_install again with the same folder. Nothing was installed.'

export const outputNextStep = (diagnostics: readonly string[]): string =>
  diagnostics.some((line) => line.startsWith(NO_TYPES)) ? NO_TYPES_NEXT_STEP : OUTPUT_NEXT_STEP

function parseResult(stdout: string): OutputTypes | undefined {
  const line = stdout.split('\n').find((item) => item.startsWith('RESULT '))
  try {
    return line === undefined ? undefined : JSON.parse(line.slice(7)) as OutputTypes
  } catch {
    // ignore-error: a cut line has no whole result, and the gate gives the reason of the process
    return undefined
  }
}

export async function outputGate(staging: string, tsconfig: string, child: string, gaps: GapRule = 'refuse'): Promise<{ report: GateReport, types: OutputTypes | undefined }> {
  const started = performance.now()
  const { stdout, reason } = await new Promise<{ stdout: string, reason: string }>((resolve) => {
    execFile(process.execPath, [child, tsconfig, join(staging, 'src')], {
      cwd: staging,
      encoding: 'utf8',
      timeout: OUTPUT_LIMIT_MS,
      maxBuffer: 1 << 26,
      env: { PATH: process.env.PATH ?? '', ELECTRON_RUN_AS_NODE: '1' },
    }, (error, out, err) => { resolve({ stdout: out, reason: `${error?.message ?? ''} ${err}`.trim() }) })
  })
  const types = parseResult(stdout)
  const diagnostics = types?.diagnostics ?? [`${NO_TYPES}: ${reason.slice(-600)}`]
  const found = diagnostics.slice(0, MAX_DIAGNOSTICS)
  const warn = gaps === 'warn'
  return { report: { gate: 'output', ok: warn || found.length === 0, ms: Math.round(performance.now() - started), diagnostics: warn ? [] : found, warnings: warn ? found : [] }, types }
}

export function registeredReturns(types: OutputTypes | undefined, actions: readonly { slug: string, name: string }[], slug: string): WidgetReturns {
  if (types === undefined) return { returns: {}, $defs: {} }
  const returns: WidgetReturns['returns'] = {}
  for (const { name } of actions.filter((action) => action.slug === slug)) {
    const schema = types.refused.includes(name) ? undefined : types.returns[name] ?? types.rest
    if (schema !== undefined) returns[name] = schema
  }
  return { returns, $defs: types.$defs }
}

const WARNING_NEXT_STEP = 'The call worked, and its write is stored: do not send it again. For the author of the widget: the state can come from an older version of the code. In the source folder, fill the field where the handler reads the state, or make the field optional in its type. Then call widget_reload.'

export function adviseAuthor({ warning, ...outcome }: CallOutcome): Omit<CallOutcome, 'warning'> & { warning?: NonNullable<CallOutcome['warning']> & { nextStep: string } } {
  return warning === undefined ? outcome : { ...outcome, warning: { ...warning, nextStep: WARNING_NEXT_STEP } }
}
