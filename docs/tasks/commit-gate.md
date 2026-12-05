# Task `commit.gate`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `commit.gate.goal`

Implement the unit `commit.gate` of `docs/plans/commit-at-end.md`. The stand-in for the service `widgets` in the test gate must obey `commit_at_end.gate`. Then a gate run tests the behavior of the host.

## Setup `commit.gate.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. Write its SHA in the PR, in the section `Base`. |
| Branch | `rohan/commit-gate` |
| Worktree | `.worktrees/rohan-commit-gate` |
| Temporary files | `$TMPDIR/deepwidgets-commit-gate/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/commit-at-end.md`: `commit_at_end.rules`, `commit_at_end.gate`, and `commit_at_end.acceptance`. The spec is the authority for each rule.

- `docs/plans/commit-at-end.md`: the row `commit.gate` and `commit_at_end.plan.files`

- `deepwidgets/mcp/src/testrun-child.ts`, all parts

- `deepwidgets/mcp/src/creation.ts`: the code that starts the child and reads its report

- `tools/widgets-test-gate.mjs` and `tools/fixtures/page-widget.mjs`

- `deepwidgets/widgets/src/index.ts`: `slot` and `update`, for the use of `AsyncLocalStorage`

## Look Before You Build `commit.gate.look`

Search for code that already does the job before you write new code. Start with the runtime code of the unit `commit.runtime`, if `origin/main` has it. If you write a part from scratch, write one line in the PR body that says why.

## Scope `commit.gate.scope`

You can change these files:

- `deepwidgets/mcp/src/testrun-child.ts`: `StandInWidgets` and `callAction`

- `tools/widgets-test-gate.mjs`: the new cases

- `tools/fixtures/commit-gate-widget.mjs`: a new file

- `CLAUDE.md`: only the item `tools/widgets-test-gate.mjs` of `head.checks`

These items are out of scope:

- `deepwidgets/widgets/src/index.ts` and each file of the unit `commit.runtime`

- The format of the report of the gate (`TestRunReport`)

- The files under `docs/`

## Rules for the work `commit.gate.rules`

- Follow each rule of `commit_at_end.gate`.

- The fixture widget has three actions, as the row `commit.gate` of the plan says.

- Keep the stall rule of the gate. The cases of `widget_phase2.creation.stall` in `tools/widgets-test-gate.mjs` must still pass.

## Check `commit.gate.check`

The check is the row `commit.gate` of `docs/plans/commit-at-end.md`.

After the change, run its mutant. Make the stand-in write its state map at each `w.update`. Then run `node tools/widgets-test-gate.mjs`. The second action must give `threw`, and the check must fail. Remove the mutant.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run typecheck
corepack pnpm run lint
node tools/widgets-test-gate.mjs
WIDGETS_CREATE_DESKTOP=0 node tools/widgets-create.mjs
node tools/widgets-install-replay.mjs
node tools/widgets-action-replay.mjs
node tools/widgets-crash-replay.mjs
node tools/canvas.mjs
```

`tools/widgets-action-replay.mjs` fails on `main` until the unit `commit.runtime` merges, only if that unit is not in your base. Run it on the base too, and compare.

`lint` on `main` can fail with errors in files that this unit does not change. Run `lint` on the base too. Write each error that the base also has under `Findings`.

## Machine lock `commit.gate.lock`

`tools/widgets-test-gate.mjs` starts no host. Each other `node tools/...` command above starts a host. Do these steps for each of those:

1. Take the lock with `until mkdir /tmp/deepwidgets-smoke.lock 2>/dev/null; do sleep 15; done`.

2. Run the command, and capture its exit code.

3. Remove the lock with `rmdir /tmp/deepwidgets-smoke.lock`.

## Pull request `commit.gate.pr`

Follow `tasks.protocol.pull_request`. The title is `commit.gate: the test gate stand-in commits at the end of a call`. In `Findings`, give these items:

- The result of the mutant run

- Each fact of `CLAUDE.md` outside the item that you can change, that this unit makes wrong

The PR merges after the unit `commit.runtime`. Do not merge it.

## Report `commit.gate.report`

Report in at most 200 words. Give the PR link or the stop reason, each check with its exit code, and each open question.
