/** Subscription declarations checked by both the installer and the widget runtime. */
export interface Subscription {
  readonly source: string
  readonly query: string
  readonly mutation: string
}

interface Action {
  name: string
  kind: 'query' | 'mutation'
  shared?: boolean
}

/** Validate the local half even when the source is offline. Copy links so the graph cannot change after validation. */
export function checkSubscriptions(slug: string, actions: readonly Action[], links: readonly Subscription[] | undefined): Subscription[] {
  for (const action of actions) {
    if (action.shared !== undefined && (typeof action.shared !== 'boolean' || (action.shared && action.kind !== 'query'))) {
      throw new TypeError(`widgets: ${slug}.${action.name}: only a query can set shared: true`)
    }
  }
  if (links === undefined) return []
  if (!Array.isArray(links)) throw new TypeError(`widgets: ${slug}: subscriptions must be an array`)
  const seen = new Set<string>()
  return links.map((link: Subscription | null) => {
    if (!link || typeof link.source !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(link.source)
      || typeof link.query !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,62}$/.test(link.query)) {
      throw new TypeError(`widgets: ${slug}: use a valid subscription source and query name`)
    }
    const { source, query, mutation } = link
    if (source === slug) throw new TypeError(`widgets: ${slug} cannot subscribe to itself`)
    if (!actions.some((action) => action.name === mutation && action.kind === 'mutation')) {
      throw new TypeError(`widgets: ${slug}: a subscription must name a local mutation`)
    }
    const key = `${source}.${query} -> ${mutation}`
    if (seen.has(key)) throw new TypeError(`widgets: ${slug}: subscription ${key} repeats`)
    seen.add(key)
    return { source, query, mutation }
  })
}
