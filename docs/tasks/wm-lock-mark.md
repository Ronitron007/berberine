# Task `wm.lock_mark`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `wm.lock_mark.goal`

Implement the unit `wm.lock_mark` of `docs/plans/window-manager.md`. While a widget window is locked, its header shows a lock mark, also at rest. A click on the lock mark unlocks the window. The operator asked for the mark on 2026-12-12. A locked window did not move, and the header did not say why.

## Setup `wm.lock_mark.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file. The brief gives the SHA. |
| Branch | `rohan/wm-lock-mark` |
| Worktree | The worktree that the brief gives |
| Temporary files | `$TMPDIR/berberine-wm-lock-mark/` |

Do these steps first:

1. Run `git fetch origin` in the worktree.

2. If `HEAD` is not the base SHA of the brief, run `git reset --hard <base SHA>`.

3. Make the branch `rohan/wm-lock-mark` at the base SHA.

## Read first `wm.lock_mark.read`

- `CLAUDE.md`: `head.rules`, `head.checks` (the items `DSH_SMOKE_WM` and `DSH_SMOKE_MAIN`), `head.commands`, and the smoke lock.

- `docs/specs/window-manager.md`: `window_manager.header`, `window_manager.panel`, `window_manager.data`, and `window_manager.provisional`.

- `docs/plans/window-manager.md`: the row `wm.lock_mark`.

- `apps/desktop/src/berberine-window-header.ts`, `apps/desktop/src/berberine-window-bar.ts`, `apps/desktop/src/berberine-window-bar-protocol.ts`, and `apps/desktop/src/preload-widget-bar.ts`.

- The all-desktops mark in these files. The lock mark works the same way.

- `tools/slop-check.mjs` and its baseline file.

## Rules `wm.lock_mark.rules`

- The lock mark follows `locked` of the window data, not the layer.

- A click on the lock mark sends the command `lock` with the value false. Do not add a second unlock path.

- The header has no control that locks a window. The more menu gets no lock item.

- The lock mark has the tooltip "Position locked. Click to unlock."

- Use the Lucide shape `lock` as inline SVG, as the other marks do.

- Put new code in new modules when a file is at its size limit in `slop-check`. Do not change the baseline of `slop-check`, and do not bypass its hook.

- Change `CLAUDE.md` only where its size does not grow. Write any other change under Findings in the PR body.

## Look Before You Build `wm.lock_mark.look_before_you_build`

The all-desktops mark already shows a state at rest and turns its setting off on a click. Reuse its code path. Write in the PR body what you reused.

## The check `wm.lock_mark.check`

1. Change the code in the files of `wm.lock_mark.files`.

2. Add the vitest cases of the plan row to the header specs in `apps/desktop/tests/`.

3. Add the smoke steps of the plan row to `DSH_SMOKE_WM=1`.

4. Run these commands, and capture each exit code:

   - `corepack pnpm run build:artifacts`

   - `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`

   - `corepack pnpm run typecheck`

   - `corepack pnpm run lint`

   - `corepack pnpm exec vitest run apps/desktop/tests`

   - `node tools/name-check.mjs`

   - `node tools/slop-check.mjs`

5. Run the plan mutant against vitest. The vitest run must fail. Restore the code.

6. Commit, push, and open the PR as `docs/tasks/README.md` says. Its title starts with `wm.lock_mark:`. Do not merge it.

7. Follow `wm.lock_mark.runs`, and run `DSH_SMOKE_WM=1` and `DSH_SMOKE_MAIN=1`. Run the plan mutant against `DSH_SMOKE_WM=1`. It must fail at the step of the lock mark. Restore the code.

## App runs `wm.lock_mark.runs`

- Before each app run or smoke run, call the MCP tool `widget_call` with slug `smoke-queue` and action `status` (server `berberine`).

- If `allowed` and `noAsk` are both true, start the run.

- If `allowed` is true and `noAsk` is false, stop and report, so that the parent session can ask the operator.

- If `allowed` is false, start no run.

- Never call `allow`, `block`, `addWindow`, or `removeWindow`.

- Before each run, take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`. After the run, remove it with `rmdir /tmp/berberine-smoke.lock`.

- Before each run, check the screen with `ioreg -n Root -d1 | grep -c '"CGSSessionScreenIsLocked"=Yes'`. If the result is 1, stop and report.

- After each run, run `pgrep -f <worktree path>`, stop each process that it finds, and check again after 30 s.

- A run that fails under load gets one more run.

## Files you can change `wm.lock_mark.files`

- `apps/desktop/src/berberine-window-header.ts`, `apps/desktop/src/berberine-window-bar.ts`, `apps/desktop/src/berberine-window-bar-protocol.ts`, and `apps/desktop/src/preload-widget-bar.ts`

- New modules in `apps/desktop/src/` for the lock mark

- `apps/desktop/src/berberine-window-place.ts`: `locked` in `PendingChoice`, `withPending`, `choiceBody`, and `settleChoice`

- `apps/desktop/src/berberine-windows.ts`: only the call of the unlock in the owner of the bar. Put the unlock itself in a new module, because the file is at its `slop-check` limit.

- `apps/desktop/tests/`

- `tools/smoke-desktop.mjs`, and new smoke modules in `tools/`

- `CLAUDE.md`: only the item `DSH_SMOKE_WM` of `head.checks`, and only where its size does not grow

Do not change the docs, the Electron version, or the pnpm version. If you must change another file, stop and report why.

## Report `wm.lock_mark.report`

Report in 150 words or fewer. Give the PR link, the head commit, and each command with its exit code. Also give each mutant result and each open question. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not start background sub-agents.
