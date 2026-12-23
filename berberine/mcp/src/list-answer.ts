/**
 * One row of `widget_list` (`widget_reach.list`, `agent_answers.discover`). An agent picks a widget from this list, so
 * the list shows each widget of the user with its status, and what an agent can miss when it does not describe each
 * widget: what the widget is for, a Slot to draw in, the queries that it shares, and the links that it already has.
 * @module @berberine/mcp/list-answer
 */
import type { WidgetStanding } from '@berberine/widgets'
import { hasSlot } from './shown.ts'

/** The title and the `about` line that the installer stored at the last install of a widget. */
export interface StoredLines {
  title?: string
  about?: string
}

/** What a row needs of the runtime for a widget that is on. */
export interface ListDeps {
  describe(slug: string): { about?: string | null, actions: readonly { name: string, shared?: true }[], subscriptions?: readonly { source: string, query: string, mutation: string }[] }
  state(slug: string): unknown
  minimised(slug: string): boolean
}

/** One row of `widget_list`. */
export interface ListRow {
  slug: string
  title: string
  status: 'on' | 'off' | 'failed' | 'safe-mode'
  /** What the widget is for. Absent when no line is known. */
  about?: string
  /** Absent for a widget that is off, and for a row that did not register. */
  rev?: number
  programRev?: number
  /** For the status `failed`: the reason. */
  failed?: string
  /** For the status `safe-mode`: the message. */
  off?: { reason: 'safe-mode', message: string }
  /** True when the window of a widget that is on is in the dock. */
  minimised?: true
  /** True when the widget has a Slot: an agent can draw controls in it at run time. */
  slot?: true
  /** The names of its queries that other widgets can subscribe to. */
  shared?: string[]
  /** The values that it gets from other widgets. */
  links?: { source: string, query: string }[]
}

/** The fields that only the live definition and the state give. */
function liveFields(slug: string, deps: ListDeps): Partial<ListRow> {
  try {
    const { about, actions, subscriptions = [] } = deps.describe(slug)
    const shared = actions.filter((action) => action.shared === true).map((action) => action.name)
    const links = subscriptions.map(({ source, query }) => ({ source, query }))
    return {
      ...(about == null ? {} : { about }),
      ...(deps.minimised(slug) ? { minimised: true as const } : {}),
      ...(hasSlot(deps.state(slug)) ? { slot: true as const } : {}),
      ...(shared.length > 0 ? { shared } : {}),
      ...(links.length > 0 ? { links } : {}),
    }
  } catch (_error) {
    // A widget that went away between the list and the description keeps the fields of the runtime.
    return {}
  }
}

/** The row of `widget_list` for one widget. `stored` gives the lines of a widget that has no live definition. */
export function listRow({ slug, status, summary }: WidgetStanding, stored: StoredLines | undefined, deps: ListDeps): ListRow {
  if (status.kind === 'live') return { slug, title: slug, ...summary, status: 'on', ...liveFields(slug, deps) }
  return {
    ...summary,
    slug,
    title: stored?.title ?? summary?.title ?? slug,
    status: status.kind === 'turned-off' ? 'off' : status.kind,
    ...(stored?.about === undefined ? {} : { about: stored.about }),
    ...(status.kind === 'failed' ? { failed: status.reason } : {}),
  }
}

/** The rows of `widget_list`: the widgets that are on come first, so an agent meets a running widget before one that is off. */
export function onFirst(rows: readonly ListRow[]): ListRow[] {
  return [...rows.filter((row) => row.status === 'on'), ...rows.filter((row) => row.status !== 'on')]
}
