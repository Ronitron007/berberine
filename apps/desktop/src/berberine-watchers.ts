/** Host snapshots contain display names and counts only. */
import { z } from 'zod'

export const watchersSchema = z.record(z.string(), z.array(z.object({
  harness: z.string(),
  count: z.number().int().positive(),
})).min(1))

export type WatchersBySlug = z.infer<typeof watchersSchema>

/** The bar shows one name at rest and every count in the hover label. */
export function watcherState(rows: WatchersBySlug[string] | undefined) {
  const first = rows?.[0]
  if (!rows || !first) return { watching: false, watcherLabel: '', watcherTip: '' }
  return {
    watching: true,
    watcherLabel: rows.length === 1 ? first.harness : `${first.harness} +${String(rows.length - 1)}`,
    watcherTip: 'Listening: ' + rows.map(({ harness, count }) => count === 1 ? harness : `${harness} (${String(count)})`).join(', '),
  }
}
