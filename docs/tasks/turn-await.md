# Task `turn.await`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `turn.await.goal`

Implement the unit `turn.await` of `docs/plans/widget-turn-delivery.md`. The MCP server must get the read-only tool `widget_await` in the mode `interact`. The tool holds the call until a change after a cursor matches its filters, or until its time limit.

## Setup `turn.await.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. The log of `origin/main` must have the merges of the units `turn.call_record` and `turn.hold`. If it does not, stop and report. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/turn-await` |
| Worktree | `.worktrees/rohan-turn-await` |
| Temporary files | `$TMPDIR/berberine-turn-await/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/widget-turn-delivery.md`, all parts. It is the authority for each rule.

- `docs/plans/widget-turn-delivery.md`: the row `turn.await`, `turn_delivery.plan.files`, and `turn_delivery.plan.parts`

- `berberine/mcp/src/index.ts`: `tool()`, `guarded`, `failure`, `MODES`, `NEXT_STEP`, `INTERACT_GUIDE`, and the tools `widget_changes` and `widget_call`

- `berberine/mcp/src/hold.ts`: the helper of `turn_delivery.hold`

- `berberine/mcp/README.md`

- `berberine/widgets/src/index.ts`: `listen`, `listening`, `changes`, and `cursor`

- The experiment diff: `git diff f0f0b7f3f5 e5e9670165 -- deepwidgets/mcp tools/widgets-mcp.mjs`. It is a source of parts, not the authority. `turn_delivery.plan.parts` lists where the spec differs from it. The experiment has the old folder name `deepwidgets/`. On `main` the folder is `berberine/`.

- `tools/widgets-mcp.mjs` and `tools/in-host.mjs`

## Look Before You Build `turn.await.look`

Search for code that already does the job before you write new code. Start with the experiment branch. If you write a part from scratch, write one line in the PR body that says why.

## Scope `turn.await.scope`

You can change these files:

- `berberine/mcp/src/index.ts`: the new tool, `failure`, `MODES`, and `INTERACT_GUIDE`

- `berberine/mcp/README.md`

- `tools/widgets-mcp.mjs`: new cases

- `tools/widgets-create.mjs`: only an assertion that counts or lists the tools

- `CLAUDE.md`: only one sentence in the row `MCP modes` of `head.status`, which names `widget_await`

These items are out of scope:

- `berberine/widgets/src/index.ts`. If the tool needs a change there, stop and report.

- `NEXT_STEP`. The spec `commit_at_end` owns the entries `handler-error`, `timeout`, and `timeout-after-write`. The unit `turn.hold` owns the entry `server-stopped`.

- `berberine/mcp/src/hold.ts`, `tool()`, and the stop signal of the plugin. The unit `turn.hold` owns them. If the tool needs a change there, stop and report.

- `berberine/mcp/src/adapter.ts` and `apps/desktop/src/berberine-mcp-port.ts`. The unit `turn.desktop_path` owns them.

- A hold rule, a filter on `outcome`, and each item of `turn_delivery.deferred`

- The files under `docs/`

## Rules for the work `turn.await.rules`

- Give the tool the inputs, the results, and the rules of `turn_delivery.tool`.

- Examine the log first and add the listener second, with no `await` between the two steps.

- Keep one examined place for each held wait, as `turn_delivery.tool.place` says. The listener moves the place past a record that does not match. At a match, it only ends the held round.

- Examine each round from the examined place, not from `since`. After a round ends, examine the log again.

- End a held wait at its first match. Do not hold a wait for a `call` record.

- Hold each round with the helper of `turn.hold`. Remove the listener of `listen` at each end of a wait: a match, the time limit, the abort signal, and the stop of the plugin.

- When the helper gives the stop, end the wait with the tool error `server-stopped` and the entry of `NEXT_STEP`.

- Give `unknown-widget` for the slug `main`. Remove each record of `main` before the match.

- The description of the tool names `kinds: ["call"]` with `actions` as the filter for one action.

- The interact guide gets the steps and the rules of `turn_delivery.consumer`. The guide and the README name the kind `call` and its `outcome`.

- Add one case to `tools/widgets-mcp.mjs` for each row of `turn_delivery.acceptance` whose check is `tools/widgets-mcp.mjs`. The other rows belong to the checks of other units.

## Check `turn.await.check`

The check is the row `turn.await` of `docs/plans/widget-turn-delivery.md`.

After the change, run its two mutants, one at a time, with the machine lock:

- Add the listener and do not examine the log first. Then `node tools/widgets-mcp.mjs` must fail on the case "a write lands before the wait starts".

- Examine each round from `since`. Then `node tools/widgets-mcp.mjs` must fail on the case of 1100 writes of a second widget.

Remove each mutant after its run.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run typecheck
corepack pnpm run lint
node tools/widgets-mcp.mjs
node tools/mcp-hold.mjs
node tools/widgets-runtime.mjs
node tools/widgets-action-replay.mjs
node tools/widgets-install-replay.mjs
node tools/widgets-crash-replay.mjs
node tools/connect-adapter.mjs
WIDGETS_CREATE_DESKTOP=0 node tools/widgets-create.mjs
node tools/widgets-main.mjs
```

`lint` on `main` can fail with errors in files that this unit does not change. Run `lint` on the base too. Write each error that the base also has under `Findings`.

Under machine load, the watchdog can stop a healthy host. Run a failed host check one more time before you report it.

## Machine lock `turn.await.lock`

Each `node tools/...` command above, except `node tools/mcp-hold.mjs`, starts a host. Do these steps for each one:

1. Take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`.

2. Run the command, and capture its exit code.

3. Remove the lock with `rmdir /tmp/berberine-smoke.lock`.

## Pull request `turn.await.pr`

Follow `tasks.protocol.pull_request`. The title is `turn.await: the tool widget_await`. In `Findings`, give these items:

- The result of each mutant run

- The time of the case "the MCP row turns off during a held wait"

- Each fact of `CLAUDE.md` outside the sentence that you can change, that this unit makes wrong

## Report `turn.await.report`

Report in at most 200 words. Give the PR link or the stop reason, each check with its exit code, and each open question.
