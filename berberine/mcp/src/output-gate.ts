/**
 * The output gate (`contract.returns`): the JSON Schema of the result of each action, from the return type of its
 * handler. It refuses a return type that is or holds `unknown` or `any`. The lint gate checked the types before it.
 * @module @berberine/mcp/output-gate
 */
import { execFile } from 'node:child_process'
import { join } from 'node:path'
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
 */
export async function outputGate(staging: string, tsconfig: string, child: string): Promise<{ report: GateReport, types: OutputTypes | undefined }> {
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
  return { report: { gate: 'output', ok: diagnostics.length === 0, ms: Math.round(performance.now() - started), diagnostics: diagnostics.slice(0, MAX_DIAGNOSTICS), warnings: [] }, types }
}

/**
 * The output types of the actions that the widget registered in the test run. An action whose name the types do not give
 * has the type of these actions, `rest`.
 */
export function registeredReturns(types: OutputTypes, actions: readonly { slug: string, name: string }[], slug: string): WidgetReturns {
  const returns: WidgetReturns['returns'] = {}
  for (const { name } of actions.filter((action) => action.slug === slug)) {
    const schema = types.returns[name] ?? types.rest
    if (schema !== undefined) returns[name] = schema
  }
  return { returns, $defs: types.$defs }
}
