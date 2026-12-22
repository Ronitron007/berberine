/**
 * The output types of the actions of a widget at run time (`contract.returns`). The install and the build write them
 * next to the code of the widget as `returns.json`. `describe()` gives them, and the runtime checks each result against
 * them before the commit of the call. A bundle from before `contract.returns` has no file, and its results get no check.
 * @module @berberine/widgets/returns
 */
import { join } from 'node:path'
import { z } from 'zod'
import { readJson } from './records.ts'

const schemas = z.record(z.string(), z.record(z.string(), z.unknown()))
const returnsFile = z.object({ returns: schemas, $defs: schemas })

/** The JSON Schema of the result of each action, by name, and the named types that each `$ref` in them points to. */
export type WidgetReturns = z.infer<typeof returnsFile>

/** The file of a bundle, in the folder of its `index.js`. */
export const RETURNS_FILE = 'returns.json'

/**
 * Read the output types of a widget package.
 * @param root - the package folder. An agent bundle has the file there, and a built-in package has it in `lib/`.
 */
export function readReturns(root: string): WidgetReturns | undefined {
  for (const folder of [root, join(root, 'lib')]) {
    const found = returnsFile.safeParse(readJson(join(folder, RETURNS_FILE)))
    if (found.success) return found.data
  }
  return undefined
}

/** Checks a result. Gives the text of the mismatch, or undefined for a good result. */
export type ResultCheck = (action: string, result: unknown) => string | undefined

/** The most characters of a mismatch: a union gives a line for each of its members. */
const MISMATCH_LIMIT = 600

/**
 * Make the result check of a widget. It builds the zod schema of an action at the first result of the action.
 *
 * The check reads the value itself, because a JSON copy of a large result costs as much as the check. Only a value that
 * does not pass is checked again as JSON: a Date is text there, and an undefined item of an array is null.
 */
export function resultCheck({ returns, $defs }: WidgetReturns): ResultCheck {
  const built = new Map<string, z.ZodType>()
  return (action, result) => {
    const schema = returns[action]
    if (schema === undefined) return undefined
    let type = built.get(action)
    if (type === undefined) {
      type = z.fromJSONSchema({ ...schema, $defs } as Parameters<typeof z.fromJSONSchema>[0])
      built.set(action, type)
    }
    const value = result ?? null
    if (type.safeParse(value).success) return undefined
    const text = JSON.stringify(value) as string | undefined
    const checked = type.safeParse(text === undefined ? null : JSON.parse(text))
    return checked.success ? undefined : z.prettifyError(checked.error).slice(0, MISMATCH_LIMIT)
  }
}
