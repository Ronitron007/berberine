# Plan for listening for widget changes `turn_delivery.plan`

This plan implements `docs/specs/widget-turn-delivery.md`. Each unit is one PR. The spec is a proposal. No unit starts before the operator accepts the spec.

## Units `turn_delivery.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `turn.call_record` | The runtime records one `call` change when a mutation call ends, with `outcome` and `rev` (`turn_delivery.call_record`). `WidgetChange` gets the kind `call` and the field `outcome`. `widget_changes` gives the new records with no other change. The interact guide and the README of `@deepwidgets/mcp` name the kind. | `node tools/widgets-runtime.mjs` installs a test widget with four actions. An action that writes two times gives two `state` records and then one `call` record with `outcome: ok`. An action that writes and then throws gives a `call` record with `outcome: handler-error`. An action that writes and then runs past its limit gives `outcome: timeout-after-write`. A query gives no `call` record. A timer write gives no `call` record. | The runtime records the `call` change at the first write of the call. Then the two-write case shows the `call` record before the second `state` record, and the check fails. | Nothing |
| `turn.await` | The service `widgets` gets `listen(fn)`, which calls `fn` for each new change and gives a disposer. The MCP server gets the tool `widget_await` in the mode `interact` (`turn_delivery.tool`). The wrapper `tool()` passes `ctx.mcpReq.signal` to a handler. The tool list of the mode, the interact guide, and the README name the tool. The guide gets the consumer steps of `turn_delivery.consumer`. | `node tools/widgets-mcp.mjs` runs each case of `turn_delivery.acceptance` that needs no desktop app: a write before the wait, the two-write submit, the failed submit, the timer of a second widget, `excludeSelf`, a reload, the time limit, an old cursor, a close of the client, a `widget_call` during a held wait, and the slug `main`. For the close case, the check reads the count of listeners in the host through `tools/in-host.mjs`. | The tool adds its listener and does not examine the log first. Then the case "a write lands before the wait starts" gives `timeout`, and the check fails. | `turn.call_record` |
| `turn.desktop_path` | Checks only, unless a check fails. `tools/connect-adapter.mjs` and `tools/widgets-mcp-port.mjs` get cases for a held call through the stdio adapter and through the forwarder of Electron main. A code change in `adapter.ts` or `deepwidgets-mcp-port.ts` goes in this PR only when a case fails. | `node tools/connect-adapter.mjs`: a wait of 30 s with no change gives `timeout`, and the 10 s send budget of the adapter does not end it. A cancel on standard input ends the wait in the host: the count of listeners returns to its value before. `node tools/widgets-mcp-port.mjs`: a kill of the host during a wait gives the error `outcome-unknown`, and the next call with the same cursor gives `reset`. | The forwarder gets a time limit of 20 s on its request to the host. Then the wait of 30 s fails, and the check fails. | `turn.await` |
| `turn.client_runs` | Not a code change. One run with Claude Code and one run with Codex, each through the Connect entry of the packaged app. The agent gets one instruction: wait for a submit of a test form, then read the choice. The results go into `turn_delivery.clients`: the client version, the time from the commit to the tool result, what the client does at its tool time limit, and what it does after a manual stop. | The spec records each result with the client version and the date. A result that differs from `turn_delivery.clients` changes that table in the same PR. | Not a code change, so no mutant applies. | `turn.desktop_path`, and the yes of the operator for each run |

## Order `turn_delivery.plan.order`

`turn.call_record` comes first. `turn.await` needs its records. `turn.desktop_path` follows `turn.await`. `turn.client_runs` comes last, because it needs a packaged app with the tool.

## Brief rules `turn_delivery.plan.brief`

- `turn.call_record` and `turn.await` change `deepwidgets/widgets/src/index.ts`. The widget state models cover that file. Each brief names the skill `widget-state-models`. The implementer reads the model `ActionContract` and says in the PR if the `call` record changes a modeled step.

- Each unit brief lists the replay scripts, because the units change `@deepwidgets/mcp` or the widget runtime. These are `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`.

- A check that starts a host takes the machine lock of `head.commands`.

- `turn.client_runs` uses the subscription of the operator. The brief shows the exact instruction for the agent and the client, and the unit waits for the yes of the operator before each run.

## Size of each unit `turn_delivery.plan.size`

| Unit | Size | Reason |
|---|---|---|
| `turn.call_record` | S | One `logChange` call at the end of a call, and one type change |
| `turn.await` | M | One listener set, one tool, and the signal through `tool()` |
| `turn.desktop_path` | S | Cases in two check scripts. The read of the code found no change that it needs. |
| `turn.client_runs` | S | Two runs and a table |

## What this plan leaves out `turn_delivery.plan.out`

Each item of `turn_delivery.deferred` has no unit here. The largest ones are the request id from the page, the durable decision, and MCP resource subscriptions.
