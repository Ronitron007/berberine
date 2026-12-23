import { z } from 'zod'

export function argsJsonSchema(args: z.ZodType): Record<string, unknown> {
  const { $schema: _dialect, ...schema } = z.toJSONSchema(args, { io: 'input' })
  return schema
}

type Holder = z.core.$ZodObjectDef | z.core.$ZodRecordDef | z.core.$ZodArrayDef | z.core.$ZodTupleDef

function holdersOf(schemas: readonly z.core.$ZodType[]): Holder[] | undefined {
  const holders = new Set<Holder>()
  const seen = new Set(schemas)
  for (const schema of seen) {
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

function itemSchemas(holder: Holder, index: number): z.core.$ZodType[] {
  if (holder.type === 'array') return [holder.element]
  if (holder.type !== 'tuple') return []
  const item = holder.items[index] ?? holder.rest
  return item === null ? [] : [item]
}

function fieldSchemas(holder: Holder, name: string): z.core.$ZodType[] {
  if (holder.type === 'record') return [holder.valueType]
  if (holder.type !== 'object') return []
  const own = Object.hasOwn(holder.shape, name) ? holder.shape[name] : undefined
  if (own !== undefined) return [own]
  return holder.catchall === undefined || holder.catchall._zod.def.type === 'never' ? [] : [holder.catchall]
}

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

export function ignoredFields(schema: z.ZodType | undefined, args: unknown): string[] {
  return schema === undefined || Array.isArray(args) ? [] : [...new Set(droppedPaths([schema], args, ''))]
}
