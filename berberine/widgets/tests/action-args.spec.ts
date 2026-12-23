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

  it('says nothing when each field is known, for a nested field, and for args that are no object', () => {
    expect(ignoredFields(plain, { text: 'a' })).toEqual([])
    expect(ignoredFields(z.object({ in: plain }), { in: sent })).toEqual([])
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
