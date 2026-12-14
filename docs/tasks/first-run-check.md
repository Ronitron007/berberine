# Task `first_run.check`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `first_run.check.goal`

Implement the unit `first_run.check` of `docs/plans/first-run.md`. Cover `first_run.connect.drift` and `first_run.connect.check` of `docs/specs/first-run.md`.

## Setup `first_run.check.setup`

| Item | Value |
|---|---|
| Base | `origin/main` when the unit starts. The brief gives the SHA. |
| Branch | `rohan/first-run-check` |
| Worktree | `.worktrees/rohan-first-run-check` |
| Temporary files | `$TMPDIR/berberine-first-run-check/` |

Read these files before you edit code:

- `CLAUDE.md`, and the [product direction](../specs/product-direction.md)

- `docs/specs/first-run.md` and `docs/plans/first-run.md`

- `docs/specs/connect.md`

- `berberine/widget-main/src/connect/`, with `model.ts` and the method `command` of each writer

- `berberine/widget-main/src/index.ts`: `connectApps` and `startConnectChange`

- `berberine/shell/src/main-widget/connect.tsx` and `schema.ts`

- `berberine/mcp/src/adapter.ts`: the exit codes and the error answers

- `tools/widgets-main.mjs`

## Facts `first_run.check.facts`

- Each writer has `command()`, which gives the command of the entry now. The query `connectApps` does not give it yet.

- Electron main writes the fixed path at each start (`connect.path`). A CLI host does not write it, so the check of `checkAdapter` in `tools/widgets-main.mjs` writes its own stub paths.

- `checkAdapter` must not hold the mutation queue of `main` for 15 s. Use the pattern of `connect.wizard.async`: start the check, answer at once, and give the result in `connectApps` or in a query of its own.

## Check `first_run.check.check`

1. `corepack pnpm run build:artifacts`

2. `node tools/widgets-main.mjs`, with the new steps for `checkAdapter`: the real adapter through a written fixed path gives `ok`, a missing path gives `adapter-missing`, a file with mode 0644 gives `adapter-not-executable`, and a stub that never answers gives `no-answer` in at most 16 s.

3. `corepack pnpm exec vitest run --root berberine/shell`, with a spec of the state rules. An entry of another path gives Needs repair, also after a call.

4. The three replay scripts.

5. The mutant of the plan: make the state rules skip the command. Step 3 must fail. Revert the mutant.

## Rules `first_run.check.rules`

- Look Before You Build (`tasks.protocol.look_before_you_build`). Search this repository first, then maintained packages. Record the search in the PR body.

- Do not edit `CLAUDE.md`, except the parts `head.status` and `head.checks` that your change makes wrong.

- Do not start background sub-agents.

- Before you change a file that the widget state models cover, read the skill `widget-state-models`.

- Run the replay scripts of the MCP server, because the unit changes `@berberine/mcp` or the main widget: `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`.

- Before a run that starts the app, follow the rule of `smoke-queue` in `head.commands` of `CLAUDE.md`. Never quit or restart `/Applications/berberine.app`.

- The disk has little free space. Remove your build outputs in `$TMPDIR` when the unit ends.

- Capture the exit code of each check. Commit only when each exit code is 0. Push normally. Never force-push.
