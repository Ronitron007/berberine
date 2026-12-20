# Listening for widget changes `turn_delivery`

**Final version. 6 December 2026.** On that date the operator chose `commit_at_end` with the words "ok go with commit_at_end". He also asked for this final spec of `widget_await` and for its implementation. This version replaces the proposal of 2 December 2026.

An agent that connects over MCP must learn when a widget changes. A person submits a form, a worker writes progress, or a widget appears. The agent then takes its turn. The plan is in [the plan](../plans/widget-turn-delivery.md).

This spec builds on the spec [`commit_at_end`](commit-at-end.md). The two specs meet in `turn_delivery.boundary`.

A row with "ran" has a script behind it. A row with "read" names a file. A row with "web" names a page that a checker read on 2 December 2026. A row with "inferred" has no run behind it.

## Goal `turn_delivery.goal`

An agent in an active turn waits for a widget change and gets it in the result of one tool call. The agent needs no polling loop and no new connection.

This spec makes no claim about an idle chat. Codex documents no path for a server to start a turn in an idle chat. Claude Code documents two paths, channels and a finished MCP task (`turn_delivery.clients`). This spec uses neither.

## Decision `turn_delivery.decision`

- Keep `widget_changes` as it is. It gives the changes after a cursor.

- Add one read-only tool, `widget_await`, to the mode `interact`. It holds the call until one or more changes match, or until its time limit. Then it gives each match after the cursor.

- Add one change kind, `call`. The runtime records it when a mutation call ends, with the outcome of the call.

- Build on `commit_at_end`. A mutation call stores its state one time, at its end. Thus this spec has no rule that holds a wait during a call.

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

## What the runtime gives this spec `turn_delivery.today`

Each row is read from the code at `0cca016d07`, unless it names `commit_at_end`.

- The runtime keeps one log of 1000 changes for all widgets, the operator widget `main` included (`widgets/src/index.ts`, `logChange`).

- A cursor is `<epoch>:<seq>`. Each host process has a new epoch. A cursor from another epoch, or one older than the log, gives `reset`.

- The kinds are `added`, `removed`, `state`, and `program`.

- A mutation call that stores state gives exactly one `state` record, at its commit. A call that stores nothing gives no `state` record (`commit_at_end`, not in the code at `0cca016d07`).

- A reinstall, and a Turn off with a Turn on, give `removed` and then `added`. The state stays.

- A write from a timer has no action name.

- The field `by` names the door of a write. A call through the page of the widget has `page`. A call of an agent has the agent id of its token. A write of host code has `plugin:<name>`.

- The MCP server builds one server object for each request and keeps no session.

## The record of a call that ends `turn_delivery.call_record`

A mutation call can end with no `state` record. The call fails, or its handler stores nothing. Thus the runtime adds one record when a mutation call ends.

| Field | Value |
|---|---|
| `kind` | `call` |
| `slug`, `by`, `action` | The widget, the caller, and the action name |
| `outcome` | `ok`, or the error code of the call |
| `rev` | The state revision when the call ends |

| The call | Its records, in order |
|---|---|
| The handler stores state and ends | `state`, then `call` with `outcome: ok` |
| The handler stores nothing and ends | `call` with `outcome: ok` |
| The handler throws | `call` with `outcome: handler-error` |
| The time limit of the call ends before the commit | `call` with `outcome: timeout` |
| The time limit of the call ends during the commit | `state`, then `call` with `outcome: timeout-after-write` |
| The storage write of the commit fails | `call` with `outcome: handler-error`. When the time limit ended during that commit, `call` with `outcome: timeout`. |

The author read the row for a failed storage write from `execute` and `writeNow` in `berberine/widgets/src/index.ts`. The runtime logs the `state` record only after the storage write resolves.

Rules:

- For a call that stores state, the runtime logs the `state` record and then the `call` record with no `await` between them. No reader of the log gets the `state` record of a call without its `call` record.

- For a call that stores state, the outcome is `ok` or `timeout-after-write`. The runtime fixes it when the commit settles, at the place of the `state` record. It reads the abort flag of the call there. With no abort, the outcome is `ok`. After an abort, the outcome is `timeout-after-write`.

- The answer of the call reads the same abort flag after the commit settles. No timer can run between the two reads, because only microtasks come between them. Thus the `call` record and the answer give the same outcome (inferred from `execute`).

- A run on 8 December 2026 agrees with that rule. The verify of [Ronitron007/deepWidgets#288](https://github.com/Ronitron007/deepWidgets/pull/288) made 160 calls near the time limit on a slow disk. Each `call` record gave the outcome of its answer.

- Two cases break that rule after the commit. In each one, the record says `ok`, the state is stored, and the caller gets an error. This spec accepts both limits.

  - The handler returns a value that JSON can not hold, such as a BigInt. The page route gives HTTP 500 with `handler-error` (ran, the review of the same pull request).

  - The call has a `requestId`, and the storage write of its answer fails after the commit (read, `runOnce`).

- A consumer that gets an error for a call reads the state with `widget_describe` before it acts again, as `commit_at_end` says for `timeout-after-write`.

- A query gives no `call` record, because it changes nothing.

- A call that never runs gives no `call` record. A call that ends `busy`, or that the host refuses for bad input or an unknown action, changes nothing. Its caller already has the error.

- A timer write gives no `call` record, because no call exists.

- A `state` record with an action name means that the call of that action stored state. A `call` record means that the call ended. A consumer reads `outcome` to learn how.

## The tool `turn_delivery.tool`

`widget_await({since, slugs?, kinds?, actions?, excludeSelf?, timeoutMs?})`

| Input | Rule |
|---|---|
| `since` | Required. A cursor from `widget_list`, `widget_changes`, or an earlier `widget_await`. |
| `slugs` | No list: each widget that the agent can see, also one that registers later. Each slug of a list must name a live widget at the start of the call. For another slug, and for the slug `main`, the tool gives `unknown-widget`. |
| `kinds` | No list: each kind. A list selects from `added`, `removed`, `state`, `program`, `call`. |
| `actions` | Narrows `state` and `call` records to these action names. Other kinds in `kinds` still match. |
| `excludeSelf` | With `true`, a record whose `by` is the agent id of the caller does not match. |
| `timeoutMs` | Default 25,000. Maximum 45,000. Both are constants in the code. |

| Result | Meaning |
|---|---|
| `{status: "changed", cursor, changes}` | Each match after `since`, in order. `cursor` is the place after the last record that the host examined. |
| `{status: "timeout", cursor, nextStep}` | No match up to `cursor`. `nextStep` tells the agent to call `widget_await` again with `since` set to `cursor` if still waiting, instead of polling or external timers. |
| `{status: "reset", cursor, nextStep}` | The log can not answer from `since`. `nextStep` tells the agent to call `widget_list` and `widget_describe`, then wait from the new cursor. |
| A tool error | Bad input, `unknown-widget` (`turn_delivery.tool.slugs`), the mode refusal, or `server-stopped` (`turn_delivery.ends`). |

Notes on the result shape `turn_delivery.tool.shape`:

- `widget_changes` gives an old cursor as `error.code: stale-cursor` in its result. `widget_await` gives `status: reset`. Both shapes stay, so no consumer of `widget_changes` breaks.

- A cursor that does not parse gives `reset`, as the method `changes` of the runtime does.

- A slug with no live widget gives `unknown-widget`. `turn_delivery.tool.slugs` gives the rule.

The slugs of a call `turn_delivery.tool.slugs`:

The operator decided this rule on 2026-12-15. Before that date, a slug with no widget was valid. Thus a slug with a typo waited until each time limit and gave no sign.

- The tool examines each slug of `slugs` at the start of the call, before it reads the log. A slug is live when `widget_describe` accepts it.

- For the first slug that is not live, the tool gives the tool error `unknown-widget` with that slug. It gives the error at once and holds nothing. The next step is the next step of `unknown-widget` of the other tools.

- A widget that the operator turned off and a removed widget are not live. A failed widget, and a widget that safe mode keeps off, stay live for this rule, because `widget_describe` accepts them.

- The tool does not examine the slugs again during a held wait. A `removed` record ends the wait when the filters let it match. With other filters, the wait stays held until its time limit. The next call with that slug gives `unknown-widget`.

- `widget_reload` logs `removed` and `added` in one step with no gap. Thus a wait on a live slug stays correct through a reload.

- To wait for a widget that registers later, give no `slugs` list and `kinds: ["added"]`. Then read `slug` of each change.

Rules, each with its reason:

- The tool gives each match, not only the first one. A wait that starts after a burst gives the whole burst in one result.

- A held wait ends at its first match. The tool has no rule that holds a wait during a call. With `commit_at_end`, no record of the log shows a call that still runs.

- The listener does almost no work in the write. It moves the examined place past a record that does not match. At a match, it ends the held round. The tool then examines the log again, after the synchronous step of the write. Thus the `state` record and the `call` record of one call come in one result.

- Each round examines the log from the last place that the host examined, not from `since` (`turn_delivery.tool.place`). The listener gets each record in order, so the examined place stays in the log. Without this rule, 1000 records that do not match in 45 s give `reset`. Then a later `call` match is lost.

- A standby can take the slug at a reload, and at an install over a widget that exists. Then the runtime logs `removed` and `added` in one synchronous step (`widgets/src/index.ts`, `entry.end` and `promote`). One result has both.

- A same-row HMR of a built-in widget has no standby. It logs `removed` and `added` apart, so a wait can end with `removed` alone (review finding `reload.hmr`, not run). A Turn off and a `widget_remove` log `removed` alone. In each case, a consumer reads `widget_list` before it ends a workflow (`turn_delivery.consumer`).

- The host applies the `main` exclusion before it matches. Today `widget_changes` filters after the read, which can leave an empty result that advances no workflow.

- The host examines the log first and adds a listener second, in one synchronous block. The host runs on one thread, so no record can land between the two steps.

- A slow reader can not delay a write, because the listener only moves a place or ends the round.

- The tool holds no place in the queue of a widget.

- The description of the tool names the filter for one action: `kinds: ["call"]` with `actions`. The description is the one text that each model reads. In the runs of `turn_delivery.runs`, the model that did not read the guide used no filter.

### The examined place `turn_delivery.tool.place`

A held wait keeps one examined place. The place is a cursor `<epoch>:<seq>`.

1. The first round examines the log from `since`. When no record matches, the place becomes the cursor of that read.

2. The listener gets each new record in the write that logs it. When the record does not match, the listener sets the place to the `seq` of that record.

3. When the record matches, the listener ends the round. It does not move the place.

4. The next round examines the log from the place. It finds the match and each record after it in the same synchronous step.

5. At the time limit, the tool examines the log from the place one more time. With no match, it gives `timeout` with the cursor of that read.

Thus a writer of another widget can not push the place of a held wait out of the log. A consumer can still get `reset` between two calls, after a long model turn (`turn_delivery.costs`).

## What ends a wait `turn_delivery.ends`

| Event | What the client gets | Label |
|---|---|---|
| A match | `changed` | |
| The MCP plugin stops or reloads | The wait ends with the tool error `server-stopped`, and its listener is gone. The next step of the error is to call again with the same cursor. | ran on the experiment branch, 517 ms after the row turned off |
| The time limit | `timeout` | |
| The client closes the connection | Nothing. The handler gets an abort signal about 300 ms later and removes the listener. | ran, SDK 2.2.0 probe |
| A stdio client cancels | The adapter aborts its own request, and the forwarder ends the request to the host. | read, `adapter.ts` and `berberine-mcp-port.ts` |
| A direct HTTP client sends only `notifications/cancelled` | The wait stays until its time limit. Each request builds its own server, so the message does not reach the held handler. | ran, SDK 2.2.0 probe |
| The host stops during a wait | The forwarder of Electron main gives 502 to the adapter. The adapter gives the error `outcome-unknown`, not `reset`. A wait is read-only. The client calls again with the same cursor and gets `reset`. | read, `berberine-mcp-port.ts` and `adapter.ts` |

The abort signal is `ctx.mcpReq.signal`. The wrapper `tool()` of `mcp/src/index.ts` drops the second argument of a handler today. It must pass the signal on.

### The held-call helper `turn_delivery.hold`

The unit `turn.hold` adds one helper for a tool that holds its call. The tools `widget_await` and `kit_request` use it (`grants.tools.wait` of [the spec `grants`](grants.md)). The helper does not use the service `widgets`.

- The wrapper `tool()` gives the handler `ctx.mcpReq.signal` as its second argument.

- The MCP plugin has one stop signal for its scope. An `AbortController` aborts it when the plugin stops or reloads.

- The helper takes four inputs: the request signal, the stop signal, a time limit, and an end function. The tool calls the end function to end the round. The helper combines the two signals with `AbortSignal.any`, as `adapter.ts` does.

- A held round ends at the first of four events. These are a call of the end function, the time limit, an abort of the request, and the stop. The helper gives the event to the tool.

- At each end, the helper removes its abort listener and clears its timer. Thus the count of listeners returns to its value before the hold.

- At the stop, the tool gives the tool error `server-stopped`. The helper takes a `nextStep` for that error, and `toolError` already accepts one. With no `nextStep`, the error gives the entry `server-stopped` of `NEXT_STEP`. That entry tells the agent to call again with the same input. The tool `kit_request` tells the agent to call again with `{ id }`.

Prior art, read on 8 December 2026:

| Part | Where | Choice |
|---|---|---|
| `AbortSignal.any` of two signals, and an abort listener with `{ once: true }` | `berberine/mcp/src/adapter.ts`, `apps/desktop/src/file-actions.ts` | Adopted |
| `ctx.mcpReq.signal` | SDK 2.2.0, the context of a request handler | Adopted |
| The set `heldWaits` and the error `ServerStoppedError` | The experiment commit `e5e9670165` | A source of parts. One stop signal takes the place of the set. |
| Progress notifications through `ctx.mcpReq.notify` | SDK 2.2.0 | Not adopted. Progress resets a client time limit only when the client sets `resetTimeoutOnProgress`. No checked client documents that for a tool call. |

No package or SDK part holds a tool call until an event of the app.

## How a consumer uses it `turn_delivery.consumer`

1. Get a cursor.

2. Read the widget. If its state already satisfies the workflow, act now.

3. Call `widget_await` from the cursor.

4. On `changed`, read the widget again and act. Keep the new cursor.

5. On `timeout`, call `widget_await` again at once from the cursor of the result. Keep the loop until the task is done or the user says stop ([`listen_loop`](widget-listen-loop.md)).

6. On `reset`, read `widget_list` and the widget again. Then wait from the new cursor.

Rules:

- Get the cursor before the read. A change between the two steps is then in the next wait.

- To wait for one action, set `kinds` to `["call"]` and `actions` to the name of the action. Then read `outcome`. With `ok`, read the widget. With an error code, wait again.

- To get no result for a failed call, set `kinds` to `["state"]` with the same `actions`. This filter does not match a call that stores nothing.

- An agent that writes and then waits on the same widget sets `excludeSelf`. Without it, the agent gets its own write.

- `removed` does not mean that the widget is gone. A reload gives `removed` and then `added`. A consumer reads `widget_list` before it ends a workflow.

- The same record can come two times when a consumer waits again from an old cursor. A consumer that writes back checks its own condition first, such as the expected turn.

## Where this spec meets `commit_at_end` `turn_delivery.boundary`

The spec `commit_at_end` has the same rules in `commit_at_end.boundary`.

- `commit_at_end` owns how a mutation call stores state. That is the draft, `w.update` and `w.state` in a call, and the one commit. It also owns the errors `timeout` and `timeout-after-write`, and the request record of a `requestId`. It owns the test gate stand-in, and the rules and models of `widget_fv.action`.

- This spec owns the change kind `call`, the service methods `listen` and `listening` of `widgets`, and the tool `widget_await`. `commit_at_end` adds no change kind, no listener, and no hold.

- A mutation call that stores state gives exactly one `state` record, logged at its commit. A call that stores nothing gives no `state` record.

- The commit is one place in the code. This spec logs the `call` record of a call that committed at that place, after the `state` record, with no `await` between the two records.

- The unit of `commit_at_end` that changes the runtime merges first. Each unit of this spec bases on it.

A unit of this spec does not change how a call stores state. A unit of `commit_at_end` does not log a `call` record. A change that needs both stops, and its implementer reports it.

## What ran `turn_delivery.runs`

The experiment branch `rohan/spike-widget-await` (`03bdb67d2d`) has the tool and the `call` record with per-write commits. It is a source of parts for the units, and it is not the authority. Its hold rule is not in this spec.

On 3 December 2026, Claude Code 2.1.330 ran against a host of that branch. A script was the person: a draft save, and a submit 2 s later. The instruction was to wait for the submit and to give the choice. Each value is from the request log and the result event of the run.

| Measure | Sonnet 5.5, two runs | Haiku 5.5, one run |
|---|---|---|
| Read the guide of the mode | yes | no |
| Filter of the first wait | `kinds: ["call"]`, `actions: ["submit"]` | none, only the slug |
| The draft save ended the wait | no | yes |
| Waits | 1 | 2 |
| Answer | correct | correct |
| Time from the submit to the result of the wait | 4 ms | 4 ms |

Codex did not run. The runs had no failed submit and no slow person.

## Costs that stay `turn_delivery.costs`

- The log is one ring for all widgets. A widget that writes 30 times each second fills it in about 33 s (inferred). A consumer of a quiet widget then gets `reset` after each long model turn. A held wait does not get `reset` from such a widget (`turn_delivery.tool.place`). The snapshot recovers the state. The unit `perf.live_frames` of the [performance roadmap](../explore/perf/roadmap.md) lowers the write rate of such a widget.

- A match costs one model turn. A filter that is too wide costs many turns.

- Each mutation call adds one `call` record to the log. A call gives at most two records, for any count of `w.update` calls in its handler.

- A wait for a slow person ends at its time limit, and the agent calls again. Each such call costs one model turn (inferred).

- 32 held calls of 1 s ended in 1036 ms in one process (ran). The host needs no limit on the count for a first release. Each wait ends at its time limit.

## Not in this spec `turn_delivery.deferred`

| Item | Reason | What opens it again |
|---|---|---|
| A filter on `outcome` | The filter `kinds: ["state"]` with `actions` already skips a failed call. | A consumer that must wait for a failed call only |
| A kind that means "the widget is gone", apart from a reload | A consumer reads `widget_list`, which costs one call. | A workflow that this read makes wrong |
| Progress of a call before its commit | `commit_at_end` defers generator handlers. | The row for generator handlers in the deferred table of `commit_at_end` |
| A request id from the page | It solves a lost answer of a page call, which is another goal. | Its own spec |
| A durable decision with a `decisionId` | It needs a storage change and its own model. `ephemeral-surface-design.md` holds the design. | Its own spec |
| MCP resource subscriptions | An update carries only a URI, and no checked client acts on it. | A client that documents what it does with an update |
| Claude Code channels | Recorded as "for later" in `where-we-stand.md`. | The operator |
| The MCP Tasks extension | It is an extension in beta. Only Claude Code documents what it does with a finished task. It is the one documented path to a turn in an idle chat that needs no launch flag. | A spike: a finished task starts a turn in Claude Code through our adapter |
| A turn in an idle chat | Codex has no documented path. The two Claude Code paths are the rows above. | The spike of the row above, or a Codex document that shows a path |
| A limit on held calls for each token | A defense, not a product need. | A host that slows down under real waits |
| A chess fixture | No chess widget is in the repository. | A test widget with two players |

## Acceptance `turn_delivery.acceptance`

The column "Check" names the script that runs each case. The plan gives the unit of each script.

| Case | Result | Check |
|---|---|---|
| A write lands before the wait starts, after the cursor | `changed` at once | `tools/widgets-mcp.mjs` |
| A submit action calls `w.update` two times and ends `ok`, during a held wait with no `kinds` filter | One `state` record and one `call` record with `outcome: ok`, in one `changed` result | `tools/widgets-mcp.mjs` |
| A listener gets the `state` record of a call | The log already has the `call` record of that call when the listener returns to the event loop | `tools/widgets-runtime.mjs` |
| A submit action calls `w.update` and then throws | A `call` record with `outcome: handler-error` and no `state` record | `tools/widgets-mcp.mjs` |
| A mutation that calls no `w.update` ends | A `call` record with `outcome: ok` and no `state` record | `tools/widgets-mcp.mjs` |
| A mutation runs past its time limit before its commit | A `call` record with `outcome: timeout` and no `state` record | `tools/widgets-runtime.mjs` |
| The disk is slow at the commit when the time limit passes | A `state` record, then a `call` record with `outcome: timeout-after-write`. The call gives the same code. | `tools/widgets-action-replay.mjs` |
| The storage write of the commit fails | A `call` record with `outcome: handler-error` and no `state` record. The call gives the same code. | `tools/widgets-action-replay.mjs` |
| A submit action throws, during a held wait with `kinds: ["state"]` and its action name | No match | `tools/widgets-mcp.mjs` |
| A timer of the same widget writes, during a held wait with no `kinds` filter | `changed` with one `state` record that has no action name | `tools/widgets-mcp.mjs` |
| A timer of a second widget writes | No match for a filter on the first widget | `tools/widgets-mcp.mjs` |
| During a held wait on the first widget, a second widget writes 1100 times. Then a submit of the first widget ends. | `changed` with the `call` record of the submit, not `reset` | `tools/widgets-mcp.mjs` |
| During a held wait on the first widget, a second widget writes 1100 times. The first widget does not change. | `timeout` with a cursor that a next call accepts, not `reset` | `tools/widgets-mcp.mjs` |
| An agent writes and waits with `excludeSelf` | Its own records do not match. A write of the page matches, with `by: page`. | `tools/widgets-mcp.mjs` |
| An install over the widget, with a standby, during a held wait | `removed` and then `added` in one result | `tools/widgets-mcp.mjs` |
| A Turn off of the widget during a held wait | `removed` alone | `tools/widgets-mcp.mjs` |
| The MCP row turns off during a held wait | The wait ends in at most 2 s with `server-stopped`, and the count of listeners returns to its value before the wait | `tools/widgets-mcp.mjs` |
| The helper of `turn.hold` gets one of its four events | It gives that event. After each event, the two signals have no abort listener of the helper. | `tools/mcp-hold.mjs` |
| The stop of the helper with a `nextStep`, and with no `nextStep` | `server-stopped` with that next step, and with the entry of `NEXT_STEP` | `tools/mcp-hold.mjs` |
| A call ends `busy` | No `call` record | `tools/widgets-mcp.mjs` |
| No change in the time limit | `timeout` with a cursor that a next call accepts | `tools/widgets-mcp.mjs` |
| A cursor from before a host start | `reset` | `tools/widgets-mcp.mjs` |
| The client closes during a wait | The count of listeners returns to its value before the wait | `tools/widgets-mcp.mjs` |
| A `widget_call` during a held wait of the same agent | It answers in at most 200 ms | `tools/widgets-mcp.mjs` |
| The slug `main` | `unknown-widget`, and no record of `main` is in a result | `tools/widgets-mcp.mjs` |
| A slug with no live widget, alone and in a list with a live slug | `unknown-widget` with that slug, in at most 1 s, and the count of listeners does not change | `tools/widgets-mcp.mjs` |
| The slug of a widget that was removed, and of a widget that the operator turned off | `unknown-widget` | `tools/widgets-mcp.mjs` |
| A widget goes away during a held wait with no `kinds` list | `changed` with the `removed` record. The next call with that slug gives `unknown-widget`. | `tools/widgets-mcp.mjs` |
| No `slugs` list and `kinds: ["added"]`, and a widget installs during the wait | `changed` with the `added` record of that widget | `tools/widgets-mcp.mjs` |
| The description of `widget_await` in `tools/list` | It names `kinds: ["call"]` with `actions` as the filter for one action | `tools/widgets-mcp.mjs` |
| Behind the forwarder of Electron main, a fake host holds a POST for 45 s. Then it answers. | The answer arrives | `tools/widgets-mcp-port.mjs` |
| Behind the forwarder, a fake host holds a POST for 45 s. Then it resets the connection. | 502 with no `Retry-After`, not before 45 s | `tools/widgets-mcp-port.mjs` |
| A wait of 45 s with no change, through the stdio adapter and a CLI host | `timeout`. The 10 s send budget of the adapter does not end it. | `tools/connect-adapter.mjs` |
| A cancel on standard input during a wait through the stdio adapter | The count of listeners in the host returns to its old value | `tools/connect-adapter.mjs` |
| A kill of the CLI host during a wait through the stdio adapter | The error `outcome-unknown`. After the host starts again, a call with the same cursor gives `reset`. | `tools/connect-adapter.mjs` |

## Open points `turn_delivery.open`

- Which clients the operator names as checked. Claude Code ran on the experiment branch (`turn_delivery.runs`). Codex did not run. The plan has a unit that runs both against the final tool.

## Evidence that this spec does not use `turn_delivery.evidence`

The first draft had two rows from a live install: eleven tools, and a chess widget. The build at `94a4cc59aa` registers 14 tools, and the repository has no chess widget. Those rows describe an older install and are not in this spec.

## What changed from the proposal `turn_delivery.review`

On 3 December 2026 an independent reviewer ran the experiment branch. On 4 and 5 December 2026 a spike compared three ways to store the state of a call. The table gives what each result changed.

| Finding or result | Change in this version |
|---|---|
| `await.split_wake`: a held wait ended after the first write of a call | The proposal added a hold rule. This version has no hold rule. `commit_at_end` removes the cause, and `turn_delivery.call_record` puts the two records of a call in one step. |
| `await.split_reload`: a held wait ended with `removed` alone during a reload | None. The proof disposed a plugin by hand and added it again, which no product flow does. A verifier ran each real path: no path logs `removed` and `added` apart. |
| `await.mcp_off`: a held wait stayed open after the MCP row turned off | The row for the MCP plugin in `turn_delivery.ends` |
| `call_record.busy`: a call that ended `busy` had no `call` record | The rule "a call that never runs gives no `call` record" |
| The spike: with per-write commits, a reader saw the state between two writes of one call (ran) | The decision to build on `commit_at_end` |
| The Haiku run used no filter (`turn_delivery.runs`) | The rule for the description of the tool |
| The value `user` of `by` became `page` ([Ronitron007/deepWidgets#260](https://github.com/Ronitron007/deepWidgets/pull/260)) | The rows that name `page` |

The first draft of this spec said that a burst of five writes costs one model turn. That holds only for a wait that starts after the burst.

## The review of 8 December 2026 `turn_delivery.review_fable`

A Fable reviewer read this spec, its plan, and its task files at `origin/main` `53c95156ab`. The table maps each finding to its change.

| Finding | Change |
|---|---|
| `stale.lock`: the task files named the old machine lock | The task files name `/tmp/berberine-smoke.lock`. The commit `f29dae62d7` made this change. |
| `stale.paths`: the plan and the task files named the old folders | The plan and the task files name `berberine/`, `berberine-mcp-port.ts`, and `@berberine/mcp`. The commit `f29dae62d7` made most of this change. The `git diff` commands of the experiment keep the old paths. |
| `desktop_path.mutant`: no check could fail on its mutant | The forwarder case moves to the proxy part of `tools/widgets-mcp-port.mjs`. The `outcome-unknown` case stays in `tools/connect-adapter.mjs`. Each check has its own mutant (`turn_delivery.plan.units`). |
| `await.ring_reset`: 1000 records that do not match gave `reset` to a held wait | `turn_delivery.tool.place`, and two rows of `turn_delivery.acceptance` |
| `grants.reuse` and `grants.order`: `grants.requests` needed all of `turn.await` | The new unit `turn.hold` and `turn_delivery.hold`. `grants.units` names `turn.hold`. |
| `desktop_path.45s`: the check held 30 s, but the maximum is 45 s | Each held case of `turn.desktop_path` holds 45 s. |
| `call_record.untested`: no case for `timeout`, `timeout-after-write`, or a failed storage write | Three rows of `turn_delivery.acceptance`, and a row of the table in `turn_delivery.call_record` |
| `call_record.outcome_source`: no rule said where the outcome comes from | Two rules in `turn_delivery.call_record` |
| `acceptance.soft`: a delay with no bound, and a row that was not an MCP case | The bound of 200 ms, and the column "Check" of `turn_delivery.acceptance` |
| `await.shape`: two shapes for an old cursor, and no rule for a bad cursor or a typo | `turn_delivery.tool.shape` |
| `reload.hmr`: a same-row HMR logs `removed` and `added` apart | The reload rule of `turn_delivery.tool`. This finding corrects the row `await.split_reload` of `turn_delivery.review`. |
| `scope.wording`: "commit" was in scope and out of scope of `turn.call_record` | `turn.call_record.scope` |
