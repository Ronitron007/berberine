# Plan for performance visibility and budgets `perf_see.plan`

This plan implements `docs/specs/perf-see.md`. Each unit is one PR with a check that can fail. Each unit names a mutant. The check must fail on the mutant.

## Units `perf_see.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `perf_see.stall_log` | Log one structured line from `berberine/widgets/src/watchdog-worker.ts` whenever a heartbeat gap exceeds 100 ms, naming the active widget row (`perf_see.components` #1). | `node tools/widgets-watchdog.mjs` asserts a 300 ms synchronous hold produces one stall line naming the widget and a 50 ms hold produces none. | Raise the log threshold to 500 ms; the 300 ms hold check fails. | Nothing |
| `perf_see.call_budget` | Time synchronous widget handler entries and GC pauses > 50 ms in `berberine/widgets/src/index.ts`, logging offending slugs and exposing stall counts to `widget-main` (`perf_see.components` #2). | `node tools/widgets-runtime.mjs` verifies a 60 ms sync handler increments the slug's stall count and logs one line; a 5 ms handler logs none. | Remove the sync timer wrap around handler entry; the 60 ms stall count check fails. | Nothing |
| `perf_see.bench_host` | Add `tools/perf-bench-host.mjs` running four fixture widgets on a CLI host and printing idle query, burst write, and large-neighbor write percentiles (`perf_see.components` #3). | `node tools/perf-bench-host.mjs` exits 0 and prints valid JSON percentiles for all four scenarios. | Make the script skip the large-neighbor scenario; the schema/scenario completeness self-check fails. | `perf_storage.route` |
| `perf_see.bench_desktop` | Add `DSH_SMOKE_PERF=1` in `tools/smoke-desktop.mjs` measuring click-to-paint, write-to-paint, warm window open, and idle CPU/RSS across Electron processes (`perf_see.components` #4). | `DSH_SMOKE_PERF=1 node tools/smoke-desktop.mjs` exits 0 and prints all four metrics; a click that does not paint within 5 s fails. | Break paint notification on click; the 5 s paint deadline fails the run. | `perf_storage.route` |
| `perf_see.budget` | Add the operator-approved budget file and wire both benchmarks to fail on budget misses (`perf_see.components` #5). | Running `perf-bench-host.mjs` and `DSH_SMOKE_PERF=1` against the approved budgets passes. | Temporarily set the query p99 budget to 0.01 ms; the benchmark exits non-zero. | `perf_see.bench_host`, `perf_see.bench_desktop`, operator approval of `perf_see.open` #1 |
