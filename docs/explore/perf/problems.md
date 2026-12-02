# Performance problems of the current deepWidgets design `perf_map`

2 December 2026

This list covers the code at commit `c6eb49e471`. It names problems only. It proposes no design. The roadmap is in [roadmap.md](roadmap.md).

Nineteen Opus agents did the work. Three readers traced the host, the desktop shell, and the life cycle. Eight more readers each used one lens, and one skeptic attacked each of those eight lists. One of the eight readers ran a real host with four widgets.

Each row has a label. "Ran" means that a script or a live host gave the number. "Read" means that the code states it. "Inferred" means that no run proved it.

The scripts and their raw output were in a session scratchpad. The system cleared that folder before this file went into git. The numbers below are the recorded results. A new run must make them again.

## How to look at it `perf_map.frame`

The question was about one thing that widgets share: the host thread. The widgets share at least eight things. A clog occurs when the pattern of one widget fills one shared thing.

| Shared thing | The widget pattern that fills it |
|---|---|
| Host event loop | A handler or a timer with heavy sync work |
| Storage file and its write chain | A fast writer, or a large state |
| Refresh path (stream frame, then queries) | A fast writer, or a page with many queries |
| Electron main thread | A burst of requests during a window drag |
| Install queue | An agent install |
| Host process (shared fate) | One stall or one crash |
| Machine (cores, memory, battery) | Install gates, and idle cost for each widget |
| libuv thread pool and V8 heap | Slow DNS or file work, and a large heap |

With four ordinary widgets and no load, a query takes 2.75 ms at the median and 5.0 ms at the 99th percentile (ran, live host). Thus the base is fast. Each problem below needs its trigger.

## Host event loop `perf_map.loop`

| Problem | Number | Label |
|---|---|---|
| `loop.handler_stall` A sync handler of widget B delays each call and each frame of widget A by its full length. | B holds 50, 200, 500 ms. A waits 52, 198, 501 ms at the 99th percentile. | Ran, live host |
| `loop.stall_below_watchdog` A stall below 2 s never trips the watchdog and can repeat. A timer callback and code after `await` get 10 s. | Limits 2 s and 10 s | Read, `watchdog.ts:37-39,74-87` |
| `loop.serialize_whole_domain` Each write stringifies the state of every widget on the loop. | 6.5 ms hold with 1 MB stored. 45 ms with 10 MB. | Ran, real storage package |
| `loop.sync_bundle_scan` `widget_describe` and the panel scan every bundle with sync file reads. | 61 ms median, 220 ms first call, 28 bundles | Ran on the real profile. Read `plugin-manager/src/index.ts:489-570`. |
| `loop.timer_alignment` Timers with the same period start together at boot and fire together for ever. | 4 timers of 40 ms work give a 174 ms stall | Ran |
| `loop.gc_one_heap` One heap for all widget code. A large heap gives long pauses. | 63 ms max pause at 100 MB, on Node 24.8 | Ran, not on Electron |

## Storage `perf_map.storage`

This group is the largest measured limit. The brief with Worker threads keeps all of it.

| Problem | Number | Label |
|---|---|---|
| `storage.one_chain_one_file` All widgets write one file through one chain. Each write rewrites the whole file and does two `fsync` calls. | About 10 ms for each write. About 100 writes each second for all widgets together. | Ran three times: 104, 90 to 97, and 48 on a full disk |
| `storage.saturation` Above that rate, each widget waits. | Demand of 100 each second: 116 ms median wait. Demand of 200: 2.2 s median, 4.3 s max. | Ran, real storage package |
| `storage.writes_dropped` A fast timer piles up writes. Each one fails with `busy` after 5 s. No write coalesces. | Three timers of 10 ms: 58% of writes dropped | Ran |
| `storage.big_state_taxes_all` One widget with a large state slows each write of each other widget. | 1 MB: 37 ms for a small write of another widget. 10 MB: up to 300 ms. | Ran, real storage package |
| `storage.tick_is_durable_write` A page cannot run its own clock code. Thus each timer tick is a write with `fsync`. | Design fact | Read, `index.ts:1368-1378` |
| `storage.request_records` A mutation with a `requestId` rewrites the file two or three times. Its record stays 10 minutes in the same file. | 5000 calls: file from 1.0 MB to 3.8 MB | Ran, live host |
| `storage.state_never_deleted` No code deletes the state record of a removed widget. Old states stay in each rewrite. | Grows with profile age | Read, `index.ts:1576,1982` |
| `storage.pretty_print` The file is pretty-printed. | 1.45 MB on disk against 0.55 MB compact | Ran. Small next to the `fsync`. |

## Refresh path `perf_map.refresh`

| Problem | Number | Label |
|---|---|---|
| `refresh.click_round_trips` A click sends the mutation, waits for the write, gets a frame with only a rev, then runs each query again. The page applies no result before that. | 1 mutation and about 2 queries for the sample. Paint waits for the `fsync` and one query trip. | Read, `widget-kit/src/index.tsx:75-80,194-198` |
| `refresh.frame_after_fsync` A frame leaves only after the write is on disk. | 12.6 ms median, 21.6 ms at the 99th percentile | Ran, live host |
| `refresh.no_coalescing` Each write makes each open page of that widget run all its queries. | A 10 Hz timer gives 10 times the query count each second | Read, `index.ts:1171-1176,1253` |
| `refresh.hidden_panel` The panel of `main` loads at start and stays live while closed. Each write of any widget makes it ask for the full state of every widget. | Up to 4 times each second | Read, `deepwidgets-menu-bar.ts:85`, `index.ts:1144-1154` |
| `refresh.hidden_widget` A hidden widget window keeps its stream and its queries. | Each hidden window | Read, `deepwidgets-windows.ts:388` |

## Electron main thread `perf_map.main_thread`

| Problem | Number | Label |
|---|---|---|
| `main_thread.proxy` Each request and each stream byte of each widget passes through this one thread. Window drags run on it as a 16 ms poll. | 0.14 to 0.23 ms of CPU for each request | Ran with a stand-in. Read `main.ts:878-899`. |
| `main_thread.restart_reload` A host restart reloads the hidden DSH window while each widget connects again. | 4.8 MB of JS in another build | Read, `main.ts:758-766` |
| `main_thread.panel_close` A click that closes the panel hides the app and then shows each widget again. | Grows with the window count | Read, `deepwidgets-menu-bar.ts:178-180` |

## Install queue and gates `perf_map.install`

| Problem | Number | Label |
|---|---|---|
| `install.global_queue` Install, reload, remove, Turn off, and Turn on share one serial queue. Turn off of a bad widget waits behind an agent install. | Gate limits of 15, 60, 60, 90, and 15 s. The action limit of `main` is 60 s. | Read, `creation.ts:680,878` |
| `install.time_floor` The test gate has a fixed window. | 1.67 to 1.85 s for the test gate. 3.7 s for an install with no page. | Ran |
| `install.cpu_burst` Each install runs the type-aware lint two times, a cold Vite build, and a hidden render window on the same cores. | Vite 0.9 to 3.7 s. Render check about 2 s. | Read. Spike numbers. |
| `install.replace_double_pnpm` A replace runs `pnpm add` and then `pnpm remove`. | 4.1 s for a replace | Read. Spike number. |

## Shared fate `perf_map.fate`

| Problem | Number | Label |
|---|---|---|
| `fate.outage` One bad widget stops all widgets. | About 4.5 to 5.5 s for a blamed crash. About 12.5 s for a stall with no blame. | Inferred from constants in `watchdog.ts` and `deepwidgets-crash-policy.ts` |
| `fate.safe_mode_sticks` Two crashes with no blame in 60 s turn off every agent widget. That mode stays for the rest of the app run. | Rest of the app run | Read, `deepwidgets-supervisor.ts:182` |
| `fate.false_kill` Machine load can make the watchdog kill a healthy host. Install gates add that load. | One dated case at 2061 ms | Read, `widget-fv.md:85`. The link to installs is inferred. |

## Machine and idle cost `perf_map.idle`

A person feels this group each day, because it needs no trigger.

| Problem | Number | Label |
|---|---|---|
| `idle.two_views_per_widget` Each widget has a window and a bar view. Each view has its own page. | Two WebContents for each widget | Read. Two processes is inferred. |
| `idle.hidden_dsh_window` On macOS the DSH window loads and never shows. Its socket to the host stays open with a 2 s ping. | 21 MB build folder | Read, `main.ts:1339-1398` |
| `idle.trace_window` The trace window opens at each host start with no flag. | One more window | Read, `main.ts:780` |
| `idle.host_baseline` The host is large before any widget work. `@deepwidgets/mcp` imports `typescript` at each start. | 212 to 306 MB RSS. The import costs 0.5 to 0.7 s and 60 MB. | Ran. The RSS is not an idle number. |
| `idle.polls` The watchdog beats each 100 ms. A hover poll runs at 10 Hz while a widget shows. | 5.6 to 6.0 ms of CPU each second for the watchdog | Ran |
| `idle.window_open` A new window is slow next to the 200 ms goal. | 570 to 669 ms at 20 open widgets. A warm hidden window takes 6 to 21 ms. | Spike number, `architecture.md:163` |
| `idle.no_shared_bundle` Each widget origin loads its own copy of the page code. | 426 KB raw for the shell page | Ran for size. No sharing is inferred. |

## Thread pool `perf_map.pool`

| Problem | Number | Label |
|---|---|---|
| `pool.shared_four_threads` File work and DNS of all code in the process share 4 threads. | A host `readFile` went from 1 ms to 2973 ms behind 24 queued jobs | Ran. Rare with ordinary widgets. |

## No budget and no gauge `perf_map.blind`

- No file in `tools/` checks a latency. One check compares two run times with a factor of 3 (ran `git grep`).

- No code reads the event loop delay of the host or of Electron main (ran `git grep`).

- The only number in the specs is 200 ms for a warm spawn. No plan measures it (read, `product-direction.md:12`).

## What is not a problem `perf_map.clear`

- A query does not wait behind a slow mutation of the same widget (read, `index.ts:1463`).

- No call of widget B waits in the queue of widget A. The only link is the storage chain.

- One write does not make every window fetch. Only the pages of that widget and `main` fetch.

- One MCP request costs 0.85 ms at the median (ran).

- An HMR reload does not block calls to other widgets.

- The kit start runs no pnpm when its version is whole.

- The window options are cheap. No window is transparent.

## How often each group bites `perf_map.weight`

The skeptics judged each finding for four ordinary widgets.

| Group | Weight |
|---|---|
| `perf_map.idle` | Each day |
| `perf_map.storage`, `perf_map.refresh` | Sometimes, with one fast writer or one large state |
| `perf_map.loop` | Sometimes, with one heavy handler |
| `perf_map.install`, `perf_map.fate` | Sometimes, while an agent builds |
| `perf_map.main_thread`, `perf_map.pool` | Rare |

## Limits of this list `perf_map.limits`

- The Mac was under heavy load from other agents during the runs. Time numbers are noisy. Size numbers are stable.

- Nobody measured the desktop app itself. The click path through Electron main has no number.

- Nobody measured idle CPU, idle memory, or battery for four widgets.
