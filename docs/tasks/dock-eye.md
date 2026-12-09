# Task `dock.eye`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `dock.eye.goal`

Implement the unit `dock.eye` of `docs/plans/dock.md`. The eye on each tile of the Widgets tab becomes a toggle button with a raised look and a pressed look. A click on the eye of a minimised widget opens its window.

## Setup `dock.eye.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file. The brief gives the SHA. |
| Branch | `rohan/dock-eye` |
| Worktree | The worktree that the brief gives |
| Temporary files | `$TMPDIR/berberine-dock-eye/` |

Do these steps first:

1. Open a shell in the worktree.

2. Run `git fetch origin` and `git status`.

3. If `HEAD` is not the base SHA of the brief, run `git reset --hard <base SHA>`.

4. Make the branch `rohan/dock-eye` at the base SHA.

## Read first `dock.eye.read`

- `CLAUDE.md`: `head.what`, `head.rules`, `head.checks` (the items `DSH_SMOKE_MAIN` and `tools/widgets-main.mjs`), `head.commands`, and the smoke lock.

- `docs/specs/product-direction.md` at the base. Write its revision in the PR body.

- `docs/specs/dock.md`: `dock.terms` and `dock.eye`.

- `docs/specs/main-widget.md`: `main_widget.widgets` and `main_widget.window_state`.

- `docs/specs/design.md`: `design.terms`, for the raised look and the pressed look.

- `docs/plans/dock.md`: the row `dock.eye`.

- `berberine/shell/src/main-widget/grid.ts`, `widget-board.tsx`, and `main.css`.

- `berberine/widgets/src/index.ts`: `setWindowShown`.

- `apps/desktop/tests/berberine-main-grid.spec.ts`.

- `tools/smoke-desktop.mjs`: `checkMainTiles` and `clickMain`.

- `.agents/skills/widget-state-models/SKILL.md`, because `berberine/widgets/src/index.ts` can be in `widget_state_models.coverage`.

## Rules `dock.eye.rules`

- Follow `dock.eye.rules` of the spec.

- Keep the eye action a pure function in `grid.ts`. Add a pure function for the pressed state, so that the vitest run can call it.

- A Show of `main` sets `minimised` to false in the same write as `shown`. Do not add a second write.

- `minimised: false` of a Show is an operator choice, with its entry in `chosen`.

- Show all must not open a minimised window. Keep `showAllSlugs` and `hideAllSlugs` as they are.

- Use the soft depth tokens of the shell for the raised look and the pressed look. Do not add new colour values.

- The smoke click is a real pointer event at the middle of the eye. Use `Input.dispatchMouseEvent` of the DevTools protocol, or `webContents.sendInputEvent` of Electron main. Keep `clickMain` for the other steps.

## Look Before You Build `dock.eye.look_before_you_build`

The research of 2026-12-09 is in `dock.research`. The eye needs no new package. The design language already has the raised look and the pressed look. If you find code that fits better, write one line about it in the PR body.

## Phase `dock.eye.build`

Do not start the app or a smoke run in this phase. The operator may use the app. You can run host scripts with no window.

1. Change the code in the files of `dock.eye.files`.

2. Add tests to `apps/desktop/tests/berberine-main-grid.spec.ts`:

   - the eye action of a shown, a hidden, a minimised, and an off widget

   - the pressed state of each of these widgets

3. Add the check of the plan row to `tools/widgets-main.mjs`.

4. Add the real pointer clicks of the plan row to `checkMainTiles` in `tools/smoke-desktop.mjs`. Do not run them in this phase.

5. Change `CLAUDE.md`:

   - Add `dock.md` (`dock`) to the row `docs/specs/` of `head.map`.

   - Change the sentence about the eye of a tile in `head.status`.

   - Change the items `DSH_SMOKE_MAIN` and `tools/widgets-main.mjs` in `head.checks`.

6. Run these commands. Capture each exit code:

   - `corepack pnpm run build:artifacts`

   - `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`

   - `corepack pnpm run typecheck`

   - `corepack pnpm run lint`

   - `corepack pnpm exec vitest run apps/desktop/tests`

   - `corepack pnpm exec vitest run --root berberine/shell`

   - `node tools/widgets-main.mjs`

   - `node tools/widgets-windows.mjs`

   - `node tools/widgets-install-replay.mjs`

   - `node tools/widgets-action-replay.mjs`

   - `node tools/widgets-crash-replay.mjs`

   - `node tools/name-check.mjs`

7. If `berberine/widgets/src/index.ts` is in `widget_state_models.coverage`, do the steps of the skill `widget-state-models` for the changed lines.

8. Run the plan mutant against vitest: `eyeAction` gives `hide` for a minimised widget. The vitest run must fail. Paste the failing lines in the PR body, and restore the code.

9. Commit, push, and open the PR as `docs/tasks/README.md` says. Mark the PR as a draft.

10. Report, and stop. Do not start the next phase.

## Phase `dock.eye.smoke`

Start this phase only after the operator gives a yes for app runs. The brief or a later message tells you.

1. Run `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs`.

2. Run `DSH_SMOKE_WINDOWS=1 node tools/smoke-desktop.mjs`.

3. Run the plan mutant against `DSH_SMOKE_MAIN=1`. The run must fail at the minimised step. Restore the code.

4. Write in the PR comment if the first real pointer click on the eye reached the eye (`dock.open`).

5. Post the results in one PR comment. Mark the PR as ready.

## Machine rules `dock.eye.machine`

- Use Node 24.8.0. Use a Bash timeout up to 600000 ms. Run each command in the foreground.

- Before each app run or smoke run, do the steps of the widget `smoke-queue` in `head.commands`. Then take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`. After the run, remove it with `rmdir /tmp/berberine-smoke.lock`. Do not remove a lock that you did not take.

- Before each smoke run, check the screen with `ioreg -n Root -d1 | grep -c '"CGSSessionScreenIsLocked"=Yes'`. If the result is 1, the screen is locked. Then stop and report, and do not count the run.

- Before an install, check the disk with `df -h /System/Volumes/Data`. If less than 5 GB is free, stop and report.

- A run that fails under load gets one more run. An npm `ENOTFOUND` also gets one more run.

- After a smoke run, make sure that no app process of your worktree stays. Run `pgrep -f <worktree path>`, and stop each process that it finds.

- Do not start background sub-agents.

## Files you can change `dock.eye.files`

- `berberine/shell/src/main-widget/grid.ts`

- `berberine/shell/src/main-widget/widget-board.tsx`

- `berberine/shell/src/main-widget/main.css`

- `berberine/widgets/src/index.ts`: only `setWindowShown` and its doc comment

- `berberine/widget-main/src/index.ts`: only the doc comment of `setShown`

- `apps/desktop/tests/berberine-main-grid.spec.ts`

- `tools/widgets-main.mjs`

- `tools/widgets-windows.mjs`: only the checks that expect `minimised` true after a Show of `main`

- `tools/smoke-desktop.mjs`

- The files of the skill `widget-state-models` that its steps tell you to change

- `CLAUDE.md`: only the lines of `dock.eye.build`

Do not change the docs, the Electron version, or the pnpm version. If you must change another file, stop and report why.

## Report `dock.eye.report`

Report in 150 words or fewer. Give the PR link, the head commit, each command with its exit code, each mutant result, and each open question. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
