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

/** A schema that can hold more values, so it can drop a field at any depth. */
type Holder = z.core.$ZodObjectDef | z.core.$ZodRecordDef | z.core.$ZodArrayDef | z.core.$ZodTupleDef

/**
 * The schemas that read a value of `schemas`: each member of a union and each side of an intersection. A schema of a plain
 * value, such as a string, reads no field. Undefined when one of them can read any field, or when that can not be known:
 * any value, a transform before the schema, a lazy schema, a custom check, or a schema of another zod version.
 * Each schema counts one time. Without that, the members of a recursive union double at each level of the value.
 */
function holdersOf(schemas: readonly z.core.$ZodType[]): Holder[] | undefined {
  const holders = new Set<Holder>()
  // The loop also visits each schema that it adds.
  const seen = new Set(schemas)
  for (const schema of seen) {
    // A widget bundle brings its own zod, and its schema can be of a version with no `_zod`.
    const { def } = (schema as Partial<z.core.$ZodTypes>)._zod ?? {}
    switch (def?.type) {
      case 'object':
      case 'record':
      case 'array':
      case 'tuple':
        holders.add(def)
        break
      case 'optional':
      case 'nullable':
      case 'default':
      case 'prefault':
      case 'nonoptional':
      case 'readonly':
      case 'catch':
        seen.add(def.innerType)
        break
      case 'pipe':
        seen.add(def.in)
        break
      case 'union':
        for (const option of def.options) seen.add(option)
        break
      case 'intersection':
        seen.add(def.left).add(def.right)
        break
      case 'string':
      case 'number':
      case 'boolean':
      case 'literal':
      case 'enum':
      case 'null':
      case 'undefined':
      case 'never':
        break
      default: return undefined
    }
  }
  return [...holders]
}

/** The schemas that read the item `index` of an array. */
function itemSchemas(holder: Holder, index: number): z.core.$ZodType[] {
  if (holder.type === 'array') return [holder.element]
  if (holder.type !== 'tuple') return []
  const item = holder.items[index] ?? holder.rest
  return item === null ? [] : [item]
}

/** The schemas that read the field `name` of an object. A strict object has the catchall `never`, which reads nothing. */
function fieldSchemas(holder: Holder, name: string): z.core.$ZodType[] {
  if (holder.type === 'record') return [holder.valueType]
  if (holder.type !== 'object') return []
  const own = Object.hasOwn(holder.shape, name) ? holder.shape[name] : undefined
  if (own !== undefined) return [own]
  return holder.catchall === undefined || holder.catchall._zod.def.type === 'never' ? [] : [holder.catchall]
}

/**
 * The paths in `value` that no schema of `schemas` reads. In a union, a field that one member reads is not in the list,
 * also when another member took the value. A strict object refuses a field, so alone it drops none.
 */
function droppedPaths(schemas: readonly z.core.$ZodType[], value: unknown, path: string): string[] {
  if (typeof value !== 'object' || value === null) return []
  const holders = holdersOf(schemas)
  if (holders === undefined) return []
  if (Array.isArray(value)) return value.flatMap((item, index) => droppedPaths(holders.flatMap((holder) => itemSchemas(holder, index)), item, `${path}[]`))
  const drops = holders.some((holder) => holder.type === 'object' && holder.catchall === undefined)
  return Object.entries(value).flatMap(([name, item]) => {
    const at = path === '' ? name : `${path}.${name}`
    const readers = holders.flatMap((holder) => fieldSchemas(holder, name))
    if (readers.length > 0) return droppedPaths(readers, item, at)
    return drops ? [at] : []
  })
}

/**
 * The fields of `args` that `schema` drops, so the handler does not get them, at each depth: `text`, `point.z`,
 * `items[].naem`. The items of an array share one path, and each path comes one time. A field is left out when it can not
 * be known that it is dropped.
 */
export function ignoredFields(schema: z.ZodType | undefined, args: unknown): string[] {
  return schema === undefined || Array.isArray(args) ? [] : [...new Set(droppedPaths([schema], args, ''))]
}
