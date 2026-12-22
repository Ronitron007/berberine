/**
 * The output types of the actions of a widget at run time (`contract.returns`). The install and the build write them
 * next to the code of the widget as `returns.json`. `describe()` gives them, and the runtime checks each result against
 * them after the call ended: a result that does not match gives a warning, and the call and its write stay. A bundle from before `contract.returns` has no file, and its results get no check.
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

/** A result that does not match the return type of its handler. It never fails a call, and it never drops a write. */
export interface ResultWarning {
  action: string
  /** The path of the first wrong field, from `result`. */
  field: string
  message: string
}

/** Checks a result. Gives a warning, or undefined for a result that matches or gets no check. */
export type ResultCheck = (action: string, result: unknown) => ResultWarning | undefined

/** The largest result that gets a check, in characters of JSON, about. A canvas of 426 KB takes 3 ms, or 8 ms with a mismatch. */
export const CHECK_LIMIT = 500_000
/** About what a value with no text takes in JSON, with its key. */
const VALUE_SIZE = 10

/** Whether `value` takes more than {@link CHECK_LIMIT}. The walk stops there, also in a value that contains itself. */
function tooLarge(value: unknown): boolean {
  let left = CHECK_LIMIT
  const visit = (item: unknown): boolean => {
    left -= typeof item === 'string' ? item.length + VALUE_SIZE : VALUE_SIZE
    if (left < 0) return true
    return typeof item === 'object' && item !== null && Object.values(item).some(visit)
  }
  return visit(value)
}

/** The path and the text of the first wrong field. In a union, it is the one of the member that matches the furthest. */
function firstWrong(issue: z.core.$ZodIssue): { path: PropertyKey[], message: string } {
  const own = { path: issue.path, message: issue.message }
  if (issue.code !== 'invalid_union') return own
  let deepest = own
  for (const [first] of issue.errors) {
    if (first === undefined) continue
    const inner = firstWrong(first)
    if (issue.path.length + inner.path.length > deepest.path.length) deepest = { path: [...issue.path, ...inner.path], message: inner.message }
  }
  return deepest
}

/** `result.rows[].id`: an item of a list has no number, so each item gives the same path. */
const pathText = (path: readonly PropertyKey[]): string =>
  path.reduce<string>((text, key) => typeof key === 'number' ? `${text}[]` : /^[A-Za-z_$][\w$]*$/.test(String(key)) ? `${text}.${String(key)}` : `${text}[${JSON.stringify(String(key))}]`, 'result')

/**
 * Make the result check of a widget. It builds the zod schema of an action at the first result of the action.
 *
 * The check reads the value itself, because a JSON copy of a large result costs as much as the check. Only a value that
 * does not pass is checked again as JSON: a Date is text there, and an undefined item of an array is null.
 * @param log - gets each warning one time for each action and field.
 */
export function resultCheck({ returns, $defs }: WidgetReturns, log: (warning: ResultWarning) => void): ResultCheck {
  const built = new Map<string, z.ZodType>()
  const logged = new Set<string>()
  const wrong = (action: string, schema: Record<string, unknown>, value: unknown): ResultWarning | undefined => {
    const type = built.get(action) ?? z.fromJSONSchema({ ...schema, $defs })
    built.set(action, type)
    if (type.safeParse(value).success) return undefined
    // In a list, JSON writes a value that it does not have, such as a function, as null.
    const copy: unknown = JSON.parse(JSON.stringify([value]))
    const issue = z.tuple([type]).safeParse(copy).error?.issues[0]
    if (issue === undefined) return undefined
    const { path: [, ...path], message } = firstWrong(issue)
    return { action, field: pathText(path), message }
  }
  return (action, result) => {
    const schema = returns[action]
    if (schema === undefined) return undefined
    let warning: ResultWarning | undefined
    try {
      if (tooLarge(result)) return undefined
      warning = wrong(action, schema, result ?? null)
    } catch (error) {
      // The call has ended with success, so a value that JSON can not hold must not fail it here.
      warning = { action, field: 'result', message: `the result can not be checked: ${error instanceof Error ? error.message : String(error)}` }
    }
    const key = `${action} ${warning?.field ?? ''}`
    if (warning !== undefined && !logged.has(key)) {
      logged.add(key)
      log(warning)
    }
    return warning
  }
}

/** The output types of a bundle, and the check of a result against them. */
export interface WidgetOutput {
  types: WidgetReturns
  check: ResultCheck
}

/** The output of the widget package in `root`. Undefined for a bundle with no output types. `log` is as in {@link resultCheck}. */
export function readOutput(root: string | undefined, log: (warning: ResultWarning) => void): WidgetOutput | undefined {
  const types = root === undefined ? undefined : readReturns(root)
  return types === undefined ? undefined : { types, check: resultCheck(types, log) }
}
