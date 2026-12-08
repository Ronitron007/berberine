# Task `main.smoke_flaky`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `main.smoke_flaky.goal`

Implement the unit `main.smoke_flaky` of `docs/plans/main-widget.md`. Make `DSH_SMOKE_MAIN=1` pass on `main`. The part `main_widget.smoke_main_flaky` of `docs/specs/main-widget.md` records each failure of 2026-12-08. The operator asked for this run at 05:00, while nobody uses the Mac. The operator gave a yes for the app runs of this task.

## Setup `main.smoke_flaky.setup`

| Item | Value |
|---|---|
| Base | `origin/main` at the start of the run. The brief gives the SHA. |
| Branch | `rohan/main-smoke-flaky` |
| Worktree | The worktree that the brief gives |
| Temporary files | `$TMPDIR/berberine-main-smoke-flaky/` |

Do these steps first:

1. Run `git fetch origin` in the worktree.

2. If `HEAD` is not the base SHA of the brief, run `git reset --hard <base SHA>`.

3. Check the disk with `df -h /System/Volumes/Data`. If less than 5 GB is free, stop and report.

4. Run `corepack pnpm install --frozen-lockfile`, `corepack pnpm run build:artifacts`, `corepack pnpm run build:web`, and `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`.

## Read first `main.smoke_flaky.read`

- `CLAUDE.md`: `head.checks` (the item `DSH_SMOKE_MAIN`), `head.commands`, and the smoke lock.

- `docs/specs/main-widget.md`: `main_widget.smoke_main_flaky`, `main_widget.refresh`, and `main_widget.window_state`.

- The race fix: `git show 51edfacac7`. The commit is in the shared object store of the repository, and it is not pushed.

- `tools/smoke-desktop.mjs`: the part of `DSH_SMOKE_MAIN`.

## Phase `main.smoke_flaky.test`

1. Run `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs` on the build of the base two times. Follow `main.smoke_flaky.machine` for each run.

2. For each failure, record the failed step, the 15 lines before it, and the path of the run log.

3. Compare each failure with the table of `main_widget.smoke_main_flaky`.

## Phase `main.smoke_flaky.fix`

1. Make the branch `rohan/main-smoke-flaky` at the base SHA.

2. Cherry-pick `51edfacac7`.

3. Add the diagnostics of `main_widget.smoke_main_flaky` to the failure text of the step "Close in the menu of the pill".

4. Find the cause of each failure of the phase `main.smoke_flaky.test`. Label each cause "verified" or "inferred". Fix each verified cause. If a cause is a product bug, fix the product code, and say so in the PR body.

5. Run the check of the plan row. `DSH_SMOKE_MAIN=1` must pass two times in a row on the build of the fix.

6. Run the mutant of the plan row. It must fail the check. Restore the code.

7. Also run `corepack pnpm exec vitest run apps/desktop/tests` and `DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs`. Each one must exit with 0.

8. Commit, push, and open the PR as `docs/tasks/README.md` says. Do not merge it.

If a cause stays unknown after three runs, stop. Report the runs and the diagnostics that the new failure text gives.

## Machine rules `main.smoke_flaky.machine`

- Use Node 24.8.0. Use a Bash timeout up to 600000 ms. Run each command in the foreground.

- Before each app run, take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`. After the run, remove it with `rmdir /tmp/berberine-smoke.lock`. Do not remove a lock that you did not take.

- Before each run, check the screen with `ioreg -n Root -d1 | grep -c '"CGSSessionScreenIsLocked"=Yes'`. If the result is 1, the screen is locked. Then stop and report, and do not count the run.

- After each run, make sure that no app process of your worktree stays. Run `pgrep -f <worktree path>`, stop each process that it finds, and check again after 30 s.

- Do not start background sub-agents.

## Files you can change `main.smoke_flaky.files`

- `tools/smoke-desktop.mjs`

- The product files on the path of a verified cause, such as `apps/desktop/src/berberine-menu-bar.ts`, `apps/desktop/src/berberine-windows.ts`, and `berberine/shell/src/main-widget/`

- `apps/desktop/tests/`

Do not change the docs, the Electron version, or the pnpm version.

## Report `main.smoke_flaky.report`

Report in 150 words or fewer. Give the PR link, and each run with its exit code and failed step. Also give each cause with its label, and each open question. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
