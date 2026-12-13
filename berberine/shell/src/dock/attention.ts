/**
 * The jiggle of a dock item (spec `dock`, part `dock.attention`). Electron main gives each item the `attentionAt` of its
 * dot. The page jiggles an item one time for a value that it did not see yet, and only when the value is new: an older
 * value is a dot from before a page load, a Host start, or a Turn on, and it shows as the dot only. With
 * `prefers-reduced-motion: reduce`, no item jiggles. The page keeps a jiggle mark until the CSS animation ends, and drops
 * the mark of an item that left the dock, so the item does not jiggle again when it comes back.
 * @module @berberine/shell/dock/attention
 */

/** The age up to which an attention still jiggles its item, in ms. An older one shows only the dot. */
export const JIGGLE_FRESH_MS = 5_000

/** The part of an item that the jiggle reads. */
export interface AttentionItem {
  readonly slug: string
  readonly attentionAt?: number | undefined
}

/**
 * The slugs whose item jiggles now: an `attentionAt` that `seen` does not have for the slug, younger than
 * {@link JIGGLE_FRESH_MS}. `seen` takes each value, so a value jiggles at most one time.
 * @param seen - the last `attentionAt` of each slug that the page saw. It keeps the slugs that left the dock.
 * @param still - true with `prefers-reduced-motion: reduce`: the dot shows with no jiggle.
 */
export function freshAttention(items: readonly AttentionItem[], seen: Map<string, number>, now: number, still: boolean): string[] {
  const fresh: string[] = []
  for (const { slug, attentionAt } of items) {
    if (attentionAt === undefined || seen.get(slug) === attentionAt) continue
    seen.set(slug, attentionAt)
    if (!still && now - attentionAt < JIGGLE_FRESH_MS) fresh.push(slug)
  }
  return fresh
}

/**
 * The jiggle marks after one state message: the marks of the items that are still in the dock, and the fresh ones.
 * @param marks - the marks before the message.
 */
export function jiggleMarks(marks: ReadonlySet<string>, items: readonly AttentionItem[], fresh: readonly string[]): ReadonlySet<string> {
  const slugs = new Set(items.map((item) => item.slug))
  return new Set([...marks, ...fresh].filter((slug) => slugs.has(slug)))
}
