# Plan for listening for widget changes `turn_delivery.plan`

This plan implements `docs/specs/widget-turn-delivery.md`. Each unit is one PR with a check that can fail. Each unit names a mutant. The check must fail on the mutant.

On 6 December 2026 the operator asked for the final spec and for its implementation. Thus the units can start, in the order of `turn_delivery.plan.order`.

## Units `turn_delivery.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `turn.call_record` | The runtime logs one `call` record when a mutation call ends, with `outcome` and `rev` (`turn_delivery.call_record`). For a call that committed, it logs the record at the commit, after the `state` record, with no `await` between the two. `WidgetChange` gets the kind `call` and the field `outcome`. The service `widgets` gets `listen(fn)` and `listening()`. | `node tools/widgets-runtime.mjs` installs a test widget and adds a listener with `listen`. An action that calls `w.update` two times gives one `state` record and then one `call` record with `outcome: ok`. The listener gets the `state` record and reads the log in a microtask. The log must then have the `call` record. An action that throws gives `call` with `handler-error` and no `state` record. An action with no `w.update` gives `call` with `ok` alone. An action that runs past its limit gives `call` with `timeout`. A query, a call that ends `busy`, and a timer write give no `call` record. A listener that throws does not fail the write. After its disposer runs, `listening()` gives the count from before. | The runtime logs the `call` record after an `await` that follows the commit. Then the microtask read finds no `call` record, and the check fails. | `commit.runtime` of `docs/plans/commit-at-end.md` |
| `turn.await` | The MCP server gets the tool `widget_await` in the mode `interact` (`turn_delivery.tool`). The wrapper `tool()` passes `ctx.mcpReq.signal` to a handler. The server ends each held wait with `server-stopped` when the plugin stops. The tool list of the mode, the interact guide, and the README name the tool and the kind `call`. The guide gets the consumer steps of `turn_delivery.consumer`. The description of the tool names the filter for one action. | `node tools/widgets-mcp.mjs` runs each case of `turn_delivery.acceptance` that needs no desktop app. These are all rows except the wait of 30 s through the stdio adapter. For the cases that read the count of listeners, the check reads `listening()` in the host through `tools/in-host.mjs`. | The tool adds its listener and does not examine the log first. Then the case "a write lands before the wait starts" gives `timeout`, and the check fails. | `turn.call_record` |
| `turn.desktop_path` | Checks only, unless a check fails. `tools/connect-adapter.mjs` and `tools/widgets-mcp-port.mjs` get cases for a held call through the stdio adapter and through the forwarder of Electron main. A code change in `adapter.ts` or `deepwidgets-mcp-port.ts` goes in this PR only when a case fails. | `node tools/connect-adapter.mjs`: a wait of 30 s with no change gives `timeout`, and the 10 s send budget of the adapter does not end it. A cancel on standard input ends the wait in the host: the count of listeners returns to its value before. `node tools/widgets-mcp-port.mjs`: a kill of the host during a wait gives the error `outcome-unknown`, and the next call with the same cursor gives `reset`. | The forwarder gets a time limit of 20 s on its request to the host. Then the wait of 30 s fails, and the check fails. | `turn.await` |
| `turn.client_runs` | Not a code change. One run with Claude Code and one run with Codex, each through the Connect entry of the packaged app. The agent gets one instruction: wait for a submit of a test form, then read the choice. The results go into `turn_delivery.runs`: the client version, the filter of the first wait, the time from the commit to the tool result, and what the client does at its tool time limit. | The spec records each result with the client version and the date. A result that differs from `turn_delivery.clients` changes that table in the same PR. | Not a code change, so no mutant applies. | `turn.desktop_path`, and the yes of the operator for each run |

## Files of each unit `turn_delivery.plan.files`

A unit changes only the files in its row. `turn.call_record` and `turn.await` share no file.

| Unit | Files | Rule with `commit_at_end` |
|---|---|---|
| `turn.call_record` | `deepwidgets/widgets/src/index.ts`: `WidgetChange`, `Runtime`, `WidgetsService`, `logChange`, and the commit and the end of a call in `execute`. `tools/widgets-runtime.mjs`: new cases. The model files of the skill `widget-state-models`, only when the `call` record changes a modeled step. | It bases on `main` after `commit.runtime` merges. It does not change `write`, the draft, the commit, or the request record. |
| `turn.await` | `deepwidgets/mcp/src/index.ts`: the tool, `tool()`, `MODES`, `NEXT_STEP` (only the new entry `server-stopped`), `INTERACT_GUIDE`. `deepwidgets/mcp/README.md`. `tools/widgets-mcp.mjs`: new cases. `CLAUDE.md`: one sentence in the row `MCP modes` of `head.status`. | It bases on `main` after `turn.call_record` merges. It does not change the entries `handler-error`, `timeout`, and `timeout-after-write` of `NEXT_STEP`. |
| `turn.desktop_path` | `tools/connect-adapter.mjs`, `tools/widgets-mcp-port.mjs`, and their items in `head.checks` of `CLAUDE.md`. `deepwidgets/mcp/src/adapter.ts` and `apps/desktop/src/deepwidgets-mcp-port.ts`, only when a case fails. | No unit of `commit_at_end` changes these files. |
| `turn.client_runs` | `docs/specs/widget-turn-delivery.md` | A docs PR |

## Order `turn_delivery.plan.order`

1. `commit.runtime` of `commit_at_end` merges first (`turn_delivery.boundary`).

2. `turn.call_record` starts after that merge.

3. `turn.await` starts after `turn.call_record` merges.

4. `turn.desktop_path` follows `turn.await`.

5. `turn.client_runs` comes last, because it needs a packaged app with the tool.

The unit `commit.gate` of `commit_at_end` shares no file with a unit of this plan. It can run at the same time as each of them.

## Source of parts `turn_delivery.plan.parts`

The experiment branch `origin/rohan/spike-widget-await` (`03bdb67d2d`) has the `call` record, `listen`, the tool, and their cases in `tools/widgets-runtime.mjs` and `tools/widgets-mcp.mjs`. The commit `e5e9670165` removes the hold rule from the tool. Both are sources of parts. The spec is the authority.

The experiment differs from the spec in these points:

- The experiment logs the `call` record after `settleWrites`, with an `await` after the `state` record. The spec puts the two records in one synchronous step.

- The experiment at `03bdb67d2d` has the hold rule (`openWork`). The spec has no hold rule.

- The experiment tells a consumer to wait for `kind: call` only. The spec also gives the filter `kinds: ["state"]` for a consumer that skips failed calls.

- The description of the tool in the experiment does not name the filter for one action.

## Brief rules `turn_delivery.plan.brief`

- `turn.call_record` changes `deepwidgets/widgets/src/index.ts`. The widget state models cover that file. Its brief names the skill `widget-state-models`. The implementer reads the model `action_contract` and says in the PR if the `call` record changes a modeled step.

- Each brief of `turn.call_record` and `turn.await` lists the replay scripts. These are `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`. Each one must exit with 0.

- A check that starts a host takes the machine lock of `head.commands`.

- Each brief states the Look Before You Build rule of `tasks.protocol.look_before_you_build`.

- `turn.client_runs` uses the subscription of the operator. The brief shows the exact instruction for the agent and the client, and the unit waits for the yes of the operator before each run.

## Size of each unit `turn_delivery.plan.size`

| Unit | Size | Reason |
|---|---|---|
| `turn.call_record` | S | One listener set, one `logChange` call at the commit and one at the end of a call, and one type change |
| `turn.await` | M | One tool, the signal through `tool()`, the stop of held waits, and the cases |
| `turn.desktop_path` | S | Cases in two check scripts. The read of the code found no change that it needs. |
| `turn.client_runs` | S | Two runs and a table |

## What this plan leaves out `turn_delivery.plan.out`

Each item of `turn_delivery.deferred` has no unit here. The largest ones are the request id from the page, the durable decision, and MCP resource subscriptions.
