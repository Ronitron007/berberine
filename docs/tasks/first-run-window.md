# Task `first_run.window`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `first_run.window.goal`

Implement the unit `first_run.window` of `docs/plans/first-run.md`. Cover `first_run.wizard.window`, `first_run.wizard.first_start`, and `first_run.wizard.reopen` of `docs/specs/first-run.md`.

## Setup `first_run.window.setup`

| Item | Value |
|---|---|
| Base | `origin/main` when the unit starts. The brief gives the SHA. |
| Branch | `rohan/first-run-window` |
| Worktree | `.worktrees/rohan-first-run-window` |
| Temporary files | `$TMPDIR/berberine-first-run-window/` |

Read these files before you edit code:

- `CLAUDE.md`, and the [product direction](../specs/product-direction.md)

- `docs/specs/first-run.md` and `docs/plans/first-run.md`

- `docs/specs/connect.md`

- `apps/desktop/src/berberine-menu-bar.ts`, with `firstStart` and `PANEL_CONNECT_TAB_EVENT`

- `apps/desktop/src/main.ts`, where it gives `connectSeen` to the menu bar

- `apps/desktop/src/berberine-origin.ts`

- `tools/smoke-desktop.mjs`, the parts of `DSH_SMOKE_CONNECT` and `DSH_SMOKE_MAIN`

- `apps/desktop/tests/`

## Facts `first_run.window.facts`

- Each smoke run writes the marker `connect-seen` before the app starts. With this unit, each smoke run instead sets `BERBERINE_FIRST_RUN=off`, except `DSH_SMOKE_FIRST_RUN`. `DSH_SMOKE_CONNECT` must keep its check of the Connect tab, but no longer its check of the first open.

- `DSH_SMOKE_MAIN` checks that the Dock has no icon. The Dock icon shows only while the setup window shows.

- `app.dock.show()` and `app.dock.hide()` change the Dock icon of an app with `LSUIElement`. Check the effect in the smoke, not only the call.

## Check `first_run.window.check`

1. `corepack pnpm run build:artifacts` and `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`

2. `corepack pnpm exec vitest run apps/desktop/tests`

3. `DSH_SMOKE_FIRST_RUN=1 node tools/smoke-desktop.mjs`, as `first_run.checks` and the plan say.

4. `DSH_SMOKE_CONNECT=1 node tools/smoke-desktop.mjs` and `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs`, because the first start changes.

5. The mutant of the plan: open the window at each start. Step 3 must fail. Revert the mutant.

6. Look at each screenshot of `$TMPDIR/berberine-first-run/` before you open the PR.

## Rules `first_run.window.rules`

- Look Before You Build (`tasks.protocol.look_before_you_build`). Search this repository first, then maintained packages. Record the search in the PR body.

- Do not edit `CLAUDE.md`, except the parts `head.status` and `head.checks` that your change makes wrong.

- Do not start background sub-agents.

- Before you change a file that the widget state models cover, read the skill `widget-state-models`.

- Run the replay scripts of the MCP server, because the unit changes `@berberine/mcp` or the main widget: `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`.

- Before a run that starts the app, follow the rule of `smoke-queue` in `head.commands` of `CLAUDE.md`. Never quit or restart `/Applications/berberine.app`.

- The disk has little free space. Remove your build outputs in `$TMPDIR` when the unit ends.

- Capture the exit code of each check. Commit only when each exit code is 0. Push normally. Never force-push.
