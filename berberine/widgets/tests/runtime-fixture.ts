/** A Cordis host with in-memory storage and captured widget routes. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import { afterEach, beforeEach, vi } from 'vitest'
import { MemoryStorageBackend } from '../../../packages/storage/storage-domain/tests/helpers/memory-backend.ts'

// The watchdog thread is a built file, and no case here stalls the event loop.
vi.mock('node:worker_threads', async original => ({
  ...await original<typeof import('node:worker_threads')>(),
  Worker: class { unref(): void {} on(): void {} postMessage(): void {} terminate(): void {} },
}))

type Route = { path: string, fetch: (request: Request) => Promise<Response> }

let home: string
export let ctx: Context
export let runtime: Fiber
export const routes = new Map<string, Route>()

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
