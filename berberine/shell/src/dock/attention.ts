export const JIGGLE_FRESH_MS = 5_000

export interface AttentionItem {
  readonly slug: string
  readonly attentionAt?: number | undefined
}

export function freshAttention(items: readonly AttentionItem[], seen: Map<string, number>, now: number, still: boolean): string[] {
  const fresh: string[] = []
  for (const { slug, attentionAt } of items) {
    if (attentionAt === undefined || seen.get(slug) === attentionAt) continue
    seen.set(slug, attentionAt)
    if (!still && now - attentionAt < JIGGLE_FRESH_MS) fresh.push(slug)
  }
  return fresh
}

export function jiggleMarks(marks: ReadonlySet<string>, items: readonly AttentionItem[], fresh: readonly string[]): ReadonlySet<string> {
  const slugs = new Set(items.map((item) => item.slug))
  return new Set([...marks, ...fresh].filter((slug) => slugs.has(slug)))
}
