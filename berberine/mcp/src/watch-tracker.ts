/** In-memory presence of held widget_await calls, scoped to one MCP plugin. */
import type { AwaitFilters } from './await-filter.ts'
import type { WidgetChange } from '@berberine/widgets'

const WATCH_GRACE_MS = 10_000
/** Known `--app` ids get their product name; any other client shows the name it sent. */
const names: Readonly<Record<string, string>> = Object.freeze({
  'claude-code': 'Claude Code', antigravity: 'Antigravity', codex: 'Codex', cursor: 'Cursor', hermes: 'Hermes',
})
/** Kinds a widget's own changes arrive as; a wait for only added or removed watches no widget. */
const LIVE_KINDS: ReadonlySet<string> = new Set<WidgetChange['kind']>(['state', 'call', 'program'])

export type WatchersBySlug = Record<string, readonly { harness: string, count: number }[]>

interface Wait {
  agentId: string
  harness: string
  filter: readonly string[] | undefined
  slugs: Set<string>
  timer?: ReturnType<typeof setTimeout>
}

/** A completed hold lends one count per slug to the next hold from that token. */
export class WatchTracker {
  private readonly waits = new Set<Wait>()
  private previous = '{}'

  constructor(private readonly live: () => string[], private readonly send: (snapshot: WatchersBySlug) => void) {}

  /** Register one held request and return its completion callback. */
  start(agentId: string, agent: string, { slugs, kinds }: AwaitFilters): (grace: boolean) => void {
    if (kinds && !kinds.some(kind => LIVE_KINDS.has(kind))) return () => {}
    const harness = Object.hasOwn(names, agent) ? names[agent] ?? agent : agent
    const wait: Wait = { agentId, harness, filter: slugs, slugs: new Set(slugs ?? this.live()) }
    for (const slug of wait.slugs) {
      for (const prior of this.waits) {
        if (prior.agentId !== agentId || prior.timer === undefined || !prior.slugs.delete(slug)) continue
        if (!prior.slugs.size) this.remove(prior)
        break
      }
    }
    this.waits.add(wait)
    this.publish()
    return grace => {
      if (!this.waits.has(wait) || wait.timer !== undefined) return
      if (grace && wait.slugs.size) {
        wait.timer = setTimeout(() => { this.remove(wait); this.publish() }, WATCH_GRACE_MS)
      } else {
        this.remove(wait)
        this.publish()
      }
    }
  }

  /** Only outstanding requests can cover a newly registered widget. */
  membership(slug: string, added: boolean): void {
    if (!this.waits.size) return
    for (const wait of this.waits) {
      if (!added) wait.slugs.delete(slug)
      else if (wait.timer === undefined && (!wait.filter || wait.filter.includes(slug))) wait.slugs.add(slug)
    }
    this.publish()
  }

  stop(): void {
    for (const wait of this.waits) this.remove(wait)
    this.publish()
  }

  private remove(wait: Wait): void {
    clearTimeout(wait.timer)
    this.waits.delete(wait)
  }

  private publish(): void {
    const grouped = new Map<string, Map<string, number>>()
    for (const { slugs, harness } of this.waits) {
      for (const slug of slugs) {
        const counts = grouped.get(slug) ?? new Map<string, number>()
        counts.set(harness, (counts.get(harness) ?? 0) + 1)
        grouped.set(slug, counts)
      }
    }
    const snapshot = Object.fromEntries([...grouped].sort(([a], [b]) => a.localeCompare(b)).map(([slug, counts]) =>
      [slug, [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([harness, count]) => ({ harness, count }))]))
    const key = JSON.stringify(snapshot)
    if (key === this.previous) return
    this.previous = key
    this.send(snapshot)
  }
}
