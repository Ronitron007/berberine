/** One-way connections between live widget registrations. */
import { isDeepStrictEqual } from 'node:util'
import type { Subscription } from './composable/subscriptions.ts'
import type { WidgetChange } from './index.ts'

/** Include both live and standby definitions so promotion cannot complete a cycle. */
export function checkCycles(target: string, links: readonly Subscription[], dependencies: (slug: string) => readonly Subscription[]): void {
  const pending = links.map((link) => link.source)
  const seen = new Set<string>()
  for (const slug of pending) {
    if (slug === target) throw new TypeError(`widgets: subscription cycle through ${target}`)
    if (seen.has(slug)) continue
    seen.add(slug)
    for (const link of dependencies(slug)) pending.push(link.source)
  }
}

interface Host {
  source(slug: string): { actions: ReadonlyMap<string, { kind: string, shared?: boolean }> } | undefined
  listen(fn: (event: WidgetChange) => void): () => void
  call(slug: string, action: string, args: unknown, caller: string): Promise<{ result: unknown }>
  warn(message: string, error: unknown): void
}

/** One read and delivery at a time per link. Writes only schedule work, never wait for their subscribers. */
export function subscribe(host: Host, target: string, { source, query, mutation }: Subscription): () => void {
  let stopped = false
  let dirty = false
  let busy = false
  let previous: { value: unknown } | undefined
  let timer: NodeJS.Immediate | undefined

  function schedule(): void {
    if (stopped) return
    dirty = true
    flush()
  }

  function flush(): void {
    if (dirty && !stopped && !busy && !timer) timer = setImmediate(() => { void refresh() })
  }

  async function refresh(): Promise<void> {
    timer = undefined
    dirty = false
    busy = true
    try {
      const registration = host.source(source)
      if (!registration) return
      const current = () => !stopped && registration === host.source(source)
      const action = registration.actions.get(query)
      if (action?.kind !== 'query' || action.shared !== true) {
        throw new TypeError(`${source}.${query} must be a query with shared: true`)
      }
      const { result } = await host.call(source, query, {}, `subscription:${target}`)
      if (!current()) return
      if (previous && isDeepStrictEqual(previous.value, result)) return
      const value = structuredClone(result)
      await host.call(target, mutation, { value: structuredClone(value) }, `subscription:${source}`)
      if (current()) previous = { value }
    } catch (error) {
      if (!stopped) host.warn(`widgets: subscription ${source}.${query} -> ${target}.${mutation} failed`, error)
    } finally {
      busy = false
      flush()
    }
  }

  const off = host.listen((event) => {
    if (event.slug !== source) return
    if (event.kind === 'added' || event.kind === 'removed') previous = undefined
    if (event.kind === 'added' || event.kind === 'state') schedule()
  })
  schedule()
  return () => {
    stopped = true
    clearImmediate(timer)
    off()
  }
}
