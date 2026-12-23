/**
 * The `args` of an action, as an agent needs them (`agent_fixes.describe`, `agent_fixes.ignored`): the JSON Schema of what
 * to send, and the fields that the zod schema of the action drops without an error.
 * @module @berberine/widgets/action-args
 */
import { z } from 'zod'

/** The JSON Schema of the input side: a field with a default is not in `required`. It has no `$schema` line. */
export function argsJsonSchema(args: z.ZodType): Record<string, unknown> {
  const { $schema: _dialect, ...schema } = z.toJSONSchema(args, { io: 'input' })
  return schema
}

/** The names that each of `schemas` knows together, or undefined when the names of one of them can not be known. */
function namesOfAll(schemas: readonly z.core.$ZodType[]): Set<string> | undefined {
  const names = new Set<string>()
  for (const schema of schemas) {
    const known = knownNames(schema)
    if (known === undefined) return undefined
    for (const name of known) names.add(name)
  }
  return names
}

/**
 * The names of the top-level fields that `schema` knows. Undefined when it drops no field, and when the fields that it
 * reads can not be known: a strict or a loose object, a record, a transform before the schema, a custom check, or a schema of another zod version.
 */
function knownNames(schema: z.core.$ZodType): Set<string> | undefined {
  // A widget bundle brings its own zod, and its schema can be of a version with no `_zod`.
  const { def } = (schema as Partial<z.core.$ZodTypes>)._zod ?? {}
  switch (def?.type) {
    case 'object':
      // A strict object has the catchall `never`: it refuses another field, and drops none.
      return def.catchall === undefined ? new Set(Object.keys(def.shape)) : undefined
    case 'optional':
    case 'nullable':
    case 'default':
    case 'prefault':
    case 'nonoptional':
    case 'readonly':
    case 'catch':
      return knownNames(def.innerType)
    case 'pipe': return knownNames(def.in)
    // A field that one member knows is a field of the schema, also when another member took the args.
    case 'union': return namesOfAll(def.options)
    case 'intersection': return namesOfAll([def.left, def.right])
    default: return undefined
  }
}

/** The top-level fields of `args` that `schema` does not know, so the handler does not get them. Empty when that can not be known. */
export function ignoredFields(schema: z.ZodType | undefined, args: unknown): string[] {
  if (schema === undefined || typeof args !== 'object' || args === null || Array.isArray(args)) return []
  const known = knownNames(schema)
  return known === undefined ? [] : Object.keys(args).filter((name) => !known.has(name))
}
