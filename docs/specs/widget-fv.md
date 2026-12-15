# Fixes from the formal check `widget_fv`

On 2026-11-03, three TLA+ models checked the widget code at commit `38df710e`. The models are `crash_lifecycle`, `action_contract`, and `widget_install`. The skill `widget-state-models` keeps them and tells an agent how to run them again. Each rule in this spec broke in a model. A replay on the real code showed each break.

This spec adds rules to `widget_mvp.runtime.contract` and `widget_phase2`. When this spec and those specs do not agree, this spec wins.

## Action contract `widget_fv.action`

These rules add to `widget_mvp.runtime.contract`.

On 8 December 2026, the unit `commit.docs` put the text of `commit_at_end.widget_fv` into six rules of this section. A mutation call now stores its state in one commit at its end (`commit_at_end`).

- A call that gives `timeout` stored nothing. The timeout stops a call at each moment before its commit point. After the commit point, the timeout does not stop the call. The call gives its real result when the commit settles.

- The queue slot of a call frees only after its commit settles. Thus two commits of one slug never overlap.

- The state and the write mark of a keyed call land in the commit, in one storage write. The state record of the slug keeps the write marks.

- A call that committed gives a request record. A retry of that call gives `replayed: true` and does not run again. A call that stored nothing gives no request record. A retry of that call runs the handler again.

- When the timeout fires after the commit point, the call waits only for the commit to settle. Then the call gives the code `timeout-after-write`, HTTP status 504, and the new revision. Its request record holds that answer. The slot frees at that time.

- After the timeout, the runtime refuses each later `w.update` of the call with `timeout`. After the handler ends, it refuses each later `w.update` with `handler-error`. Thus a handler that hangs never holds the slot past its limit.

- Code before `widget.action_settle` can not open a state record that holds request records. A downgrade past this unit is not supported.

The replay found these breaks at `deepwidgets/widgets/src/index.ts`, lines 635, 648 to 696, 718, and 774 to 791.

## Durability of a commit `widget_fv.durability`

On 15 December 2026, [Ronitron007/berberine#387](https://github.com/Ronitron007/berberine/pull/387) moved the widget data from `widgets.json` to the SQLite file `widgets.db` (`perf_storage.route`). These rules state what a commit of `widget_fv.action` promises on that storage. `perf_storage.durability` gives the reasons and the measured times.

- A committed call survives a crash or a kill of the host. The next host reads its state and its write mark, so a retry with the same `requestId` does not run the handler again.

- On macOS, a power cut or a crash of the operating system can lose the last commits. SQLite calls `fsync`, which does not force the write cache of the drive to the disk. The database does not become corrupt. Before this change, each write forced that cache two times.

- A call that lost its commit in a power cut also lost its write mark, because both are in one storage write. Thus a retry runs the handler again.

- Only one live host can write the widget data of a data home (`perf_storage.concurrency`).

- The commit is one synchronous SQLite statement. A slow statement holds the event loop of the host, so the timeout of a call can fire only after the statement ends.

- After the first start on SQLite, a downgrade to a version that reads `widgets.json` is not supported. The older version starts with no widget data (`perf_storage.built`).

## Install records `widget_fv.install`

These rules add to `widget_phase2.creation`.

- The seed hash is in the program record of the slug. Thus the program and its seed hash land in one write. The file `.seeds/<slug>` is not used.

- A rolled-back install leaves the stored program and its seed hash as they were before the install.

- A quarantine ends only when files with a different hash register with success. Files with the blamed hash never run. A failed install and its rollback do not end a quarantine.

- The slug of a built-in widget is reserved (`widget.builtin_slugs`). `widget_install` gives `slug-taken` for that slug, also when the built-in widget is off. This rule replaces the last sentence of the next rule for built-in slugs.

- Safe mode turns an agent widget off for one host start. `widget_install` and `widget_remove` of an agent slug clear its off entry. Only a live widget that is not an agent bundle makes `widget_install` give `slug-taken`.

The replay found these breaks at these lines:

- `deepwidgets/mcp/src/creation.ts`: 520, and 545 to 573

- `deepwidgets/widgets/src/index.ts`: 863 to 891, and 933

- `deepwidgets/widgets/src/isolation.ts`: 199 to 203

## Replace `widget_fv.replace`

This section closes the open point `standing.hard.replace` of `widget_phase2.open`.

- A failed reinstall keeps the old version live. The installer installs the new version under a second package name. It removes the old version only after the new version registers with success.

The replay found this break at `deepwidgets/mcp/src/creation.ts` lines 566 to 573.

## Crash records `widget_fv.crash`

These rules add to `widget_phase2.isolation`.

- A provisional record exists only while the widget call that it names runs. When the call returns, the runtime removes the record.

- Each host exit that is not an abort discards the provisional record. This rule also applies before the host is ready, and when the exit has no process ID.

- A crash record of an agent widget always has the root and the hash of its files. This rule also applies when the widget throws before it registers.

The replay found these breaks at these lines:

- `deepwidgets/widgets/src/watchdog-worker.ts`: 150 to 156

- `apps/desktop/src/deepwidgets-supervisor.ts`: 95 to 97, 153, and 159

- `apps/desktop/src/host-process.ts`: 229 and 361

- `deepwidgets/widgets/src/isolation.ts`: 202, 257, and 290

## Watchdog check `widget_fv.watchdog_check`

- The `oom` case of `tools/widgets-watchdog.mjs` checks the result, not the path. Both paths blame the widget and quarantine it. The stall kill and the out-of-memory abort are both correct paths.

## Open points `widget_fv.open`

- Built-in widgets. A built-in widget, such as `sample`, can be quarantined today. No spec says if that is correct. The operator decides.

- Watchdog threshold. On 2026-11-02 at 17:15, the watchdog stopped a healthy host. The event loop stalled for 2061 ms with no widget call, while the machine was busy. The crash counted as unblamed. A different threshold or a different stall test needs a spike before a decision.
