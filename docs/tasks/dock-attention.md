# Task `dock.attention`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `dock.attention.goal`

Implement the unit `dock.attention` of `docs/plans/dock.md`. Widget code calls `w.attention()` to ask for the eye of the operator. While the widget is minimised, its item in the dock jiggles one time and then shows a dot.

## Setup `dock.attention.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of `dock.window`. The brief gives the SHA. |
| Branch | `rohan/dock-attention` |
| Worktree | The worktree that the brief gives |
| Temporary files | `$TMPDIR/berberine-dock-attention/` |

Do these steps first:

1. Open a shell in the worktree.

2. Run `git fetch origin` and `git status`.

3. If `HEAD` is not the base SHA of the brief, run `git reset --hard <base SHA>`.

4. Make the branch `rohan/dock-attention` at the base SHA.

## Read first `dock.attention.read`

- `CLAUDE.md`: `head.what`, `head.rules`, `head.checks` (the items `DSH_SMOKE_WM`, `tools/widgets-test-gate.mjs`, and `tools/widgets-windows.mjs`), `head.commands`, and the smoke lock.

- `docs/specs/product-direction.md` at the base. Write its revision in the PR body.

- `docs/specs/dock.md`: `dock.terms`, `dock.decisions`, `dock.window`, `dock.attention`, and `dock.provisional`.

- `docs/specs/commit-at-end.md`: the rules of the draft of a call, and the refusal of a write in a query.

- `docs/plans/dock.md`: the row `dock.attention`.

- `berberine/widgets/src/index.ts`: the scope `w` of a handler, `ctx.widgets.update`, the commit of a call, the window record, and the frames.

- The stand-in of the service `widgets` in the test run gate of `berberine/mcp/src/`, and `tools/widgets-test-gate.mjs` with its fixtures.

- The dock files of Electron main from the unit `dock.window`.

- `berberine/mcp/widget/widget.d.ts`, `berberine/mcp/widget/template/src/index.ts`, and the guides in `berberine/mcp/src/`.

- `tools/widgets-windows.mjs`, and the dock steps of `checkWm` in `tools/smoke-desktop.mjs`.

- `tools/slop-check.mjs` (the rules R1 to R8) and `tools/slop-baseline.json`. These came to `main` after the spec.

- `.agents/skills/widget-state-models/SKILL.md`.

## Rules `dock.attention.rules`

- `node tools/slop-check.mjs` must exit 0. Do not change `tools/slop-baseline.json`.

- A file or a function in the baseline must not grow past its count in the baseline. Put new code in new files of at most 400 lines, with functions of at most 80 lines. Call the new code from the locked file with few lines.

- `CLAUDE.md` must not grow in bytes (rule R7). Change `CLAUDE.md` only where its bytes do not grow. Else write the proposed text under `Findings` in the PR body.

- Put new smoke steps in a new module `tools/smoke-<area>-attention.mjs`, as `tools/smoke-main-eye.mjs` does. Put new host checks in a new module `tools/widgets-<area>-attention.mjs`, as `tools/widgets-main-eye.mjs` does.

- Follow `dock.attention` of the spec.

- The attention of a call is a part of the draft of the call. The runtime stores it in the commit of the call, with the state. A throw or a timeout stores no attention.

- In a query, `w.attention()` throws the same refusal as a write.

- The stand-in of the service `widgets` in the test run gate gets `attention` too. It obeys the same rules. Thus a widget that calls `w.attention()` passes the test run gate.

- The runtime applies the limit of 10 s. Electron main only follows `attentionAt`. Electron main does not count calls.

- `attention` and `attentionAt` are not operator choices. They are not in `chosen`, and `window_set` does not change them.

- The jiggle is a CSS animation in the dock page. With `prefers-reduced-motion: reduce`, the page shows the dot only.

- Do not jiggle an item for a state write or for an agent call (`dock.decisions`).

## Look Before You Build `dock.attention.look_before_you_build`

The research of 2026-12-09 is in `dock.research`. `app.dock.bounce` and `flashFrame` do not fit, because berberine has no Dock icon. The jiggle needs no package. If you find code that fits better, write one line about it in the PR body.

## Phase `dock.attention.build`

Do not start the app or a smoke run in this phase. The operator may use the app. You can run host scripts with no window.

1. Change the code in the files of `dock.attention.files`.

2. Add the checks of the plan row to `tools/widgets-test-gate.mjs` and `tools/widgets-windows.mjs`. For the limit, wait 10 s, or use a clock that the check controls.

3. Add the steps of the plan row to the dock steps of `checkWm` in `tools/smoke-desktop.mjs`. Add a test widget with an action that calls `w.attention()` to `tools/fixtures/`. Do not run the smoke steps in this phase.

4. Add `w.attention()` and `ctx.widgets.attention(slug)` to `widget.d.ts`, the template, and the guide. Give the limit and the effect in the dock only.

5. Change `CLAUDE.md`:

   - Only where the bytes of `CLAUDE.md` do not grow: in `head.status`, add the attention to the sentence about the dock.

   - In `head.checks`, change the items `DSH_SMOKE_WM`, `tools/widgets-test-gate.mjs`, and `tools/widgets-windows.mjs`.

6. Run these commands. Capture each exit code:

   - `corepack pnpm run build:artifacts`

   - `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`

   - `corepack pnpm run typecheck`

   - `corepack pnpm run lint`

   - `corepack pnpm exec vitest run apps/desktop/tests`

   - `node tools/widgets-test-gate.mjs`

   - `node tools/widgets-windows.mjs`

   - `node tools/widgets-mcp.mjs`

   - `node tools/widgets-create.mjs` with `WIDGETS_CREATE_DESKTOP=0`

   - `node tools/widgets-install-replay.mjs`

   - `node tools/widgets-action-replay.mjs`

   - `node tools/widgets-crash-replay.mjs`

   - `node tools/slop-check.mjs`

   - `node tools/name-check.mjs`

7. Do the steps of the skill `widget-state-models` for each changed file in `widget_state_models.coverage`.

8. Run the plan mutant against `tools/widgets-windows.mjs`: the runtime has no limit. The check must fail. Paste the failing lines in the PR body, and restore the code.

9. Commit, push, and open the PR as `docs/tasks/README.md` says. Mark the PR as a draft.

10. Report, and stop. Do not start the next phase.

## Phase `dock.attention.smoke`

Start this phase only after the operator gives a yes for app runs. The brief or a later message tells you.

1. Run `DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs`.

2. Run `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs`.

3. Name the path of `attention.png` in the PR comment.

4. Post the results in one PR comment. Mark the PR as ready.

## Machine rules `dock.attention.machine`

- Use Node 24.8.0. Use a Bash timeout up to 600000 ms. Run each command in the foreground.

- Before each app run or smoke run, do the steps of the widget `smoke-queue` in `head.commands`. Then take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`. After the run, remove it with `rmdir /tmp/berberine-smoke.lock`. Do not remove a lock that you did not take.

- Before each smoke run, check the screen with `ioreg -n Root -d1 | grep -c '"CGSSessionScreenIsLocked"=Yes'`. If the result is 1, the screen is locked. Then stop and report, and do not count the run.

- Before an install, check the disk with `df -h /System/Volumes/Data`. If less than 5 GB is free, stop and report.

- A run that fails under load gets one more run. An npm `ENOTFOUND` also gets one more run.

- After a smoke run, make sure that no app process of your worktree stays. Run `pgrep -f <worktree path>`, and stop each process that it finds.

- Do not start background sub-agents.

## Files you can change `dock.attention.files`

- `berberine/widgets/src/index.ts`

- `berberine/mcp/src/`: the stand-in of the service `widgets` in the test run gate, and the text of the guides

- `berberine/mcp/widget/widget.d.ts` and `berberine/mcp/widget/template/src/index.ts`

- The dock files of Electron main in `apps/desktop/src/` from the unit `dock.window`, and their tests in `apps/desktop/tests/`

- `tools/widgets-test-gate.mjs`, `tools/widgets-windows.mjs`, `tools/smoke-desktop.mjs`, and their fixtures in `tools/fixtures/`

- New files next to the files that you can change, for code that the limits of `tools/slop-check.mjs` keep out of a locked file

- New modules `tools/smoke-<area>-attention.mjs` and `tools/widgets-<area>-attention.mjs`

- The files of the skill `widget-state-models` that its steps tell you to change

- `CLAUDE.md`: only the lines of `dock.attention.build`

Do not change the docs, the Electron version, or the pnpm version. If you must change another file, stop and report why.

## Report `dock.attention.report`

Report in 150 words or fewer. Give the PR link, the head commit, each command with its exit code, each mutant result, and each open question. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
