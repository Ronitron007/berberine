# Task `sw.panel`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `sw.panel.goal`

Implement the unit `sw.panel` of `docs/plans/switcher.md`. A press of ⌃⌘→ opens the widget switcher. The operator holds ⌃⌘, presses → or ← to move the selection, and releases ⌃⌘ to open the widget of the selection.

## Setup `sw.panel.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file |
| Branch | `rohan/sw-panel` |
| Worktree | `.worktrees/rohan-sw-panel` |
| Temporary files | `$TMPDIR/berberine-sw-panel/` |

## Read first `sw.panel.read`

- `CLAUDE.md`: `head.rules`, `head.checks`, and `head.smoke_queue`.

- `docs/specs/switcher.md`: each part except `switcher.auto_minimise`, `switcher.settings`, and `switcher.errors`.

- `docs/explore/widget-system/dock-spaces-switcher.md`: `dock_spaces.results` and `dock_spaces.cases.paths`. The results give the measured behaviour of a `panel` window and of the keys.

- `docs/specs/window-manager.md`: `window_manager.shortcuts`.

- `docs/specs/dock.md`: `dock.window.items`.

- `apps/desktop/src/berberine-shortcuts.ts`, `berberine-shortcut-keys.ts`, `berberine-windows.ts`, `berberine-window-front.ts`, `berberine-dock.ts`, `berberine-dock-protocol.ts`, and `main.ts`.

- `berberine/shell/dock.html`, `berberine/shell/vite.config.ts`, and `berberine/shell/src/dock/dock.tsx`.

## Rules `sw.panel.rules`

- Follow the spec parts of `sw.panel.read`. The unit does not build `switcher.auto_minimise` or `switcher.settings`.

- The next key is `Control+Command+Right`, and the back key is `Control+Command+Left`. The operator changed them from ⌃⌥Tab on 2026-12-16. Tab does nothing in the switcher. In this unit, the keys are fixed. The unit `sw.key_setting` makes them a setting.

- The switcher window is a `BrowserWindow` of the type `panel`. Make it once, and keep it hidden between uses.

- The switcher page is a new entry of the shell, `switcher.html`, as `dock.html` is. Use the look of an item of the dock for each item.

- Electron main keeps the focus order in memory, from the `focus` event of each widget window.

- A pick uses `openFromDock` for a widget in the dock. It uses the path of `frontWindow` for a widget that is open on screen. Each pick makes berberine the active app, as `openFromDock` does with `app.focus({ steal: true })`.

- The page reads the release from the `keyup` events of Control and Command. It sends the pick to Electron main through its own channel of the preload.

- Check the first open point of `switcher.open` before the rest of the work. A press while the switcher has the keys must move the selection one time only. Write the result in the PR body.

- Do the live check of `switcher.plan.units` by hand with the real keys, if the `smoke-queue` grants a run. Write the result in the PR body.

- For each app or smoke run, file a ticket as `head.smoke_queue` says. Do not run `mkdir` or `rmdir` on the lock.

- Do not start background sub-agents.

## Look Before You Build `sw.panel.look_before_you_build`

The research is done. `switcher.research` and `dock_spaces.facts.prior_art` list each package and app that the research checked. No package fits, because each global key hook needs Accessibility. `globalShortcut`, the dock page, and the open paths already exist. The unit adds no package. If you find a part that fits, use it, and write one line in the PR body that says why.

## Check `sw.panel.check`

The check of the row `sw.panel` in `docs/plans/switcher.md`:

- `corepack pnpm exec vitest run apps/desktop/tests` with the new spec `apps/desktop/tests/berberine-switcher.spec.ts`

- `DSH_SMOKE_SWITCHER=1 node tools/smoke-desktop.mjs`, with a granted ticket

- `corepack pnpm run build:artifacts` and `corepack pnpm run build:check`

Show that each mutant of the row fails the check. Write the mutant runs in the PR body.

## Files `sw.panel.files`

- `apps/desktop/src/berberine-switcher.ts`, `berberine-switcher-protocol.ts`, and a preload for the switcher page if the dock pattern needs one

- `apps/desktop/src/berberine-windows.ts`, `berberine-shortcuts.ts`, and `main.ts`

- `apps/desktop/tests/berberine-switcher.spec.ts`

- `berberine/shell/switcher.html`, `berberine/shell/vite.config.ts`, and `berberine/shell/src/switcher/`

- `tools/smoke-desktop.mjs`, and a new helper `tools/smoke-switcher.mjs` if the check is long

- `CLAUDE.md`: add `switcher.md` (`switcher`) to `head.map`, the flag `DSH_SMOKE_SWITCHER` to `head.checks`, and its command to `head.commands`
