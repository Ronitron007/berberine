# Task `wm.header`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `wm.header.goal`

Implement the unit `wm.header` of `docs/plans/window-manager.md`. Each widget window gets a header of 28 points on top of its page. The header shows the title at rest. On hover, it also shows one window button and a more button. The header replaces the pill and its window buttons.

## Setup `wm.header.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file. The brief gives the SHA. |
| Branch | `rohan/wm-header` |
| Worktree | The worktree that the brief gives |
| Temporary files | `$TMPDIR/berberine-wm-header/` |

Do these steps first:

1. Run `git fetch origin` in the worktree.

2. If `HEAD` is not the base SHA of the brief, run `git reset --hard <base SHA>`.

3. Make the branch `rohan/wm-header` at the base SHA.

4. Check the disk with `df -h /System/Volumes/Data`. If less than 5 GB is free, stop and report.

## Read first `wm.header.read`

- `CLAUDE.md`: `head.what`, `head.rules`, `head.checks` (the items `DSH_SMOKE_WM` and `DSH_SMOKE_MAIN`), `head.commands`, and the smoke lock.

- `docs/specs/window-manager.md`: `window_manager.header`, `window_manager.bar`, `window_manager.pill`, `window_manager.move`, `window_manager.data`, `window_manager.provisional`, and `window_manager.checked`.

- `docs/specs/dock.md`: `dock.header`. The header must keep one minimise path.

- `docs/specs/design.md`: the colours and the type of the app.

- `docs/plans/window-manager.md`: the row `wm.header`.

- `apps/desktop/src/berberine-window-bar.ts`, `apps/desktop/src/berberine-window-bar-protocol.ts`, `apps/desktop/src/preload-widget-bar.ts`, and `apps/desktop/src/berberine-windows.ts`.

- `apps/desktop/tests/berberine-window-bar.spec.ts` and `tools/smoke-desktop.mjs` (`checkWm` and the pill steps of `DSH_SMOKE_MAIN`).

## Rules `wm.header.rules`

- The header is a view of Electron main, not a part of the page. The page of an agent can not hide, change, or click it.

- The page starts under the header. Choose how: a view for the page under the header, or another way with the same result. Write the choice and its reason in the PR body.

- Electron main moves the window for a drag on the header, as it does for the grip. Do not use `app-region: drag`, because of the Electron bug in `window_manager.checked`.

- Electron main decides the hover from `cursorPoint()`, as for the pill.

- Each control of the header sends a command of the protocol that exists: `minimise`, `close`, `layer`, `lock`, or the reset of the panel. Do not add a second path for them.

- The click wait of the window button is 300 ms. Make the rule of the clicks a pure function that a test can call.

- The size in the window data is the size of the page. The window is 28 points higher.

- The header page keeps a CSP with no script, as the bar page does.

- Use the Lucide shapes of `window_manager.provisional` as inline SVG, as the bar page does today.

- Remove the code of the pill and of the wide pill that the header replaces. Keep the chip.

## Look Before You Build `wm.header.look_before_you_build`

The research of 2026-12-09 is in `window_manager.checked`. The native window buttons of macOS take too much space for small widgets. Thus the operator chose a header of the app. Reuse the bar view, its IPC channel, the hover check, the drag of Electron main, and the native menu of a small window. If you find code that fits better, write one line about it in the PR body.

## The check `wm.header.check`

1. Change the code in the files of `wm.header.files`.

2. Add the vitest cases of the plan row to `apps/desktop/tests/berberine-window-bar.spec.ts`.

3. Change `checkWm` and the pill steps of `DSH_SMOKE_MAIN` in `tools/smoke-desktop.mjs` to the steps of the plan row.

4. Change the size text in `berberine/mcp/src/library-guide.ts`, `berberine/mcp/widget/template/src/index.ts`, and `berberine/mcp/widget/widget.d.ts`. Give the height of the header, and tell agents that the header shows the title.

5. Change `CLAUDE.md`: the sentences about the pill in `head.status`, and the items `DSH_SMOKE_WM` and `DSH_SMOKE_MAIN` in `head.checks`.

6. Run these commands, and capture each exit code:

   - `corepack pnpm run build:artifacts`

   - `corepack pnpm run build:web`

   - `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`

   - `corepack pnpm run typecheck`

   - `corepack pnpm run lint`

   - `corepack pnpm exec vitest run apps/desktop/tests`

   - `corepack pnpm exec vitest run --root berberine/shell`

   - `node tools/widget-kit-imports.mjs`

   - `node tools/widgets-mcp.mjs`

   - `node tools/name-check.mjs`

7. Run the plan mutant against vitest. The vitest run must fail. Restore the code.

8. Follow `wm.header.runs`, and run `DSH_SMOKE_WM=1`, `DSH_SMOKE_MAIN=1`, and `DSH_SMOKE_WINDOWS=1`. Run the plan mutant against `DSH_SMOKE_WM=1`. It must fail at the step of the double click. Restore the code.

9. Commit, push, and open the PR as `docs/tasks/README.md` says. Its title starts with `wm.header:`. Do not merge it.

## App runs `wm.header.runs`

- Before each app run or smoke run, call the MCP tool `widget_call` with slug `smoke-queue` and action `status` (server `berberine`).

- If `allowed` and `noAsk` are both true, start the run.

- If `allowed` is true and `noAsk` is false, stop and report, so that the parent session can ask the operator.

- If `allowed` is false, start no run. The widget holds the lock, so the lock loop waits.

- Never call `allow`, `block`, `addWindow`, or `removeWindow`.

- Before each run, take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`. After the run, remove it with `rmdir /tmp/berberine-smoke.lock`.

- Before each run, check the screen with `ioreg -n Root -d1 | grep -c '"CGSSessionScreenIsLocked"=Yes'`. If the result is 1, stop and report.

- After each run, run `pgrep -f <worktree path>`, stop each process that it finds, and check again after 30 s.

- A run that fails under load gets one more run.

## Files you can change `wm.header.files`

- `apps/desktop/src/berberine-window-bar.ts`, `apps/desktop/src/berberine-window-bar-protocol.ts`, `apps/desktop/src/preload-widget-bar.ts`, and `apps/desktop/src/berberine-windows.ts`

- `apps/desktop/tests/`

- `tools/smoke-desktop.mjs`

- The title row of the shared shell in `berberine/shell/src/`

- `berberine/mcp/src/library-guide.ts`, `berberine/mcp/widget/template/src/index.ts`, and `berberine/mcp/widget/widget.d.ts`: only the text about the header

- `CLAUDE.md`: only the lines of `wm.header.check`

Do not change the docs, the Electron version, or the pnpm version. If you must change another file, stop and report why.

## Report `wm.header.report`

Report in 150 words or fewer. Give the PR link, the head commit, and each command with its exit code. Also give each mutant result and each open question. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not start background sub-agents.
