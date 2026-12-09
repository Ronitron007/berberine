# Task `wm.shortcuts`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `wm.shortcuts.goal`

Implement the unit `wm.shortcuts` of `docs/plans/window-manager.md`. Two global keys act on the widget windows from any app. ⌃⌥⌘B brings each open window in front of the other apps. ⌃⌥⌘M minimises each open window. The operator can change each key in the Settings tab of `main`.

## Setup `wm.shortcuts.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file. The brief gives the SHA. |
| Branch | `rohan/wm-shortcuts` |
| Worktree | The worktree that the brief gives |
| Temporary files | `$TMPDIR/berberine-wm-shortcuts/` |

Do these steps first:

1. Open a shell in the worktree.

2. Run `git fetch origin` and `git status`.

3. If `HEAD` is not the base SHA of the brief, run `git reset --hard <base SHA>`.

4. Make the branch `rohan/wm-shortcuts` at the base SHA.

## Read first `wm.shortcuts.read`

- `CLAUDE.md`: `head.what`, `head.rules`, `head.checks` (the items `DSH_SMOKE_MAIN` and `DSH_SMOKE_WM`), `head.commands`, and the smoke lock.

- `docs/specs/product-direction.md` at the base. Write its revision in the PR body.

- `docs/specs/window-manager.md`: `window_manager.pill`, `window_manager.route`, `window_manager.shortcuts` with each subsection, `window_manager.errors`, `window_manager.provisional`, and `window_manager.open`.

- `docs/specs/main-widget.md`: `main_widget.settings`.

- `docs/plans/window-manager.md`: the row `wm.shortcuts`.

- `apps/desktop/src/berberine-windows.ts`: `minimiseChosen`, `present`, and `closeChosen`.

- `apps/desktop/src/berberine-login-item.ts`, and the login item path in `apps/desktop/src/host-process.ts` and `apps/desktop/src/main.ts`.

- `apps/desktop/src/keyboard.ts`: `menuAccelerator`.

- `packages/client/shortcuts/src/binding.ts`: `normalizeBinding` and `presentBinding`.

- `berberine/widget-main/src/index.ts`: the Settings tab program, the query `settings`, and the login item actions.

- `berberine/shell/src/main-widget/settings.tsx` and `berberine/shell/src/main-widget/library.tsx`: `LaunchAtLogin`.

- `tools/smoke-desktop.mjs`: `checkMain`, `checkWm`, and their hooks.

## Rules `wm.shortcuts.rules`

- Electron main owns the keys. Only Electron main calls `globalShortcut`. The host and the pages register no key.

- Minimise all calls `minimiseChosen(slug, true)` for each shown window that is not minimised. Do not add a second path to minimise a window.

- Bring all to front writes no window data, and it does not change the front app. Never call `show()`, `focus()`, or `app.focus()` in it.

- Neither shortcut touches a hidden window, a minimised window, a chip, or the panel.

- Electron main checks each new key (`window_manager.shortcuts.keys`). Do not trust a check in the page.

- Electron main is the only writer of the shortcut file. Write it in one rename, as `writeFileAtomic` of `@deepseek-ai/dsh-atomic-write` does. Never write a file that does not parse.

- A recording always ends. Resume the shortcuts at a new key, at Escape, and at the close of the panel. Also resume them at the end of the page, and after 30 s.

- Only macOS registers keys in this unit. On another platform, the section says that the shortcuts need macOS.

- Unregister each key at the quit of the app.

- Do not change the bar, the chip, or the pill. Other sessions change them at the same time.

## Look Before You Build `wm.shortcuts.look_before_you_build`

The research of 2026-12-09 is in `window_manager.shortcuts.parts` and `window_manager.checked`. Use these parts:

- `globalShortcut` of Electron 44.7.0, with `setSuspended` for the recording.

- `normalizeBinding` and `presentBinding` of `@deepseek-ai/dsh-client-shortcuts/protocol` for the key label. Make the accelerator as `menuAccelerator` does.

- `minimiseChosen` of `DesktopWidgetWindows`.

- The login item path of the host for the IPC message `berberine-shortcuts`.

- `useHotkeyRecorder` of `@tanstack/react-hotkeys` for the recording, if the spike shows that it fits. Else write a `keydown` handler, and write one line in the PR body that says why.

The DSH shortcut service and `keybindings.json` are not a fit. They act only in the focused DSH window. If you find code that fits better, write one line about it in the PR body.

## Phase `wm.shortcuts.spike`

This phase starts Electron windows on the screen. Thus it follows the smoke queue rules of `CLAUDE.md`, as an app run.

1. Write a spike script in `$TMPDIR/berberine-wm-shortcuts/`. Run it with the Electron of the repository.

2. In the spike, let a second process be the front app. Show a window of the layer `normal` behind the window of that process. Try `moveTop()`, `showInactive()`, and a short `setAlwaysOnTop(true)`. For each one, record two facts. The first fact is whether `CGWindowListCopyWindowInfo` has the window above the other window. The second fact is whether the second process is still the front app.

3. In the spike, let a second process register `Control+Alt+Command+J`. Then call `globalShortcut.register` for the same key, and record the result.

4. If no call of step 2 passes both facts, stop and report. If `register` of step 3 gives true, stop and report.

5. Check `useHotkeyRecorder` in a small page. Press ⌃⌥⌘B and ⌥⇧K, and record the code and the modifiers that it gives. Press Escape, and record if the recording stops.

6. Write the results in the PR body, with the labels of the root `CLAUDE.md`.

## Phase `wm.shortcuts.build`

Do not start the app or a smoke run in this phase.

1. Change the code in the files of `wm.shortcuts.files`.

2. Write `apps/desktop/tests/berberine-shortcuts.spec.ts` with the cases of the plan row. Use stubs of `globalShortcut`, of the windows, and of the file.

3. Add the steps of the plan row to `tools/smoke-desktop.mjs` under the new flag `DSH_SMOKE_KEYS=1`. Do not run them in this phase.

4. Add the `unavailable` case to `tools/widgets-main.mjs`.

5. Change `CLAUDE.md`: add the shortcut line to `head.status`, the item `DSH_SMOKE_KEYS` to `head.checks`, and its command to `head.commands`. Change the order of the Settings sections in the item `DSH_SMOKE_MAIN`.

6. Run these commands. Capture each exit code:

   - `corepack pnpm install --frozen-lockfile`, or `corepack pnpm install` if you add a package

   - `corepack pnpm run build:artifacts`

   - `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`

   - `corepack pnpm run build:check`

   - `corepack pnpm run typecheck`

   - `corepack pnpm run lint`

   - `corepack pnpm exec vitest run apps/desktop/tests`

   - `corepack pnpm exec vitest run --root berberine/shell`

   - `node tools/widgets-main.mjs`

   - `node tools/widgets-seed-refresh.mjs`

   - `node tools/widget-kit-imports.mjs`

   - `node tools/name-check.mjs`

7. Run the vitest mutant of the plan row: Minimise all also minimises a hidden window. The vitest run must fail. Paste the failing lines in the PR body, and restore the code.

8. Commit, push, and open the PR as `docs/tasks/README.md` says. Mark the PR as a draft.

## Phase `wm.shortcuts.smoke`

This phase follows the smoke queue rules of `CLAUDE.md`.

1. Run `DSH_SMOKE_KEYS=1 node tools/smoke-desktop.mjs`.

2. Run `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs`.

3. Run `DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs`.

4. Run `DSH_SMOKE_WINDOWS=1 node tools/smoke-desktop.mjs`.

5. Run the smoke mutant of the plan row: Bring all to front calls `window.show()`. The run of `DSH_SMOKE_KEYS=1` must fail at the step of the front app. Restore the code.

6. Post the results in one PR comment, with the path of `shortcuts.png`. Mark the PR as ready.

## Machine rules `wm.shortcuts.machine`

- Use Node 24.8.0. Use a Bash timeout up to 600000 ms. Run each command in the foreground.

- Before each app run, smoke run, or spike run, take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`. After the run, remove it with `rmdir /tmp/berberine-smoke.lock`. Do not remove a lock that you did not take.

- Before each smoke run, check the screen with `ioreg -n Root -d1 | grep -c '"CGSSessionScreenIsLocked"=Yes'`. If the result is 1, the screen is locked. Then stop and report, and do not count the run.

- Before an install, check the disk with `df -h /System/Volumes/Data`. If less than 5 GB is free, stop and report.

- A run that fails under load gets one more run. An npm `ENOTFOUND` also gets one more run.

- After each run, make sure that no app process of your worktree stays. Run `pgrep -f <worktree path>`, and stop each process that it finds.

- Do not start background sub-agents.

## Files you can change `wm.shortcuts.files`

- `apps/desktop/src/berberine-shortcuts.ts` (new)

- `apps/desktop/src/berberine-windows.ts`: only two new methods for the shortcuts, and the hook of the check

- `apps/desktop/src/main.ts` and `apps/desktop/src/host-process.ts`: only the shortcut path

- `apps/desktop/tests/berberine-shortcuts.spec.ts` (new)

- `berberine/widget-main/src/index.ts`

- `berberine/shell/src/main-widget/settings.tsx` and `berberine/shell/src/main-widget/library.tsx`

- `berberine/shell/package.json` and `pnpm-lock.yaml`, only to add `@tanstack/react-hotkeys`

- `tools/smoke-desktop.mjs`, `tools/widgets-main.mjs`, and a helper of the check in `tools/fixtures/`

- `CLAUDE.md`: only the lines of `wm.shortcuts.build`

Do not change the docs, the Electron version, or the pnpm version. If you must change another file, stop and report why.

## Report `wm.shortcuts.report`

Report in 150 words or fewer. Give the PR link, the head commit, each command with its exit code, each spike result, each mutant result, and each open question. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
