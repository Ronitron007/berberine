# Task `first_run.seen`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `first_run.seen.goal`

Implement the unit `first_run.seen` of `docs/plans/first-run.md`. Cover `first_run.connect.seen` of `docs/specs/first-run.md`.

## Setup `first_run.seen.setup`

| Item | Value |
|---|---|
| Base | `origin/main` when the unit starts. The brief gives the SHA. |
| Branch | `rohan/first-run-seen` |
| Worktree | `.worktrees/rohan-first-run-seen` |
| Temporary files | `$TMPDIR/berberine-first-run-seen/` |

Read these files before you edit code:

- `CLAUDE.md`, and the [product direction](../specs/product-direction.md)

- `docs/specs/first-run.md` and `docs/plans/first-run.md`

- `docs/specs/connect.md`

- `berberine/mcp/src/index.ts`: the class `McpSettingsService`, the map `lastRequestAt`, and the token handshake that sets it

- `berberine/widget-main/src/index.ts`: the query `connectApps`

- `berberine/shell/src/main-widget/connect.tsx`

- `tools/connect-adapter.mjs`

## Facts `first_run.seen.facts`

- The map `lastRequestAt` lives only in memory. It holds at most `MAX_LAST_REQUEST_NAMES` names.

- The page derives the state of a row in `connectState`. The rule `calledSinceAdd` must stay.

- `berberine-check` is the agent name of the check of `first_run.connect.check`. This unit already gives it no time, so the unit `first_run.check` needs no change in the server.

## Check `first_run.seen.check`

1. `corepack pnpm run build:artifacts`

2. `node tools/connect-adapter.mjs`, with the new step: a call time for `test-app` stays after a host restart on the same `DSH_HOME`, and `--app berberine-check` gets no time.

3. `corepack pnpm exec vitest run --root berberine/shell`

4. The three replay scripts.

5. The mutant of the plan: keep the times only in memory. Step 2 must fail. Revert the mutant.

## Rules `first_run.seen.rules`

- Look Before You Build (`tasks.protocol.look_before_you_build`). Search this repository first, then maintained packages. Record the search in the PR body.

- Do not edit `CLAUDE.md`, except the parts `head.status` and `head.checks` that your change makes wrong.

- Do not start background sub-agents.

- Before you change a file that the widget state models cover, read the skill `widget-state-models`.

- Run the replay scripts of the MCP server, because the unit changes `@berberine/mcp` or the main widget: `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`.

- Before a run that starts the app, follow the rule of `smoke-queue` in `head.commands` of `CLAUDE.md`. Never quit or restart `/Applications/berberine.app`.

- The disk has little free space. Remove your build outputs in `$TMPDIR` when the unit ends.

- Capture the exit code of each check. Commit only when each exit code is 0. Push normally. Never force-push.
