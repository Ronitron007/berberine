# Task `turn.hold`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `turn.hold.goal`

Implement the unit `turn.hold` of `docs/plans/widget-turn-delivery.md`. The MCP server must get one helper for a tool that holds its call. A held round ends at the first of four events: the end function, the time limit, an abort, or the stop. The tools `widget_await` and `kit_request` use it later.

## Setup `turn.hold.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. This unit needs no other unit. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/turn-hold` |
| Worktree | `.worktrees/rohan-turn-hold` |
| Temporary files | `$TMPDIR/berberine-turn-hold/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/widget-turn-delivery.md`: `turn_delivery.hold`, `turn_delivery.ends`, and `turn_delivery.acceptance`. It is the authority for each rule.

- `docs/specs/grants.md`: `grants.tools.wait`. The tool `kit_request` uses the helper with its own next step.

- `docs/plans/widget-turn-delivery.md`: the row `turn.hold`, `turn_delivery.plan.files`, and `turn_delivery.plan.parts`

- `berberine/mcp/src/index.ts`: `tool()`, `guarded`, `toolError`, `NEXT_STEP`, the type `ToolErrorCode`, and each `ctx.effect` of the plugin

- `berberine/mcp/src/adapter.ts`: the uses of `AbortSignal.any`

- The experiment diff: `git diff f0f0b7f3f5 e5e9670165 -- deepwidgets/mcp/src/index.ts`. Read `heldWaits`, `ServerStoppedError`, and the second argument of `tool()`. It is a source of parts, not the authority. The experiment has the old folder name `deepwidgets/`. On `main` the folder is `berberine/`.

## Look Before You Build `turn.hold.look`

Search for code that already does the job before you write new code. Start with the prior art table of `turn_delivery.hold` and the experiment. If you write a part from scratch, write one line in the PR body that says why.

## Scope `turn.hold.scope`

You can change these files:

- `berberine/mcp/src/hold.ts`: a new module with the helper

- `berberine/mcp/src/index.ts`: `tool()`, the stop signal of the plugin scope, the type `ToolErrorCode`, and one new entry `server-stopped` of `NEXT_STEP`

- `tools/mcp-hold.mjs`: a new check with no host

- `CLAUDE.md`: one item for `tools/mcp-hold.mjs` in `head.checks`, and one line in `head.commands`

These items are out of scope:

- The tool `widget_await`, the interact guide, and the README of `@berberine/mcp`. The unit `turn.await` changes them.

- The tool `kit_request`. The unit `grants.requests` adds it.

- `berberine/widgets/src/index.ts`. The helper does not use the service `widgets`.

- The entries `handler-error`, `timeout`, and `timeout-after-write` of `NEXT_STEP`. The spec `commit_at_end` owns them.

- The files under `docs/`

## Rules for the work `turn.hold.rules`

- Give the helper the parts of `turn_delivery.hold`.

- In `tool()`, give `ctx.mcpReq.signal` to the handler as the second input. Keep the first input as it is, so each tool of today works with no change.

- Make one `AbortController` for the plugin scope. Abort it in a `ctx.effect` disposer, so a stop and a reload both abort it.

- Combine the request signal and the stop signal with `AbortSignal.any`. Add one abort listener with `{ once: true }`.

- At each end of a round, remove the abort listener and clear the timer.

- Give the tool the event that ended the round.

- At the stop, give the tool error `server-stopped` through `toolError`. Use the `nextStep` that the tool gives, else the entry of `NEXT_STEP`.

- The entry `server-stopped` of `NEXT_STEP` tells the agent to call the tool again with the same input.

- Add one case to `tools/mcp-hold.mjs` for each row of `turn_delivery.acceptance` whose check is `tools/mcp-hold.mjs`. Count the abort listeners of each signal with `getEventListeners` of `node:events`.

## Check `turn.hold.check`

The check is the row `turn.hold` of `docs/plans/widget-turn-delivery.md`.

After the change, run its mutant. Do not remove the abort listener at the end of a round. Then `node tools/mcp-hold.mjs` must fail on the count of abort listeners. Remove the mutant.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run typecheck
corepack pnpm run lint
node tools/mcp-hold.mjs
node tools/widgets-mcp.mjs
node tools/widgets-action-replay.mjs
node tools/widgets-install-replay.mjs
node tools/widgets-crash-replay.mjs
node tools/connect-adapter.mjs
```

`tools/widgets-mcp.mjs` and `tools/connect-adapter.mjs` are in the list because `tool()` wraps each tool.

`lint` on `main` can fail with errors in files that this unit does not change. Run `lint` on the base too. Write each error that the base also has under `Findings`.

Under machine load, the watchdog can stop a healthy host. Run a failed host check one more time before you report it.

## Machine lock `turn.hold.lock`

Each `node tools/...` command above, except `node tools/mcp-hold.mjs`, starts a host. Do these steps for each one:

1. Take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`.

2. Run the command, and capture its exit code.

3. Remove the lock with `rmdir /tmp/berberine-smoke.lock`.

## Pull request `turn.hold.pr`

Follow `tasks.protocol.pull_request`. The title is `turn.hold: one helper for a held tool call`. In `Findings`, give these items:

- The result of the mutant run

- Each fact of `CLAUDE.md` outside the items that you can change, that this unit makes wrong

## Report `turn.hold.report`

Report in at most 200 words. Give the PR link or the stop reason, each check with its exit code, and each open question.
