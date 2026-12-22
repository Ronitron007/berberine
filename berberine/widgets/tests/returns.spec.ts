/** contract.returns: the output types in `describe()`, and the check of each result before the commit. */
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WidgetAction, WidgetDef } from '../src/index.ts'
import { readReturns, resultCheck, type WidgetReturns } from '../src/returns.ts'
import { ctx } from './runtime-fixture.ts'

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
    expect(await call('put')).toMatchObject({ result: { n: 2, more: true } })
    expect(ctx.widgets.get('one').data).toEqual({ n: 2 })
    expect(await call('clear')).toMatchObject({ result: null })
  })

  it('stores nothing for a mutation whose result does not match, and logs its call with the code', async () => {
    const put = vi.fn(writes({ n: 'two' }))
    await install(TYPES, put)
    const { rev } = ctx.widgets.get('one')
    const { cursor } = ctx.widgets.changes(undefined)
    const refusal: object = { code: 'bad-result', wrote: false, message: expect.stringMatching(/one\.put does not match.*expected number, received string[\s\S]*at n/) }
    await expect(call('put', 'r1')).rejects.toMatchObject(refusal)
    expect(ctx.widgets.get('one')).toMatchObject({ rev, data: { n: 1 } })
    expect(ctx.widgets.changes(cursor).changes).toEqual([expect.objectContaining({ kind: 'call', action: 'put', outcome: 'bad-result', rev })])
    // A call that stored nothing keeps no request record, so a retry runs the handler again.
    await expect(call('put', 'r1')).rejects.toMatchObject(refusal)
    expect(put).toHaveBeenCalledTimes(2)
  })

  it('refuses a query whose result does not match', async () => {
    await install(TYPES, writes(null))
    await expect(call('ask')).rejects.toMatchObject({ code: 'bad-result' })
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
  const check = (schema: Record<string, unknown>, value: unknown): string | undefined => resultCheck({ returns: { go: schema }, $defs: { State } })('go', value)

  it('compares the value as JSON has it', () => {
    expect(check({ type: 'null' }, undefined)).toBeUndefined()
    expect(check({ type: 'object', properties: { at: { type: 'string' } }, required: ['at'] }, { at: new Date(0) })).toBeUndefined()
    expect(check({ type: 'array', items: { anyOf: [{ type: 'null' }, number] } }, [1, undefined])).toBeUndefined()
    expect(check({ type: 'object', properties: { a: number } }, { a: undefined })).toBeUndefined()
    expect(check(State, { n: NaN })).toContain('expected number')
    expect(check(State, {})).toContain('at n')
  })

  it('takes each form that the reader of the return types writes', () => {
    expect(check({ enum: ['a', 1] }, 1)).toBeUndefined()
    expect(check({ type: 'array', items: { not: {} } }, [])).toBeUndefined()
    expect(check({ type: 'array', prefixItems: [number, number], minItems: 1, maxItems: 2 }, [1])).toBeUndefined()
    expect(check({ type: ['object', 'array'] }, [{}])).toBeUndefined()
    expect(check({ type: 'object', additionalProperties: { $ref: '#/$defs/State' } }, { x: { n: 1 } })).toBeUndefined()
    expect(check({ type: 'object', additionalProperties: { $ref: '#/$defs/State' } }, { x: 1 })).toContain('at x')
  })

  it('checks nothing for an action that is not in the file', () => {
    expect(resultCheck(TYPES)('later', 1)).toBeUndefined()
  })

  it('reads the file of a built-in package from lib', () => {
    expect(readReturns(join(import.meta.dirname, '../../widget-sample'))?.returns.get).toEqual({ type: 'object', properties: { count: number }, required: ['count'] })
  })
})
