# Task: the fix round of `wm.chip` `tasks.wm_chip_fixes`

This task fixes the three findings of the review of PR [Ronitron007/deepWidgets#211](https://github.com/Ronitron007/deepWidgets/pull/211) (unit `wm.chip`). Read `docs/tasks/README.md` first. This file is the authority for the task.

## Where you work `tasks.wm_chip_fixes.where`

| Item | Value |
|---|---|
| Worktree | `/Users/rohanmalik/deepWidgets/.claude/worktrees/agent-a9dae4acc874c7647` |
| Branch | `rohan/wm-chip` (the branch of PR #211) |
| Head at the start | `ffaaff2e17`. It merges `origin/main` `28cdd3abe0`. |
| Built state | The worktree has `node_modules` and a desktop build. |

Do these steps first:

1. Open a shell in the worktree.

2. Run `git fetch origin` and `git status`.

3. If `HEAD` is not `ffaaff2e17` and `origin/rohan/wm-chip` is not `ffaaff2e17`, stop and report.

4. If `origin/main` moved, merge `origin/main` with a merge commit. Do not rebase.

If you can not edit files in this worktree, stop and report. Do not make a second worktree on the same branch.

## Read first `tasks.wm_chip_fixes.read`

1. `CLAUDE.md` at the root: `head.what`, `head.rules`, `head.checks`, `head.commands`, and the smoke lock.

2. `docs/specs/product-direction.md` at the current `origin/main`. This task changes window authority, which is the control of the PC owner over each window. Write the revision of this file in your PR comment.

3. `docs/specs/window-manager.md`: `window_manager.pill`, `window_manager.terms` (Chip), `window_manager.data`, `window_manager.route`, and `window_manager.panel`.

4. `docs/plans/window-manager.md`: the row `wm.chip`.

5. The review comment: `gh api repos/Ronitron007/deepWidgets/issues/comments/7321836918 -q .body`.

6. The code:

   - `apps/desktop/src/deepwidgets-window-bar.ts`: `chipSize` (line 130), the chip window, and the chip drag.

   - `apps/desktop/src/deepwidgets-window-bar-protocol.ts` and `apps/desktop/src/preload-widget-bar.ts`: the chip messages.

   - `apps/desktop/src/deepwidgets-windows.ts`: `present` (near line 414) and the minimise path (near line 679).

   - `apps/desktop/src/deepwidgets-window-place.ts`: the window data in Electron main, and the pending choices.

   - `deepwidgets/widgets/src/index.ts`: the window record, the route `POST /api/widget-windows/<slug>`, `parseWindowChange`, and `setWindow`.

   - `deepwidgets/widget-main/src/index.ts`: the query `widgets` and its field `window`.

   - `deepwidgets/shell/src/main-widget/widget-row.tsx` and `deepwidgets/shell/src/main-widget/schema.ts`: the row of a widget in the panel.

   - `tools/smoke-desktop.mjs` (`DSH_SMOKE_WM` and `DSH_SMOKE_MAIN`), `tools/widgets-windows.mjs`, and `tools/widgets-main.mjs`.

## The fixes `tasks.wm_chip_fixes.fixes`

Make each fix in its own commit.

| Finding | Problem | Fix |
|---|---|---|
| `chip_width_cuts_title` | `chipSize` guesses the width from the count of characters. Long titles, capital letters, and CJK text get cut, for example "Sampl…". | Measure the text in the chip view. The chip view sends its width to Electron main, and Electron main sets the bounds. Keep a maximum width. Cut a title only above that width. |
| `chip_place_not_kept` | A dragged chip goes back to the place of the window after a restart, a Turn off and Turn on, a Hide and Show, or the next Minimise. | Store the place of the chip as window data, as an operator choice, through the route. Use the one write path of the route. The chip opens at its stored place. A chip with no stored place opens at the place of the window. |
| `panel_row_silent_on_chip` | The row of the panel does not show that a widget is minimised. | Show "Minimised" in the field Window of the row. Show and Hide keep their meaning. |

The decisions for these fixes:

- The operator decided on 2026-11-26 that a choice of the operator stays (`wm_design.persistence`). Thus the place of the chip stays.

- The operator wants a simple suite. Do not add other options.

## The check `tasks.wm_chip_fixes.check`

Add these steps:

- `DSH_SMOKE_WM=1`: a chip of a widget with a long title shows the full title. Measure the bounds of the chip, not only `textContent`.

- `DSH_SMOKE_WM=1`: a chip that you drag keeps its place after a Turn off and Turn on, and after the next Minimise.

- `tools/widgets-windows.mjs`: the route stores the place of the chip as an operator choice. A host start keeps it. The route refuses `main`.

- `DSH_SMOKE_MAIN=1`: the row of a minimised `sample` shows "Minimised".

Run these commands. Capture each exit code:

- `corepack pnpm install --frozen-lockfile`, only when the lockfile changed

- `corepack pnpm run build:artifacts`

- `corepack pnpm run build:web`

- `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`

- `corepack pnpm run typecheck`

- `corepack pnpm run lint`

- `corepack pnpm exec vitest run apps/desktop/tests`

- `node tools/widgets-windows.mjs`

- `node tools/widgets-mcp.mjs`

- `node tools/widgets-main.mjs`

- `node tools/widgets-install-replay.mjs`

- `node tools/widgets-action-replay.mjs`

- `node tools/widgets-crash-replay.mjs`

- `DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs`

- `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs`

- `DSH_SMOKE_WINDOWS=1 node tools/smoke-desktop.mjs`

Run these mutants. Each mutant must fail its check. Restore the code after each one:

- The chip uses the old guessed width: the long-title step of `DSH_SMOKE_WM` fails.

- The chip does not store its place: the drag step of `DSH_SMOKE_WM` fails.

- The row does not show "Minimised": the step of `DSH_SMOKE_MAIN` fails.

The plan mutant of `wm.chip` must still fail. The plan mutant is a click on the chip that opens the window at the size of the chip.

`deepwidgets/widgets/src/index.ts` is under the model coverage of the skill `widget-state-models`. Read `.agents/skills/widget-state-models/SKILL.md`, and write in your PR comment if a model step changes.

## Machine rules `tasks.wm_chip_fixes.machine`

- Use Node 24.8.0. Use the Bash timeout up to 600000 ms. Run each command in the foreground.

- Before each app run, smoke run, or host script, take the lock with `until mkdir /tmp/deepwidgets-smoke.lock 2>/dev/null; do sleep 15; done`. After the run, remove it with `rmdir /tmp/deepwidgets-smoke.lock`. Do not remove a lock that you did not take.

- Before each smoke, check the screen with `ioreg -n Root -d1 | grep -c '"CGSSessionScreenIsLocked"=Yes'`. If the result is 1, the screen is locked. Then stop and report, and do not count the run.

- Before an install, check the disk with `df -h /System/Volumes/Data`. If less than 5 GB is free, stop and report.

- A run that fails under load gets one more run. An npm `ENOTFOUND` also gets one more run.

- `tools/widgets-create.mjs` can stall in the test gate under load. This is the known issue `widget.gate_stall`. Another session owns it. Report it, and do not fix it.

- Do not start background sub-agents.

## Files you can change `tasks.wm_chip_fixes.files`

- The files under `apps/desktop/src/` in `tasks.wm_chip_fixes.read`

- `apps/desktop/tests/`

- `deepwidgets/widgets/src/index.ts`

- `deepwidgets/widget-main/src/index.ts`

- `deepwidgets/shell/src/main-widget/`

- `tools/smoke-desktop.mjs`, `tools/widgets-windows.mjs`, and `tools/widgets-main.mjs`

- `CLAUDE.md`: only the lines of `head.checks` for the steps that you add

Do not change `deepwidgets/kit/`, `deepwidgets/mcp/src/page-gate.ts`, the docs, the Electron version, or the pnpm version. If you must change another file, stop and report why.

## Push and report `tasks.wm_chip_fixes.report`

1. Push each commit with `git push origin rohan/wm-chip`. Do not force-push. Do not amend or rebase pushed commits.

2. Post one comment on PR #211. In it, map each finding to its commit, and paste each command with its exit code.

3. Report in 150 words or fewer. Give the head commit, each exit code, each mutant result, and each open question.

Commit an exit code of 0 only. A mutant run is the exception, because it must fail. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
