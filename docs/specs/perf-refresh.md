# Faster main pane and widget refresh messaging `perf_refresh`

Stop unrelated query storms while the menu-bar panel is open and push small state/window updates directly inside widget SSE frames instead of payload-less invalidations.

**Proposed · 10 December 2026.** Builds on `main.refresh` (`ce384bf115`) and implements the messaging units of [docs/explore/perf/roadmap.md](../explore/perf/roadmap.md). The plan is in [perf-refresh.md](../plans/perf-refresh.md).

## Goal `perf_refresh.goal`

Make interaction between the main pane and floating widgets feel immediate (< 100 ms click-to-paint and write-to-paint p95) by eliminating unnecessary query round-trips, redundant post-click re-fetches, and unrelated IPC calls.

## What still slows messaging on `origin/main` `perf_refresh.today`

`main.refresh` already fixed the closed-panel storm (`openGate`), removed the 450–600 ms `listPlugins()` / `listBundles()` scan, and split `widget(slug)` details out of `widgets`. Three bottlenecks remain while the panel or a widget is open:

1. **Blanket query fan-out in open panel (`read`, `berberine/widget-kit/src/index.tsx` & `berberine/widget-main/src/index.ts`):** When the panel is visible, every `data` SSE frame triggers `RefreshBridge`, which re-runs **every** query in `queryIdsRef.current` — `widgets`, `settings` (including an IPC round-trip `deepwidgets-login-item` to Electron main for macOS `app.getLoginItemSettings()`), and `connectApps`. A counter tick in `sample` therefore triggers settings and connect queries.
2. **Redundant post-click re-fetch (`read`, `berberine/shell/src/main-widget/`):** Clicking a control (`hide`, `show`, `setLayer`, `setLock`, `resetPosition`) awaits the mutation HTTP call, then triggers `refresh` (`@Run(w)`), and 250 ms later (`MAIN_FRAME_MS`) the host's SSE `data` frame triggers another full refresh of all queries.
3. **Payload-less SSE frames force two round-trips per write (`read`, `berberine/widgets/src/index.ts` & `berberine/widget-kit/src/channel.ts`):** Today `{ type: 'data', rev }` carries no payload; every open widget window must issue a follow-up HTTP `POST /call` query to read state the host already holds in memory.

## Changes `perf_refresh.changes`

1. **Scoped open-panel refresh (`perf_refresh.open_panel_scope`):**
   - Tag main-widget change frames with scope (`widgets`, `settings`, `connect`, or `all` on reconnect) so a widget state/window change re-runs **only** `widgets` (and any open `widget(slug)` detail), never `settings` (`askLoginItem` IPC) or `connectApps`.
   - When a panel window control (`show`, `hide`, `setLayer`, `setLock`, `resetPosition`) returns the updated `windowData`, apply it locally instead of firing an extra `widgets` query ahead of the coalesced frame, and use leading-edge coalescing (e.g. 32–50 ms window) instead of a fixed 250 ms trailing wait so single clicks feel instant while bursts still coalesce.
   - Cache `z.toJSONSchema(action.args)` once per action at `register()` time in `berberine/widgets/src/index.ts` instead of recomputing on every `describe()`.
2. **State-carrying SSE frames (`perf_refresh.frame_carries_state`):**
   - Include the committed `state` payload directly in `{ type: 'data', rev, state }` when serialized size is within a configured byte ceiling (proposed default: 64 KB); larger states fall back to `{ type: 'data', rev }` invalidation.
   - Coalesce rapid renders to at most one paint per `requestAnimationFrame` in `widget-kit`.
3. **Ephemeral live frames (`perf_refresh.live_frames`):**
   - Add `ctx.widgets.live(slug, value)` to push transient UI values (timers, progress ticks, live counters) over the widget SSE stream with **zero** storage write, **zero** revision bump, and **zero** change-log noise.

## Open decisions for the operator `perf_refresh.open`

1. **Inline frame payload cap:** Confirm 64 KB serialized JSON ceiling for `perf_refresh.frame_carries_state` (above cap falls back to rev-only invalidation).
2. **Direct transport (`MessagePort`):** Defer changing `channel.ts` away from `dsh-app://` HTTP forwarding until Step 4 (`perf_see.bench_desktop`) measures whether the Electron proxy hop contributes > 5 ms after SQLite and inline frames land.
