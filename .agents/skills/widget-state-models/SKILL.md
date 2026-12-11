---
name: widget-state-models
description: Check a berberine change against the TLA+ models crash_lifecycle, action_contract, widget_install, builtin_seed, and window_state. Use for each change to a file that these models cover. Some of these files are in apps/desktop (the crash supervisor and policy, host-process.ts, main.ts, the widget windows, the window bar, the menu bar) and apps/desktop-host. The others are in berberine/widgets (also the window data), berberine/mcp (the install tools and the window tools), berberine/widget-main, the storage domain, and the plugin manager. Use it also when you fix a finding of spec widget_fv, or when you build a unit of spec window_manager or dock.
---

# Widget state models `widget_state_models`

This skill keeps five TLA+ models of the widget runtime. A model is a small description of the code as states and steps. The TLC model checker tries every order of steps in the model, up to set bounds. A rule is a sentence that must be true in each state. When TLC finds a state that breaks a rule, it gives the shortest path of steps to that state.

You do not need to read TLA+ to use this skill. The tables below give each rule in plain words. The `/statechart` skill runs TLC and tells each bug path in plain words.

## When to use this skill `widget_state_models.when`

Use this skill when your change touches a file in `widget_state_models.coverage`. Use it also when you fix a finding of the spec `widget_fv` (`docs/specs/widget-fv.md`). Use the model `window_state` when you build a unit of `docs/specs/window-manager.md` or `docs/specs/dock.md`. It covers the window data, the frames, the route `POST /api/widget-windows/<slug>`, and the steps of Electron main on a widget window.

To see if the covered code changed after the sync commit of a model, run this command. Use the sync commit of the model (`widget_state_models.sync`) in place of `<sync>`:

```bash
git diff --stat <sync> HEAD -- apps/cli/src/profile-boot.ts apps/desktop/src/berberine-supervisor.ts apps/desktop/src/berberine-crash-policy.ts apps/desktop/src/host-process.ts apps/desktop/src/main.ts apps/desktop-host/src/index.ts berberine/widgets/src/isolation.ts berberine/widgets/src/watchdog.ts berberine/widgets/src/watchdog-worker.ts berberine/widgets/src/index.ts berberine/mcp/src/creation.ts packages/storage/storage-domain/src/domain.ts packages/boot/plugin-manager/src/index.ts
```

For `window_state`, run this command:

```bash
git diff --stat <sync> HEAD -- berberine/widgets/src/index.ts apps/desktop/src/berberine-windows.ts apps/desktop/src/berberine-window-place.ts apps/desktop/src/berberine-window-bar.ts apps/desktop/src/berberine-menu-bar.ts berberine/widget-main/src/index.ts berberine/shell/src/main-widget/grid.ts berberine/mcp/src/creation.ts berberine/mcp/src/index.ts
```

## Sync commit `widget_state_models.sync`

Each model has its own sync commit. At its sync commit, a model describes the covered code. Each line number of a model, and of its coverage table in this skill, is a line at the sync commit of that model.

| Model | Sync commit | Note |
|---|---|---|
| `crash_lifecycle` | `7260c2f2` | The fix of `supervisor.replacement_restart` (after the sync commit) added the update path: the steps `UpdatePrepare`, `UpdateStop`, and `UpdateInstallFails`, the rules `ReplacementFailsLoudly` and `NoHostWhileInstalling`, and the mutants `no_disarm` and `disarm_keeps_timer`. Electron main calls `supervisor.disarm()` just before it stops the Host for the update. After a failed install, it starts a replacement Host itself. The model has one update in each app launch. The new steps and rules cite functions, not lines. With them, the run `holds` took 151 s (4,839,963 states) on 2026-11-26. The unit `host.hmr_guards` (`safe_host.hmr`) added the step `HostWork` and the mutant `slot_spans_awaits`. Agent rows load through the agent-row gate (`berberine/widgets/src/gate.ts`) after the isolation starts, so `RunWidget` needs `Started` also at boot. The disposer limit has no step: the model has no unload of a row. The sync commit stays until a check of the covered lines. Fix round 1 of `widget.crash_records` (after the sync commit) brought back the native stack read of `safe_host.watchdog`, a re-read of the crash slot before a stall record, and a timer of the release as a backup deadline. The model is the desktop app. There the native module has no build for Electron, so a stall with slot 0 waits `TIdle`, and the model steps do not change. The covered lines moved. The unit `widget.crash_records` fixed `widget_fv.crash` and added `safe_host.watchdog` and `safe_host.cleanup`. The root of a record comes from the Loader row (`noteRow`), so `Record` always has the hash. A call that returns removes its provisional record (`FinishWidget`). The supervisor discards the provisional record before its other checks, also when it is not armed, and each failure has the pid (`HostFails`, `BootFail`). The stall limit is `T` with a widget in the slot and `TIdle` with slot 0 (`PollStall`, `WatchdogKill`). An uncaught error ends with exit 1 or with the SIGKILL of the dispose deadline (`Throw`). Before that unit, the sync commit was `c254b9df`: the unit `widget.install_records` changed `held`, and added `lift`, `holdLift`, and `settleLift` in `isolation.ts`. The model has no install, so a load with success lifts the quarantine. The unit `widget.install_replace` added the second package name, `host.failed`, and the fallback in `isolation.ts` and `index.ts`. The model has no install and one package name, so these changes do not change its steps. The other covered lines only moved. |
| `widget_install` | `c254b9df` | The unit `widget.crash_records` moved the covered lines of `index.ts` after line 1373 by 4 lines. It also changed `entry.end` in `start`: during the dispose at a crash, an entry ends with no `removed` event and no standby takes the slug. The model ends a host in one step at a crash, so its steps do not change. The fix of `widget_fv.replace` (unit `widget.install_replace`), on top of the fix of `widget_fv.install` and `widget.builtin_slugs`. Each agent slug has two package names. A replace installs the new version under the free name, the new registration waits as the standby of the old entry, the new name is committed, and the old bundle goes last. At a Host start, the row of the committed name owns the slug. Review round 1 added the committed name and the bundle with the older row id. Review round 2 added the fallback and the rule that an install never removes the last good version. The `BuiltIn` branch of `Step` is the behavior at `aa7cd518`. The code does not reach it, because the slug of a built-in widget is reserved. Only the mutants `offAllowed` and `builtinRow` reach it. The last commit of #82 (`afa46cca`) added only a `nextStep` text to an error in `creation.ts`. The covered lines moved by 3 to 5 lines. The unit `main.seed_refresh` (`main_widget.seed`) added the seed rule of a built-in row to `seed` and `add` in `index.ts`. No install step changes the program record of a built-in slug, so this model keeps the record of `sample` fixed. The model `builtin_seed` checks that rule. Other units, such as `main.runtime`, changed the covered code after the sync commit. No check of those changes ran, so the sync commit stays. |
| `builtin_seed` | `c20c6a869e` | The unit `main.seed_refresh` added this model. It is apart from `widget_install`, because the seed rule of a built-in row does not depend on the install job. In `widget_install`, its variables multiplied each install state: the run `all` took 704 s in place of 161 s. |
| `window_state` | `0d332c50f0` | This model has two variants, set by the constant `Design`. The variant `code` describes the code at the sync commit. The variant `spec` adds the units that the specs describe and that are not built at the sync commit: `wm.protect_choices` (the constant `Protect`), `wm.agent_minimise`, `wm.auto_minimise`, `wm.shortcuts`, and the Show of `dock.eye`. The steps of the variant `spec` cite a spec section, not a line. When one of these units merges, compare its code with its steps, and move the steps to the variant `code`. The units `wm.header` and `dock.window` are not in the model. |
| `action_contract` | `c254b9df` | The unit `commit.runtime` (spec `commit_at_end`, after the sync commit) changed the write of a mutation call. Each `w.update` of a call changes a draft (`stage`), and the handler can stage up to two writes (`Stage`). A handler ends with success or with a throw (`HandlerEnds`). After a success before the timeout, the call stores the draft in one commit (`commitDraft`, through `writeNow`), with the storage steps of one write. The commit point is the abort check at its storage slot. A throw stores nothing and gives `handler-error` (`Fails`). The new steps cite functions, not lines. The sync commit stays until a check of the covered lines. The unit `widget.crash_records` moved the service methods of `index.ts` by 4 lines. The fix of `widget_fv.action` ([Ronitron007/deepWidgets#75](https://github.com/Ronitron007/deepWidgets/pull/75), unit `widget.action_settle`). The model comes from the model of the fixed code that the #75 implementer wrote. A write commits when it passes the abort check at its storage slot. The run timer reads that flag: a call that was committed gives `timeout-after-write` with the rev after its started writes settle, and else `timeout`. The slot frees only after the started writes settle. A write after the timeout is refused. The state record holds the write mark of a keyed call, in the same write. A retry that finds only the mark gives `replayed: true` and `resultLost: true`. The mutant `slot_at_timeout` is the timeout of the code before #75. |

The first check ran at `38df710e`.

Move the sync commit only after you confirm that each model still describes the code at the new commit. To confirm it, do these steps:

1. Read the diff of each covered file from the sync commit to the new commit.

2. For each changed line, find the model step that cites that line or its function.

3. Change the model step when the code behavior changed. Change the line numbers in the comments when only the lines moved.

4. Run each model (`widget_state_models.rerun`). Get the baseline result, or a result that you can explain by the change.

5. Change the sync commit of the model in this section, and the line ranges of the model in `widget_state_models.coverage`.

## Coverage `widget_state_models.coverage`

Each model covers these files and functions. The line ranges are at the sync commit of the model.

### `crash_lifecycle`

| File | Functions and lines |
|---|---|
| `apps/desktop/src/berberine-supervisor.ts` | `discardProvisionalRecord` 36-44, `hostPidOf` 47-50, `blamedRow` 58-63, `abortedExit` 76-79, `blamedByRecords` 87-98, `DesktopHostSupervisor` 108-195 (`ready` 142-145, `failed` 152-187, `dispose` 189-194), and `disarm` (`supervisor.replacement_restart`) |
| `apps/desktop/src/berberine-crash-policy.ts` | `HostCrashPolicy` 27-52 (`crash` 38-51), and the constants 8-16 |
| `berberine/widgets/src/isolation.ts` | the quarantine contract 1-25, `hostCrashing` 61-63, `slugOfRow` 123-125, `rowRoot` 137-149, `runAs` 155-157, `createIsolation` 250-510 (the record apply at boot, `held` 285-291, `lift` 293-299, the install hold and `loaded` 300-327, the watchdog start, `slugsOf`, and `noteRow` 329-349, `endFailed` and `showFailed` 353-377, `wrap` 385-425, `claim` 450-478, `track` 487-495, `holdLift` and `settleLift` 496-509) |
| `berberine/widgets/src/watchdog.ts` | the limits 37-48, `removeOwnProvisional` 59-64, `inSlot` 70-83, `loadNative` 94-111, `startWatchdog` 134-194 (the heartbeat 169, the dispose of the effect, `track` 184-189, `crashing` 190-192) |
| `berberine/widgets/src/watchdog-worker.ts` | `nativeBlame` 89-104, `recordOf` 106-120, `removeProvisional` 123-128, `restart` 146-149, `kill` 156-166, `writeProvisional` 169-187, the poll loop 189-248 |
| `berberine/widgets/src/index.ts` | `SAFE_MODE_ENV` and `BUILT_IN_WIDGET_FOLDERS` 41-49, safe mode in `apply` 707, `add` 1214-1239 (the safe-mode check 1216-1221) |
| `apps/desktop/src/host-process.ts` | `DesktopHostProcess.start` 210-280 (the `fatal` event 254, the exit failure 274-275), `fail` 379-395 (the pid on each failure 381-384) |
| `apps/cli/src/profile-boot.ts` | the fail-loud release in `runProfile` and `withFatalHooks` (safe_host.cleanup) |
| `apps/desktop/src/main.ts` | the safe-mode environment 549, `supervisor.ready` and `supervisor.failed` 630-631, the update preparation (`supervisor.disarm` before `backend.stop`) and the `restoreHost` branch of `publishUpdate` (`supervisor.replacement_restart`) |
| `apps/desktop-host/src/index.ts` | the IPC `fatal` message of a failed boot 154-166 |

### `action_contract`

| File | Functions and lines |
|---|---|
| `berberine/widgets/src/index.ts` | the write mark in the state record `writeMarkSchema` and `stateSchema` 276-285, `Run` 610-629, in `apply` 704-1491: the requests prune at open 715-721, `admit` 728-735, `guarded` 742-744, the drain effect 746-763, `opened` 812-815, `enqueue` 826-847, `liveMarks` and `markOf` 850-861, `settleWrites` 864-869, `write` and `writeNow` 875-906, `stage` and `commitDraft` (added by `commit.runtime`, after the sync commit), `update` 916-926, `execute` 935-982, `runAction` 984-1014, `call` 1016-1047, `runOnce` 1050-1079, `remember` 1082-1087, the mark prune at a slug start 1204-1210, the service methods 1473-1474 |
| `packages/storage/storage-domain/src/domain.ts` | `DomainImpl.close` 251-254, `runClose` 256-264, the write chain `enqueue` 283-300, `KvTableImpl.put` 340-346, `update` 375-389 |

### `widget_install`

| File | Functions and lines |
|---|---|
| `berberine/mcp/src/creation.ts` | `bundleName` and `secondBundleName` 169-176, `runGates` 385-404, `writeBundle` 415-431, `WidgetInstaller` 445-730 (`serial` 453-457, `folderOfName` 465-467, `installedNames` 474-480, `registeredName` 495-505, `migrateSeed` 509-522, `meta` 525-535, `waitFor` and `waitLive` 538-549, `install` 552-554, `reload` 557-565, `remove` 567-590, `removeFirst` 592-599, `installNow` 601-661, `loadNew` 667-729) |
| `berberine/widgets/src/index.ts` | `builtInSlugs` 115-138, `programSchema` 286-291, `RegisteredRows` 345-354, `buildRegistration`, `WidgetsService` (`register`), `WidgetRecordsService` 513-579 and `guard` 582-586, safe mode in `apply`, `call`, `setProgram` 1090-1102, `programRecord` 1104-1109, `restoreProgram` 1111-1119, `adoptSeed` 1121-1125, `seed` 1190-1211, `add` 1214-1242, the committed name and the fallback (`readCommits`, `rebuildCommits`, `ownerName`, `fallBack`, `release`, `rowFailed`, `commit`) 1243-1316, the standby `wait` and `promote` 1318-1345, `start` 1349-1384, `rowsOf` 1386-1399, `list` 1418-1421, `hold` and `failed` 1453-1460, the runtime of `widgetRecords` |
| `berberine/widgets/src/isolation.ts` | the quarantine contract 1-20, `rowId` and `isAgentRow` 89-96, `agentRow` 99-102, `runningRow` 105-107, `held` 240-246, `lift` 248-254, the install hold and `loaded` 256-287, `wrap` 290-322, `holdLift` and `settleLift` 389-401 |
| `berberine/widget-sample/src/index.ts` | `widgetSlugs` |

### `builtin_seed`

| File | Functions and lines |
|---|---|
| `berberine/widgets/src/index.ts` | `seed` (the seed rule of a built-in row), `add` (it sets `registration.builtIn`), `setProgram` (an edit keeps the seed hash) |
| `berberine/widget-sample/src/index.ts` | the seed program `PROGRAM` |
| `packages/boot/plugin-manager/src/index.ts` | `installBundle` 873-1012, `waitForInstall` 1020-1029, `removeBundle` 1047-1079 |

### `window_state`

| File | Functions and lines |
|---|---|
| `berberine/widgets/src/index.ts` | `WINDOW_CHOICES` 232, `windowData` 1334-1348, `shownOf` 1370, `pushEvent` 1379-1387, `eventsHello` 1392-1399, the `window` frame of `domain/changed` 1400-1408, `addWindowRoute` 1915-1931, `start` 2108 (the frame `added` 2130, `entry.end` 2132-2148), `changeWindow` 2237-2246, `setWindowShown` 2248-2251, `forgetWindow` 2252-2254, `writeWindowDefaults` 2261-2275, `setWindow` 2292-2340 |
| `apps/desktop/src/berberine-windows.ts` | `hostReady` 248, `hostGone` 256, `halt` 270, `read` 296-320, `sync` 322-327, `obey` 336-354, `open` 362-423, `show` 426-429, `present` 438-454, `close` 553-557, `apply` 565-586, `choose` 598-601, `flush` 609-630, `send` 636-656, `rematch` 661-666, `toggle` 727-742, `closeChosen` 748-753, `minimiseChosen` 762-769, `dragged` 778-788, `chipDragged` 791-796 |
| `apps/desktop/src/berberine-window-place.ts` | `withPending` 137-148, `settleChoice` 172-184 |
| `apps/desktop/src/berberine-window-bar.ts` | `startDrag` 603-609, `endDrag` 623-629, `chipPress` 722-747, the `closed` handler 396-401 |
| `apps/desktop/src/berberine-menu-bar.ts` | the `show` handler 149-152, the `after-hide` handler 154-158, `giveFocusBack` 243-254 |
| `berberine/widget-main/src/index.ts` | `setEnabled` 608-633, `remove` 635-647, `setShown` 653-662, `changeWindow` 670-678, the actions `show`, `hide`, `setLayer`, `setLock`, `resetPosition`, `turnOff`, `turnOn`, and `remove` 901-908 |
| `berberine/shell/src/main-widget/grid.ts` | `showAllSlugs` 83-85, `hideAllSlugs` 88-90 |
| `berberine/mcp/src/creation.ts` | `remove` 1046-1088 (the `forgetWindow` of the Remove of `main` 1074-1077) |
| `berberine/mcp/src/index.ts` | `window_set` 1236-1245, `windowSlug` 1279-1285 |

## Rules and findings `widget_state_models.rules`

"Breaks" means that TLC finds a path to a state where the rule is false. The breaks below are the findings of the spec `widget_fv`. A replay on the real code showed each break. When a fix of `widget_fv` lands, its rule must hold.

### `crash_lifecycle` rules

| Rule | Plain sentence | Today | Spec section |
|---|---|---|---|
| `BlamedCrashNeverCounts` | A crash that blames a widget never counts toward safe mode or the give-up. | holds | |
| `SafeModeAfterTwo` | Two unblamed crashes in the window start safe mode, and the next Host starts in safe mode. | holds | |
| `GiveUpAtFour` | Four unblamed crashes in the window make the supervisor give up. | holds | |
| `NoRestartAfterGiveUp` | After the give-up, the supervisor never starts the Host again. | holds | |
| `QuarantinedNeverRuns` | A quarantined agent widget does not run until the hash of its files changes. | holds | |
| `RecordOnlyBlamesItsHost` | A stale record never blames a later crash. | holds | |
| `ProvisionalGoneAfterBeat` | The provisional record is gone when the heartbeat comes back. | holds | |
| `HashChangeLifts` | After the hash of its files changes, a quarantined widget can run again. | holds (fixed by `widget.crash_records`) | `widget_fv.crash` |
| `ProvisionalOnlyOnAbort` | A provisional record blames a widget only after an abort. | holds (fixed by `widget.crash_records`) | `widget_fv.crash` |
| `InnocentNeverQuarantined` | A widget whose code did not run when its Host died is never quarantined. | holds (fixed by `widget.crash_records`) | `widget_fv.crash` |
| `ReplacementFailsLoudly` | A replacement Host that Electron main starts after a failed update install, and that dies before it is ready, gives the fatal dialog with no restart behind it. | holds (fixed by `supervisor.replacement_restart`) | |
| `NoHostWhileInstalling` | While the installer owns the quit, no Host runs and no restart waits. | holds (fixed by `supervisor.replacement_restart`) | |
| `SampleNeverQuarantined` | The built-in `sample` is never quarantined. | breaks | `widget_fv.open`, built-in widgets |
| `SampleLiveInSafeMode` | The built-in `sample` is live in safe mode. | breaks | `widget_fv.open`, built-in widgets |

### `action_contract` rules

| Rule | Plain sentence | Today | Spec section |
|---|---|---|---|
| `ReplaySameResult` | Each replay of a request gives the recorded result. | holds | |
| `ReplayFlag` | A replay gives `replayed: true`, and a fresh run does not. | holds | |
| `ConflictOnOtherArgs` | Other arguments under one request ID give `idempotency-conflict`. | holds | |
| `FIFO` | Mutations and updates of one slug start in the order that they arrive. | holds | |
| `QueryNoQueue` | A query does not wait in the queue. | holds | |
| `BusyNeverRuns` | A call that gives `busy` does not run. | holds | |
| `NoAdmitAfterStop` | The runtime admits no call after the stop starts. | holds | |
| `DrainBeforeClose` | Each admitted call ends before the storage domain closes. | holds | |
| `RevCountsWrites` | The state revision counts the commits. Each call that stored state adds one, and each write outside a call adds one. | holds | `commit_at_end.models` |
| `NoLateWrite` | A call that gives `timeout` stores nothing, and no commit of a call lands after the call gave its answer. | holds | `widget_fv.action`, `commit_at_end.models` |
| `OneAtATime` | Two writes of one slug never overlap. | holds | `widget_fv.action` |
| `AtMostOnce` | A retried call with one request ID commits at most one time, also after a host restart. | holds | `widget_fv.action`, `commit_at_end.models` |
| `OneCommitPerCall` | A mutation call adds at most one entry to the log of state writes. | holds (added by `commit.runtime`) | `commit_at_end.models` |
| `ThrowStoresNothing` | A call whose handler throws adds no entry to the log of state writes. | holds (added by `commit.runtime`) | `commit_at_end.models` |

### `widget_install` rules

| Rule | Plain sentence | Today | Spec section |
|---|---|---|---|
| `GatesGuardHost` | Code that fails a gate never reaches the host. | holds | |
| `StateKept` | The state of a slug stays after install, replace, reload, and remove. | holds | |
| `BuiltInUntouched` | An agent tool never replaces or removes a built-in widget. | holds | |
| `OneBundlePerSlug` | At most one live bundle registers a slug. | holds | |
| `NewSeedSetsProgram` | After an install with a new seed program, the stored program is the new seed. | holds | `widget_fv.install` |
| `SameSeedKeepsProgram` | After an install with the same seed, an edited stored program stays. | holds | `widget_fv.install` |
| `SlugTakenOnlyForBuiltIn` | `widget_install` gives `slug-taken` only for the slug of a built-in widget, or when a live widget that is not an agent bundle has the slug. | holds | `widget_fv.install` |
| `QuarantineHolds` | A quarantined widget comes back only when the hash of its files changes. | holds | `widget_fv.install` |
| `RollbackKeepsRecord` | A rolled-back install puts back the stored program and its seed hash. | holds | `widget_fv.install` |
| `BuiltInSlugReserved` | No agent bundle of the slug of a built-in widget is installed, also while the built-in is off. | holds | `widget_fv.install` (`widget.builtin_slugs`) |
| `FailedReplaceKeepsOld` | A failed reinstall keeps the old version live. | holds | `widget_fv.replace` |
| `NeverRemoveLastGood` | An install removes a bundle only when the version that replaces it registered with success in this Host start. It never ends the live version and leaves none live. | holds | `widget_fv.replace` |
| `CommittedNotStandby` | At a Host start, the committed version owns the slug. A row of another version waits as its standby, also when it loads first. | holds | `widget_fv.replace` |

### `builtin_seed` rules

| Rule | Plain sentence | Today | Spec section |
|---|---|---|---|
| `BuiltInSeedHash` | While a built-in widget runs, its program record has the seed hash of the seed program of its code. | holds (added by `main.seed_refresh`) | `main_widget.seed` |
| `BuiltInSeedText` | While a built-in widget runs, its stored text is the seed program of its code, or an edit under the seed hash of that program. | holds (added by `main.seed_refresh`) | `main_widget.seed` |
| `BuiltInSameSeedKeepsProgram` | A start of a built-in widget whose record has the seed hash of its code changes nothing in that record. The text, an edit, the seed hash, and the rev stay. | holds (added by `main.seed_refresh`) | `main_widget.seed` |

### `window_state` rules

The column `code` gives the result of the variant `code`. The column `spec` gives the result of the variant `spec`, with choice protection off and on. A dash means that the variant has no step that the rule is about, so the runs of the variant do not check it.

| Rule | Plain sentence | `code` | `spec` | Spec section |
|---|---|---|---|---|
| `HiddenNeverOnScreen` | A window that Electron main shows as hidden is not on the screen, as a window or as a chip. | holds | holds | `main_widget.window_state`, `window_manager.pill` |
| `OneFormOnly` | A minimised window shows only its minimised form. The window and the chip never show at one time. | holds | holds | `window_manager.pill`, `dock.decisions` |
| `MirrorConverges` | When no frame, write, or send of a slug is on its way, the window of a live slug shows its record, also after a host restart. A slug with no live entry has no window. | breaks | breaks | `window_manager.data`, `main_widget.window_state` |
| `WaitingChoiceWins` | An operator choice that waits for the host wins over each frame, so the window keeps it. | holds | holds | `window_manager.route`, `window_manager.shortcuts.minimise` |
| `DropKept` | A drag that the operator ends always becomes a choice of its drop, also when an agent write or a lock lands during the drag. | holds | holds | `window_manager.move` |
| `LockStopsMoves` | A drag never starts on a window that shows locked, and an agent position never lands on a locked record. | holds | holds | `window_manager.pill`, `window_manager.tools`, `window_manager.agent_choices` |
| `LockOnlyStopsMoves` | The lock refuses only a change with a position. Minimise, restore, the layer, and the size stay open on a locked window. | holds | holds | `window_manager.pill.buttons`, `window_manager.agent_minimise`, `window_manager.provisional` |
| `ProtectedChoiceKept` | While choice protection is on, an agent change never writes a field that `chosen` names. The code always protects. | holds | holds | `window_manager.tools`, `window_manager.agent_choices` |
| `AgentClearsChoice` | While choice protection is off, an agent change removes the name of each field that it writes from `chosen`. | - | holds | `window_manager.agent_choices` |
| `RefusalChangesNothing` | A refused change writes no field. | holds | holds | `window_manager.tools` |
| `RemoveForgets` | After the Remove of `main`, no operator choice from before the Remove reaches the record. The next install of the slug is a new widget. | breaks | breaks | `window_manager.defaults`, `main_widget.window_state` |
| `AgentRestoreNoFocus` | An open from a frame never takes the focus: an agent restore, the Show of `main`, a Turn on, or a host start. | holds | holds | `window_manager.agent_minimise`, `window_manager.auto_minimise` |
| `ResetClearsBoth` | Reset position clears the place of the window, the place of the chip, and their names in `chosen`. | holds | holds | `window_manager.pill`, `window_manager.route` |
| `ShowEndsOnScreen` | A Show of `main` leaves the record shown and not minimised. | - | holds | `dock.eye.rules` |
| `ShowAllKeepsMinimised` | Show all never makes a minimised record not minimised. | holds | breaks | `dock.eye.rules` |
| `AutoMinimiseOnScreenOnly` | Auto-minimise acts only on a window that shows shown and not minimised. | - | holds | `window_manager.auto_minimise` |
| `MinimiseAllSkipsHidden` | Minimise all never minimises a window that shows hidden. | - | holds | `window_manager.shortcuts.minimise` |
| `HiddenGetsNoMinimise` | A minimise of Minimise all or of auto-minimise never lands on a hidden record. | - | breaks | `window_manager.shortcuts.minimise`, `window_manager.auto_minimise` |
| `AutoOpenTakesFocus` | A click on the minimised form of a window with auto-minimise opens the window with the focus. | - | holds | `window_manager.auto_minimise` |
| `FrontKeepsFocus` | Bring all to front never gives a widget window the focus. | - | holds | `window_manager.shortcuts.front` |

The code does not build the Show of `dock.eye`, so `ShowEndsOnScreen` would break in the variant `code` by design. The runs of the variant `code` do not check it.

These rules break. A path of the model is not a replay on the real code (`widget_state_models.replay`). Each break below comes from a read of the code at the sync commit, and no replay ran:

- `MirrorConverges` (both variants): a stored answer of the route does not make the window match a later frame. In the shortest path, you close a window, the host stores the Close, and you click Show in the panel. The frame of the Show reaches Electron main before the answer of the Close. The waiting Close wins over that frame. Then the answer drops the waiting Close, and the window stays hidden while the record is shown.

  The function `flush` of `berberine-windows.ts` calls `rematch` only after a `refused` answer. Thus nothing makes the window match the last frame. The runs `code-fix` and `spec-fix` add a `rematch` after a stored answer, and the rule then holds.

  In the code, only two operator surfaces can race this way: the window and the panel. In the variant `spec` with choice protection off, an agent write can also race. For example, auto-minimise minimises a window, and an agent restores it. The window stays minimised while `window_get` gives `minimised` false.

- `RemoveForgets` (both variants): Electron main keeps the waiting choices of a slug after its frame `removed`. The Remove of `main` deletes the record, but the next install of the slug gets the old choice. For example, a send of a Close is on the wire when the Remove lands. The route gives `no-window`, so the Close waits. After the next `widget_install`, the frame `added` brings the window back, and Electron main sends the Close to the new widget. Thus the new widget starts hidden.

- `HiddenGetsNoMinimise` (variant `spec`): Minimise all and auto-minimise read the data of Electron main, not the record. A Hide in the panel can land while its frame is on its way. A press of Minimise all in that time stores `minimised` true on a hidden record. The screen stays right, and the Show of `dock.eye` clears `minimised`. The spec does not say what happens in this race.

- `ShowAllKeepsMinimised` (variant `spec`): Show all calls `show` for each hidden window, and the Show of `dock.eye` sets `minimised` to false. Thus Show all opens a window that is hidden and minimised. The sentence "Show all does not open a minimised window" of `dock.eye.rules` holds only for a minimised window that is shown.

Each model also has `TypeOK` and `NoDeadlock`. These rules check the model itself, and they hold.

In `widget_install`, "new seed" and "same seed" compare with the seed of the code that last went live for the slug (the ghost `lastInst`). A load that throws, that safe mode refuses, or that the quarantine holds applies no seed. Thus it does not count. The restore of a rollback also puts back `lastInst`. This follows `widget_fv.install`: a rolled-back install leaves the stored program and its seed hash as they were before the install.

`RollbackKeepsRecord` compares with the ghost `beforeP` and `beforeS`, which the job keeps when it reads the record. It applies at each failed end of an install after that read. It does not apply after a user edit in the job, or when the failed bundle could not be removed and still runs. A failed replace does not write the record, because the standby of the new version writes no seed.

`FailedReplaceKeepsOld` compares with the ghosts `oldCode`, `oldOn`, and `oldLive`, which the job keeps when it picks the old name and the new name (`Decide`). After a failed reinstall, the old bundle is installed with the same files. When it was selected, it is still selected. When it was live, it is still the live entry of the slug.

The installer commits the new name (the file `$DSH_HOME/berberine/committed.json`) when the new version registered, before it removes the old name. A failed install puts back the committed name from before. A host crash during a replace can leave both names installed. At the next start, both rows load in either order. The row of the committed name owns the slug, and the other row waits as its standby. When the committed row fails at the start (its body throws, or it is held), the fallback starts: the other row takes the slug, and `rowsOf` names the committed name as `fallback`. The file keeps the committed name. The next install keeps the name of the live entry, which registered with success in this Host start, and it removes the other name first. Then it commits the kept name. With no live entry, for example in safe mode, it stops with `install-failed` and removes nothing. A write of the file merges with the file, and a file that can not be read is rebuilt from the Loader config, so no slug loses its name.

The model has no bundle with the older row id `berberine-widget-<slug>`. The replay `legacy` covers it: the new version goes under the second name, and the older bundle goes last.

The `widget_install` model can time out the live wait of an install, also when the widget is live. A replay showed this path: a widget that registers after 5 s.

### Rule names `widget_state_models.names`

The plan `docs/plans/widget-fv.md` and the comments in the models use other names for some rules. This table gives the TLA+ rule for each of these names. Use the TLA+ name in configs and in `check.mjs`.

| Name in the plan or in a model comment | TLA+ rule |
|---|---|
| `crash_lifecycle` rule "a stale record never blames a later crash" | `RecordOnlyBlamesItsHost` |
| `program.new_seed` | `NewSeedSetsProgram` |
| `program.same_seed` | `SameSeedKeepsProgram` |
| `quarantine.holds` | `QuarantineHolds` |
| `slug.taken_only_builtin` | `SlugTakenOnlyForBuiltIn` |
| `rollback.keeps_record` | `RollbackKeepsRecord` |
| `builtin.reserved` | `BuiltInSlugReserved` |
| `replace.keeps_old` | `FailedReplaceKeepsOld` |
| `replace.never_remove_last_good` | `NeverRemoveLastGood` |
| `replace.committed_owns` | `CommittedNotStandby` |
| `builtin.seed_hash` | `BuiltInSeedHash` |
| `builtin.seed_text` | `BuiltInSeedText` |
| `builtin.same_seed` | `BuiltInSameSeedKeepsProgram` |
| `gates.never_host` | `GatesGuardHost` |
| `state.kept` | `StateKept` |
| `builtin.untouched` | `BuiltInUntouched` |
| `slug.one_bundle` | `OneBundlePerSlug` |
| `rules.at_most_once` | `AtMostOnce` |
| `rules.no_late_write` | `NoLateWrite` |
| `rules.one_at_a_time` | `OneAtATime`, `FIFO`, and `QueryNoQueue` |
| `rules.replay_recorded` | `ReplaySameResult` and `ReplayFlag` |
| `rules.replay_conflict` | `ConflictOnOtherArgs` |
| `rules.busy_never_runs` | `BusyNeverRuns` |
| `rules.dispose_drain` | `NoAdmitAfterStop` and `DrainBeforeClose` |
| `rules.rev_counts_writes` | `RevCountsWrites` |
| `window_state` rule "a hidden window never shows on screen or as a chip" | `HiddenNeverOnScreen` |
| `window_state` rule "a minimised shown window shows only its minimised form" | `OneFormOnly` |
| `window_state` rule "the mirror of Electron main converges to the record after the frames settle" | `MirrorConverges` |
| `window_state` rule "an operator drop is never lost to an agent write" | `DropKept` and `WaitingChoiceWins` |
| `window_state` rule "a lock stops each move, but not minimise, restore, or resize" | `LockStopsMoves` and `LockOnlyStopsMoves` |
| `window_state` rule "with protection on, an agent never changes a field in `chosen`" | `ProtectedChoiceKept` |
| `window_state` rule "with protection off, an agent change removes its field from `chosen`" | `AgentClearsChoice` |
| `window_state` rule "an agent restore never takes the focus" | `AgentRestoreNoFocus` |
| `window_state` rule "auto-minimise never minimises a hidden or minimised window" | `AutoMinimiseOnScreenOnly` and `HiddenGetsNoMinimise` |
| `window_state` rule "Show always ends on screen" | `ShowEndsOnScreen` |
| `window_state` rule "Minimise all never touches a hidden window" | `MinimiseAllSkipsHidden` and `HiddenGetsNoMinimise` |

The plan uses the TLA+ names `NoLateWrite`, `OneAtATime`, and `AtMostOnce` directly.

## Files `widget_state_models.files`

Each model folder has these files:

- The spec: `crash_lifecycle/crash_lifecycle.tla`, `action_contract/ActionContract.tla`, `widget_install/WidgetInstall.tla`, `builtin_seed/BuiltInSeed.tla`, or `window_state/WindowState.tla`. Each step cites the code lines that it describes. A step of the variant `spec` of `window_state` cites its spec section.

- The configs (`.cfg`). Each config sets the bounds and the rules of one run.

- The view, `view.mjs`. It gives the words of the chart and the bug paths for `/statechart`.

- The replays. A replay runs a bug path on the real code. `window_state` has no replay yet.

The file `check.mjs` lists the runs of each model. It also compares the reports of `/statechart` with the baseline.

## Run the models `widget_state_models.rerun`

TLC checks the rules that break and the rules that hold in different runs. After the first break, `/statechart` stops each run at 100,000 states. Thus each model has more than one run.

The first `/statechart` run needs the network. It installs TLC and Java itself. Read the "Run" section of `/statechart` for its command line. This skill does not copy that command line, because it changes between releases and machines.

To run one model, do these steps:

1. Set `STATECHART_RUN` to the `/statechart` command line of one run. Write the placeholders `{spec}`, `{config}`, `{view}`, and `{out}` where the command line takes the spec, the config, the view, and the out folder.

2. Make a new out folder name outside the repository, for example `$TMPDIR/widget-state-models/<date>/crash_lifecycle`. Do not reuse an out folder.

3. Run each run of the model and compare the reports with the baseline:

   ```bash
   node .agents/skills/widget-state-models/check.mjs run crash_lifecycle <out folder>
   ```

Use `action_contract`, `widget_install`, `builtin_seed`, or `window_state` in place of `crash_lifecycle` for the other models. Exit code 0 means that each run gives the baseline. Exit code 1 means that a rule result changed. The output names the run and the rule. Exit code 2 means that a report is missing, the out folder exists, or the usage is wrong.

To see the runs of a model, run `node .agents/skills/widget-state-models/check.mjs crash_lifecycle`. Each config path is relative to the model folder, for example `crash_lifecycle/cfg/mut/keep_prov.cfg`. To run one config by hand, give `/statechart` the spec, the config, and the `view.mjs` of the model folder. Put the result in `<out folder>/<run name>`. Then run `check.mjs` with the model and the out folder, without `run`, to compare.

On an idle Mac, the main runs take about 2 minutes for `crash_lifecycle` and 5 minutes for `action_contract`. The run `idem-hold` takes the most time (281 seconds on 2026-11-04). With `--mutants`, `action_contract` took 475 seconds on 2026-11-04. After `commit.runtime`, it took 1360 seconds on 2026-12-08 on a loaded machine, and the run `idem-hold` took 1163 seconds. Each run of `builtin_seed` takes about 2 seconds. When other jobs load the machine, the runs can take three times as long.

`widget_install` has a default set and a full set of runs:

- The default set has one crash and one agent slug, and the run `all` has no `DeselectFails`. It checks each `widget_install` rule. With `--mutants`, it took 477 seconds on 2026-11-18 on a loaded machine, and the run `all` took 142 seconds (666,152 distinct states).

- The full set adds the runs `holds`, `quarantine`, and `same-seed` with two crashes and `DeselectFails`, and `two-slugs` with two agent slugs and two calls. It takes more than 30 minutes. On 2026-11-18 on a loaded machine, it took 3468 seconds. `holds`, `quarantine`, and `same-seed` each took about 1030 seconds (2,620,432 distinct states), and `two-slugs` took 224 seconds (479,652 distinct states).

`window_state` also has a default set and a full set:

- The default set has one slug. On 2026-12-11 on a loaded machine (load average 30 to 150), it took 1704 seconds with `--mutants`. The run `spec-protect` took the most time: 586 seconds (5,104,358 distinct states). The run `spec-open` took 422 seconds (5,329,916 distinct states), and the run `code` took 199 seconds (1,635,751 distinct states). Each mutant run took 3 to 84 seconds.

- The full set adds the run `two-slugs`, with two slugs, 3 steps, and no host kill. It took 309 seconds (2,546,463 distinct states).

To use the full set, add `--full` to a `check.mjs` command. Run the full set when you change the model.

### Mutant runs `widget_state_models.mutants`

A mutant run uses a broken variant of the model, and its rule must break. Thus the mutant runs show that the rules can fail. Each model has a constant `Mutant`. The value `none` is the code. Each other value is one code mistake, and its config in `cfg/mut/` names the one rule that must break.

To use the mutant runs too, add `--mutants` to a `check.mjs` command. The mutant runs take about 2 minutes for each model.

| Model | Mutant | Rule that must break |
|---|---|---|
| `crash_lifecycle` | `no_blame_skip`, `safe_off_by_one`, `give_up_late`, `no_dispose`, `no_quarantine`, `no_pid_check`, `keep_prov`, `no_row_root`, `prov_outlives_call`, `keep_prov_unarmed`, `slot_spans_awaits`, `no_disarm`, `disarm_keeps_timer` | `BlamedCrashNeverCounts`, `SafeModeAfterTwo`, `GiveUpAtFour`, `NoRestartAfterGiveUp`, `QuarantinedNeverRuns`, `RecordOnlyBlamesItsHost`, `ProvisionalGoneAfterBeat`, `HashChangeLifts`, `InnocentNeverQuarantined`, `ProvisionalOnlyOnAbort`, `InnocentNeverQuarantined`, `ReplacementFailsLoudly`, `NoHostWhileInstalling` |
| `action_contract` | `any_turn`, `dup_no_flag`, `no_cancel`, `no_drain`, `no_hash_check`, `no_stop_check`, `query_queued`, `rev_on_refuse`, `replay_live_rev`, `slot_at_timeout`, `no_slot_abort_check`, `no_mark`, `commit_each_write`, `commit_on_throw` | `FIFO`, `ReplayFlag`, `BusyNeverRuns`, `DrainBeforeClose`, `ConflictOnOtherArgs`, `NoAdmitAfterStop`, `QueryNoQueue`, `RevCountsWrites`, `ReplaySameResult`, `OneAtATime`, `NoLateWrite`, `AtMostOnce`, `OneCommitPerCall`, `ThrowStoresNothing` |
| `widget_install` | `skipGate`, `stateReset`, `builtinRow`, `seedFile`, `noRestore`, `oneName`, `offAllowed`, `removeFirst`, `noLiveCheck`, `noDefer` | `GatesGuardHost`, `StateKept`, `BuiltInUntouched` and `OneBundlePerSlug`, `SameSeedKeepsProgram`, `RollbackKeepsRecord`, `QuarantineHolds`, `BuiltInSlugReserved`, `FailedReplaceKeepsOld`, `NeverRemoveLastGood`, `CommittedNotStandby` |
| `builtin_seed` | `builtinSkip`, `textOnly`, `builtinAlways` | `BuiltInSeedText`, `BuiltInSeedHash`, `BuiltInSameSeedKeepsProgram` |
| `window_state` | `present_ignores_shown`, `minimise_keeps_window`, `panel_focus_hidden`, `frames_win`, `lock_ends_drag`, `drag_ignores_lock`, `lock_check_at_call`, `lock_blocks_all`, `choice_check_at_call`, `per_field`, `restore_takes_focus`, `reset_keeps_chip`, `agent_keeps_chosen`, `show_keeps_min`, `auto_no_guard`, `min_all_hidden`, `chip_no_focus`, `front_shows` | `HiddenNeverOnScreen`, `OneFormOnly`, `HiddenNeverOnScreen`, `WaitingChoiceWins`, `DropKept`, `LockStopsMoves`, `LockStopsMoves`, `LockOnlyStopsMoves`, `ProtectedChoiceKept`, `RefusalChangesNothing`, `AgentRestoreNoFocus`, `ResetClearsBoth`, `AgentClearsChoice`, `ShowEndsOnScreen`, `AutoMinimiseOnScreenOnly`, `MinimiseAllSkipsHidden`, `AutoOpenTakesFocus`, `FrontKeepsFocus` |

In `crash_lifecycle`, the mutant `slot_spans_awaits` is the code of `host.hmr_guards` before its fix round: the running slot kept an agent row across an await, so host code that stalled was blamed on the row. The step `HostWork` is host code that runs while an agent row waits. The mutants `no_row_root`, `prov_outlives_call`, and `keep_prov_unarmed` are the code before `widget.crash_records`. The mutant `no_disarm` is the code before the fix of `supervisor.replacement_restart`: the supervisor stays armed from the first Host. Its path: the update stops the ready Host, the install fails, and the replacement Host dies before it is ready. The fatal dialog shows, and the supervisor also waits to restart the Host. The mutant `disarm_keeps_timer` clears `armed` but keeps a waiting restart. Its path: the Host dies during the update preparation, and the restart still waits while the installer owns the quit. The mutant `keep_prov` keeps the provisional record at the beat and at the return of the call. After that unit, a call always returns before the next beat, so a mutant that changes only the beat does not break a rule.

In `widget_install`, the mutant `removeFirst` removes the old bundle before the new one is written, as the code did before `widget_fv.replace`. The mutant `noLiveCheck` keeps the committed name when it is installed, without the check that it is live in this Host start (the code of review round 1). The mutant `noDefer` lets the row that loads first take the slug. The mutant `oneName` makes the quarantine know only the first package name of a slug. The mutant `liftAtLoad` of `widget.install_records` is gone: after `widget_fv.replace`, a replace never brings the blamed files back, so the rule holds with it.

In `builtin_seed`, the mutant `builtinSkip` is the code before `main.seed_refresh`: a built-in row writes its seed only when the slug has no program record. Its path is the bug of that unit: a host starts with an app update that has a new seed program, and the old program stays. The mutant `textOnly` writes the new text of a stale record, but keeps its seed hash. The mutant `builtinAlways` writes the seed at each start of a built-in row, with no compare of the seed hashes. Its path needs no edit: a second start with the same seed writes the same text again with the next rev.

In `action_contract`, each mutant also has a control run `-none` with the same bounds. The control run must hold. The mutant `slot_at_timeout` frees the slot at the timeout and gives `timeout` at once, as the code did before #75. The mutant `no_slot_abort_check` removes the abort check at the storage slot. The mutant `no_mark` writes no write mark in the state record. The mutant `rev_on_refuse` adds one to the rev when a write is refused at its slot. The mutant `stale_rev` has no run now: the slot keeps one write at a time, so a write can not read a stale rev in this model, and its rule holds with it. The mutant `commit_each_write` is the code before `commit.runtime`: each `w.update` of a call stores at once. Its path: one call stores two writes. The mutant `commit_on_throw` commits the draft when the handler throws. Its path: a call stages a write, throws, and its draft lands. The runs `any_turn` and `idem-hold` use `MaxStage = 1`. With two staged writes, the run `any_turn` stopped at the bound of 100,000 states before it checked `NoDeadlock`.

In `window_state`, the mutants of the variant `code` are these mistakes:

- `present_ignores_shown`: `present` shows a window that is not minimised, with no check of the shown state.

- `minimise_keeps_window`: Minimise shows the chip and does not hide the window.

- `panel_focus_hidden`: `giveFocusBack` gives the focus with no check of `isVisible()`. The model takes a guess of `window_manager.open`: a `focus()` of a hidden window shows it. Its path: you click in a window, open the panel, close the window, and close the panel.

- `frames_win`: a frame wins over the waiting choices.

- `lock_ends_drag`: a frame that locks the window ends a drag on the grip, and the drop is lost.

- `drag_ignores_lock`: the bar starts a drag on a locked window.

- `lock_check_at_call` and `choice_check_at_call`: `setWindow` reads the lock or `chosen` at the call, not at its turn on the write chain. Their paths: the panel sends a lock or a layer, and an agent call reads the record before that change lands.

- `lock_blocks_all`: the lock refuses each agent change, not only a position.

- `per_field`: the change drops a refused field, and the other fields of the change land.

- `restore_takes_focus`: an open uses `show()` in place of `showInactive()`. Its path: the hello frame of the first host opens the window with the focus.

- `reset_keeps_chip`: Reset position keeps the place of the chip.

The mutants of the variant `spec` are mistakes in the build of a unit:

- `agent_keeps_chosen`: an agent change keeps `chosen` while choice protection is off (`wm.protect_choices`).

- `show_keeps_min`: Show keeps `minimised` (`dock.eye`). This is the Show of the code.

- `auto_no_guard`: the blur rule of auto-minimise does not check the shown state and the minimised state (`wm.auto_minimise`). Its path: you close the window that has the focus.

- `min_all_hidden`: Minimise all takes each window that is not minimised, also a hidden one (`wm.shortcuts`).

- `chip_no_focus`: a click on the chip of a window with auto-minimise opens it with no focus (`wm.auto_minimise`). This is the mutant of the plan row of that unit.

- `front_shows`: Bring all to front calls `show()`, so a widget window takes the focus (`wm.shortcuts`). This is the mutant of the plan row of that unit.

`MirrorConverges`, `RemoveForgets`, `HiddenGetsNoMinimise`, and `ShowAllKeepsMinimised` have no mutant, because they break in a variant. The runs `code-fix` and `spec-fix` show that `MirrorConverges` can hold.

## Read a result `widget_state_models.read`

Read each report with `/statechart`. The report gives each bug path as numbered steps in plain words.

A rule can break for two reasons:

- The code has a bug. The real code does the same steps and gets the same bad state.

- The model is wrong. The model does a step that the code cannot do, or it leaves out a step that the code does.

To find the reason, replay the path on the real code (`widget_state_models.replay`). Do one replay step for each model step. If the bug does not occur, think that the model is wrong until you show that it is not. Do not weaken a rule to make it hold. Do not change product code to make a rule hold unless your task tells you to.

## Replay a path on the real code `widget_state_models.replay`

The replays use the code of the checkout that holds this skill. Each replay makes its own work folder in the system temporary folder. The replays do not use port 47615.

Before a replay, install and build:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
```

| Model | Command | Paths that it replays |
|---|---|---|
| `crash_lifecycle` | `node_modules/.bin/vitest run --root .agents/skills/widget-state-models/crash_lifecycle/replay`. `node tools/widgets-crash-replay.mjs` runs it too, with the host cases of `widget.crash_records`. | `ProvisionalOnlyOnAbort` (two paths: before the first ready, and an IPC fatal event during the call), `HashChangeLifts` and its control, the failed slug of a row that throws before it registers (`safe_host.crash`, not in the model), `SampleNeverQuarantined` with `SampleLiveInSafeMode` |
| `action_contract` | `node tools/widgets-action-replay.mjs` (set `WIDGETS_ACTION_REPLAY` to a comma list of names to run only those) | `crash`: `AtMostOnce` after a restart, with `resultLost`: the kill comes after the commit and before the request record. `precommit`: a kill before the commit stores nothing, and the retry runs the handler (`commit_at_end.request`). `late`: `NoLateWrite`, the answer `timeout-after-write` of a commit on a slow disk, and `AtMostOnce` with no restart. `overlap`: `OneAtATime`. `natural`: `NoLateWrite` with no patched disk, in 400 calls near the timeout. `hang`: a handler that stages a write and hangs gives `timeout`, stores nothing, and frees the slot. Its later write is refused, and a retry runs again. `nested`: a nested `timeout-after-write` is `handler-error` for the outer call, and the outer call stores nothing (not in the model). |
| `widget_install` | `node .agents/skills/widget-state-models/widget_install/replay/replay-<name>.mjs` | `newseed`: `NewSeedSetsProgram`. `sameseed`: `SameSeedKeepsProgram`. `quarantine`: `QuarantineHolds`. `replace`: `FailedReplaceKeepsOld`, and the turns of the two package names. `putback`: `FailedReplaceKeepsOld` on the path of the finding at `38df710e`, where the old code can not start again, and a new version that throws after it registers. `legacy`: `FailedReplaceKeepsOld` over a bundle with the older row id (not in the model). `committed`: `CommittedNotStandby` after an interrupted replace, and an install in a safe-mode start that removes nothing. `fallback`: `NeverRemoveLastGood`. The host dies after the commit, the committed version throws at the next start, the other version takes the slug, and a failed install keeps it live. `builtin`: `BuiltInUntouched` and `OneBundlePerSlug`. `safe`: `SlugTakenOnlyForBuiltIn`, in a safe-mode host start. `rollback`: `RollbackKeepsRecord`. `quarantine` also has the live-wait timeout. `reserved`: `BuiltInSlugReserved`. `guard`: widget code can not use the service `widgetRecords` (not in a model). `node tools/widgets-install-replay.mjs` runs `newseed`, `sameseed`, `rollback`, `quarantine`, `safe`, `reserved`, `guard`, `replace`, `putback`, `legacy`, `committed`, and `fallback`. |
| `builtin_seed` | `node tools/widgets-seed-refresh.mjs` (it uses the harness of the `widget_install` replay folder) | `BuiltInSeedHash` and `BuiltInSeedText`: a host start with an older program of `sample`, with an older seed hash and with no seed hash. `BuiltInSameSeedKeepsProgram`: a host start with the same seed keeps an edit and its rev. |
| `window_state` | none yet | No path ran on the real code. A replay of `MirrorConverges` and `RemoveForgets` can use the stubs of Electron and the Host of `apps/desktop/tests`: give `DesktopWidgetWindows` a frame, a stored answer, and a frame `removed` and `added` in the order of the path. |

The `crash_lifecycle` replays assert the fix of `widget_fv.crash`. The replay of `SampleNeverQuarantined` with `SampleLiveInSafeMode` still asserts the bad behavior, because those rules belong to `widget_fv.open`. The watchdog replays use the real watchdog thread, and a main thread that never returns from the call. `InnocentNeverQuarantined` needs the real `inSlot`, so it runs on a host: the case `innocent` of `tools/widgets-crash-replay.mjs`. A widget call stalls 800 ms, returns, and host code aborts before the next heartbeat. The `action_contract` replay asserts the fix of `widget_fv.action`. It prints `PASS` or `FAIL` for each check, and exits with 0 only when each check passes. The `widget_install` replays `newseed`, `sameseed`, `rollback`, `quarantine`, `safe`, `reserved`, and `guard` assert the fix of `widget_fv.install`. The replays `replace`, `putback`, `legacy`, `committed`, and `fallback` assert the fix of `widget_fv.replace`. Each prints `PASS` or `FAIL` for each check, and exits with 0 only when each check passes. The replay `builtin` prints the facts of each step.

When a fix lands, change the replay of its rule so that it asserts the correct behavior.

## Change a model `widget_state_models.change`

When your change to covered code is intended, change the model in the same pull request. Do these steps:

1. Find each step in the spec that cites a changed line or function.

2. Change that step so that it does what the new code does. Keep one model step for each indivisible step of the code. An await is the end of a step.

3. Do not change a rule to make it hold. Change a rule only when the spec of the product changes, and cite the spec section.

4. Run the model (`widget_state_models.rerun`).

5. If a rule result changed, replay the path on the real code (`widget_state_models.replay`).

6. If the change is correct, change the baseline in `check.mjs` and the rule tables in this file.

For example, assume that you remove the pid match from `blamedRow` and `blamedByRecords` in `apps/desktop/src/berberine-supervisor.ts`. Then change the model step `HostFails` in `crash_lifecycle.tla`. The value `own` loses the test `crash.pid = pid`, and the value `prow` loses the test `prov.pid = pid`. The `holds` run of `crash_lifecycle` then shows that `RecordOnlyBlamesItsHost` breaks. The mutant `no_pid_check` is the same change to the model.

## Scope `widget_state_models.scope`

A pass covers the model and its bounds only. It does not cover the full system. Read the bounds in each config, for example `MaxHosts = 4` or `Jobs = {"A1", "A2", "U1"}`.

The models leave out these items:

- `crash_lifecycle`: real time. A tick is a quarter of the watchdog threshold. The update stop comes only while no widget code runs. The model also leaves out a Host that died before the update stop, when Electron main sees the exit only after the stop begins. On that path, `fail` of `host-process.ts` skips `onFailure` while the Host stops, so the supervisor does not discard the provisional record. The replacement Host can then quarantine a widget after a kill, and `ProvisionalOnlyOnAbort` breaks. This path is older than `supervisor.replacement_restart` and has no replay (open finding `supervisor.stop_unseen_exit`). The model has one agent widget and the built-in `sample`. `TIdle = 3` stands for the 10 s limit with slot 0: the model keeps only its order with `T`. The model has no host code that stalls with slot 0, and no dispose step: an uncaught error ends the host in one step.

- `action_contract`: one slug and one request key. The storage write is one step for each await of the domain chain. A handler stages up to two writes in its draft, and ends with success or with a throw. A call has at most one commit, the storage write of its draft. A `w.update` after the timeout or after the handler ended is refused and stores nothing, so the model leaves it out. The drain bound of the dispose is not in the model. The time limit covers the handler and the commit, as the code does. The model lets the run timer fire after the handler threw and before the call answers. The code answers `handler-error` then, so the model has more paths than the code. In the model, a commit that a closing domain refuses, with no timeout, leaves the call only the step `Timeout`, and the call gives `timeout`. The code gives `handler-error` on that path. The drain keeps the domain open while a call runs, so only the mutant `no_drain` reaches this path in the model.

- `widget_install`: one agent slug in most runs, and two slugs in the run `two-slugs`. Each agent slug has the two package names A and B. The run `two-slugs` has no `DeselectFails` and two calls: the one-slug runs check those paths. The plugin manager is one step for each await of `installBundle` and `removeBundle`. A crash blames the live row or the row of the standby. The default set has one crash. A single crash can interrupt a replace and start the Host in safe mode. At a start, the code of one row can throw before it registers, also when it went live before (`failsNow`).

- `builtin_seed`: the built-in `sample` only, with two seed programs and no install job. The model starts with the Host stopped and an older record of `sample` with no seed hash. An app update can change its seed program only at a Host start (`Boot`). The record has a rev, and each put adds 1 to it. The ghost `sameWrote` compares the stored record before and after a start, and it does not use the write decision of the step. A behavior has at most 7 steps (`MaxSteps`).

- `window_state`: one slug in the default set, and two slugs in the run `two-slugs`. A behavior has at most 4 steps of the operator, the panel, an agent, or the life of a widget (`MaxSteps`). It has at most one host kill. The frames, the sends, the answers, and the writes are free steps. The model has no screen geometry: a position is the default place, a drop of the operator, or a place of an agent.

  The runs that break a rule and the mutant runs use 1 to 4 steps. The run `spec-fix` uses 3 steps. The agent defaults of a definition are the defaults of the window data, so the model leaves out `writeWindowDefaults`. A reinstall is a Turn off and a Turn on.

  The panel reads the current record, and its actions do not need the panel to be open. Show all and Hide all put all their changes on the chain in one step. A send that the host refuses (`not-resizable`, `bad-request`) is not in the model, so `rematch` never runs in the variant `code`. The model also leaves out these items:

  - the size, `resizable`, and the display changes

  - the page load, the drag area of a page (`will-move` and `moved`), and a move of the page

  - the wide pill, the header of `wm.header`, and the dock of `dock.window`

  - the attention dot, the look, and `widget_screenshot`

  - the shortcut keys and their recording

  - failed entries, safe mode, and the window of `main`
