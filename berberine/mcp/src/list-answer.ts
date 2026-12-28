import type { WidgetStanding, WidgetTitles } from '@berberine/widgets'
import { hasSlot } from './shown.ts'

export interface StoredLines {
  title?: string
  about?: string
  source?: string
}

export interface ListDeps {
  describe(slug: string): { about?: string | null, actions: readonly { name: string, shared?: true }[], subscriptions?: readonly { source: string, query: string, mutation: string }[] }
  state(slug: string): unknown
  minimised(slug: string): boolean
  titles(slug: string, codeTitle: string): WidgetTitles
}

export interface ListRow extends WidgetTitles {
  slug: string
  status: 'on' | 'off' | 'failed' | 'safe-mode'
  about?: string
  mark?: string
  rev?: number
  programRev?: number
  failed?: string
  off?: { reason: 'safe-mode', message: string }
  minimised?: true
  slot?: true
  shared?: string[]
  links?: { source: string, query: string }[]
}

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
    return {}
  }
}

export function listRow({ slug, status, summary }: WidgetStanding, stored: StoredLines | undefined, deps: ListDeps): ListRow {
  if (status.kind === 'live') return { slug, title: slug, ...summary, status: 'on', ...liveFields(slug, deps) }
  const { title = slug, codeTitle = title, ...rest } = summary ?? {}
  return {
    ...rest,
    slug,
    ...deps.titles(slug, stored?.title ?? codeTitle),
    status: status.kind === 'turned-off' ? 'off' : status.kind,
    ...(stored?.about === undefined ? {} : { about: stored.about }),
    ...(status.kind === 'failed' ? { failed: status.reason } : {}),
  }
}

export function onFirst(rows: readonly ListRow[]): ListRow[] {
  return [...rows.filter((row) => row.status === 'on'), ...rows.filter((row) => row.status !== 'on')]
}
