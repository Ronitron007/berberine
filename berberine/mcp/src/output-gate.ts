/**
 * The output gate (`contract.returns`): the JSON Schema of the result of each action, from the return type of its
 * handler. It refuses a return type that is or holds `unknown` or `any`. The lint gate checked the types before it.
 * @module @berberine/mcp/output-gate
 */
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import type { CallOutcome } from '@berberine/widgets'
import type { GapRule } from './contract-gaps.ts'
import type { GateReport } from './creation.ts'
import type { OutputTypes, WidgetReturns } from './output-schema.ts'

export type { WidgetReturns } from './output-schema.ts'

const OUTPUT_LIMIT_MS = 60_000
const MAX_DIAGNOSTICS = 20

/** The file of the output types in a bundle folder, `RETURNS_FILE` of `@berberine/widgets`. */
export const RETURNS_FILE = 'returns.json'

/** The next step of a refusal of the output gate. */
export const OUTPUT_NEXT_STEP = 'The return type of a handler is the contract of its action, so it can not be or hold unknown or any. In each diagnostic, the path starts at the result of the action. Give that value a type that names its fields: write the type of the state, parse the data with zod, or annotate the return type of the handler. Then call widget_install again with the same folder. Nothing was installed.'

/**
 * Read the output types of the sources in `<staging>/src`.
 * @param tsconfig - the tsconfig of the staging folder.
 * @param child - the file `output-child.js` on the disk.
 * @param gaps - with `warn`, a refusal is a warning, and the refused actions have no output type (`contract.existing`).
 */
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
  const line = stdout.split('\n').find((item) => item.startsWith('RESULT '))
  const types = line === undefined ? undefined : JSON.parse(line.slice(7)) as OutputTypes
  const diagnostics = types?.diagnostics ?? [`the process that reads the return types gave no result: ${reason.slice(-600)}`]
  const found = diagnostics.slice(0, MAX_DIAGNOSTICS)
  const warn = gaps === 'warn'
  return { report: { gate: 'output', ok: warn || found.length === 0, ms: Math.round(performance.now() - started), diagnostics: warn ? [] : found, warnings: warn ? found : [] }, types }
}

/**
 * The output types of the actions that the widget registered in the test run. An action whose name the types do not give
 * has the type of these actions, `rest`. A refused action has none.
 */
export function registeredReturns(types: OutputTypes | undefined, actions: readonly { slug: string, name: string }[], slug: string): WidgetReturns {
  if (types === undefined) return { returns: {}, $defs: {} }
  const returns: WidgetReturns['returns'] = {}
  for (const { name } of actions.filter((action) => action.slug === slug)) {
    const schema = types.refused.includes(name) ? undefined : types.returns[name] ?? types.rest
    if (schema !== undefined) returns[name] = schema
  }
  return { returns, $defs: types.$defs }
}

/** The next step of the warning of a result that does not match the return type of its handler. */
const WARNING_NEXT_STEP = 'The call worked, and its write is stored: do not send it again. For the author of the widget: the state can come from an older version of the code. In the source folder, fill the field where the handler reads the state, or make the field optional in its type. Then call widget_reload.'

/** The answer of a call for an agent: its warning has the next step. */
export function adviseAuthor({ warning, ...outcome }: CallOutcome): Omit<CallOutcome, 'warning'> & { warning?: NonNullable<CallOutcome['warning']> & { nextStep: string } } {
  return warning === undefined ? outcome : { ...outcome, warning: { ...warning, nextStep: WARNING_NEXT_STEP } }
}
