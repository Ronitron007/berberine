/** contract.returns: the result types that `widget.d.ts` gives the slot actions are the types of their real results. */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it, vi } from 'vitest'
import { outputTypes } from '../../mcp/src/output-schema.ts'
import { resultCheck } from '../src/returns.ts'
import { slotRuntime } from './slot-harness.ts'

// The watchdog thread is a built file, and no case here stalls the event loop.
vi.mock('node:worker_threads', async original => ({
  ...await original<typeof import('node:worker_threads')>(),
  Worker: class { unref(): void {} on(): void {} postMessage(): void {} terminate(): void {} },
}))

const host = slotRuntime()
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'slot-returns-')))
afterAll(() => { rmSync(dir, { recursive: true, force: true }) })

it('each slot action gives what widget.d.ts says', async () => {
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { target: 'es2024', module: 'esnext', moduleResolution: 'bundler', strict: true, skipLibCheck: true, types: [], lib: ['es2024'], paths: { zod: [join(import.meta.dirname, '../node_modules/zod')] } },
    files: [join(import.meta.dirname, '../../mcp/widget/widget.d.ts'), 'src/index.ts'],
  }))
  writeFileSync(join(dir, 'src/index.ts'), "import type { WidgetContext } from 'berberine:widget'\nexport const apply = (ctx: WidgetContext) => ctx.widgets.register({ slug: 's', title: 'S', program: '', initialState: ctx.slot.start([]), actions: ctx.slot.actions([], '') })\n")
  const types = outputTypes(join(dir, 'tsconfig.json'), join(dir, 'src'))
  expect(types.diagnostics).toEqual([])
  const check = resultCheck(types, () => {})

  await host.boot()
  await host.widget('synth')
  const screen = 'root = Card([Knob("cutoff")])'
  const calls: [string, unknown][] = [
    ['draw', { name: 'A', screen }], ['draw', { name: 'B', screen }], ['edit', { change: 'root = Card([Knob("drive")])' }], ['open', { name: 'A' }], ['drop', { name: 'A' }],
    ['set', { values: { cutoff: 0.1 } }], ['reset', {}], ['measured', { readings: { year: '1' } }], ['seen', { rev: 6, errors: [] }], ['guide', {}], ['get', {}],
  ]
  for (const [action, args] of calls) expect([action, check(action, await host.answer('synth', action, args))]).toEqual([action, undefined])
  expect(new Set(calls.map(([action]) => action))).toEqual(new Set(Object.keys(types.returns)))
})
