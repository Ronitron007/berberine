/**
 * The end of the runtime (`src/host-stop.ts`): a stop of the Host and a reload of the runtime row are no removal of a
 * widget, so a page stream ends with no `removed` frame. Turn off and Remove still send it. A call or a disposer that
 * does not end holds the stop of the Host for less than the 5 s that the Host has.
 * Run: corepack pnpm exec vitest run --root berberine/widgets
 */
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryStorageBackend } from '../../../packages/storage/storage-domain/tests/helpers/memory-backend.ts'
import type { WidgetDefinition } from '../src/index.ts'

// The watchdog thread is a built file, and no case here stalls the event loop.
vi.mock('node:worker_threads', async original => ({
  ...await original<typeof import('node:worker_threads')>(),
  Worker: class { unref(): void {} on(): void {} postMessage(): void {} terminate(): void {} },
}))

type Route = { path: string, fetch: (request: Request) => Promise<Response> }
/** The time that a stopping Host has (`PROCESS_SHUTDOWN_TIMEOUT_MS`), less a margin for the other plugins. */
const STOP_MS = 4_500

let home: string
let ctx: Context
let runtime: Fiber
const routes = new Map<string, Route>()

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), 'berberine-host-stop-'))
  vi.stubEnv('BERBERINE_HOME', home)
  vi.stubEnv('DSH_HOME', home)
  routes.clear()
  ctx = new Context()
  await ctx.plugin(Storage)
  ctx.storage.backend.register('memory', new MemoryStorageBackend())
  const domains = new DomainFacility(ctx, { backend: 'memory', routes: {} })
  ctx.storage.mount('domain', domains)
  ctx.provide('storageDomain', domains)
  ctx.provide('connection', { fetch: { register: (route: Route) => {
    routes.set(route.path, route)
    return () => { routes.delete(route.path); return Promise.resolve() }
  } } } as never)
  const Widgets = await import('../src/index.ts')
  runtime = ctx.plugin(Widgets, { requestTtlMs: 60_000 })
  await runtime.await()
})

afterEach(async () => {
  await ctx.fiber.dispose()
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

const definition = (slug: string, actions: WidgetDefinition['actions'] = []): WidgetDefinition => ({ slug, title: slug, program: 'root = Card([])', actions })

/** Load a widget plugin, with `body` in its apply. `row` makes it the Loader row of that id. */
async function widget(slug: string, body: (owner: Context) => void = () => {}, row?: string, actions?: WidgetDefinition['actions']): Promise<Fiber> {
  const off = row === undefined ? undefined : ctx.on('internal/plugin', (fiber) => {
    if (fiber.runtime?.name === slug) Object.assign(fiber, { entry: { id: row, options: { id: row, name: row } } })
  }, { prepend: true })
  const fiber = ctx.plugin({ name: slug, inject: ['widgets'], apply(owner: Context) { owner.widgets.register(definition(slug, actions)); body(owner) } })
  await fiber.await()
  off?.()
  return fiber
}

/** Open the page stream of `slug`. `text` gives all its text when the stream ends. */
async function page(slug: string): Promise<{ text: Promise<string> }> {
  const path = `/api/widgets/${slug}/stream`
  const answer = await routes.get(path)!.fetch(new Request(`http://host${path}`))
  return { text: answer.text() }
}

async function stopMs(): Promise<number> {
  const start = performance.now()
  await ctx.fiber.dispose()
  return performance.now() - start
}

describe('the end of the runtime and the page streams', () => {
  it.each(['sample', 'main'])('ends the stream of %s with no removed frame at a stop of the Host', async (slug) => {
    await widget(slug)
    const open = await page(slug)
    await ctx.fiber.dispose()
    const text = await open.text
    expect(text).toContain('"hello"')
    expect(text).not.toContain('removed')
  })
  it.each(['sample', 'main'])('ends the stream of %s with no removed frame at a reload of the runtime, and takes a new stream', async (slug) => {
    await widget(slug)
    const open = await page(slug)
    await runtime.restart()
    expect(await open.text).not.toContain('removed')
    await vi.waitFor(() => { expect(routes.has(`/api/widgets/${slug}/stream`)).toBe(true) })
    const again = await page(slug)
    await ctx.fiber.dispose()
    expect(await again.text).toContain('"hello"')
  })
  it('sends the removed frame when only the widget ends, as at Turn off and Remove', async () => {
    const fiber = await widget('sample')
    const open = await page('sample')
    await fiber.dispose()
    expect(await open.text).toContain('"removed"')
  })
})

describe('the time of a stop of the Host', () => {
  it('does not wait for a long action', async () => {
    const started = Promise.withResolvers<void>()
    await widget('slow', undefined, undefined, [{ name: 'run', kind: 'mutation', timeoutMs: 60_000, handler: () => { started.resolve(); return new Promise(() => {}) } }])
    void ctx.widgets.call('slow', 'run', {}, { caller: 'test' }).catch(() => undefined) // ignore-error: the stop of the Host ends this call
    await started.promise
    expect(await stopMs()).toBeLessThan(STOP_MS)
  }, 15_000)
  it.each(['row', 'child'] as const)('does not wait for a disposer of the %s that never ends, and does not quarantine it', async (place) => {
    const stuck = (owner: Context): void => { owner.effect(() => () => new Promise<void>(() => {}), 'hang') }
    await widget('hang', place === 'row' ? stuck : (owner) => { owner.inject(['widgets'], stuck) }, 'berberine-agent-hang')
    expect(await stopMs()).toBeLessThan(STOP_MS)
    expect(existsSync(join(home, 'berberine', 'quarantine.json'))).toBe(false)
  }, 15_000)
})
