/**
 * The slug rule and the match filter of `widget_await` (`turn_delivery.tool`, `turn_delivery.tool.slugs`). Keeping them
 * here keeps `buildServer` of `index.ts` focused on request handling.
 * @module @berberine/mcp/await-filter
 */
import type { WidgetChange } from '@berberine/widgets'

/** The filters of one `widget_await` call. */
export interface AwaitFilters {
  slugs?: readonly string[] | undefined
  kinds?: readonly string[] | undefined
  actions?: readonly string[] | undefined
  excludeSelf?: boolean | undefined
}

/**
 * turn_delivery.tool.slugs: the first slug of `slugs` that is not live at the start of the call, or `undefined`. A slug
 * is live when widget_describe accepts it: it is not the main widget, and `describe` does not throw.
 * @param describe The `describe` method of the service `widgets`.
 */
export function firstDeadSlug(slugs: readonly string[] | undefined, mainSlug: string, describe: (slug: string) => unknown): string | undefined {
  for (const slug of slugs ?? []) {
    if (slug === mainSlug) return slug
    try {
      describe(slug)
    } catch {
      return slug
    }
  }
  return undefined
}

/**
 * The match filter of a `widget_await` call.
 * turn_delivery.tool: the records of main never match, so they never end a wait and are never in a result.
 */
export function awaitMatcher({ slugs, kinds, actions, excludeSelf }: AwaitFilters, agentId: string, mainSlug: string): (change: WidgetChange) => boolean {
  return (change) => change.slug !== mainSlug
    && (slugs === undefined || slugs.includes(change.slug))
    && (kinds === undefined || kinds.includes(change.kind))
    && (actions === undefined || (change.kind !== 'state' && change.kind !== 'call') || (change.action !== undefined && actions.includes(change.action)))
    && !(excludeSelf === true && change.by === agentId)
}
