# Task `first_run.wizard`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `first_run.wizard.goal`

Implement the unit `first_run.wizard` of `docs/plans/first-run.md`. Cover `first_run.wizard.steps` and `first_run.wizard.examples` of `docs/specs/first-run.md`, and the writes of the record of `first_run.wizard.first_start`.

## Setup `first_run.wizard.setup`

| Item | Value |
|---|---|
| Base | `origin/main` when the unit starts. The brief gives the SHA. |
| Branch | `rohan/first-run-wizard` |
| Worktree | `.worktrees/rohan-first-run-wizard` |
| Temporary files | `$TMPDIR/berberine-first-run-wizard/` |

Read these files before you edit code:

- `CLAUDE.md`, and the [product direction](../specs/product-direction.md)

- `docs/specs/first-run.md` and `docs/plans/first-run.md`

- `docs/specs/connect.md`

- `berberine/shell/` with its Vite config and the entry `main.html`

- `berberine/shell/src/main-widget/`, with `connect.tsx` after the units `first_run.agents` and `first_run.custom`

- `berberine/widget-main/src/index.ts`

- `docs/specs/design.md` for the looks

- `docs/specs/main-widget.md`, the parts `main_widget.panel` and `main_widget.refresh`

## Facts `first_run.wizard.facts`

- The setup window loads `setup.html` from the widget origin of `main`. That origin forwards only `/api/widgets/main/` to the host. The page thus reaches the host only through the queries and the actions of `main`.

- The step Try it needs to see a new widget. The query `widgets` of `main` gives the list of widgets. Note the slugs when the step starts, and read the query again on each `data` frame.

- The row and the search of the Connect tab exist. Reuse them in the steps. Do not copy them.

- This unit does not open a window. The unit `first_run.window` does.

## Check `first_run.wizard.check`

1. `corepack pnpm run build:artifacts` and `corepack pnpm run build:web`

2. `corepack pnpm exec vitest run --root berberine/shell`, with the wizard spec of the plan.

3. `node tools/widgets-main.mjs`, with a step for the record writes of the wizard.

4. The three replay scripts.

5. The mutant of the plan: go from Connect to Try it right after the write. Step 2 must fail. Revert the mutant.

6. Save one screenshot of each step from jsdom or from a Vite preview in `$TMPDIR/berberine-first-run/`, and look at each one before you open the PR.

## Rules `first_run.wizard.rules`

- Look Before You Build (`tasks.protocol.look_before_you_build`). Search this repository first, then maintained packages. Record the search in the PR body.

- Do not edit `CLAUDE.md`, except the parts `head.status` and `head.checks` that your change makes wrong.

- Do not start background sub-agents.

- Before you change a file that the widget state models cover, read the skill `widget-state-models`.

- Run the replay scripts of the MCP server, because the unit changes `@berberine/mcp` or the main widget: `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`.

- Before a run that starts the app, follow the rule of `smoke-queue` in `head.commands` of `CLAUDE.md`. Never quit or restart `/Applications/berberine.app`.

- The disk has little free space. Remove your build outputs in `$TMPDIR` when the unit ends.

- Capture the exit code of each check. Commit only when each exit code is 0. Push normally. Never force-push.
