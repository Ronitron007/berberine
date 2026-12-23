import { join } from 'node:path'
import { z } from 'zod'
import { readJson } from './records.ts'

const schemas = z.record(z.string(), z.record(z.string(), z.unknown()))
const returnsFile = z.object({ returns: schemas, $defs: schemas })

export type WidgetReturns = z.infer<typeof returnsFile>

export const RETURNS_FILE = 'returns.json'

export function readReturns(root: string): WidgetReturns | undefined {
  for (const folder of [root, join(root, 'lib')]) {
    const found = returnsFile.safeParse(readJson(join(folder, RETURNS_FILE)))
    if (found.success) return found.data
  }
  return undefined
}

export interface ResultWarning {
  action: string
  field: string
  message: string
}

export type ResultCheck = (action: string, result: unknown) => ResultWarning | undefined

export const CHECK_LIMIT = 500_000
const VALUE_SIZE = 10

function tooLarge(value: unknown): boolean {
  let left = CHECK_LIMIT
  const visit = (item: unknown): boolean => {
    left -= typeof item === 'string' ? item.length + VALUE_SIZE : VALUE_SIZE
    if (left < 0) return true
    return typeof item === 'object' && item !== null && Object.values(item).some(visit)
  }
  return visit(value)
}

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

const pathText = (path: readonly PropertyKey[]): string =>
  path.reduce<string>((text, key) => typeof key === 'number' ? `${text}[]` : /^[A-Za-z_$][\w$]*$/.test(String(key)) ? `${text}.${String(key)}` : `${text}[${JSON.stringify(String(key))}]`, 'result')

export function resultCheck({ returns, $defs }: WidgetReturns, log: (warning: ResultWarning) => void): ResultCheck {
  const built = new Map<string, z.ZodType>()
  const logged = new Set<string>()
  const wrong = (action: string, schema: Record<string, unknown>, value: unknown): ResultWarning | undefined => {
    const type = built.get(action) ?? z.fromJSONSchema({ ...schema, $defs })
    built.set(action, type)
    if (type.safeParse(value).success) return undefined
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

export interface WidgetOutput {
  types: WidgetReturns
  check: ResultCheck
}

export function readOutput(root: string | undefined, log: (warning: ResultWarning) => void): WidgetOutput | undefined {
  const types = root === undefined ? undefined : readReturns(root)
  return types === undefined ? undefined : { types, check: resultCheck(types, log) }
}
