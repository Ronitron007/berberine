# Performance roadmap `perf_roadmap`

2 December 2026

This roadmap is a proposal. It gives each problem of [problems.md](problems.md) a unit, a wave, and a priority. No unit starts before its spec and its plan are in git.

Twelve Opus agents did the lever work. For each problem group, one reader found the smallest lever that removes each problem. One skeptic then attacked each lever. This file keeps the corrected form of each unit.

Each gain has a label. "Ran" means that a script with the real package gave the number. "Inferred" means that no run proved it.

## The shape of the answer `perf_roadmap.shape`

- The largest measured limit has a small lever. A storage backend that is already in the repository takes one write from 10 ms to 0.06 ms.

- Most units are small. Twenty-two of the twenty-four units have size S or M.

- Three units change the page code that the React 19 work rewrites. They ride with that work.

- Only one problem needs a redesign: `loop.handler_stall`. Its unit waits for a decision of the operator and for the gauge.

## Priorities `perf_roadmap.priorities`

| Priority | Meaning |
|---|---|
| `first` | Start now. Small, certain, and no decision blocks it. |
| `first_after_decision` | Start as soon as the operator makes one named decision. |
| `ride` | Do it inside a named unit of the work in flight. Do not build it two times. |
| `trigger` | Defer. A named measurement opens it again. |
| `drop` | No work. The reason is in the table. |

## Waves `perf_roadmap.waves`

The waves `see` and `quick` can run at the same time. The wave `store` needs the first number of `see`. The wave `ui_move` follows the React 19 work. The wave `isolate` comes last.

### Wave `see`: make the problems visible

Nothing in the repository measures latency today. Each later unit needs a number before and after.

| Unit | Change | Size | Check | Priority |
|---|---|---|---|---|
| `perf.gauge_inspector` | A tool reads the loop delay, CPU, and memory of the host and of Electron main through the inspector ports of a dev run. | S | A self test makes a 200 ms stall and must read 190 to 260 ms. | `first` |
| `perf.stall_log` | The watchdog thread logs one line for each beat gap above 100 ms, with the widget in the slot. It works in the packaged app. | S | A 300 ms hold gives a line. A 50 ms hold gives none. | `first` |
| `perf.bench_host` | A script on a CLI host with four fixture widgets makes the host numbers of the problem list again. | M | Each case must make its trigger again, or the run fails. | `first` |
| `perf.bench_desktop` | The flag `DSH_SMOKE_PERF=1` measures click to paint, write to paint, window open, and idle cost. Run it before `react19.move` for a base number. | M | A click with no paint in 5 s fails the run. | `first` |
| `perf.idle_gauge` | `tools/smoke-packaged-app.mjs` reads CPU and memory of each process of the packaged app with `ps`. | S | The run prints one number for each process. | `first` |
| `perf.call_budget` | The host times each sync entry of widget code and each update function. It logs a call above 50 ms and a GC pause above 50 ms. The row of `main` shows the count. | S | A 60 ms handler gives one line with its widget. | `first` |
| `perf.budget` | One file of budget numbers. Both benches fail on a miss. | S | A budget below the measured median must fail the bench. | `first_after_decision` |

Proposed budgets for `perf.budget`. The operator approves each number.

| Budget | Number | Reason |
|---|---|---|
| Host loop delay, idle, max in 10 s | 50 ms | Three frames |
| Query at the 99th percentile, idle | 15 ms | Three times the measured 5 ms |
| Click to paint, 95th percentile | 100 ms | The limit of "instant" |
| Write to paint, 95th percentile | 100 ms | The limit of "instant" |
| Dropped writes at 40 writes each second | 0 | Below the measured limit of today |
| Query to A while B holds 200 ms | 20 ms | Fails today. It gates after `perf.worker_per_widget`. |
| Warm window open, 95th percentile | 200 ms | The one number in the specs. Fails today. |

### Wave `quick`: small and certain

| Unit | Change | Gain | Size | Priority |
|---|---|---|---|---|
| `perf.lazy_typescript` | `loop-check.ts` imports `typescript` only when a gate runs. | 0.2 to 0.8 s and 70 to 100 MB off each host start (ran) | S | `first` |
| `perf.hidden_pages_idle` | A page closes its stream while it is hidden. The windows set `paintWhenInitiallyHidden: false`. | The closed panel goes from 8 queries each second to 0 (ran, simulation) | S | `first` |
| `perf.bundle_scan_manifest` | `widget_describe` and the panel read the profile manifest in place of a sync scan of every bundle. | 61 ms to 0.08 ms (ran) | S | `first` |
| `perf.widget_timers` | A timer callback and an update function of a widget run in the blame slot. Timers of the same period start at spread offsets. | Stall of 4 timers from 174 ms to 45 ms. A timer loop gets 2 s with blame in place of 10 s with none (ran). | S | `first` |
| `perf.safe_mode_exit` | The menu and the panel get "Leave safe mode". | From the rest of the app run to one click (inferred) | S and S | `first_after_decision` |
| `perf.install.test_window_early_end` | The test gate ends when no timer of the widget is due in its window. | Test gate from about 1.8 s to about 0.2 s (inferred) | S | `first` |
| `perf.dev_windows_flag` | On macOS, the hidden DSH window and the trace window load only with a dev flag. | Two renderers less at idle. No reload at a host restart (inferred). | M | `first_after_decision` |
| `perf.install.two_lanes` | One lane for gates and one lane for applies. Turn off and Turn on wait for at most one apply. | Turn off waits 1 to 4 s in place of up to minutes (inferred) | M | `first` |
| `perf.panel_close_spike` | A spike: close the panel with no hide and show of each widget window. | It decides if a fix unit follows | S | `first` |

Notes:

- `perf.safe_mode_exit` needs one decision: a button only, or also an exit by itself after the crash window. An exit by itself can loop.

- `perf.dev_windows_flag` changes `main_widget.provisional` and the trace rule of `floating_widget`. Three smoke modes use those windows and get the flag.

- `perf.install.two_lanes` changes a file that the model `WidgetInstall.tla` covers. The unit updates the model.

### Wave `store`: the largest measured limit

| Unit | Change | Gain (ran, real packages) | Size | Priority |
|---|---|---|---|---|
| `perf.storage_sqlite_route` | Route the domain `widgets` to the dormant package `@deepseek-ai/dsh-storage-sqlite`. A start imports `widgets.json` one time. | One small write: 10 ms to 0.06 ms. All widgets together: about 90 to about 10,000 writes each second. A small write next to 10 MB of another widget: 57 ms to 0.09 ms. Dropped timer writes: 81% to 0%. | M | `first_after_decision` |
| `perf.storage_per_record` | Only when the operator refuses the unit above. Set `layout: 'per-record'` on the domain. | A small write next to 10 MB: 57 ms to 9.8 ms. The limit of about 90 writes each second stays. | S | fallback |

This one unit removes eight problems: `storage.one_chain_one_file`, `storage.saturation`, `storage.writes_dropped`, `storage.big_state_taxes_all`, `storage.request_records`, `storage.pretty_print`, `loop.serialize_whole_domain`, and `refresh.frame_after_fsync`.

The decision: today each write does two full `fsync` calls. SQLite with a write-ahead log keeps each write through a host crash. A power cut can lose the last writes of the log. With `PRAGMA checkpoint_fullfsync=ON`, a power cut cannot damage the database file (inferred from the SQLite docs). The spec `widget_fv` and the `requestId` replay depend on the commit point. The unit must state the new promise there.

### Wave `ui_move`: ride with the React 19 work

These units change `widget-kit` code that the `useWidget` unit rewrites. Each one goes into that unit or directly after it.

| Unit | Change | Gain | Size | Rides with |
|---|---|---|---|---|
| `perf.frame_carries_state` | A stream frame carries the new state when it is small. The page paints from the frame, at most one time each animation frame. | Queries after a write go to 0. A click paints with no query trip (ran, simulation). | M | The `useWidget` unit |
| `perf.live_frames` | `ctx.widgets.live(slug, value)` sends a frame with no storage write. A display clock runs as a timer in the page. | A 10 Hz tick goes from 10 durable writes each second to 0 (inferred) | S | The `useWidget` unit |
| `perf.install.page_externals` | A page build keeps React and the shell outside the bundle and loads them through the import map. | Page build from 1.8 to 3.2 s down to 41 to 50 ms. Output from 776 KB to 44 KB (ran). | L | The import map runtime of the fast spawn |
| `perf.shared_bar` | One bar view moves to the window under the mouse. | One renderer in place of one for each widget (inferred) | M | `wm.pill` |

`perf.frame_carries_state` changes the frame table of `widget_mvp`. The size limit for a state in a frame is a product decision.

### Wave `isolate`: the host thread

`loop.handler_stall` is the problem that started this work. A handler of widget B that holds the loop for 200 ms delays widget A by 200 ms. No small lever removes it.

| Unit | What it does | Size | Priority |
|---|---|---|---|
| `perf.gate_handler_time` | The test gate times each handler with empty input and warns above the budget. It does not see cost that depends on data. | S | `first`, as a warning only |
| `perf.native_stack_electron` | A spike: build the native stack addon for Electron. A loop after `await` then gets 2 s with blame in place of 10 s with none. | M | `trigger`: after `react19.move` lands |
| `perf.worker_per_widget` | The handlers and timers of each widget run in its own Worker. The widget stays a Loader row. A write crosses as the next state with the expected rev, and the host compares. The host watchdog stays. | XL | `first_after_decision`, after the waves `store` and `ui_move` |

Reasons for the place of `perf.worker_per_widget`:

- It changes the recorded decisions `widget.isolation` and `widget.one_kind`. Only the operator can open them again.

- A Worker keeps the storage chain and the refresh path. Those two limits bite first, and their levers are small.

- The wave `see` gives the evidence. `perf.call_budget` shows how often a real widget holds the loop above 50 ms.

- Its correct form is in [worker-brief-review.md](../reviews/worker-brief-review.md), section `worker_review.conditions`. The plugin tier and `PluginBridge` of the brief are not part of this unit.

A child process for each widget is a rejected alternative. It costs 56 MB and 336 ms for each widget. Open it again only when crash records show a native crash or a blocking syscall in a widget.

## Each problem and its place `perf_roadmap.coverage`

| Problem | Unit or fate | Priority |
|---|---|---|
| `loop.handler_stall` | `perf.worker_per_widget`. Until then `perf.call_budget` and `perf.gate_handler_time` show it. | `first_after_decision` |
| `loop.stall_below_watchdog` | `perf.widget_timers` for timers. `perf.native_stack_electron` for code after `await`. | `first`, then `trigger` |
| `loop.serialize_whole_domain` | `perf.storage_sqlite_route` | `first_after_decision` |
| `loop.sync_bundle_scan` | `perf.bundle_scan_manifest` | `first` |
| `loop.timer_alignment` | `perf.widget_timers` | `first` |
| `loop.gc_one_heap` | Defer. Open when `perf.call_budget` logs a GC pause above 50 ms. | `trigger` |
| The seven other `storage` problems | `perf.storage_sqlite_route` | `first_after_decision` |
| `storage.tick_is_durable_write` | `perf.live_frames` | `ride` |
| `storage.state_never_deleted` | Defer. The specs say that state stays on Remove. After the SQLite route it costs only disk. | `trigger` |
| `refresh.click_round_trips`, `refresh.no_coalescing` | `perf.frame_carries_state` | `ride` |
| `refresh.frame_after_fsync` | `perf.storage_sqlite_route` | `first_after_decision` |
| `refresh.hidden_panel`, `refresh.hidden_widget` | `perf.hidden_pages_idle` | `first` |
| `main_thread.proxy` | Defer. Open when the gauge shows a main loop delay above 16 ms in a drag. | `trigger` |
| `main_thread.restart_reload` | `perf.dev_windows_flag` | `first_after_decision` |
| `main_thread.panel_close` | `perf.panel_close_spike`. A person sees this at each close of the panel. | `first` |
| `install.global_queue` | `perf.install.two_lanes` | `first` |
| `install.time_floor` | `perf.install.test_window_early_end` | `first` |
| `install.cpu_burst` | `perf.install.page_externals` for the Vite part. The lint and the render check stay. | `ride` |
| `install.replace_double_pnpm` | Drop. The second pnpm run costs about 0.4 s (inferred). | `drop` |
| `fate.outage` | `perf.widget_timers` makes a timer stall a blamed crash. The rest waits for `perf.worker_per_widget`. | `first`, then decision |
| `fate.safe_mode_sticks` | `perf.safe_mode_exit` | `first_after_decision` |
| `fate.false_kill` | Defer to the open point "Watchdog threshold" of `widget_fv`. `perf.stall_log` gives its data. | `trigger` |
| `idle.two_views_per_widget` | `perf.shared_bar` | `ride` |
| `idle.hidden_dsh_window`, `idle.trace_window` | `perf.dev_windows_flag` | `first_after_decision` |
| `idle.host_baseline` | `perf.lazy_typescript` for the import. The rest waits for `perf.idle_gauge`. | `first`, then `trigger` |
| `idle.polls` | Drop. The watchdog beat measured within noise. A 10 Hz tick in Electron main is not felt. | `drop` |
| `idle.window_open` | The fast spawn work of the product direction owns it. | `ride` |
| `idle.no_shared_bundle` | Drop as its own unit. The code cache is on. `perf.install.page_externals` cuts the size. | `drop` |
| `pool.shared_four_threads` | Defer. A larger pool is one line but only a part fix. Open when a log shows a file or DNS wait above 1 s. | `trigger` |
| `perf_map.blind` | The wave `see` | `first` |

## Levers that the skeptics refused `perf_roadmap.refused`

| Lever | Reason |
|---|---|
| A guide that tells agents to compute in the page | A band-aid. An agent can ignore it. |
| Turn off a widget after several slow calls | A band-aid, and a product decision with no evidence yet. |
| Lower the CPU priority of the gates | A band-aid. The burst stays. |
| Answer a replace before the old bundle is gone | It breaks the step order of `widget_fv.replace`. |
| A loop gauge that waits for the Worker work | `perf.stall_log` gives the same line now. |
| Keep the Vite cache between installs | A run showed no gain. |
| SQLite with a full `fsync` on each write | It holds the loop 4 to 14 ms for each write, which is worse than today (ran). |
| A performance gate in CI | The benches need a macOS app and a quiet machine. |

## Decisions that only the operator can make `perf_roadmap.decisions`

| Decision | Units that wait for it |
|---|---|
| The durability promise of a widget write with SQLite | `perf.storage_sqlite_route` |
| The budget numbers | `perf.budget` |
| The hidden DSH window and the trace window become dev tools | `perf.dev_windows_flag` |
| Leave safe mode by a button only, or also by itself | `perf.safe_mode_exit` |
| The size limit for a state in a stream frame | `perf.frame_carries_state` |
| Open `widget.isolation` and `widget.one_kind` again | `perf.worker_per_widget` |
| `head.what` in `CLAUDE.md` states the Worker split and `PluginBridge` as built | Each agent that reads the head node |

## Limits of this roadmap `perf_roadmap.limits`

- Nobody measured the desktop app or the idle cost. The wave `see` does that first. Its numbers can move a unit up or down.

- Each "inferred" gain needs the bench before a unit claims it.

- The sizes are the judgment of two agents for each unit, not a measured effort.

- The scripts of the lever work are in a session scratchpad. The system can clear that folder.
