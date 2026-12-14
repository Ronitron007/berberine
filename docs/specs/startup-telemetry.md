# Startup telemetry `startup_telemetry`

This spec adds a log file and a startup timeline to the desktop app. With them, the operator can measure a slow start and find the step that took the time.

## Why `startup_telemetry.why`

On 2026-12-14 the operator started the app and saw no widget window for about 5 minutes. Then all windows showed at the same time. Nobody can tell why:

- The packaged app writes no log file. The row `logger-console` writes each host line to the stdout of the host, and Electron main copies it to its own stdout. Nobody reads that stdout (`safe_host.log`).

- The unified log of macOS has no line of Electron main.

- The data home holds only the times of its files.

The operator session checked these facts on 2026-12-14 with `ps`, `uptime`, and the files of `~/.berberine`:

| Time | Fact |
|---|---|
| 10:26 | The Mac booted. |
| 10:37:18 | The app started. |
| 10:37:20 | The host started. |
| 10:37:23 | 17 renderers existed. Thus the `hello` frame came in time, and Electron main made the windows. |
| 10:39:27 to 10:39:30 | An agent installed `health-compass` with pnpm. |
| 10:40:50 | The first write of `storages/widgets.json`. |
| Same morning | The load average was 137, 218, and 149 on 8 cores. 36 `SetStoreUpdateService` and 16 `mdworker_shared` processes ran. The load is a guess as the cause, not a verified cause. |

In `apps/desktop/src/berberine-windows.ts`, a window shows only when the host says that it is shown and its page load has ended (`present()`, `load()`). The events stream opens again with a backoff from 500 ms to 10 s (`RETRY_FIRST_MS`, `RETRY_MAX_MS`).

## Scope `startup_telemetry.scope`

- Each part stays on the machine. No part sends data off the machine. No part adds a network request.

- Electron main writes each file. The host sends its marks to Electron main and writes no file of this spec.

- A CLI host (`apps/cli`) writes no file of this spec and sends no mark.

- This spec does not change when a window shows. It only records when and why.

- The crash reports stay in `app.getPath('logs')`. This spec does not move them.

## The log file `startup_telemetry.log_file`

Electron main writes one log file for each start of the app, in the dev app and in the packaged app.

- The folder is `$DSH_HOME/berberine/logs/`. `resolveDshHome` gives the home, so `BERBERINE_HOME` and `DSH_HOME` work as for each other file of the home.

- The file name is `berberine-<start time>-<pid>.log`. The start time is UTC, in the form `20261214T103718Z`.

- Each line starts with the time in ISO 8601 UTC with milliseconds, then the source, then the text. The sources are these:

  - `main` for each `console` line of Electron main (`log`, `info`, `warn`, `error`, `debug`)

  - `host` for each line of the stdout of the host

  - `host-err` for each line of the stderr of the host

  - `startup` for each mark of the timeline (`startup_telemetry.timeline`)

- Electron main keeps its `console` output and the copy of the host stdout as before. The log file is one more sink.

- The data home can move at the start (`rename.migration`). Thus Electron main opens the log file only after the migration. Lines from before that time wait in memory, up to 1 MiB, and go into the file first. When the memory is full, Electron main drops the next lines and writes one line that gives the count of dropped lines.

- Electron main writes each line at once, with a synchronous append. Thus a line written before a crash is in the file.

### Caps `startup_telemetry.log_file.caps`

- Size cap: a file has at most 10 MiB. When a line would go over the cap, the file gets the name `berberine-<start time>-<pid>.1.log`, which replaces an older file of that name. Then a new file starts with the first name. Thus one start keeps at most 20 MiB.

- Age cap: at the start, Electron main deletes each `berberine-*.log` file of the folder whose last change is older than 14 days.

- Total cap: after the age cap, the files of the folder can be larger than 100 MiB together. Then Electron main deletes the oldest files until the total is at most 100 MiB. It never deletes the file of the current start.

- A write that fails turns the log file off for the rest of the start. Electron main writes one warning to its own stderr. The app goes on.

- Each file has the mode `0600`, and the folder `0700`.

## The timeline `startup_telemetry.timeline`

Electron main keeps one timeline for each start of the app. A mark is one record of the timeline.

- Each mark has these fields:

  - `name`: one name of the table below

  - `at`: the wall time, in ms since the epoch

  - `ms`: the time since the start of the process of Electron main, in ms. It is `at - performance.timeOrigin`, rounded.

  - other fields, which the table gives for each name

- Electron main writes each mark at once to the log file, as one `startup` line with the mark as JSON.

- A mark of the host carries the `at` of the host. Electron main computes its `ms` with the same origin.

| Name | Process | When | Fields |
|---|---|---|---|
| `app-ready` | main | `app.whenReady()` resolves and `main()` starts | |
| `host-spawn` | main | Electron main starts a host process | `attempt`: 1 for the first host, then 2, 3, and so on |
| `host-ready` | main | the host sends its ready event | `attempt` |
| `stream-open` | main | `GET /api/widgets/events` answers 200 | `attempt`: the count of tries to open the stream for this host |
| `stream-fail` | main | the events stream ends or fails, not by an abort of Electron main | `attempt`, `error` |
| `stream-retry` | main | Electron main waits before the next open of the stream | `waitMs` |
| `hello` | main | the `hello` frame comes | `slugs`: the count of slugs |
| `window-created` | main | Electron main makes the window of a slug | `slug`, `shown`, `minimised` |
| `load-start` | main | the page load of a window starts | `slug`, `load`: the count of loads of the window, `mode` |
| `load-end` | main | that load ends | `slug`, `load` |
| `load-fail` | main | that load fails | `slug`, `load`, `error` |
| `window-show` | main | the window of a slug shows for the first time in this start | `slug` |
| `window-held` | main | a window that the host lists is not visible, and the reason changed | `slug`, `reason` |
| `widgets-ready` | host | the storage domain of the service `widgets` opens | |
| `widget-start` | host | the service `widgets` starts the entry of a slug | `slug` |
| `widget-ready` | host | the service `widgets` wrote the seed and the window defaults of that entry | `slug` |
| `kit-start` | host | the start of the service `kit` starts | |
| `kit-end` | host | the start of the service `kit` ends | `available`: true or false |
| `seed-start` | host | the seed install of `@berberine/mcp` starts | |
| `seed-end` | host | the seed install ends, or it does not run | `installed`, `failed`, `skipped`: the reason when it does not run |
| `sample` | main | see `startup_telemetry.timeline.sample` | `load1`, `load5`, `load15`, `freeMiB`, `totalMiB` |

The reasons of `window-held` are these:

- `host-hidden`: the host says that the window is not shown.

- `minimised`: the window is in the dock.

- `not-loaded`: the host says that the window is shown, but no load of its page has ended.

Electron main records `window-held` only when the reason of a slug changes, so one slug gives few marks. A window that shows clears its reason.

berberine has no widget worker threads. Each widget runs in the host as a Cordis row. Thus `widget-start` and `widget-ready` mark the entry of the slug in the service `widgets`.

### Host marks `startup_telemetry.timeline.host`

- The host sends each host mark to Electron main as the IPC message `{ type: 'berberine-startup', mark }`. `apps/desktop/src/host-process.ts` takes the message before it checks the other host events. Electron main drops a message that does not parse, and it does not fail the host.

- The host sends a mark only when `process.send` exists. The host ignores a send that fails.

- A host that starts again sends its marks again. Electron main records each one.

### Samples `startup_telemetry.timeline.sample`

- At `app-ready`, Electron main records one `sample` mark. Then it records one `sample` mark each 10 s, until 120 s after `app-ready`.

- `load1`, `load5`, and `load15` come from `os.loadavg()`. `freeMiB` and `totalMiB` come from `os.freemem()` and `os.totalmem()`.

- On macOS, `os.freemem()` counts only free pages, not the file cache. Thus a low value does not by itself show memory pressure.

## The startup record `startup_telemetry.record`

Electron main appends one record for each start of the app to `$DSH_HOME/berberine/startup.jsonl`. The record is one JSON line.

### When Electron main writes it `startup_telemetry.record.when`

- The expected windows are the slugs of the first `hello` whose window is shown and not minimised. A slug that the host later hides, minimises, or removes leaves the set.

- Electron main writes the record when each of these is true:

  - Each expected window has its `window-show` mark.

  - The first host has sent `kit-end` and `seed-end`.

- When the record is not written 10 minutes after `app-ready`, Electron main writes it then, with `complete` false.

- When the app quits before that time, Electron main writes it at `will-quit`, with `complete` false. It does not write it at `before-quit`, because the operator can cancel that quit.

- Electron main writes at most one record for each start. A write that fails gives one warning in the log file.

### Fields `startup_telemetry.record.fields`

| Field | Content |
|---|---|
| `start` | The start time of the process of Electron main, ISO 8601 UTC |
| `pid` | The process ID of Electron main |
| `version` | `app.getVersion()` |
| `packaged` | `app.isPackaged` |
| `complete` | True when Electron main wrote the record because each condition of `startup_telemetry.record.when` was true |
| `writtenAtMs` | The `ms` when Electron main wrote the record |
| `firstShownMs` | The `ms` of the first `window-show` mark, or null |
| `allShownMs` | The `ms` when each expected window had its `window-show` mark, or null. With no expected window, it is the `ms` of the first `hello`. |
| `expected` | The expected windows at the write: the set of the first `hello`, less each slug that left it |
| `held` | For each expected window with no `window-show` mark, its slug and its last `window-held` reason |
| `slowest` | The longest gap between two marks that follow each other, from `app-ready` to `allShownMs`, or to the write when `allShownMs` is null. It has `from`, `to`, and `ms`. `sample` marks do not count. |
| `marks` | Each mark up to the write, in the order of `ms` |

Marks after the write go only to the log file. The samples go on after the write, until 120 s after `app-ready`.

## Checks `startup_telemetry.checks`

- `corepack pnpm exec vitest run apps/desktop/tests/berberine-log-file.spec.ts` checks the log file with a temporary folder. It covers the line format, the three caps, the buffer before the open, and the stop after a failed write.

- `corepack pnpm exec vitest run apps/desktop/tests/berberine-startup.spec.ts` checks the timeline, with the Electron fakes of `berberine-windows-abort.spec.ts`. It covers the `ms` of a host mark, the record and its write conditions, `slowest`, and the deadline. A window that the host shows, whose load did not end, must record `window-held` with the reason `not-loaded`. When its load ends, it must record `window-show`.

- `DSH_SMOKE_STARTUP=1 node tools/smoke-desktop.mjs` boots the app with a new home. `startup.jsonl` must get one record with `complete` true. Its marks must include each name of the table, except `stream-fail`, `stream-retry`, `load-fail`, and `window-held`, which a normal start does not need. A smoke run sets `BERBERINE_SEED=off`, so `seed-end` comes with `skipped` and with no `seed-start`. The log file of the start must have at least one `main` line, one `host` line, and one `startup` line.

## Later `startup_telemetry.later`

- A view of the timeline in the Settings tab of `main`.

- Marks of the renderer of a page, such as the first paint.
