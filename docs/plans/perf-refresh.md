# Plan for faster main pane and widget refresh messaging `perf_refresh.plan`

This plan implements `docs/specs/perf-refresh.md`. Each unit is one PR with a check that can fail. Each unit names a mutant. The check must fail on the mutant.

## Units `perf_refresh.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `perf_refresh.open_panel_scope` | Scope main-panel refresh frames so widget updates never trigger `settings` (`askLoginItem` IPC) or `connectApps`, cache `z.toJSONSchema()` at `register()`, switch `MAIN_FRAME_MS` to leading-edge coalescing, and drop redundant post-click `widgets` re-fetches (`perf_refresh.changes` #1). | `tools/widgets-main.mjs` and `DSH_SMOKE_MAIN=1` verify that 10 writes of `sample` while the panel is open cause 0 `settings` calls, 0 `connectApps` calls, and 0 `deepwidgets-login-item` IPC calls, while updating `sample` in the panel within 100 ms. | Send an unscoped `{ type: 'data' }` frame that runs all panel queries; the `settings` / `loginItem` call count > 0 assertion fails. | Nothing |
| `perf_refresh.frame_carries_state` | Carry serialized `state` inside `{ type: 'data', rev, state }` frames up to the approved byte cap and coalesce widget page updates per animation frame (`perf_refresh.changes` #2). | `tools/widgets-runtime.mjs` checks inline state under cap and rev-only fallback above cap; `DSH_SMOKE_WIDGET=sample` verifies a mutation updates the rendered page with 0 follow-up `POST /call` queries. | Strip `state` from small `data` frames; the zero-follow-up-query assertion in `DSH_SMOKE_WIDGET=sample` fails. | Operator approval of `perf_refresh.open` #1, `perf_storage.route` |
| `perf_refresh.live_frames` | Add `ctx.widgets.live(slug, value)` to push transient frames over `/stream` without writing to storage or bumping state revision (`perf_refresh.changes` #3). | `tools/widgets-runtime.mjs` verifies 50 `live()` pushes reach `/stream` subscribers in order with 0 SQLite writes and unchanged `rev`. | Route `live()` through `update()`; the unchanged-`rev` and zero-write assertions fail. | `perf_refresh.frame_carries_state` |
