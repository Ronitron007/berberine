import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type { WidgetAction, WidgetDef } from '@berberine/widgets'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ctx } from '../../widgets/tests/runtime-fixture.ts'
import { START_WRITE_MS, STORED_CHECK_LIMIT_MS, storedDataWarnings } from '../src/stored-data-check.ts'

interface State { items?: string[], todos?: string[] }
type Query = WidgetAction<State>['handler']
type Register = (owner: Context, def: WidgetDef<State>) => unknown

const SLUG = 'list-check'
const ROW = `berberine-agent-${SLUG}`
const LIST = { type: 'array', items: { type: 'string' } }

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

async function bundle(returns: Record<string, unknown>): Promise<Register> {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'berberine-stored-')))
  folders.push(folder)
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name: ROW, type: 'module' }))
  writeFileSync(join(folder, 'index.js'), 'export const register = (ctx, def) => ctx.widgets.register(def)\n')
  writeFileSync(join(folder, 'returns.json'), JSON.stringify({ returns, $defs: {} }))
  const code = await import(/* @vite-ignore */ pathToFileURL(join(folder, 'index.js')).href) as { register: Register }
  return code.register
}

async function version(queries: Record<string, Query>, start: (owner: Context) => void = () => undefined, args?: z.ZodType): Promise<void> {
  const register = await bundle(Object.fromEntries(Object.keys(queries).map((name) => [name, LIST])))
  const actions = Object.entries(queries).map(([name, handler]): WidgetAction<State> => ({ name, kind: 'query', handler, ...(args === undefined ? {} : { args }) }))
  const fiber = ctx.plugin({
    name: SLUG,
    inject: ['widgets'],
    apply(owner: Context) {
      Object.assign(owner.fiber, { entry: { id: ROW, options: { id: ROW, name: ROW } } })
      register(owner, { slug: SLUG, title: 'List', program: 'root = Card([])', initialState: { todos: ['milk'] }, actions })
      start(owner)
    },
  })
  await fiber.await()
  await ctx.widgetRecords.stateRecord(SLUG)
}

const check = (testWarnings: string[] = []): Promise<string[]> => storedDataWarnings(ctx.widgets, SLUG, testWarnings)
const items: Query = (_args, w) => w.state.items
const migrate = (): Promise<State> => ctx.widgets.update<State>(SLUG, (state) => ({ items: state.todos ?? [] }))

describe('try_real_data: the queries of a new version on the data of the old version', () => {
  it('names the query of a renamed field, what is wrong, and the next step', async () => {
    await version({ list: items })
    expect(await check()).toEqual([expect.stringMatching(/^query list failed on the data stored before this install: result: .*expected array.*\. Read the old shape too, or migrate/)])
  })

  it('names a query that throws, beside one that works', async () => {
    await version({ first: (_args, w) => [w.state.items![0]!], old: (_args, w) => w.state.todos })
    expect(await check()).toEqual([expect.stringMatching(/^query first failed on .*Cannot read properties of undefined/)])
  })

  it('says nothing when the new version reads the old shape, and nothing for a query that needs arguments', async () => {
    await version({ list: (_args, w) => w.state.items ?? w.state.todos })
    expect(await check()).toEqual([])
  })

  it('does not run a query that needs arguments', async () => {
    const one = vi.fn<Query>(() => 1)
    await version({ one }, undefined, z.object({ id: z.string() }))
    expect(await check()).toEqual([])
    expect(one).not.toHaveBeenCalled()
  })

  it('does not repeat an error that the test run already gave', async () => {
    await version({ load: () => { throw new Error('no key') } })
    expect(await check(['action load threw: no key'])).toEqual([])
    expect(await check(['action load threw: other'])).toHaveLength(1)
  })

  it('changes no state, writes no change, and refuses a write of a query', async () => {
    await version({ list: items, wipe: async (_args, w) => { await w.update(() => ({})) } })
    const before = structuredClone(ctx.widgets.get(SLUG))
    const cursor = ctx.widgets.cursor()
    expect(await check()).toHaveLength(2)
    expect(ctx.widgets.get(SLUG)).toEqual(before)
    expect(ctx.widgets.changes(cursor).changes).toEqual([])
  })

  it('waits for a migration that the new version starts just after its start', async () => {
    await version({ list: items }, () => { setTimeout(() => { void migrate() }, START_WRITE_MS / 4) })
    expect(await check()).toEqual([])
  })

  it('ends at its limit when a query hangs, and still names the query that failed', async () => {
    await version({ hang: () => new Promise(() => undefined), list: items })
    const started = Date.now()
    const warnings = await check()
    expect(Date.now() - started).toBeLessThan(STORED_CHECK_LIMIT_MS + 500)
    expect(warnings).toEqual([expect.stringMatching(/^query hang gave no answer in time/), expect.stringMatching(/^query list failed/)])
  })

  it('gives a warning, and no error, when the widget is gone', async () => {
    expect(await check()).toEqual([expect.stringMatching(/^the queries of list-check were not checked/)])
  })
})
