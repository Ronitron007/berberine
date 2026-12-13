# Task `main.rows`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `main.rows.goal`

Implement the unit `main.rows` of `docs/plans/main-widget.md`. The Widgets tab becomes one calm list of rows in groups, in place of the tile grid. The look picker moves from the Settings tab to the icon of the detail.

## Setup `main.rows.setup`

| Item | Value |
|---|---|
| Base | `origin/main`. The brief gives the SHA. |
| Branch | `rohan/main-rows` |
| Worktree | The worktree that the brief gives |
| Temporary files | `$TMPDIR/berberine-main-rows/` |

Do these steps first:

1. Run `git fetch origin` and `git status`.

2. If `HEAD` is not the base SHA of the brief, run `git reset --hard <base SHA>`.

3. Make the branch `rohan/main-rows` at the base SHA.

## Read first `main.rows.read`

- `CLAUDE.md`: `head.rules`, `head.checks` (the item `DSH_SMOKE_MAIN`), `head.commands`, and the smoke lock.

- `docs/specs/main-widget.md`: `main_widget.widgets`, `main_widget.widgets.jobs`, `main_widget.widgets.list`, and `main_widget.refresh`.

- `docs/specs/dock.md`: `dock.eye.rules`, `dock.look.default`, and `dock.look.panel`.

- `docs/specs/design.md`: `design.depth` and `design.surfaces`.

- `berberine/shell/src/main-widget/`: `widget-board.tsx`, `widget-row.tsx`, `grid.ts`, `look-icon.tsx`, `look-pickers.tsx`, `looks-section.tsx`, `settings.tsx`, `library.tsx`, and `main.css`.

- The mock of the lead: the brief gives its path.

## Rules `main.rows.rules`

- Follow `main_widget.widgets.list`. The screen must stay calm: one strong mark on each row (the icon), flat buttons that show only on hover or focus, and no border, strip, or badge on a row.

- Put the group rule in a pure function in a new file. Vitest calls it.

- Keep the queries `widgets` and `widget` and the rules of `main_widget.refresh`. The list needs no new field, except the chip value. If the query `widgets` does not give the chip value, add it from the window data in memory.

- A click on the row of a window on screen brings the window to the front with focus. Use the path that Show uses. Add no second path to change the window record.

- Keep the actions `setLook` and `resetLook`. Only the place of the pickers changes.

- `node tools/slop-check.mjs` must exit 0. Do not change `tools/slop-baseline.json`. New code goes in new files of at most 400 lines.

- `CLAUDE.md` must not grow in bytes (rule R7). Else write the proposed text under `Findings` in the PR body.

- Put new smoke steps in a new module `tools/smoke-main-rows.mjs`, as `tools/smoke-main-eye.mjs` does.

## Look Before You Build `main.rows.look_before_you_build`

The lead recorded the prior art: Ice and Bartender group menu bar items by where they are, and Control Center keeps one control on each module. The parts exist: the eye of `dock.eye`, the pickers of `dock.look`, and the plate and the flat items of `design.depth`. Reuse them. Write the research in `$TMPDIR/berberine-main-rows/research.md`.

## Phase `main.rows.render`

1. Build the list, the detail icon button with the look popover, and the two-letter default glyph.

2. Render the page of `main` with 12 widgets: 1 on screen, 6 minimised, 1 hidden, 1 failed, and 3 off. Render one row on hover too. You may render the page alone in Electron, or run the app under the smoke rules.

3. Save `list-12.png` and `list-hover.png` in `$TMPDIR/berberine-main-rows/`. Do not commit. Report their paths, and stop. The lead judges the screen and resumes you.

## Phase `main.rows.build`

1. Add the vitest specs of the plan row.

2. Replace the tile steps of `DSH_SMOKE_MAIN` with the steps of the plan row. Remove the grid steps and their screenshots. Remove the steps of the Settings section for the looks.

3. Change the items `DSH_SMOKE_MAIN` and `main_widget.widgets` in `CLAUDE.md`, only where the bytes do not grow.

4. Run these commands. Capture each exit code:

   - `corepack pnpm run build:artifacts`

   - `corepack pnpm run build:web`

   - `corepack pnpm exec vitest run --root berberine/shell`

   - `corepack pnpm exec vitest run apps/desktop/tests`

   - `node tools/widgets-main.mjs`

   - `node tools/widgets-windows.mjs`

   - `node tools/ui-sdk-load.mjs`

   - `node tools/slop-check.mjs`

   - `node tools/name-check.mjs`

   - the lint of the changed files

5. Run the plan mutant. The vitest run must fail. Restore the code.

6. Commit, push, and open the PR.

## Phase `main.rows.smoke`

Before each run, do the steps of the widget `smoke-queue` in `head.commands`, and take the lock.

1. Run `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs`.

2. Run `DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs`.

3. Post the results and the path of `list-12.png` in one PR comment.

## Review triage `main.rows.triage`

Fix a finding only when it breaks the normal use of the operator. Accept each edge case, and list it in the PR. Do not start a second fix round for an edge case.

## Files you can change `main.rows.files`

- `berberine/shell/src/main-widget/`, and new files there

- `berberine/shell/tests/`

- `berberine/widget-main/src/`: only to give the chip value, or to bring a shown window to the front

- `apps/desktop/src/`: only to give a shown window the focus

- `tools/smoke-desktop.mjs`, the new `tools/smoke-main-rows.mjs`, and `tools/widgets-main.mjs`

- `CLAUDE.md`, under rule R7
