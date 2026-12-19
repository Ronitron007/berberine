/**
 * The harness and the fixtures of `slot-runtime.spec.ts` (composable slot, unit `slot.host`): the real widget runtime on
 * the harness of `tests/host-stop.spec.ts`, with an in-memory storage pool that can hold the state of a slug before its
 * widget registers, and the real slot catalog of the shell, made with `berberine/shell/scripts/slot-catalog.ts`. The flat
 * state of Lab is its real stored state (the read-only export of the spike U0), with `Toggle(` in its open drawing.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest'
import { MemoryMediaPool, MemoryStorageBackend } from '../../../packages/storage/storage-domain/tests/helpers/memory-backend.ts'
import { SLOT_CATALOG_ENV } from '../src/composable/index.ts'
import type { FlatState, Port, SlotData } from '../src/composable/index.ts'
import type { CallOutcome, WidgetAction } from '../src/index.ts'

/** The life of a write mark in the runtime of the harness. */
export const TTL_MS = 60_000

export const PORTS: Port[] = [
  { id: 'cutoff', kind: 'number', label: 'Cutoff', min: 0, max: 1, start: 0.5 },
  { id: 'drive', kind: 'number', label: 'Drive', min: 0, max: 10, start: 2 },
  { id: 'arrows', kind: 'switch', label: 'Arrows', start: false },
  { id: 'mode', kind: 'choice', label: 'Mode', options: ['soft', 'hard'], start: 'soft' },
  { id: 'steps', kind: 'steps', label: 'Steps', length: 4, min: 0, max: 1, start: [1, 0, 0, 0] },
]
export const START = { cutoff: 0.5, drive: 2, arrows: false, mode: 'soft', steps: [1, 0, 0, 0] }

/** The ports of Lab (`~/berberine-widgets/lab/src/ports.ts`). */
export const LAB_PORTS: Port[] = [
  { id: 'speed', kind: 'number', label: 'Sideways speed', min: 0, max: 2, start: 1 },
  { id: 'angle', kind: 'number', label: 'Direction', min: -90, max: 90, step: 1, unit: '°', start: 0 },
  { id: 'distance', kind: 'number', label: 'Distance', min: 0.4, max: 2, start: 1 },
  { id: 'gravity', kind: 'number', label: 'Gravity', min: 0, max: 3, start: 1 },
  { id: 'law', kind: 'choice', label: 'How gravity fades', options: ['real', 'slowly', 'never', 'too fast'], start: 'real' },
  { id: 'twin', kind: 'number', label: 'Two suns', min: 0, max: 0.9, start: 0 },
  { id: 'dust', kind: 'number', label: 'Space dust', min: 0, max: 0.3, start: 0 },
  { id: 'time', kind: 'number', label: 'Time', min: 0.1, max: 4, curve: 'log', unit: '×', start: 1 },
  { id: 'arrows', kind: 'switch', label: 'Show arrows', start: false },
  { id: 'areas', kind: 'switch', label: 'Show equal times', start: false },
  { id: 'path', kind: 'switch', label: 'Show the path', start: true },
]

/** The stored state of Lab before the upgrade (U0 export `state-lab.json`, record rev {@link LAB_REV}): flat, with `Toggle(`. */
export const LAB: FlatState = {
  values: { speed: 0.3830357142857143, angle: 0, distance: 1.5433409436834093, gravity: 1, law: 'real', twin: 0.41762628424657533, dust: 0, time: 1, arrows: false, areas: false, path: true },
  drawings: [
    {
      name: 'What if there were two suns?',
      text: 'root = Card([TextContent("Pull the suns apart. Near them, the planet goes wild. Can you find a safe place?"), Row([Fader("twin", "Between the suns"), Fader("distance", "Planet distance")]), Row([Goal("Make it crash", "outcome", "crash"), Goal("Throw it out", "outcome", "escape")])])',
      before: { speed: 1, angle: 0, distance: 1, gravity: 1, law: 'real', twin: 0, dust: 0, time: 1, arrows: false, areas: false, path: true },
    },
    {
      name: 'Why does the moon not fall?',
      text: 'root = Card([TextContent("It does fall, all the time. But it also moves sideways so fast that it keeps missing."), Fader("speed", "Sideways speed"), Row([Goal("Make it crash", "outcome", "crash"), Goal("Make it escape", "outcome", "escape"), Goal("Bring back the circle", "shape", "circle"), Toggle("arrows", "Show the pull")])])',
      before: { speed: 1, angle: 0, distance: 1, gravity: 1, law: 'real', twin: 0, dust: 0, time: 1, arrows: false, areas: false, path: true },
    },
  ],
  open: 'Why does the moon not fall?',
  slotRev: 13,
  seen: { rev: 13, errors: [] },
  readings: { outcome: 'crash', shape: 'none', year: '-' },
}
export const LAB_REV = 79
/** The text of the open drawing of Lab after the rename. */
export const OPEN_TEXT = LAB.drawings[1]?.text.replace('Toggle("arrows"', 'OnOff("arrows"') ?? ''

/** A custom mutation and a custom query, next to the slot actions. */
export const CUSTOM: WidgetAction<unknown>[] = [
  { name: 'customMutation', kind: 'mutation', handler: () => 'done' },
  { name: 'customQuery', kind: 'query', handler: () => 'answer' },
]

/** A stored state record, with its write marks. */
export interface StateRecord { rev: number, data: unknown, requests?: Record<string, { hash: string, at: number, rev: number }> }

/** The runtime of one case, and the files of the slot catalog. */
export interface SlotRuntime {
  readonly files: { readonly catalog: string, readonly stale: string, readonly missing: string }
  /** Start the runtime. `state` and `requests` are records that the storage holds before the runtime opens it. */
  boot(stored?: { state?: Record<string, StateRecord>, requests?: Record<string, unknown> }): Promise<void>
  /** Start the runtime with the flat state of Lab, and register Lab. */
  lab(): Promise<void>
  /** Restart the runtime row, as a reload of the runtime does. */
  restart(): Promise<void>
  /** Wait until `slug` is live, and its seed write landed. */
  live(slug: string): Promise<void>
  /** Register a slot widget with `ctx.slot.start(ports)` and `ctx.slot.actions(ports, about)`, and wait for its seed. */
  widget(slug: string, options?: { ports?: Port[], extra?: WidgetAction<unknown>[], first?: { name: string, text: string } }): Promise<void>
  call(slug: string, action: string, args?: unknown, requestId?: string): Promise<CallOutcome>
  answer<T>(slug: string, action: string, args?: unknown): Promise<T>
  data(slug: string): Promise<SlotData>
  /** The stored record of `slug` in the pool, with its write marks: what a restart reads. */
  record(slug: string): StateRecord | undefined
  storageRev(slug: string): number
  /** The call must be refused with `error`, and the storage rev and the stored record must stay as they were. */
  refused(slug: string, action: string, args: unknown, error: RegExp): Promise<void>
}

/** The runtime of the running case. */
interface Case { home: string, pool: MemoryMediaPool, ctx?: Context, runtime?: Fiber }

/** Make the slot catalog once for the file, and a clean home, env, and pool for each case. */
function hooks(dir: string, files: SlotRuntime['files'], one: Case): void {
  beforeAll(() => {
    const tsx = createRequire(import.meta.url).resolve('tsx/cli')
    execFileSync(process.execPath, [tsx, 'scripts/slot-catalog.ts', '--out', files.catalog], { cwd: join(import.meta.dirname, '..', '..', 'shell'), stdio: 'pipe', env: { ...process.env, OPENUI_TELEMETRY_DISABLED: '1' } })
    writeFileSync(files.stale, JSON.stringify({ ...JSON.parse(readFileSync(files.catalog, 'utf8')) as object, langCore: '1.0.0' }))
  })
  afterAll(() => { rmSync(dir, { recursive: true, force: true }) })
  beforeEach(() => {
    one.home = mkdtempSync(join(tmpdir(), 'berberine-slot-home-'))
    vi.stubEnv('BERBERINE_HOME', one.home)
    vi.stubEnv('DSH_HOME', one.home)
    vi.stubEnv(SLOT_CATALOG_ENV, files.catalog)
    one.pool = new MemoryMediaPool()
  })
  afterEach(async () => {
    await one.ctx?.fiber.dispose()
    delete one.ctx
    vi.unstubAllEnvs()
    rmSync(one.home, { recursive: true, force: true })
  })
}

/** Start the runtime of `one` on its pool, with `stored` in the pool before the runtime opens it. */
async function boot(one: Case, stored: Parameters<SlotRuntime['boot']>[0] = {}): Promise<void> {
  one.pool.media.set('widgets', {
    tables: new Map<string, Map<string, unknown>>([['state', new Map(Object.entries(stored.state ?? {}))], ['requests', new Map(Object.entries(stored.requests ?? {}))]]),
    global: null,
  })
  const ctx = new Context()
  one.ctx = ctx
  await ctx.plugin(Storage)
  ctx.storage.backend.register('memory', new MemoryStorageBackend(one.pool))
  const domains = new DomainFacility(ctx, { backend: 'memory', routes: {} })
  ctx.storage.mount('domain', domains)
  ctx.provide('storageDomain', domains)
  ctx.provide('connection', { fetch: { register: () => () => Promise.resolve() } } as never)
  one.runtime = ctx.plugin(await import('../src/index.ts'), { requestTtlMs: TTL_MS })
  await one.runtime.await()
}

/** Make the slot catalog once for the file, and a new runtime for each case. */
export function slotRuntime(): SlotRuntime {
  const dir = mkdtempSync(join(tmpdir(), 'berberine-slot-runtime-'))
  const files = { catalog: join(dir, 'slot-catalog.json'), stale: join(dir, 'stale-catalog.json'), missing: join(dir, 'none.json') }
  const one: Case = { home: '', pool: new MemoryMediaPool() }
  hooks(dir, files, one)
  const live = (): Context => {
    if (one.ctx === undefined) throw new Error('the case did not boot')
    return one.ctx
  }
  const seeded = async (slug: string): Promise<void> => {
    await vi.waitFor(() => { expect(live().widgets.list().map((entry) => entry.slug)).toContain(slug) })
    // The seed write of the registration: the stored record of a new slug, and the pruned write marks of an old one.
    await live().widgetRecords.stateRecord(slug)
  }
  const harness: SlotRuntime = {
    files,
    boot: (stored) => boot(one, stored),
    async lab() {
      await boot(one, { state: { lab: { rev: LAB_REV, data: structuredClone(LAB) } } })
      await harness.widget('lab', { ports: LAB_PORTS })
    },
    async restart() {
      await one.runtime?.restart()
    },
    live: seeded,
    async widget(slug, { ports = PORTS, extra = [], first } = {}) {
      const fiber = live().plugin({
        name: slug,
        inject: ['widgets'],
        apply(owner: Context) {
          owner.widgets.register({ slug, title: slug, program: 'root = Card([])', initialState: owner.slot.start(ports, first ? { first } : {}), actions: [...owner.slot.actions(ports, `The ${slug} widget.`), ...extra] })
        },
      })
      await fiber.await()
      await seeded(slug)
    },
    call: (slug, action, args = {}, requestId) => live().widgets.call(slug, action, args, { caller: 'agent', ...(requestId === undefined ? {} : { requestId }) }),
    answer: async <T>(slug: string, action: string, args: unknown = {}) => (await harness.call(slug, action, args)).result as T,
    data: (slug) => harness.answer<SlotData>(slug, 'get'),
    record: (slug) => one.pool.media.get('widgets')?.tables.get('state')?.get(slug) as StateRecord | undefined,
    storageRev: (slug) => live().widgets.get(slug).rev,
    async refused(slug, action, args, error) {
      const rev = harness.storageRev(slug)
      const before = JSON.stringify(harness.record(slug))
      await expect(harness.call(slug, action, args)).rejects.toMatchObject({ code: 'handler-error', message: expect.stringMatching(error) })
      expect(harness.storageRev(slug)).toBe(rev)
      expect(JSON.stringify(harness.record(slug))).toBe(before)
    },
  }
  return harness
}
