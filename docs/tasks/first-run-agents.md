# Task `first_run.agents`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `first_run.agents.goal`

Implement the unit `first_run.agents` of `docs/plans/first-run.md`. Cover `first_run.agents.named` and `first_run.agents.search` of `docs/specs/first-run.md`.

## Setup `first_run.agents.setup`

| Item | Value |
|---|---|
| Base | `origin/main` when the unit starts. The brief gives the SHA. |
| Branch | `rohan/first-run-agents` |
| Worktree | `.worktrees/rohan-first-run-agents` |
| Temporary files | `$TMPDIR/berberine-first-run-agents/` |

Read these files before you edit code:

- `CLAUDE.md`, and the [product direction](../specs/product-direction.md)

- `docs/specs/first-run.md` and `docs/plans/first-run.md`

- `docs/specs/connect.md`

- `berberine/widget-main/src/connect/`, with `safe-edit.ts`, `common.ts`, and the vitest specs of the writers

- `berberine/shell/src/main-widget/connect.tsx`

- The part `first_run.research` of the spec. The research notes of the session are a source of paths. The package `add-mcp` 2.8.0 has a table of agent paths that you may read.

## Facts `first_run.agents.facts`

- The package `yaml` 2.9.0 is in the pnpm store of the workspace. Add it to `@berberine/widget-main` at that exact version. Use `parseDocument` and the document API, so the comments stay.

- `jsonWriter` of `common.ts` edits the key `mcpServers`. Zed needs the key `context_servers`. Make the key a field of `JsonWriterSpec`, and keep the old default.

- Hermes honours `HERMES_HOME`. Add it to `ConnectEnv` the way `codexHome` works.

- Do not write a real config of the operator in a test. Each spec uses a temporary home folder.

## Check `first_run.agents.check`

1. `corepack pnpm run build:artifacts`

2. `corepack pnpm exec vitest run` on the specs of `@berberine/widget-main`, with the new writer specs of the plan.

3. `corepack pnpm exec vitest run --root berberine/shell`, with a spec of the search and the order.

4. The three replay scripts.

5. The mutant of the plan: make the Hermes writer write `JSON.stringify` of the parsed object. Step 2 must fail. Revert the mutant.

## Rules `first_run.agents.rules`

- Look Before You Build (`tasks.protocol.look_before_you_build`). Search this repository first, then maintained packages. Record the search in the PR body.

- Do not edit `CLAUDE.md`, except the parts `head.status` and `head.checks` that your change makes wrong.

- Do not start background sub-agents.

- Before you change a file that the widget state models cover, read the skill `widget-state-models`.

- Run the replay scripts of the MCP server, because the unit changes `@berberine/mcp` or the main widget: `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`.

- Before a run that starts the app, follow the rule of `smoke-queue` in `head.commands` of `CLAUDE.md`. Never quit or restart `/Applications/berberine.app`.

- The disk has little free space. Remove your build outputs in `$TMPDIR` when the unit ends.

- Capture the exit code of each check. Commit only when each exit code is 0. Push normally. Never force-push.
