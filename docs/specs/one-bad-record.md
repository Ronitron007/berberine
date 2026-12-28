# One bad saved record stops only its own widget `one_bad_record`

**Built on 26 December 2026.** The operator agreed to the plan on 25 December 2026. The plan is in [the plan](../plans/one-bad-record.md).

Each claim has a label: "ran", "read", or "inferred". The section `one_bad_record.today` describes the code before the change, at `285b71f5`.

## Built `one_bad_record.built`

The units `record.aside` ([Ronitron007/berberine#582](https://github.com/Ronitron007/berberine/pull/582)) and `record.start_fresh` ([Ronitron007/berberine#585](https://github.com/Ronitron007/berberine/pull/585)) are on `main`. They came with version 0.3.16. The code is in `berberine/widgets/src/storage-aside.ts` and `berberine/widgets/src/aside.ts`.

Version 0.3.16 has two faults of "Start fresh". The pull request [Ronitron007/berberine#587](https://github.com/Ronitron007/berberine/pull/587) repaired them on `main` after that release. The next version has the repair.

- "Start fresh" on a held widget that is turned off answers `no-row`. But it already released the record, so the next Turn on starts the widget empty. The old data stays in `aside`.

- When the host stops during "Start fresh", the widget can stay turned off. Turn on starts it again.

## Goal `one_bad_record.goal`

A saved record that the app cannot read turns off its own widget only. All other widgets work. The app never deletes or overwrites the bad record. The user can get the widget back with one button.

## Before the change `one_bad_record.today`

The app opens the saved data of all widgets in one step. One record that does not match its schema makes that step fail. Then each call of each widget fails, at each start (ran, on a temporary SQLite file with two widgets).

| Bad record | Result today | Label |
|---|---|---|
| A row of `state`, `program`, `requests`, `windows`, or `notes` that does not match its schema | No widget works | ran |
| A row whose text is not JSON | No widget works | ran |
| A widget action that saves `undefined` or a function | The call answers ok. After the next start, no widget works. | ran |

The storage domain has a policy for bad records, `backup-and-skip`. It does not help here. The SQLite backend has no `backupRecord`, and the policy is for data that the app can make again (read, `packages/storage/storage-domain/src/index.ts`).

## Rules `one_bad_record.rules`

### Move the bad rows before the open `one_bad_record.aside`

- The row `storage-sqlite` of berberine reads each row of the five tables after the migration and before the backend opens. It uses the schemas of `widgetsDomain`.

- It moves each bad row to a new table `aside` of the same domain, in one transaction. An aside row holds the table, the key, the original text, the reason, and the time. When the text does not give each byte of the record, the row also holds the raw bytes, in the field `bytes`.

- It writes one error line to the host log for each moved row.

- At each start, it checks the aside rows again. A row that now matches goes back when no live row has its key. Thus an app update can bring the data back.

- A bad row in `aside` must not stop the open. The step wraps it in the same way.

- When the step itself fails, the host logs the error and opens the storage as today.

- The schemas and the migration of `widgets.json` do not change. No file of `packages/` changes.

### Hold the widget `one_bad_record.hold`

| Bad row | What the widget does |
|---|---|
| `state` | The widget is held. Its code does not start. It shows as failed, with a reason in plain words. Each call and each write gives `data-held`. |
| `program` | The widget starts with the program of its source. |
| `windows` | The window opens at its default place. |
| `notes` | The widget shows no notes. |
| `requests` | A retry of that call does not run again. It answers `replayed` and `resultLost`. The aside row goes away after the time limit of a request. |

- A widget is held only while it has no live `state` row.

- The widget `main` is never held. It saves nothing of its own, and the user needs the panel to repair the other widgets.

- An agent gets the next step "Do not change the files of the widget. Tell the user to open the widget in the berberine panel." Today it gets the advice to fix the files, which cannot repair saved data.

- An install over a held widget fails at once with `data-held` and the reason. The installed version stays.

- The user can remove a held widget and install it again. That install works, but the widget stays held. The answer has a warning that tells the user to press "Start fresh".

### Start fresh `one_bad_record.start_fresh`

- The panel shows the button "Start fresh" for a held widget. It asks for a confirm and says that the old data stays in the app's storage.

- The widget then starts with its initial state. The aside row stays, and it gets the time of the release. It does not go back by itself.

- Only the user can do this. No MCP tool calls it.

### Refuse at the write `one_bad_record.write`

- A new state of `undefined`, a function, or a symbol gives an error, and nothing is saved. This holds for an action, for a timer, and for the initial state.

- A call result with no JSON form is stored as null.

- The install test uses the same function as the runtime, so an install refuses such a widget.

- The install test warns when JSON changes the state, for example a `Set` that becomes empty.

## What others do `one_bad_record.others`

| Project | What it does | Label |
|---|---|---|
| Home Assistant, Firefox, Chromium | They keep a copy of a bad settings file and start fresh. | read |
| Effect `MessageStorage`, n8n, Chromium extension storage | One bad value does not stop the others. | read |
| tldraw, Excalidraw | They stop and show a button that resets the data, with a warning. | read |

This spec holds the widget because its state is data that a person made. It takes the button from tldraw.

## What this spec leaves out `one_bad_record.out`

- One bad note moves the notes of that widget aside together. The app does not repair a record in part.

- After a downgrade, a widget whose record has a new field is held until the next update.

- A version before 0.3.16 does not read `aside`. After a downgrade to such a version, a held widget starts empty. After the next update, its new state stays, and its old record stays in `aside`.

- When the key of a record is damaged, `aside` keeps only the part of the key that is readable text.

- The panel does not show or export the old data.

## Evidence `one_bad_record.evidence`

The author ran a trial of `one_bad_record.aside`, `one_bad_record.hold`, and `one_bad_record.write` on a temporary SQLite file. The trial is not in git.

- Seven kinds of bad row: the other widget worked each time, and the original text stayed.

- A widget stayed held over two starts. After a repair of the aside text, it came back with its data. "Start fresh" worked, also after a restart.

- The check of 41 widgets with 5 MB of state took 13 ms (the median of 9 runs). One run took 105 ms.

- The 177 tests of `@berberine/widgets` passed.

The trial did not run in the app, and it did not include the panel, the install answers, or the retry rule of `requests`.

The checks of the built code are in git. `berberine/widgets/tests/bad-record.spec.ts` uses real SQLite in a temporary folder. `tools/widgets-main-held.mjs` uses a host, and `tools/widgets-main.mjs` runs it. The author did not run `DSH_SMOKE_MAIN=1`.
