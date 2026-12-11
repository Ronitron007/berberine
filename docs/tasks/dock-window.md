# Task `dock.window`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `dock.window.goal`

Implement the unit `dock.window` of `docs/plans/dock.md`. The dock replaces the chip. Each minimised widget is an item in one dock at the right edge of the primary display. A click on an item opens the window again.

## Setup `dock.window.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of `dock.look`. The brief gives the SHA. |
| Branch | `rohan/dock-window` |
| Worktree | The worktree that the brief gives |
| Temporary files | `$TMPDIR/berberine-dock-window/` |

Do these steps first:

1. Open a shell in the worktree.

2. Run `git fetch origin` and `git status`.

3. If `HEAD` is not the base SHA of the brief, run `git reset --hard <base SHA>`.

4. Make the branch `rohan/dock-window` at the base SHA.

## Read first `dock.window.read`

- `CLAUDE.md`: `head.what`, `head.rules`, `head.status` (the sentences about the chip), `head.checks` (the items `DSH_SMOKE_WM`, `DSH_SMOKE_MAIN`, and `tools/widgets-windows.mjs`), `head.commands`, and the smoke lock.

- `docs/specs/product-direction.md` at the base. Write its revision in the PR body.

- `docs/specs/dock.md`: `dock.terms`, `dock.decisions`, `dock.header`, `dock.window`, `dock.provisional`, and `dock.open`.

- `docs/specs/window-manager.md`: `window_manager.bar`, `window_manager.pill`, `window_manager.header`, `window_manager.move`, `window_manager.route`, `window_manager.agent_minimise`, and `window_manager.auto_minimise`.

- `docs/specs/design.md`: `design.material` and `design.surfaces`, the rows of the pill and the chip.

- `docs/plans/dock.md`: the row `dock.window`.

- `apps/desktop/src/berberine-window-bar.ts`: `CHIP_PAGE`, `openChip`, and the chip drag.

- `apps/desktop/src/berberine-window-bar-protocol.ts`, `apps/desktop/src/preload-widget-bar.ts`, `apps/desktop/src/berberine-windows.ts` (`minimiseChosen`), `apps/desktop/src/berberine-window-place.ts`, `apps/desktop/src/berberine-window-header.ts`, `apps/desktop/src/berberine-window-frames.ts`, and `apps/desktop/src/berberine-window-choice.ts`. Each one names the chip.

- `berberine/widgets/src/index.ts`: `WINDOW_CHOICES`, the window record, the route body check, and the frames.

- `apps/desktop/tests/berberine-window-bar.spec.ts` and `apps/desktop/tests/berberine-windows.spec.ts`.

- `tools/smoke-desktop.mjs`: `checkWm`, `checkWmChip`, `checkWmChipLongTitle`, and `checkMainWindowControls`.

- `tools/widgets-windows.mjs`.

- `tools/slop-check.mjs` (the rules R1 to R8) and `tools/slop-baseline.json`. These came to `main` after the spec.

- `.agents/skills/widget-state-models/SKILL.md`.

## Rules `dock.window.rules`

- `node tools/slop-check.mjs` must exit 0. Do not change `tools/slop-baseline.json`.

- A file or a function in the baseline must not grow past its count in the baseline. Put new code in new files of at most 400 lines, with functions of at most 80 lines. Call the new code from the locked file with few lines.

- `CLAUDE.md` must not grow in bytes (rule R7). Change `CLAUDE.md` only where its bytes do not grow. Else write the proposed text under `Findings` in the PR body.

- Put new smoke steps in a new module `tools/smoke-<area>-window.mjs`, as `tools/smoke-main-eye.mjs` does. Put new host checks in a new module `tools/widgets-<area>-window.mjs`, as `tools/widgets-main-eye.mjs` does.

- Follow `dock.window` of the spec.

- Minimise keeps one path: `minimised: true` through the route. A click on an item writes `minimised: false` through the same route. Do not add a second path. The header of the window chrome and the shortcut "Minimise all" use the same path (`dock.header`).

- The dock is one window for all slugs. Electron main makes it when the first widget is minimised, and hides it when no widget is minimised.

- Put the place and the size of the dock in a pure function of the work area, the count of items, and the hover state. The vitest run calls it.

- The dock page talks only to Electron main, over its own IPC channel. No widget origin may reach it.

- The dock page shows the same Lucide icons as the panel. Choose how the page gets them, and write the reason in the PR body.

- The dock page is not an inline `data:text/html` page (rule R8). Electron main loads it from a file.

- A click on the item of a window with `autoMinimise` true opens the window with the focus (`dock.window.items`). Keep that rule of the chip.

- Take the window flags of the chip for the dock: on top, on each Space, over an app in full screen, and a first click that works.

- Remove the chip code: the chip window, `CHIP_PAGE`, the chip drag, and `chipX` and `chipY`. Keep `window.chip` of the definition.

- The cleanup of `chipX` and `chipY` at the start of the runtime is one pass. A second start changes nothing.

- Record the open point "a click on the dock" of `dock.open` in the PR body.

## Look Before You Build `dock.window.look_before_you_build`

The research of 2026-12-09 is in `dock.research`. No package gives a dock as a native window. The chip and the pill already have the window flags, the IPC channel, and the hover code. Reuse them. If you find code that fits better, write one line about it in the PR body.

## Phase `dock.window.build`

Do not start the app or a smoke run in this phase. The operator may use the app. You can run host scripts with no window.

1. Change the code in the files of `dock.window.files`.

2. Add `apps/desktop/tests/berberine-dock.spec.ts`. It checks the bounds of the dock for one item, for many items, on hover, and above 80% of the work area.

3. Add the checks of the plan row to `tools/widgets-windows.mjs`. Remove the checks of the chip place.

4. Replace the chip steps of `checkWm` and `checkMainWindowControls` in `tools/smoke-desktop.mjs` with the dock steps of the plan row. Do not run them in this phase.

5. Change the text about the chip in `widget.d.ts`, the template, and the guide. Give the dock.

6. Change `CLAUDE.md`:

   - Only where the bytes of `CLAUDE.md` do not grow: in `head.status`, change the sentences about the chip and Minimise.

   - In `head.checks`, change the items `DSH_SMOKE_WM`, `DSH_SMOKE_MAIN`, and `tools/widgets-windows.mjs`.

7. Run these commands. Capture each exit code:

   - `corepack pnpm run build:artifacts`

   - `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`

   - `corepack pnpm run typecheck`

   - `corepack pnpm run lint`

   - `corepack pnpm exec vitest run apps/desktop/tests`

   - `node tools/widgets-windows.mjs`

   - `node tools/widgets-main.mjs`

   - `node tools/widgets-mcp.mjs`

   - `node tools/widgets-install-replay.mjs`

   - `node tools/widgets-action-replay.mjs`

   - `node tools/widgets-crash-replay.mjs`

   - `node tools/slop-check.mjs`

   - `node tools/name-check.mjs`

8. Do the steps of the skill `widget-state-models` for each changed file in `widget_state_models.coverage`.

9. Run the plan mutant against vitest: the dock sits at the left edge of the work area. The vitest run must fail. Paste the failing lines in the PR body, and restore the code.

10. Commit, push, and open the PR as `docs/tasks/README.md` says. Mark the PR as a draft.

11. Report, and stop. Do not start the next phase.

## Phase `dock.window.smoke`

Start this phase only after the operator gives a yes for app runs. The brief or a later message tells you.

1. Run `DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs`.

2. Run `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs`.

3. Run `DSH_SMOKE_WINDOWS=1 node tools/smoke-desktop.mjs`.

4. Name the path of `dock.png` in the PR comment.

5. Post the results in one PR comment. Mark the PR as ready.

## Machine rules `dock.window.machine`

- Use Node 24.8.0. Use a Bash timeout up to 600000 ms. Run each command in the foreground.

- Before each app run or smoke run, do the steps of the widget `smoke-queue` in `head.commands`. Then take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`. After the run, remove it with `rmdir /tmp/berberine-smoke.lock`. Do not remove a lock that you did not take.

- Before each smoke run, check the screen with `ioreg -n Root -d1 | grep -c '"CGSSessionScreenIsLocked"=Yes'`. If the result is 1, the screen is locked. Then stop and report, and do not count the run.

- Before an install, check the disk with `df -h /System/Volumes/Data`. If less than 5 GB is free, stop and report.

- A run that fails under load gets one more run. An npm `ENOTFOUND` also gets one more run.

- After a smoke run, make sure that no app process of your worktree stays. Run `pgrep -f <worktree path>`, and stop each process that it finds.

- Do not start background sub-agents.

## Files you can change `dock.window.files`

- `apps/desktop/src/berberine-window-bar.ts`, `berberine-window-bar-protocol.ts`, `preload-widget-bar.ts`, `berberine-windows.ts`, `berberine-window-place.ts`, `berberine-window-frames.ts`, and `berberine-window-choice.ts`

- `apps/desktop/src/berberine-window-header.ts`: only the code of the chip

- New files for the dock in `apps/desktop/src/`: the dock window, its page, its protocol, and its preload

- `apps/desktop/tests/berberine-dock.spec.ts`, and each spec in `apps/desktop/tests/` that names the chip

- `berberine/widgets/src/index.ts`

- A new page of the dock in `berberine/shell/src/`, if the dock page is a page of the shell build

- `berberine/mcp/src/`: only the text of the guides

- `berberine/mcp/widget/widget.d.ts` and `berberine/mcp/widget/template/src/index.ts`

- `tools/widgets-windows.mjs`, `tools/smoke-desktop.mjs`, and their fixtures in `tools/fixtures/`

- New files next to the files that you can change, for code that the limits of `tools/slop-check.mjs` keep out of a locked file

- New modules `tools/smoke-<area>-window.mjs` and `tools/widgets-<area>-window.mjs`

- The files of the skill `widget-state-models` that its steps tell you to change

- `CLAUDE.md`: only the lines of `dock.window.build`

Do not change the docs, the Electron version, or the pnpm version. If you must change another file, stop and report why.

## Report `dock.window.report`

Report in 150 words or fewer. Give the PR link, the head commit, each command with its exit code, each mutant result, and each open question. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
