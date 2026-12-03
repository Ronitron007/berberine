# Listening for widget changes `turn_delivery`

**Proposed. 2 December 2026.** This spec is not a decision. The operator decides.

An agent that connects over MCP must learn when a widget changes. A person submits a form, a worker writes progress, or a widget appears. The agent then takes its turn. The plan is in [the plan](../plans/widget-turn-delivery.md).

A review on 2 December 2026 corrected the first draft of this spec. One reviewer read the code at `94a4cc59aa`. One checker read the MCP specification and the client documents on the web. A row with "ran" has a script behind it. A row with "read" names a file. A row with "web" names a page that the checker read on that date.

## Goal `turn_delivery.goal`

An agent in an active turn waits for a widget change and gets it in the result of one tool call. The agent needs no polling loop and no new connection.

This spec makes no claim about an idle chat. Codex documents no path for a server to start a turn in an idle chat. Claude Code documents two paths, channels and a finished MCP task (`turn_delivery.clients`). This spec uses neither.

## Decision `turn_delivery.decision`

- Keep `widget_changes` as it is. It gives the changes after a cursor.

- Add one read-only tool, `widget_await`, to the mode `interact`. It holds the call until one or more changes match, or until its time limit. Then it gives each match after the cursor.

- Add one change kind, `call`. The runtime records it when a mutation call ends, with the outcome of the call.

- Add no resource subscription, no channel, and no table.

## Why a held tool call `turn_delivery.why`

| Fact | Source |
|---|---|
| A notification has no id, and the receiver sends no response. | web, MCP specification 2026-07-28, basic |
| `notifications/resources/updated` carries only a URI. The client must read the resource again. | web, MCP specification, resources |
| No text in the specification lets a server start a model turn. A tool result goes to the model, because the model asked for it. | web, MCP specification, architecture and tools |
| The specification sets no time limit for a tool call. Each client sets its own. | web, MCP specification, cancellation |
| Claude Code reads no MCP resource by itself. | ran, `plugins_spike.modes` |

Thus a tool result is the one path that reaches the model in each client. A notification reaches the client program, and the client decides what to do with it.

## What clients do `turn_delivery.clients`

| Client | Tool time limit | A path that starts a turn from the server |
|---|---|---|
| Codex | `tool_timeout_sec`, default 60 s (web) | None in the documents. An App Server client can call `turn/start` for a thread. The documents do not say who can call it. |
| Claude Code | `MCP_TOOL_TIMEOUT`, default about 28 h. In the main conversation, a call that runs 2 minutes moves to the background (web). | Channels: a research preview, stdio only, with an opt-in flag at each launch. Claude Code registers no channel for a server that negotiates revision 2026-07-28 (web). Our adapter passes that revision through (inferred, not run). MCP tasks: when a task result arrives and Claude is idle, "Claude starts on it unprompted" (web, version 2.1.304 or later). |
| Cursor | Not found. The checker found no primary document. | Not found |

The time limit of `widget_await` must stay below the lowest client limit, which is 60 s.

## How the runtime records a change today `turn_delivery.today`

Each row is read from the code at `94a4cc59aa`.

- The runtime keeps one log of 1000 changes for all widgets, the operator widget `main` included (`widgets/src/index.ts:34,1155`).

- A cursor is `<epoch>:<seq>`. Each host process has a new epoch. A cursor from another epoch, or one older than the log, gives `reset` (`:1149,1177`).

- The kinds are `added`, `removed`, `state`, and `program` (`:416`).

- The runtime records a `state` change at each write of a call, before the handler ends (`:1369`). A call with two writes gives two records. A call that writes and then fails gives a record too.

- A reinstall, and a Turn off with a Turn on, give `removed` and then `added`. The state stays (`:1883,1899`).

- A write from a timer has no action name (`:1389`).

- The field `by` of an agent write is the agent id of its token (`mcp/src/index.ts:1071`).

- The MCP server builds one server object for each request and keeps no session (`mcp/src/index.ts:1274`).

## The record of a call that ends `turn_delivery.call_record`

A `state` record does not show that an action is complete. Thus the runtime adds one record when a mutation call ends.

| Field | Value |
|---|---|
| `kind` | `call` |
| `slug`, `by`, `action` | The widget, the caller, and the action name |
| `outcome` | `ok`, or the error code of the call, such as `handler-error` or `timeout-after-write` |
| `rev` | The state revision when the call ends |

Rules:

- A query gives no `call` record, because it changes nothing.

- A call that never runs gives no `call` record. A call that ends `busy`, or that the host refuses for bad input or an unknown action, changes nothing. Its caller already has the error.

- A timer write gives no `call` record, because no call exists.

- A consumer that waits for a submission waits for `kind: call` with `outcome: ok`. It does not use the `state` record of the action.

## The tool `turn_delivery.tool`

`widget_await({since, slugs?, kinds?, actions?, excludeSelf?, timeoutMs?})`

| Input | Rule |
|---|---|
| `since` | A cursor from `widget_list`, `widget_changes`, or an earlier `widget_await`. |
| `slugs` | No list: each widget that the agent can see, also one that registers later. A slug with no widget yet is valid. The tool refuses the slug `main`. |
| `kinds` | No list: each kind. A list selects from `added`, `removed`, `state`, `program`, `call`. |
| `actions` | Narrows `state` and `call` records to these action names. Other kinds in `kinds` still match. |
| `excludeSelf` | With `true`, a record whose `by` is the agent id of the caller does not match. |
| `timeoutMs` | Default 25,000. Maximum 45,000. Both are constants in the code. |

| Result | Meaning |
|---|---|
| `{status: "changed", cursor, changes}` | Each match after `since`, in order. `cursor` is the place after the last record that the host examined. |
| `{status: "timeout", cursor}` | No match up to `cursor`. Call again from it. |
| `{status: "reset", cursor}` | The log can not answer from `since`. Read `widget_list` and the widgets again, then wait from `cursor`. |
| A tool error | Bad input, or the mode refusal. |

Rules, each with its reason:

- The tool gives each match, not only the first one. A wait that starts after a burst gives the whole burst in one result.

- A held wait does not end in the middle of a call. A `state` record with an action name comes from a call that still runs. The wait then ends when the `call` record of that widget lands, or at the time limit. A `state` record with no action name comes from a timer. It ends the wait at once, unless a call that the wait already saw still runs. In that case the wait ends with that call.

- A reload needs no rule. A reload, and an install over a widget that exists, log `removed` and `added` in one synchronous step (`widgets/src/index.ts`, `entry.end` and `promote`). Thus one result has both. A Turn off and a `widget_remove` log `removed` alone.

- The host applies the `main` exclusion before it matches. Today `widget_changes` filters after the read, which can leave an empty result that advances no workflow.

- The host examines the log first and adds a listener second, in one synchronous block. The host runs on one thread, so no record can land between the two steps.

- The listener does no work in the write. It only resolves the held call. A slow reader can not delay a write.

- The tool holds no place in the queue of a widget.

## What ends a wait `turn_delivery.ends`

| Event | What the client gets | Label |
|---|---|---|
| A match | `changed` | |
| The MCP plugin stops or reloads | The wait ends with the tool error `server-stopped`, and its listener is gone. The next step of the error is to call again with the same cursor. | ran on the experiment branch, 517 ms after the row turned off |
| The time limit | `timeout` | |
| The client closes the connection | Nothing. The handler gets an abort signal about 300 ms later and removes the listener. | ran, SDK 2.2.0 probe |
| A stdio client cancels | The adapter aborts its own request, and the forwarder ends the request to the host. | read, `adapter.ts:577`, `deepwidgets-mcp-port.ts:302` |
| A direct HTTP client sends only `notifications/cancelled` | The wait stays until its time limit. Each request builds its own server, so the message does not reach the held handler. | ran, SDK 2.2.0 probe |
| The host stops during a wait | An error `outcome-unknown` from the adapter, not `reset`. A wait is read-only, so the client calls again with the same cursor and then gets `reset`. | read, `deepwidgets-mcp-port.ts:299`, `adapter.ts:427` |

The abort signal is `ctx.mcpReq.signal`. The wrapper `tool()` drops the second argument of a handler today (`mcp/src/index.ts:980-987`). It must pass the signal on.

## How a consumer uses it `turn_delivery.consumer`

1. Get a cursor.

2. Read the widget. If its state already satisfies the workflow, act now.

3. Call `widget_await` from the cursor.

4. On `changed`, read the widget again and act. Keep the new cursor.

5. On `reset`, read `widget_list` and the widget again. Then wait from the new cursor.

Rules:

- Get the cursor before the read. A change between the two steps is then in the next wait.

- An agent that writes and then waits on the same widget sets `excludeSelf`. Without it, the agent wakes on its own write.

- `removed` does not mean that the widget is gone. A reload gives `removed` and then `added`. A consumer reads `widget_list` before it ends a workflow.

- The same record can come two times when a consumer waits again from an old cursor. A consumer that writes back checks its own condition first, such as the expected turn.

## Costs that stay `turn_delivery.costs`

- The log is one ring for all widgets. A widget that writes 30 times each second fills it in about 33 s (inferred). A consumer of a quiet widget then gets `reset` after each long model turn. The snapshot recovers the state. The unit `perf.live_frames` of the [performance roadmap](../explore/perf/roadmap.md) lowers the write rate of such a widget.

- A match costs one model turn. A filter that is too wide costs many turns.

- Each mutation call adds one `call` record to the log. A widget whose calls write one time each fills the log two times as fast (inferred).

- 32 held calls of 1 s ended in 1036 ms in one process (ran). The host needs no limit on the count for a first release. Each wait ends at its time limit.

## Not in this spec `turn_delivery.deferred`

| Item | Reason | What opens it again |
|---|---|---|
| A request id from the page | It solves a lost answer of a page call, which is another goal. | Its own spec |
| A durable decision with a `decisionId` | It needs a storage change and its own model. `ephemeral-surface-design.md` holds the design. | Its own spec |
| MCP resource subscriptions | An update carries only a URI, and no checked client acts on it. | A client that documents what it does with an update |
| Claude Code channels | Recorded as "for later" in `where-we-stand.md`. | The operator |
| The MCP Tasks extension | It is an extension in beta. Only Claude Code documents what it does with a finished task. It is the one documented path to a turn in an idle chat that needs no launch flag. | A spike: a finished task starts a turn in Claude Code through our adapter |
| A turn in an idle chat | Codex has no documented path. The two Claude Code paths are the rows above. | The spike of the row above, or a Codex document that shows a path |
| A limit on held calls for each token | A defense, not a product need. | A host that slows down under real waits |
| A chess fixture | No chess widget is in the repository. | A test widget with two players |

## Acceptance `turn_delivery.acceptance`

| Case | Result |
|---|---|
| A write lands before the wait starts, after the cursor | `changed` at once |
| A submit action writes two times and ends `ok`, during a held wait with no `kinds` filter | Two `state` records and one `call` record with `outcome: ok`, in one `changed` result |
| A submit action writes and then throws | A `call` record with `outcome: handler-error` |
| A timer of a second widget writes | No match for a filter on the first widget |
| An agent writes and waits with `excludeSelf` | Its own records do not match. A write of the page matches. |
| A reload of the widget during a held wait | `removed` and then `added` in one result |
| A Turn off of the widget during a held wait | `removed` alone |
| The MCP row turns off during a held wait | The wait ends in at most 2 s, and the count of listeners returns to its value before the wait |
| A call ends `busy` | No `call` record |
| No change in the time limit | `timeout` with a cursor that a next call accepts |
| A cursor from before a host start | `reset` |
| A wait of 30 s through the stdio adapter and the forwarder | The result arrives. The 10 s send budget of the adapter does not end it. |
| The client closes during a wait | The count of listeners returns to its value before the wait |
| A `widget_call` during a held wait of the same agent | It answers with no delay |
| The slug `main` | Refused, and no record of `main` is in a result |

## Open points `turn_delivery.open`

- A kind that means "the widget is gone", apart from a reload. Today a consumer must read `widget_list`.

- A filter on `outcome`, so a failed call does not wake a consumer.

- Which clients the operator names as checked. The plan has a unit that runs Claude Code and Codex against the tool.

## Evidence that this spec does not use `turn_delivery.evidence`

The first draft had two rows from a live install: eleven tools, and a chess widget. The build at `94a4cc59aa` registers 14 tools, and the repository has no chess widget. Those rows describe an older install and are not in this spec.

## What the review of the experiment changed `turn_delivery.review`

On 3 December 2026 an independent reviewer ran the experiment branch `rohan/spike-widget-await`. Three findings changed this spec, and one did not.

| Finding | Change |
|---|---|
| `await.split_wake`: a held wait ended after the first write of a call | The rule "a held wait does not end in the middle of a call" in `turn_delivery.tool` |
| `await.split_reload`: a held wait ended with `removed` alone during a reload | None. The proof disposed a plugin by hand and added it again, which no product flow does. A verifier ran each real path: no path logs `removed` and `added` apart. A first version of this section added a rule for it, and that rule is gone. |
| `await.mcp_off`: a held wait stayed open after the MCP row turned off | The row for the MCP plugin in `turn_delivery.ends` |
| `call_record.busy`: a call that ended `busy` had no `call` record | The rule "a call that never runs gives no `call` record" |

The first draft of this spec said that a burst of five writes costs one model turn. That holds only for a wait that starts after the burst.
