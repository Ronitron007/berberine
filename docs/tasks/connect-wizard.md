# Task `connect.wizard`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `connect.wizard.goal`

Implement the unit `connect.wizard` of `docs/plans/connect.md`. Cover the spec section `connect.wizard` of `docs/specs/connect.md`: the tab Connect of the main widget, the states of its rows, and the first start.

## Setup `connect.wizard.setup`

| Item | Value |
|---|---|
| Base | `origin/main` at `16a3b6fa54` |
| Branch | `rohan/connect-wizard` |
| Worktree | `.worktrees/rohan-connect-wizard` |
| Temporary files | `$TMPDIR/deepwidgets-connect-wizard/` |

Read these files before you edit code:

- `CLAUDE.md`, and the [product direction](../specs/product-direction.md)

- `docs/specs/connect.md`, with the part `connect.spikes.results`

- `docs/plans/connect.md` and `docs/tasks/connect-writers.md`

- `docs/specs/main-widget.md` and the part `kit.pane` of `docs/specs/kit.md`

- `deepwidgets/widget-main/src/index.ts` and `deepwidgets/widget-main/src/connect/`

- `deepwidgets/shell/src/main-widget/library.tsx` and `deepwidgets/shell/src/main-widget/settings.tsx`

- `apps/desktop/src/deepwidgets-menu-bar.ts`, and the code that calls `menuBar.open({ firstTab: true })` in `apps/desktop/src/main.ts`

- The part of `tools/smoke-desktop.mjs` that `DSH_SMOKE_MAIN` runs

## Scope `connect.wizard.scope`

- These items are out of scope:

  - a change to a writer, the adapter, or the fixed path

  - the consent, Windows, and the chat apps outside the first set

  - the name of a row. Use the `name` that each writer gives.

- Do not edit `CLAUDE.md`. Write proposed changes under `Findings` in the PR body.

- Before you change a file that the widget state models cover, read the skill `widget-state-models`. The table `head.skills` of `CLAUDE.md` tells when it applies.

## Facts `connect.wizard.facts`

- The host half exists. The query `connectApps` gives one row for each chat app, with `id`, `name`, `found`, `entry`, `preview`, `afterAdd`, and `lastRequestAt`. The mutations `connectApp({ app })` and `disconnectApp({ app })` run the writers.

- `entry` is false for an entry that is off, such as a Codex entry with `enabled = false`.

- `lastRequestAt` counts only since the host started. After a start of the host, a chat app that worked before shows Waiting for the first call until it sends a request again.

- `connectApp` and `disconnectApp` hold the queue of `main` until the writer ends, for up to 70 s. A slow CLI then blocks the other actions of `main`. The review of PR #192 left this item to this unit (finding `connect_blocks_main_queue`).

- The page of `main` is an OpenUI program. `PROGRAM` in `deepwidgets/widget-main/src/index.ts` names the tabs. The component set `deepwidgets-main@1` is in `deepwidgets/shell/src/main-widget/`.

- Electron main sends the DOM event `deepwidgets-panel-first-tab` to the panel. The page then shows its first tab.

- Claude Desktop starts the entry only after a full quit and start (`connect.spikes.results`).

## The tab `connect.wizard.tab`

- Add the tab Connect to `PROGRAM`, after the tab Settings. Keep the tab Widgets first, because a second launch opens the first tab.

- Add one component to the component set for the rows of the tab. Follow the style of `WidgetKit`.

- A row shows the name, the state, the exact entry or command of `preview`, and one button.

- The button of a row in the state Not connected is Connect. The button of a row in the state Waiting for the first call or Connected is Disconnect. A row in the state Not found has no button.

- In the state Waiting for the first call, the row also shows the text `afterAdd`.

- A click on Connect sends `connectApp` for the row. The click is the approval of the operator for the exact `preview` that the row shows.

- When a change fails, the row shows the error code and its text. For `cli-not-found`, the row shows the command, so that the operator can copy it.

## The states `connect.wizard.states`

Derive the state of a row on the page, in this order:

1. If `entry` is true and `lastRequestAt` has a value, the state is Connected.

2. If `entry` is true and `lastRequestAt` has no value, the state is Waiting for the first call.

3. If `found` is false, the state is Not found.

4. Else, the state is Not connected.

A row with an entry and no app bundle thus shows its entry, so that the operator can remove it.

## Changes that answer at once `connect.wizard.async`

- Make `connectApp` and `disconnectApp` start the change and answer at once, as `kitAdd` does.

- Keep one change at a time for each chat app. A second change for the same chat app while one runs gives the code `connect-busy`.

- Add to each row of `connectApps` the field `change`. It holds the change that runs, or the result of the last change, with its error code and text.

- While a change of a row runs, the page turns off the button of that row. The page runs `refresh` each second until no change runs.

- The other actions of `main` must not wait for a change of a chat app.

## The first start `connect.wizard.first_start`

- On the first start of the app, Electron main opens the panel one time, on the tab Connect.

- Electron main keeps the marker file `$DSH_HOME/deepwidgets/connect-seen`. When the file does not exist, the start is a first start. Electron main writes the file after the panel shows the tab Connect.

- Add the DOM event `deepwidgets-panel-connect-tab`. The page shows the tab Connect at this event, as it shows the first tab at `deepwidgets-panel-first-tab`.

- A smoke run that does not check the first start must write the marker before the app starts. The checks of `DSH_SMOKE_MAIN` expect a closed panel at the start.

## Checks `connect.wizard.checks`

- Add `DSH_SMOKE_CONNECT=1` to `tools/smoke-desktop.mjs`. The run proves these items:

  - The app starts with a temporary home folder. The folder holds `.cursor/` and an empty folder `Applications/Cursor.app`. If the app does not start with a temporary home folder, stop and report.

  - With no marker file, the panel opens by itself on the tab Connect. After that start, the marker file exists.

  - The Cursor row shows Not connected.

  - A click on Connect writes the entry to `.cursor/mcp.json` in the temporary home folder. The row then shows Waiting for the first call.

  - The check runs the fixed path with `--app cursor` and sends `tools/list`. The row then shows Connected.

  - A click on Disconnect removes the entry. The row then shows Not connected.

  - While a change of a row runs, the query `widgets` answers in at most 2 s. Use a stub `claude` CLI that sleeps for 10 s for this item.

  - The check saves `connect.png` in `$TMPDIR/deepwidgets-connect-tab/`.

- Extend `node tools/widgets-main.mjs`:

  - `connectApp` answers in at most 1 s while the change runs.

  - A second `connectApp` for the same chat app while the first runs gives `connect-busy`.

  - After the change ends, `connectApps` gives the result in `change`.

- Mutant (by hand): make the page show Connected right after the write. The step that waits for the first call must then fail. Restore the page.

- Run also these commands:

  - `corepack pnpm run build:artifacts` and `corepack pnpm run build:web`

  - `corepack pnpm exec vitest run apps/desktop/tests`

  - `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs` and `DSH_SMOKE_CONNECT=1 node tools/smoke-desktop.mjs`

  - `node tools/widgets-main.mjs`

  - `node tools/widgets-install-replay.mjs`, `node tools/widgets-action-replay.mjs`, and `node tools/widgets-crash-replay.mjs`

- Take the smoke lock of `head.commands` for each app run and each smoke run.

## Report `connect.wizard.report`

- Capture each exit code. Commit only when each exit code is 0.

- Push normally. Never force-push. Open a PR against `main`.

- Report in at most 300 words.

- Do not start background sub-agents.
