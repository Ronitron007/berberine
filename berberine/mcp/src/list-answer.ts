/**
 * One row of `widget_list` (`agent_answers.discover`). An agent picks a widget from this list, so the list shows what
 * an agent can miss when it does not describe each widget: a Slot to draw in, the queries that it shares, and the links
 * that it already has.
 * @module @berberine/mcp/list-answer
 */
import { hasSlot } from './shown.ts'

/** The parts of a `widget_list` row that the runtime gives. */
export interface ListRow {
  slug: string
  off?: unknown
}

/** What the row needs of the runtime. */
export interface ListDeps {
  describe(slug: string): { actions: readonly { name: string, shared?: true }[], subscriptions?: readonly { source: string, query: string, mutation: string }[] }
  state(slug: string): unknown
}

/** The fields that the row adds. Each one is present only when it has a value. */
export interface ListExtra {
  /** True when the widget has a Slot: an agent can draw controls in it at run time. */
  slot?: true
  /** The names of its queries that other widgets can subscribe to. */
  shared?: string[]
  /** The values that it gets from other widgets. */
  links?: { source: string, query: string }[]
}

/** The row of `widget_list` for one widget. A widget that is off, or that fails to describe, keeps its row as it is. */
export function listRow<R extends ListRow>(row: R, deps: ListDeps): R & ListExtra {
  if (row.off !== undefined) return row
  try {
    const description = deps.describe(row.slug)
    const shared = description.actions.filter((action) => action.shared === true).map((action) => action.name)
    const links = (description.subscriptions ?? []).map(({ source, query }) => ({ source, query }))
    return {
      ...row,
      ...(hasSlot(deps.state(row.slug)) ? { slot: true as const } : {}),
      ...(shared.length > 0 ? { shared } : {}),
      ...(links.length > 0 ? { links } : {}),
    }
  } catch (_error) {
    // A widget that went away between list and describe keeps the row of the runtime.
    return row
  }
}
