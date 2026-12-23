export const BACKOFF_MS = [500, 2_000, 8_000] as const
export const CRASH_WINDOW_MS = 60_000
export const SAFE_MODE_AFTER = 2
export const GIVE_UP_AFTER = 4

export type CrashDecision =
  | { readonly kind: 'restart'; readonly crashes: number; readonly delayMs: number; readonly safeMode: boolean; readonly blamed: string | null }
  | { readonly kind: 'give-up'; readonly crashes: number }

export class HostCrashPolicy {
  private times: number[] = []

  constructor(private readonly now: () => number = Date.now) {}

  crash(blamed: string | null = null): CrashDecision {
    const at = this.now()
    this.times = this.times.filter(time => at - time < CRASH_WINDOW_MS)
    if (blamed === null) this.times.push(at)
    const crashes = this.times.length
    if (crashes >= GIVE_UP_AFTER) return { kind: 'give-up', crashes }
    return {
      kind: 'restart',
      crashes,
      delayMs: blamed === null ? BACKOFF_MS[Math.min(crashes, BACKOFF_MS.length) - 1] ?? BACKOFF_MS[2] : BACKOFF_MS[0],
      safeMode: crashes >= SAFE_MODE_AFTER,
      blamed,
    }
  }
}
