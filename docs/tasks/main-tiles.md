# Task `main.tiles`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `main.tiles.goal`

Implement the unit `main.tiles` of `docs/plans/main-widget.md`. Rebuild the panel design of draft [Ronitron007/deepWidgets#209](https://github.com/Ronitron007/deepWidgets/pull/209) on the current `main`. The operator asked for this design and never saw it in the app. When the operator opens the panel, the Widgets tab shows tiles, and the tab bar has Quit.

## Setup `main.tiles.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file. The brief gives the SHA. |
| Branch | `rohan/main-tiles` |
| Worktree | `.worktrees/rohan-main-tiles` |
| Temporary files | `$TMPDIR/deepwidgets-main-tiles/` |

Read these files before you edit code:

- `CLAUDE.md`, `docs/specs/main-widget.md` (all parts, mainly `main_widget.widgets`, `main_widget.panel`, `main_widget.settings`, and `main_widget.refresh`), and `docs/specs/window-manager.md`, the part `window_manager.panel`

- The draft code of #209: `git diff origin/main...origin/rohan/connect-adapter`. Use its parts as a source: `grid.ts`, `widget-board.tsx`, the tile parts in `widget-row.tsx` and `library.tsx`, `deepwidgets-quit.ts`, the `reload` and `quit` actions, and its specs `deepwidgets-main-grid.spec.ts` and `deepwidgets-quit.spec.ts`. Do not merge that branch. `main` changed after it: the queries `widgets` and `widget` of `main.refresh`, the Connect tab, the window pill and chip, the UI SDK parts, and the brand.

- `docs/specs/design.md`, `docs/brand/README.md`, and `deepwidgets/shell/src/glass.css`. The strip of a tile on screen is Hive, not teal. Use the UI SDK parts of `deepwidgets/shell/src/ui/` where a control exists.

## Rules `main.tiles.rules`

- The tiles read the query `widgets` only. The detail reads the query `widget`, with the prefetch of `main_widget.refresh.prefetch`. Keep the open gate of `main_widget.refresh.open`.

- The tab bar has Widgets, Connect, and Settings, and Quit at its end. Keep the Connect tab as it is.

- Quit goes from the page to the action `quit` of `main`, then the IPC message `deepwidgets-quit`, then the same quit function as the menu item. A host with no Electron main refuses `quit`.

## The check `main.tiles.check`

Run the check of the plan row. Run each mutant of the row once by hand, paste its failing output in the PR body, and revert it. Save screenshots of the grid at 1, 5, and 8 widgets, the detail, and a failed card in `$TMPDIR/deepwidgets-main-tiles/`, and name them in the PR body.

Also run `node tools/widgets-runtime.mjs`, `node tools/widgets-mcp.mjs`, `node tools/widgets-action-replay.mjs`, `node tools/widgets-install-replay.mjs`, `node tools/widgets-crash-replay.mjs`, `DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs`, `DSH_SMOKE_CONNECT=1 node tools/smoke-desktop.mjs`, and `corepack pnpm run build:check`.

## Scope `main.tiles.scope`

You can change these files:

- `deepwidgets/shell/src/main-widget/` and its tests

- `deepwidgets/widget-main/src/`, for the actions `reload` and `quit`

- `deepwidgets/mcp/src/index.ts`, only to hide the new actions of `main` from MCP as the other actions are hidden

- `apps/desktop/src/` for the quit path (`deepwidgets-quit.ts`, `main.ts`, `host-process.ts`), and `apps/desktop/tests/`

- `tools/smoke-desktop.mjs` and `tools/widgets-main.mjs`

- `CLAUDE.md`: the text of `DSH_SMOKE_MAIN=1` and of `tools/widgets-main.mjs` in `head.checks`, and the row "Main window" of `head.status`

These items are out of scope: the tracker, the Connect tab, `ui_sdk.main_panel` beyond the parts that the tiles need, and the rename.
