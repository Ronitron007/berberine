# Task `first_run.custom`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `first_run.custom.goal`

Implement the unit `first_run.custom` of `docs/plans/first-run.md`. Cover `first_run.agents.custom` of `docs/specs/first-run.md`.

## Setup `first_run.custom.setup`

| Item | Value |
|---|---|
| Base | `origin/main` when the unit starts. The brief gives the SHA. |
| Branch | `rohan/first-run-custom` |
| Worktree | `.worktrees/rohan-first-run-custom` |
| Temporary files | `$TMPDIR/berberine-first-run-custom/` |

Read these files before you edit code:

- `CLAUDE.md`, and the [product direction](../specs/product-direction.md)

- `docs/specs/first-run.md` and `docs/plans/first-run.md`

- `docs/specs/connect.md`

- `berberine/widget-main/src/index.ts` and `berberine/widget-main/src/connect/`

- `berberine/shell/src/main-widget/connect.tsx` and the `CopyButton` of `settings.tsx`

- `berberine/mcp/src/adapter.ts`: the rule of the value of `--app`

- `tools/widgets-main.mjs`

## Facts `first_run.custom.facts`

- The adapter and the host take any agent name of 1 to 64 printable ASCII characters. The custom ID needs no change in `@berberine/mcp`.

- A custom agent has no writer. Its row has no Connect button. A copy is the approval.

- The record `custom-agents.json` is written by the main widget only, in one rename.

## Check `first_run.custom.check`

1. `corepack pnpm run build:artifacts`

2. `corepack pnpm exec vitest run --root berberine/shell`, with a spec of the custom ID rule and the two forms.

3. `node tools/widgets-main.mjs`, with the new steps: add two custom agents, send `tools/list` through the adapter with the ID of one, and read its call time in `connectApps`. The other row must have no time. Forget must remove the record.

4. The three replay scripts.

5. The mutant of the plan: give each custom agent the ID `custom`. Step 3 must fail. Revert the mutant.

## Rules `first_run.custom.rules`

- Look Before You Build (`tasks.protocol.look_before_you_build`). Search this repository first, then maintained packages. Record the search in the PR body.

- Do not edit `CLAUDE.md`, except the parts `head.status` and `head.checks` that your change makes wrong.

- Do not start background sub-agents.

- Before you change a file that the widget state models cover, read the skill `widget-state-models`.

- Run the replay scripts of the MCP server, because the unit changes `@berberine/mcp` or the main widget: `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`.

- Before a run that starts the app, follow the rule of `smoke-queue` in `head.commands` of `CLAUDE.md`. Never quit or restart `/Applications/berberine.app`.

- The disk has little free space. Remove your build outputs in `$TMPDIR` when the unit ends.

- Capture the exit code of each check. Commit only when each exit code is 0. Push normally. Never force-push.
