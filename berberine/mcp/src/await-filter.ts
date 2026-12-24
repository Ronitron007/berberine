import type { WidgetChange, WidgetDescription } from '@berberine/widgets'

export interface AwaitFilters {
  slugs?: readonly string[] | undefined
  kinds?: readonly string[] | undefined
  actions?: readonly string[] | undefined
  excludeSelf?: boolean | undefined
}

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

export function missingMutation({ slugs, kinds, actions }: AwaitFilters, describe: (slug: string) => Pick<WidgetDescription, 'off' | 'actions'>): string | undefined {
  if (slugs === undefined || slugs.length === 0 || actions === undefined || actions.length === 0) return undefined
  if (kinds === undefined || kinds.length === 0 || !kinds.every((kind) => kind === 'state' || kind === 'call')) return undefined
  const lines: string[] = []
  for (const slug of slugs) {
    const { off, actions: own } = describe(slug)
    const names = own.filter((action) => action.kind === 'mutation').map((action) => action.name)
    if (off !== undefined || names.some((name) => actions.includes(name))) return undefined
    lines.push(`the mutations of ${slug} are ${names.join(', ') || 'none'}`)
  }
  return `no widget in slugs has a mutation with the name ${actions.map((name) => JSON.stringify(name)).join(' or ')}; ${lines.join('; ')}`
}

export function awaitMatcher({ slugs, kinds, actions, excludeSelf }: AwaitFilters, agentId: string, mainSlug: string): (change: WidgetChange) => boolean {
  return (change) => change.slug !== mainSlug
    && (slugs === undefined || slugs.includes(change.slug))
    && (kinds === undefined || kinds.includes(change.kind))
    && (actions === undefined || (change.kind !== 'state' && change.kind !== 'call') || (change.action !== undefined && actions.includes(change.action)))
    && !(excludeSelf === true && change.by === agentId)
}
