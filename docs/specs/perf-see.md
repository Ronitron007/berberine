# Performance visibility and budgets `perf_see`

Add lightweight latency, event-loop stall, and desktop click-to-paint measurements so future performance work is driven by evidence instead of guesses.

**Proposed · 10 December 2026.** Implements Wave `see` of [docs/explore/perf/roadmap.md](../explore/perf/roadmap.md). The plan is in [perf-see.md](../plans/perf-see.md).

## Goal `perf_see.goal`

Measure host event-loop stalls, storage throughput, and end-to-end desktop click-to-paint / write-to-paint latency before deciding whether heavier architectural refactors (such as per-widget `node:worker_threads` or direct `MessagePort` channels) are warranted.

## Components `perf_see.components`

1. **Watchdog stall log (`perf_see.stall_log`):** The watchdog thread logs one structured line whenever a heartbeat gap exceeds 100 ms, naming the widget row in the running slot (if any). Works in dev and packaged builds with negligible overhead.
2. **Handler & GC call budget log (`perf_see.call_budget`):** Time synchronous widget handler entries and log calls or GC pauses over 50 ms, showing the stall count in `main` widget details so real CPU-heavy widgets surface immediately.
3. **Host latency benchmark (`perf_see.bench_host`):** Reproducible CLI host script (`tools/perf-bench-host.mjs`) measuring idle query median/p99, burst write throughput, large-neighbor write latency, and handler stall impact.
4. **Desktop end-to-end benchmark (`perf_see.bench_desktop`):** `DSH_SMOKE_PERF=1` mode in `tools/smoke-desktop.mjs` measuring real click-to-paint, write-to-paint, warm window open, and idle per-process CPU/RSS (`ps`).
5. **Performance budgets (`perf_see.budget`):** Checked-in budget table approved by the operator (proposed starting targets from `roadmap.md`: idle query p99 <= 15 ms, click-to-paint p95 <= 100 ms, write-to-paint p95 <= 100 ms, 0 dropped writes at 40 writes/s).

## Open decisions for the operator `perf_see.open`

1. Approve the initial budget numbers before enabling fail-on-miss in `perf_see.budget`.
2. Use `perf_see.stall_log` and `perf_see.call_budget` output from real daily usage to decide whether `perf.worker_per_widget` ever needs to be opened.
