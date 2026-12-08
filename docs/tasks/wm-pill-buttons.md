# Task `wm.pill_buttons`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `wm.pill_buttons.goal`

Implement the unit `wm.pill_buttons` of `docs/plans/window-manager.md`. When the mouse goes into the pill of a widget window, the pill becomes wide. A red Close button and a yellow Minimise button in the style of macOS show to the left of the grip. The grip and the more button do not move.

## Setup `wm.pill_buttons.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file. The brief gives the SHA. |
| Branch | `rohan/wm-pill-buttons` |
| Worktree | The worktree that the brief gives |
| Temporary files | `$TMPDIR/berberine-wm-pill-buttons/` |

Do these steps first:

1. Open a shell in the worktree.

2. Run `git fetch origin` and `git status`.

3. If `HEAD` is not the base SHA of the brief, run `git reset --hard <base SHA>`.

4. Make the branch `rohan/wm-pill-buttons` at the base SHA.

## Read first `wm.pill_buttons.read`

- `CLAUDE.md`: `head.what`, `head.rules`, `head.checks` (the item `DSH_SMOKE_WM`), `head.commands`, and the smoke lock.

- `docs/specs/product-direction.md` at the base. Write its revision in the PR body.

- `docs/specs/window-manager.md`: `window_manager.bar`, `window_manager.pill`, `window_manager.pill.buttons`, and `window_manager.provisional`.

- `docs/plans/window-manager.md`: the row `wm.pill_buttons`.

- `apps/desktop/src/berberine-window-bar.ts`: `BAR_PAGE`, `barBounds`, `menuFits`, `tick`, `setMenu`, and `receive`.

- `apps/desktop/src/berberine-window-bar-protocol.ts` and `apps/desktop/src/preload-widget-bar.ts`.

- `apps/desktop/tests/berberine-window-bar.spec.ts`.

- `tools/smoke-desktop.mjs`: `checkWm` and its hover hook.

## Rules `wm.pill_buttons.rules`

- Electron main decides the width of the pill from `cursorPoint()`. The page of the bar sends only a hint when the pointer goes into the pill. Electron main then runs the hover check at once. The hint never sets the width.

- The wide pill starts when the point is in the narrow pill. It stays while the point is in the wide pill, while the menu is open, or while a drag lasts.

- The view keeps its top-right corner. In the bar page, the grip and the more button keep their distance from the right edge for both widths. Thus the order of the view resize and the page update can not move the grip.

- The Close button and the Minimise button send the commands `close` and `minimise`, which exist. Do not add a second path for them.

- Keep Minimise and Close in the more menu and in the native menu of a small window.

- A window that is narrower than the wide pill plus `WIDGET_PILL_INSET` keeps the narrow pill.

- The marks × and − show while the mouse is over one of the window buttons. Use the values of `window_manager.provisional`.

- The bar page keeps its CSP with no script. Do not add a script to the page.

## Look Before You Build `wm.pill_buttons.look_before_you_build`

The research of 2026-12-08 found no package or Electron feature that fits. Electron 44.7.0 has `titleBarStyle: 'customButtonsOnHover'` and `setWindowButtonPosition`. These native buttons show on hover of their own place, not of the pill. The native Minimise sends the window to the Dock, not to a chip. Reuse `barBounds`, the commands of the protocol, and the hover check. If you find code that fits better, write one line about it in the PR body.

## Phase `wm.pill_buttons.build`

Do not start the app or a smoke run in this phase. The operator may use the app. You can run host scripts with no window.

1. Change the code in the files of `wm.pill_buttons.files`.

2. Add tests to `apps/desktop/tests/berberine-window-bar.spec.ts` for these cases:

   - `barBounds` of the wide pill

   - the menu over the wide pill

   - a window too narrow for the wide pill

   - the rule of the width

   Make the rule of the width a pure function that the test can call.

3. Add the steps of the plan row to `checkWm` in `tools/smoke-desktop.mjs`. Do not run them in this phase.

4. Change the size text of the pill in `berberine/mcp/src/library-guide.ts`, `berberine/mcp/widget/template/src/index.ts`, and `berberine/mcp/widget/widget.d.ts`. Give the narrow pill and the wide pill.

5. Change `CLAUDE.md`: the sentence about the pill in `head.status`, and the item `DSH_SMOKE_WM` in `head.checks`. Write the new steps there.

6. Run these commands. Capture each exit code:

   - `corepack pnpm run build:artifacts`

   - `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`

   - `corepack pnpm run typecheck`

   - `corepack pnpm run lint`

   - `corepack pnpm exec vitest run apps/desktop/tests`

   - `node tools/widgets-mcp.mjs`

   - `node tools/name-check.mjs`

7. Run the plan mutant against vitest: the pill becomes narrow when the point leaves the narrow pill. The vitest run must fail. Paste the failing lines in the PR body, and restore the code.

8. Commit, push, and open the PR as `docs/tasks/README.md` says. Mark the PR as a draft.

9. Report, and stop. Do not start the next phase.

## Phase `wm.pill_buttons.smoke`

Start this phase only after the operator gives a yes for app runs. The brief or a later message tells you.

1. Run `DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs`.

2. Run `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs`.

3. Run `DSH_SMOKE_WINDOWS=1 node tools/smoke-desktop.mjs`.

4. Run the plan mutant against `DSH_SMOKE_WM=1`. The run must fail at the step of the Close button. Restore the code.

5. Put `wide.png` of `$TMPDIR/berberine-wm-pill/` next to `hover.png`, and name both paths in the PR comment.

6. Post the results in one PR comment. Mark the PR as ready.

## Machine rules `wm.pill_buttons.machine`

- Use Node 24.8.0. Use a Bash timeout up to 600000 ms. Run each command in the foreground.

- Before each app run or smoke run, take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`. After the run, remove it with `rmdir /tmp/berberine-smoke.lock`. Do not remove a lock that you did not take.

- Before each smoke run, check the screen with `ioreg -n Root -d1 | grep -c '"CGSSessionScreenIsLocked"=Yes'`. If the result is 1, the screen is locked. Then stop and report, and do not count the run.

- Before an install, check the disk with `df -h /System/Volumes/Data`. If less than 5 GB is free, stop and report.

- A run that fails under load gets one more run. An npm `ENOTFOUND` also gets one more run.

- After a smoke run, make sure that no app process of your worktree stays. Run `pgrep -f <worktree path>`, and stop each process that it finds.

- Do not start background sub-agents.

## Files you can change `wm.pill_buttons.files`

- `apps/desktop/src/berberine-window-bar.ts`

- `apps/desktop/src/berberine-window-bar-protocol.ts`

- `apps/desktop/src/preload-widget-bar.ts`

- `apps/desktop/tests/berberine-window-bar.spec.ts`

- `tools/smoke-desktop.mjs`

- `berberine/mcp/src/library-guide.ts`, `berberine/mcp/widget/template/src/index.ts`, and `berberine/mcp/widget/widget.d.ts`: only the text about the size of the pill

- `CLAUDE.md`: only the lines of `wm.pill_buttons.build`

Do not change the docs, the Electron version, or the pnpm version. If you must change another file, stop and report why.

## Report `wm.pill_buttons.report`

Report in 150 words or fewer. Give the PR link, the head commit, each command with its exit code, each mutant result, and each open question. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
