# Task `turn.call_record`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `turn.call_record.goal`

Implement the unit `turn.call_record` of `docs/plans/widget-turn-delivery.md`. The runtime must log one `call` record when a mutation call ends. For a call that committed, the `call` record must follow the `state` record with no `await` between the two. The service `widgets` must get `listen` and `listening`.

## Setup `turn.call_record.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. The log of `origin/main` must have the merge of the unit `commit.runtime`. If it does not, stop and report. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/turn-call-record` |
| Worktree | `.worktrees/rohan-turn-call-record` |
| Temporary files | `$TMPDIR/berberine-turn-call-record/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/widget-turn-delivery.md`, all parts. It is the authority for each rule. Read `turn_delivery.call_record` and `turn_delivery.boundary` two times.

- `docs/specs/commit-at-end.md`: `commit_at_end.rules`, `commit_at_end.request`, and `commit_at_end.boundary`

- `docs/plans/widget-turn-delivery.md`: the row `turn.call_record`, `turn_delivery.plan.files`, and `turn_delivery.plan.parts`

- `berberine/widgets/src/index.ts`: `WidgetChange`, `Runtime`, `WidgetsService`, `logChange`, `changes`, `writeNow`, `execute`, `runAction`, and the commit of a call

- The experiment diff: `git diff f0f0b7f3f5 origin/rohan/spike-widget-await -- deepwidgets/widgets/src/index.ts tools/widgets-runtime.mjs`. It is a source of parts, not the authority. The experiment has the old folder name `deepwidgets/`. On `main` the folder is `berberine/`.

- `.agents/skills/widget-state-models/SKILL.md` and the model `action_contract`. Use the skill `widget-state-models`.

- `tools/widgets-runtime.mjs`

## Look Before You Build `turn.call_record.look`

Search for code that already does the job before you write new code. Start with the experiment branch and `turn_delivery.plan.parts`. If you write a part from scratch, write one line in the PR body that says why.

## Scope `turn.call_record.scope`

You can change these files:

- `berberine/widgets/src/index.ts`: `WidgetChange`, `Runtime`, `WidgetsService`, `logChange`, and the end of a call in `execute`. At the commit, add only one `logChange` call for the `call` record, right after the `state` record.

- `tools/widgets-runtime.mjs`: new cases

- `tools/widgets-action-replay.mjs`: only two new cases. One makes the disk slow at the commit and expects `timeout-after-write`. One makes the storage write of the commit fail and expects `handler-error`.

- `.agents/skills/widget-state-models/`: only when the `call` record changes a modeled step

These items are out of scope:

- How a call stores state. This is `write`, the draft, what the commit stores and when, the request record, and the errors `timeout` and `timeout-after-write`. The spec `commit_at_end` owns them. If the `call` record needs a change there, stop and report.

- The tool `widget_await`, the interact guide, and the README of `@berberine/mcp`. The unit `turn.await` changes them.

- `berberine/mcp/src/hold.ts` and `tool()`. The unit `turn.hold` changes them.

- The files under `docs/`, and `CLAUDE.md`

## Rules for the work `turn.call_record.rules`

- Log the `call` record of a call that committed at the place of the commit. Put it after the `state` record, with no `await` between the two.

- Log the `call` record of a call that stored nothing when the call ends: `ok`, `handler-error`, or `timeout`.

- Give each `call` record the fields of the table in `turn_delivery.call_record`.

- For a call that committed, set `outcome` when the commit settles, in the same synchronous step as the `state` record. Read the abort flag of the call there: `ok` with no abort, `timeout-after-write` after an abort.

- When the storage write of the commit fails, log no `state` record. Log the `call` record at the end of the call, with the code that the call gives.

- A query, a call that ends `busy`, a refused call, and a timer write give no `call` record.

- `listen(fn)` calls `fn` in the write that makes each record. An error of `fn` is logged and does not fail the write. `listen` returns a disposer. `listening()` gives the count of live listeners.

- A record of the widget `main` reaches a listener as each other record does. The MCP tool of the unit `turn.await` removes it.

- Read the model `action_contract`. In the PR, say if the `call` record changes a modeled step. If it does, change the model in this PR, as `widget_state_models.change` says.

## Check `turn.call_record.check`

The check is the row `turn.call_record` of `docs/plans/widget-turn-delivery.md`.

After the change, run its mutant. Log the `call` record after an `await` that follows the commit. Then run `node tools/widgets-runtime.mjs` with the machine lock. It must fail on the microtask read. Remove the mutant.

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
node tools/canvas.mjs
node tools/widgets-main.mjs
```

`tools/widgets-main.mjs` is in the list because each record of another widget signals the page of `main`.

`lint` on `main` can fail with errors in files that this unit does not change. Run `lint` on the base too. Write each error that the base also has under `Findings`.

Under machine load, the watchdog can stop a healthy host. Run a failed host check one more time before you report it.

## Machine lock `turn.call_record.lock`

Each `node tools/...` command above starts a host. Do these steps for each one:

1. Take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`.

2. Run the command, and capture its exit code.

3. Remove the lock with `rmdir /tmp/berberine-smoke.lock`.

## Pull request `turn.call_record.pr`

Follow `tasks.protocol.pull_request`. The title is `turn.call_record: one call record at the end of a mutation call`. In `Findings`, give these items:

- The answer for the model `action_contract`

- The result of the mutant run

- Each fact of `CLAUDE.md` that this unit makes wrong

## Report `turn.call_record.report`

Report in at most 200 words. Give the PR link or the stop reason, each check with its exit code, and each open question.
