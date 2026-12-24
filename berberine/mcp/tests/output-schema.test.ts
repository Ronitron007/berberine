import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { optionalLines } from '../src/contract-gaps.ts'
import { registeredReturns } from '../src/output-gate.ts'
import { outputTypes, type OutputTypes } from '../src/output-schema.ts'

const zod = dirname(createRequire(import.meta.url).resolve('zod/package.json'))
const work = realpathSync(mkdtempSync(join(tmpdir(), 'output-schema-')))
afterAll(() => { rmSync(work, { recursive: true, force: true }) })

let count = 0
function read(actions: string, head = ''): OutputTypes {
  count += 1
  const dir = join(work, String(count))
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { target: 'es2024', module: 'esnext', moduleResolution: 'bundler', strict: true, noEmit: true, skipLibCheck: true, types: [], lib: ['es2024', 'dom'], paths: { zod: [zod] } },
    files: [join(import.meta.dirname, '../widget/widget.d.ts')],
    include: ['src/**/*'],
  }))
  writeFileSync(join(dir, 'src/index.ts'), `import type { Port, WidgetAction, WidgetContext, WidgetScope } from 'berberine:widget'
import { z } from 'zod'
interface State { n: number, note?: string }
const PORTS: Port[] = []
${head}
export function apply(ctx: WidgetContext): void {
  void [PORTS, z]
  ctx.widgets.register({ slug: 'one', title: 'One', program: '', initialState: { n: 0 } as State, actions: ${actions} })
}
`)
  const types = outputTypes(join(dir, 'tsconfig.json'), join(dir, 'src'))
  return { ...types, diagnostics: types.diagnostics.map((line) => line.replace(`${dir}/`, '')) }
}

function one(handler: string, head = ''): { schema: unknown, $defs: OutputTypes['$defs'], refused: string[] } {
  const { returns, $defs, diagnostics } = read(`[{ name: 'go', kind: 'query', handler: ${handler} }]`, head)
  return { schema: returns.go, $defs, refused: diagnostics.map((line) => line.replace(/^src\/index\.ts:\d+:\d+: /, '')) }
}

const text = { type: 'string' }
const number = { type: 'number' }
const STATE = { type: 'object', properties: { n: number, note: text }, required: ['n'] }

describe('the output type of an action', () => {
  it('reads an inline object', () => {
    expect(one("() => ({ id: 'a', tags: ['x'], at: 1, on: true, gone: null })")).toEqual({
      schema: { type: 'object', properties: { id: text, tags: { type: 'array', items: text }, at: number, on: { type: 'boolean' }, gone: { type: 'null' } }, required: ['id', 'tags', 'at', 'on', 'gone'] },
      $defs: {}, refused: [],
    })
  })

  it('gives what a Promise resolves to', () => {
    expect(one('async () => ({ at: 1 })').schema).toEqual({ type: 'object', properties: { at: number }, required: ['at'] })
    expect(one('() => Promise.resolve(Promise.resolve(1))').schema).toEqual(number)
  })

  it('gives each side of a union', () => {
    expect(one("(): { ok: true, id: string } | { ok: false, reason: 'stale' | 'gone' } => ({ ok: true, id: 'a' })").schema).toEqual({ anyOf: [
      { type: 'object', properties: { ok: { const: true }, id: text }, required: ['ok', 'id'] },
      { type: 'object', properties: { ok: { const: false }, reason: { enum: ['stale', 'gone'] } }, required: ['ok', 'reason'] },
    ] })
  })

  it('keeps the name of a type, and gives it one time for all the actions', () => {
    const { returns, $defs } = read("[{ name: 'get', kind: 'query', handler: (_args, w) => w.state }, { name: 'add', kind: 'mutation', handler: (_args, w) => w.update((s) => s) }]")
    expect(returns).toEqual({ get: { $ref: '#/$defs/State' }, add: { $ref: '#/$defs/State' } })
    expect($defs).toEqual({ State: STATE })
  })

  it('gives null for a handler that gives nothing', () => {
    expect(one('() => {}').schema).toEqual({ type: 'null' })
    expect(one('async () => {}').schema).toEqual({ type: 'null' })
  })

  it('does not require a field that can be undefined, and keeps its null', () => {
    expect(one('(): { a?: string, b: number | undefined, c: string | null, d?: string | null } => ({ b: 1, c: null })').schema).toEqual({
      type: 'object', properties: { a: text, b: number, c: { anyOf: [{ type: 'null' }, text] }, d: { anyOf: [{ type: 'null' }, text] } }, required: ['c'],
    })
  })

  it('ends at a type that contains itself', () => {
    const tree = one("(): Tree => ({ name: '', items: [] })", 'interface Tree { name: string, items: Tree[] }')
    expect(tree).toEqual({ schema: { $ref: '#/$defs/Tree' }, $defs: { Tree: { type: 'object', properties: { name: text, items: { type: 'array', items: { $ref: '#/$defs/Tree' } } }, required: ['name', 'items'] } }, refused: [] })
    expect(one('(): Box<string> => ({})', 'interface Box<T> { inner?: Box<T[]> }').refused[0]).toMatch(/^action go: result(\.inner)+ is a type that contains itself with no end$/)
  })

  it('writes a value as JSON has it', () => {
    expect(one('() => ({ at: new Date() })').schema).toEqual({ type: 'object', properties: { at: text }, required: ['at'] })
    expect(one("(): string & { brand: 'Id' } => 'a' as string & { brand: 'Id' }").schema).toEqual(text)
    expect(one("(): Record<string, number> => ({})").schema).toEqual({ type: 'object', additionalProperties: number })
    expect(one("(): [string, number?] => ['a']").schema).toEqual({ type: 'array', prefixItems: [text, { anyOf: [{ type: 'null' }, number] }], minItems: 1, maxItems: 2 })
  })
})

describe('a refusal', () => {
  it.each([
    ['unknown', '(): unknown => 1', 'result is unknown'],
    ['the result of JSON.parse', "() => JSON.parse('1')", 'result is any'],
    ['a nested any', "() => ({ rows: [{ id: 1, data: JSON.parse('1') }] })", 'result.rows[].data is any'],
    ['an unknown behind a Promise', 'async () => ({ list: {} as Record<string, unknown> })', 'result.list[key] is unknown'],
    ['a key that is not a name', "() => ({ 'a-b': JSON.parse('1') })", 'result["a-b"] is any'],
    ['a bigint', '() => ({ n: 1n })', 'result.n is a bigint, which JSON does not have'],
  ])('names the action and the path of %s', (_case, handler, refusal) => {
    expect(one(handler).refused).toEqual([`action go: ${refusal}`])
  })

  it('leaves out each action that gives a refused type, also when an earlier action reported the type', () => {
    const { returns, refused, rest, diagnostics } = read("[{ name: 'a', kind: 'query', handler: (): Loose => ({ x: 1 }) }, { name: 'b', kind: 'query', handler: (): { y: Loose } => ({ y: { x: 1 } }) }, { name: 'c', kind: 'query', handler: () => ({ n: 0 }) }, ...[1].map((i) => ({ name: `s${i}` as string, kind: 'query' as const, handler: (): Loose => ({ x: 1 }) }))]", 'interface Loose { x: unknown }')
    expect([Object.keys(returns), refused, rest, diagnostics.length]).toEqual([['c'], ['a', 'b'], undefined, 1])
    expect(Object.keys(registeredReturns({ returns, refused, rest: { type: 'null' }, diagnostics, $defs: {} }, ['a', 'b', 'c', 's1'].map((name) => ({ slug: 'one', name })), 'one').returns)).toEqual(['c', 's1'])
  })

  it('keeps the type of an action whose named type was read next to a refused type', () => {
    const { returns, refused } = read("[{ name: 'a', kind: 'query', handler: (): Bad => ({ x: 1 }) }, { name: 'b', kind: 'query', handler: (): { bad: Bad, good: Good } => ({ bad: { x: 1 }, good: { n: 1 } }) }, { name: 'c', kind: 'query', handler: (): Good => ({ n: 1 }) }]", 'interface Bad { x: unknown }\ninterface Good { n: number }')
    expect([returns, refused]).toEqual([{ c: { $ref: '#/$defs/Good' } }, ['a', 'b']])
  })

  it('refuses each type of a cycle that has a refused type in it', () => {
    const { returns, refused } = read("[{ name: 'a', kind: 'query', handler: (): Outer => ({ x: 1 }) }, { name: 'b', kind: 'query', handler: (): Inner => ({}) }]", 'interface Outer { inner?: Inner, x: unknown }\ninterface Inner { outer?: Outer }')
    expect([returns, refused]).toEqual([{}, ['a', 'b']])
  })

  it('comes for sources with no register call', () => {
    const dir = join(work, 'none')
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ include: ['src'] }))
    writeFileSync(join(dir, 'src/index.ts'), 'export const register = 1')
    expect(outputTypes(join(dir, 'tsconfig.json'), join(dir, 'src')).diagnostics).toEqual(['no call of ctx.widgets.register in the sources, so no action has a return type'])
  })
})

describe('an action that is not a literal in the list', () => {
  it('keeps the types of the slot actions, also behind a filter', () => {
    const { returns, $defs, diagnostics } = read("[...ctx.slot.actions(PORTS, '').filter((action) => action.name !== 'get'), { name: 'get', kind: 'query', handler: () => ({ mine: 1 }) }]")
    expect(diagnostics).toEqual([])
    expect(Object.keys(returns).sort()).toEqual(['draw', 'drop', 'edit', 'get', 'guide', 'measured', 'open', 'reset', 'seen', 'set'])
    expect(returns.get).toEqual({ type: 'object', properties: { mine: number }, required: ['mine'] })
    expect(returns.draw).toEqual({ type: 'object', properties: { rev: number, validated: { type: 'boolean' } }, required: ['rev', 'validated'] })
    expect(returns.seen).toEqual({ type: 'null' })
    expect($defs.Values).toEqual({ type: 'object', additionalProperties: { $ref: '#/$defs/Value' } })
  })

  it('follows a const list and a const action', () => {
    expect(read('LIST', "const GET = { name: 'get', kind: 'query' as const, handler: () => 1 }\nconst LIST = [GET, { name: 'put', kind: 'mutation' as const, handler: () => 'a' }]").returns).toEqual({ get: number, put: text })
  })

  it('gives each name of a list that a map makes', () => {
    expect(read("(['on', 'off'] as const).map((name) => ({ name, kind: 'mutation' as const, handler: () => 1 }))").returns).toEqual({ on: number, off: number })
  })

  it('gives the shared type to an action whose name is known only in the test run', () => {
    const types = read("[{ name: 'get', kind: 'query', handler: () => 'a' }, ...[1, 2].map((i) => ({ name: `sync${i}` as string, kind: 'mutation' as const, handler: () => 1 }))]")
    expect(types.diagnostics).toEqual([])
    const actions = ['get', 'sync1', 'sync2'].map((name) => ({ slug: 'one', name }))
    const { returns, $defs } = registeredReturns(types, [...actions, { slug: 'other', name: 'x' }], 'one')
    expect(returns).toEqual({ get: text, sync1: { $ref: '#/$defs/OtherResult' }, sync2: { $ref: '#/$defs/OtherResult' } })
    expect($defs.OtherResult).toEqual({ const: 1 })
  })

  it('refuses an action that is only declared as WidgetAction<S>, and takes one with a result type', () => {
    const head = (type: string): string => `declare function make(): ${type}[]`
    expect(read('make()', head('WidgetAction<State>')).diagnostics).toEqual([expect.stringContaining('an action of this list: result is unknown')])
    expect(read('make()', head('WidgetAction<State, unknown, { a: number }>')).diagnostics).toEqual([])
  })
})

it('contract.existing: the types for the Reload of the operator do not require the author lines', () => {
  const types = readFileSync(join(import.meta.dirname, '../widget/widget.d.ts'), 'utf8')
  const optional = optionalLines(types)
  expect(optional).toContain('    about?: string\n')
  expect(optional).toContain('    description?: string\n')
  expect(optional.length).toBe(types.length + 2)
  expect(() => optionalLines(optional)).toThrow('widget.d.ts does not have the line')
})
