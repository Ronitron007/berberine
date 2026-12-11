# Step-by-step performance plan `perf_steps`

10 December 2026

This guide orders Berberine's performance work into four steps, grounded in the measured research in [problems.md](../explore/perf/problems.md), [roadmap.md](../explore/perf/roadmap.md), [perf-toolchain.md](../explore/perf-toolchain.md), and [storage-sqlite-spike.md](../explore/perf/storage-sqlite-spike.md).

## Already landed on `origin/main` `perf_steps.done`

- `main.refresh` (`ce384bf115`): closed panel drops SSE frames and stops Kit/Connect timers; `widgets` query skips `listPlugins()` / `listBundles()` and returns list fields only; `widget(slug)` detail prefetches on hover/focus.
- `commit.runtime` (`69ba0e0d6` / `bda0596321`): one storage commit at the end of a mutation call instead of one per `w.update`.
- `react19` and `ui_sdk`: React 19 and Vercel UI SDK core landed.

## The four steps `perf_steps.order`

| Step | Spec | Plan | Primary bottleneck removed | Measured / expected gain |
|---|---|---|---|---|
| **Step 1 · SQLite storage** | [perf-storage.md](../specs/perf-storage.md) (`perf_storage`) | [perf-storage.md](perf-storage.md) (`perf_storage.plan`) | Whole-file `widgets.json` rewrite + 2x `F_FULLFSYNC` on every write | 9.89 ms -> **0.048 ms** median (~200x faster, ~18k writes/s), removes 8 storage/loop problems at once |
| **Step 2 · TypeScript toolchain & host boot** | [perf-toolchain.md](../specs/perf-toolchain.md) (`perf_toolchain`) | [perf-toolchain.md](perf-toolchain.md) (`perf_toolchain.plan`) | JS `tsc` (8 GB heap), eager `typescript` import at host boot, wasted Vite rebuilds on unchanged pages | Cold `tsc -b` 113 s -> **22 s** (RAM 7 GB -> 1.6 GB); host boot -0.2–0.8 s & -70–100 MB; identical page rebuild 1.1 s -> **< 50 ms** |
| **Step 3 · Main pane <-> widgets messaging** | [perf-refresh.md](../specs/perf-refresh.md) (`perf_refresh`) | [perf-refresh.md](perf-refresh.md) (`perf_refresh.plan`) | Open-panel `data` frame re-runs `settings` (macOS login-item IPC) + `connectApps`; payload-less SSE pings force follow-up `POST /call` round-trips | Cuts unrelated IPC/queries on every widget tick to 0; carries small state/window deltas directly in stream frames (0 follow-up queries) |
| **Step 4 · Measure before heavy refactors** | [perf-see.md](../specs/perf-see.md) (`perf_see`) | [perf-see.md](perf-see.md) (`perf_see.plan`) | Blindness to real desktop click-to-paint latency and > 50 ms widget loop stalls | Real click-to-paint / write-to-paint gauges and watchdog stall logs before considering XL refactors |

## Explicitly deferred / not in Steps 1–4 `perf_steps.deferred`

- **Per-slug `node:worker_threads` (`perf.worker_per_widget`):** Deferred until Step 4 (`perf_see`) proves real widgets stall the host loop > 50 ms after SQLite and delta frames land. See `docs/explore/reviews/worker-brief-review.md` and `docs/explore/perf/roadmap.md`.
- **`PluginBridge` separate plugin tier:** Replaced by `docs/specs/grants.md` (direct DSH host plugins with operator consent).
- **Bun / SWC / Biome / persistent Vite install cache:** Ruled out by constraints or measured zero gain in `docs/explore/perf-toolchain.md` and `docs/explore/perf/roadmap.md`.
- **Direct Electron `MessagePort` / `utilityProcess` replacing `channel.ts` HTTP:** Held behind Step 4 measurements (`perf_see.bench_desktop`), because Cordis HMR requires `--expose-internals` on the host child process.
