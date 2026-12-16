/**
 * The end of the runtime (`src/host-stop.ts`): a stop of the Host and a reload of the runtime row are no removal of a
 * widget, so a page stream ends with no `removed` frame. Turn off and Remove still send it.
 * Run: corepack pnpm exec vitest run --root berberine/widgets
 */
import { mkdtempSync, rmSync } from 'node:fs'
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

const definition = (slug: string): WidgetDefinition => ({ slug, title: slug, program: 'root = Card([])', actions: [] })

async function widget(slug: string): Promise<Fiber> {
  const fiber = ctx.plugin({ name: slug, inject: ['widgets'], apply(owner: Context) { owner.widgets.register(definition(slug)) } })
  await fiber.await()
  return fiber
}

/** Open the page stream of `slug`. `text` gives all its text when the stream ends. */
async function page(slug: string): Promise<{ text: Promise<string> }> {
  const path = `/api/widgets/${slug}/stream`
  const answer = await routes.get(path)!.fetch(new Request(`http://host${path}`))
  return { text: answer.text() }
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
