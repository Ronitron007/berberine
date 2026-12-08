# Task `commit.runtime`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `commit.runtime.goal`

Implement the unit `commit.runtime` of `docs/plans/commit-at-end.md`. A mutation call must store its state in one commit when its handler ends with success. A throw or a timeout before the commit point must store nothing. Change the model `action_contract` in the same PR.

## Setup `commit.runtime.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. Write its SHA in the PR, in the section `Base`. |
| Branch | `rohan/commit-runtime` |
| Worktree | `.worktrees/rohan-commit-runtime` |
| Temporary files | `$TMPDIR/deepwidgets-commit-runtime/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/commit-at-end.md`, all parts. It is the authority for each rule.

- `docs/plans/commit-at-end.md`, the row `commit.runtime` and `commit_at_end.plan.files`

- `docs/specs/widget-fv.md`, the part `widget_fv.action`

- `deepwidgets/widgets/src/index.ts`: `Run`, `settleWrites`, `write`, `writeNow`, `update`, `execute`, `runAction`, `call`, `runOnce`, and `remember`

- The spike diff: `git diff 03bdb67d2d e5e9670165`. It is a source of parts, not the authority. The spec differs from it in one rule: the draft starts as a deep copy (`commit_at_end.rules`).

- `.agents/skills/widget-state-models/SKILL.md` and `.agents/skills/widget-state-models/action_contract/ActionContract.tla`. Use the skill `widget-state-models`.

- `tools/widgets-runtime.mjs`, `tools/widgets-mcp.mjs`, and `tools/widgets-action-replay.mjs`

## Look Before You Build `commit.runtime.look`

Search for code that already does the job before you write new code. Start with the spike commit `e5e9670165` and `commit_at_end.look`. If you write a part from scratch, write one line in the PR body that says why.

## Scope `commit.runtime.scope`

You can change these files:

- `deepwidgets/widgets/src/index.ts`: `Run`, `write`, `writeNow`, `update`, `execute`, `runAction`, `runOnce`, and their comments

- `deepwidgets/mcp/src/index.ts`: only the entries `handler-error`, `timeout`, and `timeout-after-write` of `NEXT_STEP`, and the paragraph of `commit_at_end.author.text` in `WIDGET_API_GUIDE`

- `deepwidgets/mcp/widget/widget.d.ts`: only the comments of `WidgetScope.state`, `WidgetScope.update`, and `Widgets.update`

- `tools/widgets-runtime.mjs`, `tools/widgets-mcp.mjs`, and `tools/widgets-action-replay.mjs`

- `.agents/skills/widget-state-models/action_contract/`, `.agents/skills/widget-state-models/check.mjs`, and the `action_contract` rows of `.agents/skills/widget-state-models/SKILL.md`

- `CLAUDE.md`: only the item `tools/widgets-action-replay.mjs` of `head.checks`

These items are out of scope:

- The test gate stand-in `deepwidgets/mcp/src/testrun-child.ts`. The unit `commit.gate` changes it.

- The change kind `call`, the methods `listen` and `listening`, and the tool `widget_await`. The spec `turn_delivery` owns them (`commit_at_end.boundary`).

- Writes to another slug, generator handlers, and each item of `commit_at_end.deferred`

- The files under `docs/`. The unit `commit.docs` changes them.

## Rules for the work `commit.runtime.rules`

- Rewrite each of the 13 assertions of the old rules in the same PR (`commit_at_end.plan.old_assertions`). Do not delete an assertion unless a new assertion checks the rule that takes its place.

- Add a case to `tools/widgets-runtime.mjs` or `tools/widgets-action-replay.mjs` for each row of `commit_at_end.acceptance` that needs a host. The test gate rows belong to `commit.gate`.

- The case "the disk is slow at the commit when the limit passes" uses the slow disk of the replay `late`. The spike never made this path run.

- Change the model as `commit_at_end.models` says. Add the mutants `commit_each_write` and `commit_on_throw` with their configs in `cfg/mut/`. Then change the baseline in `check.mjs` and the rule tables in `SKILL.md`.

- Measure one `structuredClone` of the state of `canvas` after 200 shapes. Write the time and the size of the state under `Findings`.

## Check `commit.runtime.check`

The check is the row `commit.runtime` of `docs/plans/commit-at-end.md`.

After the change, run its mutant. Make `write` send each `w.update` of a call to `writeNow` at once. Then run `node tools/widgets-runtime.mjs` with the machine lock. It must fail on the two-write case. Remove the mutant.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run typecheck
corepack pnpm run lint
node tools/widgets-runtime.mjs
node tools/widgets-mcp.mjs
node tools/widgets-action-replay.mjs
node tools/widgets-install-replay.mjs
node tools/widgets-crash-replay.mjs
node tools/widgets-row-toggle.mjs
node tools/canvas.mjs
node tools/widgets-main.mjs
WIDGETS_CREATE_DESKTOP=0 node tools/widgets-create.mjs
node .agents/skills/widget-state-models/check.mjs run action_contract "$TMPDIR/deepwidgets-commit-runtime/models-1" --mutants
```

Set `STATECHART_RUN` before the last command, as `widget_state_models.rerun` says. Use a new out folder for each model run.

`lint` on `main` can fail with errors in files that this unit does not change. Run `lint` on the base too. Write each error that the base also has under `Findings`.

Under machine load, the watchdog can stop a healthy host. Run a failed host check one more time before you report it.

## Machine lock `commit.runtime.lock`

Each command above that starts a host takes the machine lock. These are each `node tools/...` command. Do these steps for each one:

1. Take the lock with `until mkdir /tmp/deepwidgets-smoke.lock 2>/dev/null; do sleep 15; done`.

2. Run the command, and capture its exit code.

3. Remove the lock with `rmdir /tmp/deepwidgets-smoke.lock`.

## Pull request `commit.runtime.pr`

Follow `tasks.protocol.pull_request`. The title is `commit.runtime: one commit at the end of a mutation call`. In `Findings`, give these items:

- Each changed assertion, with its old name and its new name

- The time of the model runs

- The time and the size of the copy of the `canvas` state

- Each fact of `CLAUDE.md` outside the item that you can change, that this unit makes wrong

## Report `commit.runtime.report`

Report in at most 200 words. Give the PR link or the stop reason, each check with its exit code, and each open question.
