/** contract.returns: the output types in `describe()`, and the warning for a result that does not match them. */
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WidgetAction, WidgetDef } from '../src/index.ts'
import { CHECK_LIMIT, readReturns, resultCheck, type WidgetReturns } from '../src/returns.ts'
import { ctx, routes } from './runtime-fixture.ts'

const number = { type: 'number' }
const State = { type: 'object', properties: { n: number }, required: ['n'] }
const TYPES: WidgetReturns = { returns: { get: { $ref: '#/$defs/State' }, put: { $ref: '#/$defs/State' }, ask: { $ref: '#/$defs/State' }, clear: { type: 'null' } }, $defs: { State } }

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** A bundle folder, as an install writes it. Without `types`, it is a bundle from before contract.returns. */
function bundle(types: unknown): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'berberine-returns-')))
  folders.push(folder)
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name: 'berberine-agent-one', type: 'module' }))
  writeFileSync(join(folder, 'index.js'), 'export const register = (ctx, def) => ctx.widgets.register(def)\n')
  if (types !== undefined) writeFileSync(join(folder, 'returns.json'), JSON.stringify(types))
  return folder
}

/** Register the widget `one` from its bundle, in the plugin row of an agent widget. */
async function install(types: unknown, put: WidgetAction<unknown>['handler']): Promise<void> {
  const code = await import(/* @vite-ignore */ pathToFileURL(join(bundle(types), 'index.js')).href) as { register: (owner: Context, def: WidgetDef<unknown>) => unknown }
  const actions: WidgetAction<unknown>[] = [
    { name: 'get', kind: 'query', handler: (_args, w) => w.state },
    { name: 'put', kind: 'mutation', handler: put },
    { name: 'ask', kind: 'query', handler: () => ({ n: 'no' }) },
    { name: 'clear', kind: 'mutation', handler: async (_args, w) => { await w.update(() => ({ n: 0 })) } },
  ]
  await ctx.plugin({
    name: 'one',
    inject: ['widgets'],
    apply(owner: Context) {
      Object.assign(owner.fiber, { entry: { id: 'berberine-agent-one', options: { id: 'berberine-agent-one', name: 'berberine-agent-one' } } })
      code.register(owner, { slug: 'one', title: 'One', program: 'root = Card([])', initialState: { n: 1 }, actions })
    },
  }).await()
  await vi.waitFor(() => { expect(ctx.widgets.list().map((item) => item.slug)).toContain('one') })
  await ctx.widgetRecords.stateRecord('one')
}

const call = (action: string, requestId?: string): Promise<unknown> => ctx.widgets.call('one', action, {}, { caller: 'agent', ...(requestId === undefined ? {} : { requestId }) })
/** Writes `{ n: 2 }`, and gives `result`. */
const writes = (result: unknown): WidgetAction<unknown>['handler'] => async (_args, w) => { await w.update(() => ({ n: 2 })); return result }

describe('contract.returns in the runtime', () => {
  it('describes what each action gives, and keeps the named types beside the actions', async () => {
    await install(TYPES, writes({ n: 2 }))
    const { actions, $defs } = ctx.widgets.describe('one')
    expect(Object.fromEntries(actions.map(({ name, returns }) => [name, returns]))).toEqual(TYPES.returns)
    expect($defs).toEqual({ State })
  })

  it('commits a mutation whose result matches', async () => {
    await install(TYPES, writes({ n: 2, more: true }))
    expect(await call('put')).toEqual({ result: { n: 2, more: true }, rev: 1 })
    expect(ctx.widgets.get('one').data).toEqual({ n: 2 })
    expect(await call('clear')).toMatchObject({ result: null })
  })

  it('stores the write and gives the result of a mutation that does not match, with a warning', async () => {
    const put = vi.fn(writes({ n: 'two' }))
    await install(TYPES, put)
    const { rev } = ctx.widgets.get('one')
    const { cursor } = ctx.widgets.changes(undefined)
    const answer = { result: { n: 'two' }, rev: rev + 1, warning: { action: 'put', field: 'result.n', message: expect.stringContaining('expected number') } }
    expect(await call('put', 'r1')).toEqual(answer)
    expect(ctx.widgets.get('one')).toMatchObject({ rev: rev + 1, data: { n: 2 } })
    expect(ctx.widgets.changes(cursor).changes.map(({ kind, outcome }) => [kind, outcome])).toEqual([['state', undefined], ['call', 'ok']])
    // A retry gives the stored answer, with the same warning, and does not run the handler again.
    expect(await call('put', 'r1')).toEqual({ ...answer, replayed: true })
    expect(put).toHaveBeenCalledTimes(1)
  })

  it('warns for state from an older version that lacks a new required field, and the query and the mutation both work', async () => {
    const newer = { type: 'object', properties: { n: number, unit: { type: 'string' } }, required: ['n', 'unit'] }
    await install({ returns: { get: { $ref: '#/$defs/State' }, put: { $ref: '#/$defs/State' } }, $defs: { State: newer } }, (_args, w) => w.update(() => ({ n: 2 })))
    expect(await call('get')).toMatchObject({ result: { n: 1 }, warning: { action: 'get', field: 'result.unit' } })
    expect(await call('put')).toMatchObject({ result: { n: 2 }, warning: { action: 'put', field: 'result.unit' } })
    expect(ctx.widgets.get('one').data).toEqual({ n: 2 })
  })

  it('gives the page the result with no warning', async () => {
    await install(TYPES, writes(null))
    const route = [...routes.values()].find(({ path }) => path === '/api/widgets/one/call')
    const response = await route?.fetch(new Request('http://127.0.0.1/api/widgets/one/call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'ask', args: {} }) }))
    expect(await response?.json()).toEqual({ ok: true, result: { n: 'no' }, rev: 0 })
  })

  it.each([['no file', undefined], ['a file of another shape', { returns: 1 }]])('runs a bundle with %s, gives returns null, and checks no result', async (_case, types) => {
    await install(types, writes({ n: 'two' }))
    const described = ctx.widgets.describe('one')
    expect(described.actions.map((action) => action.returns)).toEqual([null, null, null, null])
    expect(described).not.toHaveProperty('$defs')
    expect(await call('put')).toMatchObject({ result: { n: 'two' } })
  })
})

describe('the result check', () => {
  const log = vi.fn()
  const check = (schema: Record<string, unknown>, value: unknown): string | undefined => resultCheck({ returns: { go: schema }, $defs: { State } }, log)('go', value)?.field

  it('compares the value as JSON has it', () => {
    expect(check({ type: 'null' }, undefined)).toBeUndefined()
    expect(check({ type: 'object', properties: { at: { type: 'string' } }, required: ['at'] }, { at: new Date(0) })).toBeUndefined()
    expect(check({ type: 'array', items: { anyOf: [{ type: 'null' }, number] } }, [1, undefined])).toBeUndefined()
    expect(check({ type: 'object', properties: { a: number } }, { a: undefined })).toBeUndefined()
    expect(check(State, { n: NaN })).toBe('result.n')
    expect(check(State, {})).toBe('result.n')
  })

  it('takes each form that the reader of the return types writes', () => {
    expect(check({ enum: ['a', 1] }, 1)).toBeUndefined()
    expect(check({ type: 'array', items: { not: {} } }, [])).toBeUndefined()
    expect(check({ type: 'array', prefixItems: [number, number], minItems: 1, maxItems: 2 }, [1])).toBeUndefined()
    expect(check({ type: ['object', 'array'] }, [{}])).toBeUndefined()
    expect(check({ type: 'object', additionalProperties: { $ref: '#/$defs/State' } }, { x: { n: 1 } })).toBeUndefined()
    expect(check({ type: 'object', additionalProperties: { $ref: '#/$defs/State' } }, { x: 1 })).toBe('result.x')
  })

  it('checks nothing for an action that is not in the file', () => {
    expect(resultCheck(TYPES, log)('later', 1)).toBeUndefined()
  })

  it('names the first wrong field, in a list with no item number, and in the member of a union that fits the furthest', () => {
    const rows = { type: 'object', properties: { rows: { type: 'array', items: { anyOf: [{ type: 'null' }, { $ref: '#/$defs/State' }] } } }, required: ['rows'] }
    expect(check(rows, { rows: [null, { n: 1 }, { n: 'x' }] })).toBe('result.rows[].n')
    expect(check({ type: 'object', additionalProperties: number }, { 'a-b': 'x' })).toBe('result["a-b"]')
  })

  it('logs one line for each action and field', () => {
    const lines = vi.fn()
    const once = resultCheck({ returns: { a: { type: 'array', items: State }, b: State }, $defs: {} }, lines)
    for (const [action, value] of [['a', [{}]], ['a', [{ n: 1 }, {}]], ['b', {}], ['b', {}], ['b', 1]] as const) expect(once(action, value)).toBeDefined()
    expect(lines.mock.calls.map(([{ action, field }]) => `${String(action)} ${String(field)}`)).toEqual(['a result[].n', 'b result.n', 'b result'])
  })

  it('checks nothing above the size limit, and never throws', () => {
    expect(check({ type: 'number' }, 'x'.repeat(CHECK_LIMIT))).toBeUndefined()
    expect(check({ type: 'number' }, Array.from({ length: CHECK_LIMIT / 10 }, () => 1))).toBeUndefined()
    expect(check({ type: 'number' }, 'x')).toBe('result')
    expect(check({ type: 'number' }, 1n)).toBe('result')
  })

  it('reads the file of a built-in package from lib', () => {
    expect(readReturns(join(import.meta.dirname, '../../widget-sample'))?.returns.get).toEqual({ type: 'object', properties: { count: number }, required: ['count'] })
  })
})
