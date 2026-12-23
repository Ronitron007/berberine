/** The args of an action for an agent (`agent_fixes.describe`, `agent_fixes.ignored`), against real zod schemas. */
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { argsJsonSchema, ignoredFields } from '../src/action-args.ts'

const plain = z.object({ text: z.string().optional() })
const sent = { text: 'a', tex: 'b' }

describe('ignoredFields: the fields that the schema drops', () => {
  it.each<[string, z.ZodType]>([
    ['an object', plain],
    ['an object with a check', plain.refine(() => true)],
    ['an optional object', plain.optional()],
    ['an object with a default', plain.default({})],
    ['an object before a transform', plain.transform((value) => value.text ?? '')],
    ['an object with a catch', plain.catch({})],
    ['a union where no member knows the field', z.union([plain, z.object({ id: z.string() })])],
    ['an intersection', plain.and(z.object({ id: z.string().optional() }))],
  ])('names the field for %s', (_name, schema) => {
    expect(schema.safeParse(sent).success).toBe(true)
    expect(ignoredFields(schema, sent)).toEqual(['tex'])
  })

  it.each<[string, z.ZodType | undefined]>([
    ['an action with no args schema', undefined],
    ['a strict object, which refuses the field', z.strictObject({ text: z.string() })],
    ['a loose object', z.looseObject({ text: z.string() })],
    ['a passthrough object', plain.loose()],
    ['a catchall object', plain.catchall(z.string())],
    ['a record', z.record(z.string(), z.string())],
    ['any value', z.any()],
    ['a transform before the object, which can read each field', z.preprocess((value) => value, plain)],
    ['a union with a member that takes any field', z.union([plain, z.looseObject({})])],
    ['a union where another member knows the field', z.union([plain, z.object({ tex: z.number() })])],
    ['an intersection with a loose object', plain.and(z.looseObject({}))],
    ['a lazy schema', z.lazy(() => plain)],
  ])('says nothing for %s', (_name, schema) => {
    expect(ignoredFields(schema, sent)).toEqual([])
  })

  const point = z.object({ x: z.number() })
  const named = z.object({ name: z.string() })
  it.each<[string, z.ZodType, Record<string, unknown>, string[]]>([
    ['a field of an object', z.object({ point }), { point: { x: 1, z: 2 } }, ['point.z']],
    ['an item of an array', z.object({ items: z.array(named.optional()) }), { items: [{ name: 'a', naem: 'b' }, { name: 'c' }] }, ['items[].naem']],
    ['an item and the rest of a tuple', z.object({ pair: z.tuple([point], named) }), { pair: [{ x: 1, y: 2 }, { name: 'a', naem: 'b' }] }, ['pair[].y', 'pair[].naem']],
    ['a value of a record', z.object({ map: z.record(z.string(), named) }), { map: { k: { name: 'a', naem: 'b' } } }, ['map.k.naem']],
    ['a known field of a loose object', z.looseObject({ point }), { point: { x: 1, z: 2 }, other: { z: 2 } }, ['point.z']],
    ['a field in a strict object', z.strictObject({ point }), { point: { x: 1, z: 2 } }, ['point.z']],
    ['a union in an array, where no member has the field', z.object({ items: z.array(z.union([point, named])) }), { items: [{ x: 1, z: 2 }] }, ['items[].z']],
    ['a discriminated union with a strict member', z.discriminatedUnion('kind', [z.object({ kind: z.literal('a'), point }), z.strictObject({ kind: z.literal('b') })]), { kind: 'a', point: { x: 1, z: 2 }, knid: 'a' }, ['point.z', 'knid']],
  ])('gives the path of %s, which the parsed value does not have', (_name, schema, args, paths) => {
    expect(ignoredFields(schema, args)).toEqual(paths)
    const names = (value: unknown): string[] => typeof value !== 'object' || value === null ? [] : Object.entries(value).flatMap(([name, item]) => [name, ...names(item)])
    const count = (value: unknown): number => names(value).length
    expect(count(args) - count(schema.parse(args))).toBe(paths.length)
  })

  it('gives one path for a field that many items of an array have', () => {
    const items = Array.from({ length: 1000 }, () => ({ name: 'a', naem: 'b', nmae: 'c' }))
    expect(ignoredFields(z.object({ items: z.array(named) }), { items })).toEqual(['items[].naem', 'items[].nmae'])
  })

  it('reads the members of a recursive union one time at each level', () => {
    const left: z.ZodObject = z.object({ get next(): z.ZodType { return z.union([left, right]).optional() } })
    const right: z.ZodObject = z.object({ get next(): z.ZodType { return z.union([left, right]).optional() } })
    let reads = 0
    for (const { _zod: { def } } of [left, right]) {
      const { shape } = def
      Object.defineProperty(def, 'shape', { get: () => { reads += 1; return shape } })
    }
    const readsAt = (depth: number): number => {
      let value: Record<string, unknown> = { nxet: 1 }
      for (let level = 0; level < depth; level += 1) value = { next: value }
      reads = 0
      expect(ignoredFields(z.union([left, right]), value)).toEqual([`${'next.'.repeat(depth)}nxet`])
      return reads
    }
    const four = readsAt(4)
    expect(four).toBeGreaterThan(0)
    expect(readsAt(12) - readsAt(8)).toBe(readsAt(8) - four)
  })

  it('says nothing for a nested value that the schema can keep or read', () => {
    const value = { in: { text: 'a', tex: 'b' } }
    for (const inner of [z.any(), z.looseObject({}), z.record(z.string(), z.string()), z.preprocess((sentValue) => sentValue, plain), z.union([plain, z.looseObject({})]), z.union([plain, z.object({ tex: z.string() })])]) {
      expect(ignoredFields(z.object({ in: inner }), value)).toEqual([])
    }
  })

  it('says nothing when each field is known, and for args that are no object', () => {
    expect(ignoredFields(plain, { text: 'a' })).toEqual([])
    for (const args of [undefined, null, 'text', ['text']]) expect(ignoredFields(plain, args)).toEqual([])
  })
})

describe('argsJsonSchema: what an agent sends', () => {
  it('does not require a field with a default, and has no $schema line', () => {
    const schema = argsJsonSchema(z.object({ id: z.string(), by: z.number().default(1) }))
    expect(schema).toEqual({ type: 'object', properties: { id: { type: 'string' }, by: { type: 'number', default: 1 } }, required: ['id'] })
  })

  it('gives the input of a schema with a transform', () => {
    expect(argsJsonSchema(z.object({ id: z.string().transform(Number) }))).toMatchObject({ properties: { id: { type: 'string' } } })
  })
})
