# Task `main.start_signal`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `main.start_signal.goal`

Implement the unit `main.start_signal` of `docs/plans/main-widget.md`. The rule is `main_widget.menu_bar.start` of `docs/specs/main-widget.md`. A first load of the panel that fails or stops must not show the fatal dialog. The operator gave a yes for this fix on 2026-12-09.

## Setup `main.start_signal.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the docs PR of this unit merges. The brief gives the SHA. |
| Branch | `rohan/menu-bar-start-signal` |
| Temporary files | `$TMPDIR/berberine-main-start-signal/` |

## Read first `main.start_signal.read`

- `docs/specs/main-widget.md`: `main_widget.menu_bar.start` and `main_widget.smoke_main_flaky`.

- `apps/desktop/src/berberine-menu-bar.ts`.

- `apps/desktop/tests/berberine-menu-bar.spec.ts`.

- The `appReady` and `createWindow` functions in `lib/index.mjs` of `electron-menubar` 11.1.1.

## Steps `main.start_signal.steps`

1. Add the cases of the plan row to `berberine-menu-bar.spec.ts`.

2. Run `corepack pnpm exec vitest run apps/desktop/tests/berberine-menu-bar.spec.ts`. The new cases must fail on the base.

3. In `berberine-menu-bar.ts`, clear the start deadline at `before-load`.

4. In the same file, start the first start at the first `did-finish-load` of the panel.

5. In `tools/smoke-desktop.mjs`, replace the field `started` of `menuBarReadDeclaration`. The start step must read the origin of the main frame of the panel (`main_widget.menu_bar.start`). `DesktopMenuBar` has no listener of `ready` after this unit.

6. Run `corepack pnpm exec vitest run apps/desktop/tests`. It must exit with 0.

7. Run the mutant of the plan row. The check must fail. Restore the code.

8. Run `DSH_SMOKE_MAIN=1` and `DSH_SMOKE_CONNECT=1` as `CLAUDE.md` says in `head.commands`. Ask the widget `smoke-queue` first. Each run must exit with 0.

9. Commit, push, and open the PR as `docs/tasks/README.md` says.

## Files you can change `main.start_signal.files`

- `apps/desktop/src/berberine-menu-bar.ts`

- `apps/desktop/tests/berberine-menu-bar.spec.ts`

- `tools/smoke-desktop.mjs`: only `menuBarReadDeclaration` and the start step of `checkMain`

Do not change the docs, the Electron version, or the pnpm version.

## Report `main.start_signal.report`

Report in 200 words or fewer. Give the PR link and each check with its exit code. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
