# Plan for listening for widget changes `turn_delivery.plan`

This plan implements `docs/specs/widget-turn-delivery.md`. Each unit is one PR with a check that can fail. Each unit names a mutant. The check must fail on the mutant.

On 6 December 2026 the operator asked for the final spec and for its implementation. Thus the units can start, in the order of `turn_delivery.plan.order`.

## Units `turn_delivery.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `turn.call_record` | The runtime logs one `call` record when a mutation call ends, with `outcome` and `rev` (`turn_delivery.call_record`). For a call that committed, it logs the record at the commit, after the `state` record, with no `await` between the two. `WidgetChange` gets the kind `call` and the field `outcome`. The service `widgets` gets `listen(fn)` and `listening()`. | `node tools/widgets-runtime.mjs` installs a test widget and adds a listener with `listen`. An action that calls `w.update` two times gives one `state` record and then one `call` record with `outcome: ok`. The listener gets the `state` record and reads the log in a microtask. The log must then have the `call` record. An action that throws gives `call` with `handler-error` and no `state` record. An action with no `w.update` gives `call` with `ok` alone. An action that runs past its limit gives `call` with `timeout` and no `state` record. The check `node tools/widgets-action-replay.mjs` makes the disk slow at the commit. Then the `call` record has `timeout-after-write`. It also makes the storage write of the commit fail: the `call` record has `handler-error`, and no `state` record. A query, a call that ends `busy`, and a timer write give no `call` record. A listener that throws does not fail the write. After its disposer runs, `listening()` gives the count from before. | The runtime logs the `call` record after an `await` that follows the commit. Then the microtask read finds no `call` record, and the check fails. | `commit.runtime` of `docs/plans/commit-at-end.md` |
| `turn.hold` | The helper of `turn_delivery.hold`, in a new module `berberine/mcp/src/hold.ts`. The wrapper `tool()` passes `ctx.mcpReq.signal` to a handler. The MCP plugin gets one stop signal for its scope. `NEXT_STEP` gets the entry `server-stopped`. No tool uses the helper yet. | `node tools/mcp-hold.mjs` (new, no host) loads `berberine/mcp/lib/index.js`, which re-exports the helper. It runs each row of `turn_delivery.acceptance` whose check is `tools/mcp-hold.mjs`. It counts the abort listeners of each signal with `getEventListeners` of `node:events`. The host case of the signal of `tool()` is in `turn.await`, the row "The client closes during a wait". | The helper does not remove its abort listener at the end. Then the count after an end is 1, not 0, and the check fails. | Nothing. It does not use the service `widgets`. |
| `turn.await` | The MCP server gets the tool `widget_await` in the mode `interact` (`turn_delivery.tool`). The tool holds its call through the helper of `turn.hold`. Each round examines the log from the examined place (`turn_delivery.tool.place`). The tool list of the mode, the interact guide, and the README name the tool and the kind `call`. The guide gets the consumer steps of `turn_delivery.consumer`. The description of the tool names the filter for one action. | `node tools/widgets-mcp.mjs` runs each row of `turn_delivery.acceptance` whose check is `tools/widgets-mcp.mjs`. For the cases that read the count of listeners, the check reads `listening()` in the host through `tools/in-host.mjs`. | The tool adds its listener and does not examine the log first. Then the case "a write lands before the wait starts" gives `timeout`, and the check fails. A second mutant examines each round from `since`. Then the case of 1100 writes of a second widget gives `reset`, and the check fails. | `turn.hold` and `turn.call_record` |
| `turn.desktop_path` | Checks only, unless a check fails. Each held case holds 45 s, the maximum of `timeoutMs`. The proxy part of `tools/widgets-mcp-port.mjs` gets the held cases of the forwarder of Electron main, with a fake host. The check `tools/connect-adapter.mjs` gets the held cases of the stdio adapter, with a CLI host. A CLI host has no forwarder. A code change in `adapter.ts` or `berberine-mcp-port.ts` goes in this PR only when a case fails. | The check `node tools/widgets-mcp-port.mjs` runs the rows of `turn_delivery.acceptance` whose check is `tools/widgets-mcp-port.mjs`. A fake host holds one POST for 45 s and then answers, and the answer must arrive. It holds a second POST for 45 s and then resets the connection. The forwarder must give 502 with no `Retry-After`, not before 45 s. The check `node tools/connect-adapter.mjs` runs the rows whose check is `tools/connect-adapter.mjs`. A wait of 45 s with no change gives `timeout`. A cancel on standard input ends the wait in the host. A kill of the host during a wait gives `outcome-unknown`. Then the same cursor gives `reset`. | Three mutants run, one at a time. The forwarder gets a time limit of 20 s on its request to the host. Then the answer at 45 s does not arrive, and the 502 comes at 20 s. Thus `tools/widgets-mcp-port.mjs` fails. The adapter ends each request at its 10 s send budget: the wait of 45 s fails, and `tools/connect-adapter.mjs` fails. The adapter gives `not-running` in place of `outcome-unknown` for a dropped connection: `tools/connect-adapter.mjs` fails. | `turn.await` |
| `turn.client_runs` | Not a code change. One run with Claude Code and one run with Codex, each through the Connect entry of the packaged app. The agent gets one instruction: wait for a submit of a test form, then read the choice. The results go into `turn_delivery.runs`: the client version, the filter of the first wait, the time from the commit to the tool result, and what the client does at its tool time limit. | The spec records each result with the client version and the date. A result that differs from `turn_delivery.clients` changes that table in the same PR. | Not a code change, so no mutant applies. | `turn.desktop_path`, and the yes of the operator for each run |
| `turn.unknown_slug` | `widget_await` gives `unknown-widget` for a slug of `slugs` with no live widget (`turn_delivery.tool.slugs`). The tool examines the slugs at the start of the call, with the rule of `widget_describe`. Each check that waits on a slug with no widget gets a live slug and a filter that nothing matches. | `tools/widgets-mcp.mjs`, with the four new rows of `turn_delivery.acceptance`. `tools/connect-adapter.mjs` and the proxy part of `tools/widgets-mcp-port.mjs` still pass. | The slug rule is removed. Then the case of a slug with no live widget must fail. | `turn.desktop_path` |

## Files of each unit `turn_delivery.plan.files`

A unit changes only the files in its row. The unit `turn.call_record` shares no file with `turn.hold` or `turn.await`. The units `turn.hold` and `turn.await` both change `berberine/mcp/src/index.ts`. Thus `turn.await` bases on `main` after `turn.hold` merges.

| Unit | Files | Rule with `commit_at_end` |
|---|---|---|
| `turn.call_record` | `berberine/widgets/src/index.ts`: `WidgetChange`, `Runtime`, `WidgetsService`, `logChange`, and the commit and the end of a call in `execute`. `tools/widgets-runtime.mjs`: new cases. The replay `tools/widgets-action-replay.mjs`: a slow disk and a failed storage write at the commit. The model files of the skill `widget-state-models`, only when the `call` record changes a modeled step. | It bases on `main` after `commit.runtime` merges. It does not change `write`, the draft, the commit, or the request record. |
| `turn.hold` | The new module `berberine/mcp/src/hold.ts`. In `berberine/mcp/src/index.ts`: `tool()`, the stop signal of the plugin scope, the type of the error codes, and the entry `server-stopped` of `NEXT_STEP`. The new check `tools/mcp-hold.mjs`. In `CLAUDE.md`: one item for `tools/mcp-hold.mjs` in `head.checks` and one line in `head.commands`. | No unit of `commit_at_end` changes these parts. It does not change the entries `handler-error`, `timeout`, and `timeout-after-write` of `NEXT_STEP`. |
| `turn.await` | `berberine/mcp/src/index.ts`: the tool, `MODES`, `INTERACT_GUIDE`. `berberine/mcp/README.md`. `tools/widgets-mcp.mjs`: new cases. `CLAUDE.md`: one sentence in the row `MCP modes` of `head.status`. | It bases on `main` after `turn.call_record` and `turn.hold` merge. It does not change `hold.ts`, `tool()`, or `NEXT_STEP`. |
| `turn.desktop_path` | `tools/connect-adapter.mjs`, `tools/widgets-mcp-port.mjs` (the proxy part), and their items in `head.checks` of `CLAUDE.md`. `berberine/mcp/src/adapter.ts` and `apps/desktop/src/berberine-mcp-port.ts`, only when a case fails. | No unit of `commit_at_end` changes these files. |
| `turn.client_runs` | `docs/specs/widget-turn-delivery.md` | A docs PR |
| `turn.unknown_slug` | `berberine/mcp/src/index.ts`: the tool `widget_await`. `berberine/mcp/src/interact-guide.ts`: the description and the guide. `berberine/mcp/README.md`. `tools/widgets-mcp.mjs`: new cases. `tools/connect-adapter.mjs` and `tools/widgets-mcp-port.mjs`: only a slug of a held case. The new module `berberine/mcp/src/await-filter.ts` and the new check file `tools/widgets-mcp-await-slugs.mjs`, because `tools/slop-check.mjs` locks the size of `buildServer`, `awaitPart`, and their files. | It bases on `main` after `turn.desktop_path`. The task file is `docs/tasks/turn-unknown-slug.md`. |

## Order `turn_delivery.plan.order`

1. `commit.runtime` of `commit_at_end` merges first (`turn_delivery.boundary`).

2. `turn.call_record` starts after that merge.

3. `turn.hold` can start at once. It needs no unit, and it shares no file with `turn.call_record`.

4. `turn.await` starts after `turn.call_record` and `turn.hold` merge.

5. `turn.desktop_path` follows `turn.await`.

6. `turn.client_runs` comes last, because it needs a packaged app with the tool.

The unit `commit.gate` of `commit_at_end` shares no file with a unit of this plan. It can run at the same time as each of them. The unit `grants.requests` of `docs/specs/grants.md` needs `turn.hold` only.

## Source of parts `turn_delivery.plan.parts`

The experiment branch `origin/rohan/spike-widget-await` (`03bdb67d2d`) has the `call` record, `listen`, the tool, and their cases in `tools/widgets-runtime.mjs` and `tools/widgets-mcp.mjs`. The commit `e5e9670165` removes the hold rule from the tool. Both are sources of parts. The spec is the authority.

The experiment differs from the spec in these points:

- The experiment logs the `call` record after `settleWrites`, with an `await` after the `state` record. The spec puts the two records in one synchronous step.

- The experiment at `03bdb67d2d` has the hold rule (`openWork`). The spec has no hold rule.

- The experiment tells a consumer to wait for `kind: call` only. The spec also gives the filter `kinds: ["state"]` for a consumer that skips failed calls.

- The description of the tool in the experiment does not name the filter for one action.

- The experiment examines each round of a held wait from `since`. The spec examines each round from the examined place (`turn_delivery.tool.place`).

- The experiment keeps a set `heldWaits` of stop functions in the tool. The spec has one stop signal of the plugin scope and one helper in `hold.ts` (`turn_delivery.hold`).

## Brief rules `turn_delivery.plan.brief`

- `turn.call_record` changes `berberine/widgets/src/index.ts`. The widget state models cover that file. Its brief names the skill `widget-state-models`. The implementer reads the model `action_contract` and says in the PR if the `call` record changes a modeled step.

- Each brief of `turn.call_record`, `turn.hold`, and `turn.await` lists the replay scripts. These are `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`. Each one must exit with 0.

- A check that starts a host takes the machine lock of `head.commands`.

- Each brief states the Look Before You Build rule of `tasks.protocol.look_before_you_build`.

- `turn.client_runs` uses the subscription of the operator. The brief shows the exact instruction for the agent and the client, and the unit waits for the yes of the operator before each run.

## Size of each unit `turn_delivery.plan.size`

| Unit | Size | Reason |
|---|---|---|
| `turn.call_record` | S | One listener set, one `logChange` call at the commit and one at the end of a call, and one type change |
| `turn.hold` | S | One helper module, the signal through `tool()`, one stop signal, one entry of `NEXT_STEP`, and a check with no host |
| `turn.await` | M | One tool with the examined place, the guide text, and the cases |
| `turn.desktop_path` | S | Cases in two check scripts, and three mutant runs. The read of the code found no change that it needs. |
| `turn.client_runs` | S | Two runs and a table |
| `turn.unknown_slug` | S | One slug rule at the start of the tool, two text changes, and the cases |

## What this plan leaves out `turn_delivery.plan.out`

Each item of `turn_delivery.deferred` has no unit here. The largest ones are the request id from the page, the durable decision, and MCP resource subscriptions.
