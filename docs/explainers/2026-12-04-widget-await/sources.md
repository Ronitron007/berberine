# Sources of the explainer `widget_await` `explainer_await.sources`

Abbreviations of this file:

- `W`: `deepwidgets/widgets/src/index.ts` at `03bdb67d2d` (branch `rohan/spike-widget-await`).

- `M`: `deepwidgets/mcp/src/index.ts` at `03bdb67d2d`.

- `run/`: `~/.deepwidgets/spikes/widget-await/runs/claude-2026-12-03T17-46-30-002Z/`.

- `spike/`: `~/.deepwidgets/spikes/widget-await/`.

- `SPEC`: `docs/specs/widget-turn-delivery.md` at `85229acb37`.

- `PLAN`: `docs/plans/widget-turn-delivery.md` at `85229acb37`.

- `haiku/`: `~/.deepwidgets/spikes/widget-await/runs/claude-2026-12-03T18-57-57-863Z/`. `sonnet2/`: `~/.deepwidgets/spikes/widget-await/runs/claude-2026-12-03T18-58-28-462Z/`.

- `MCP-x`: the MCP specification revision 2026-07-28, page x, read on 2026-12-04.

- `CC`: https://code.claude.com/docs/en/mcp and https://code.claude.com/docs/en/channels, read on 2026-12-04 through a web-fetch agent.

Labels: `verified` (read or ran the source), `inferred` (follows from read sources).

| Scene | Claim | Source | Label |
|---|---|---|---|
| the_gap | The widget host runs the server code of each widget, writes state, and logs a change | W `logChange`, W:1505 | verified |
| the_page_route | The page posts to `/api/widgets/<slug>/call` with `{action, args}` | W:1765-1775, `spike/run-experiment.mjs:292` | verified |
| the_page_route | Submit writes the choice, waits 300 ms, writes complete | `spike/widget/src/index.ts` | verified |
| the_page_route | The answer has the new state and `rev: 3` | `run/events.jsonl` line "person: submit pro" | verified |
| request_and_response | Requests have an id. A response has the same id. | MCP-basic: "Result responses MUST include the same ID as the request they correspond to." | verified |
| request_and_response | The real pair has id 4 and asks for `widget_list` | `run/agent-mcp.jsonl` lines 13-14 | verified |
| notification | A notification has no id, and the receiver must not respond | MCP-basic: "The receiver MUST NOT send a response." "Notifications MUST NOT include an ID." | verified |
| notification | The real notification is `notifications/subscriptions/acknowledged` | `run/agent-mcp.jsonl` line 4 | verified |
| notification | `subscriptions/listen` is a long-lived request whose response is a stream of notifications | MCP-basic (statelessness), MCP-subscriptions | verified |
| transports | Two standard transports, stdio and Streamable HTTP. Custom ones are allowed | MCP-transports | verified |
| transports | stdio: newline-delimited messages on the standard streams of a client-launched subprocess | MCP-transports | verified |
| transports | HTTP: each message is a POST to one MCP endpoint | MCP-transports | verified |
| transports, real_run_setup | Claude Code started `tee.mjs`, which started `adapter.js` | `run/mcp-config.json`, `spike/reuse.md` | verified |
| tools | Tools are model-controlled. `tools/call` returns a result with `content` and optional `structuredContent` | MCP-tools | verified |
| tools | The real `widget_describe` result has `content` and `structuredContent` with the state | `run/agent-mcp.jsonl` lines 15-16 | verified |
| resources | A resource has a URI. `notifications/resources/updated` carries only `uri`. The client reads again | MCP-resources (message flow: updated, then `resources/read`) | verified |
| resources | Claude Code asked only for `toolsListChanged` | `run/agent-mcp.jsonl` line 3 | verified |
| the_rule | No text in the specification lets a server start a model turn | SPEC `turn_delivery.why` (web, checked 2026-12-02) | verified (SPEC) |
| the_rule | Claude Code channels and finished MCP tasks can reach an idle session | CC: "A channel is an MCP server that pushes events into your running Claude Code session.". "If Claude is idle when the result arrives, Claude starts on it unprompted." | verified (CC). Not in the voice as a claim of the run. |
| time_limits | Codex `tool_timeout_sec` default 60 s | SPEC `turn_delivery.clients` (web) | verified (SPEC) |
| time_limits | Claude Code default about 28 h. Main-chat call moves to background after 2 minutes | CC (read verbatim by the fact-check on 2026-12-04) and SPEC | verified |
| change_log | One list, 1000 records, in memory | W:34 `CHANGE_LOG_SIZE = 1_000`, W `const log: WidgetChange[] = []` | verified |
| change_log | Record fields `seq, at, slug, kind, by, action?, rev?` and kinds before the work | W `WidgetChange` at `f0f0b7f3f5` | verified |
| cursor | Cursor is `<epoch>:<seq>`. Epoch is 8 characters of a random UUID at each start | W `cursor`, W `epoch = randomUUID().slice(0, 8)` | verified |
| cursor | `changes(since)` gives records with `seq > sinceSeq` | W:1280 | verified |
| reset | Reset for another epoch or a cursor older than the log | W:1277 | verified |
| the_by_field | Page route `caller: 'user'`. MCP `caller: agentId`. Default `plugin:<fiber name>`. `host` for added and removed. Option `by` names another writer | W:1773, M:1117, W:821, W:2024, W:2040 | verified |
| the_by_field | The person of each run was a script on the page route. Its records say `user`. | `spike/run-experiment.mjs:286,292`, `changes.json` of `run/`, `haiku/`, `sonnet2/` | verified |
| polling | `widget_changes` gives the changes after a cursor and a new cursor | tool description in `run/agent-mcp.jsonl` | verified |
| held_call | The tool examines the log and adds its listener with no await between | M, `widget_await` body | verified |
| held_call | The host runs on one thread | SPEC `turn_delivery.tool` | verified (SPEC) |
| await_inputs | Inputs, default 25000, max 45000, results changed, timeout, reset | M `AWAIT_DEFAULT_MS`, `AWAIT_MAX_MS`, `awaitInput`. `run/agent-mcp.jsonl` `tools/list` | verified |
| call_record | A mutation call that ends logs `kind: call` with `outcome` and `rev`, after its state records | W diff `turn_delivery.call_record` | verified |
| call_record | Submit gave records 6, 7, 8 | `run/changes.json` | verified |
| the_experiment | Three commits on base `f0f0b7f3f5` | `git log f0f0b7f3f5..03bdb67d2d` | verified |
| the_experiment | The first commit added checks in `tools/widgets-mcp.mjs` and `tools/widgets-runtime.mjs` | `git show --stat 7b3ceabfa4` | verified |
| the_experiment | The plan names a mutant for each code unit, such as the listener before the read | PLAN `turn_delivery.plan.units` | verified |
| the_experiment | An independent reviewer gave four findings | SPEC `turn_delivery.review` | verified (SPEC) |
| split_wake | The first commit ended a wait on the first match | `7b3ceabfa4` M: `widgets.listen((change) => { if (matches(change)) end() })` | verified |
| split_wake | In the first run, records 7 and 8 landed 315 ms after record 6 | `run/changes.json` (`1796320012426 - 1796320012111`) | verified |
| split_wake | With no kind filter, the old code would wake at record 6 | old code read on the real records | inferred |
| the_fix | A state record with an action holds the wait until a later call record of that slug | `03bdb67d2d` M `openWork` | verified |
| the_fix | A timer write (no action) ends a wait at once | M `openWork`, check "a timer write of the same widget" | verified |
| the_fix | The new check expects state, state, call in one result. The old code gives one record | `tools/widgets-mcp.mjs` split_wake case. Old code | verified (check text), inferred (old code fails it) |
| mcp_off | The plugin ends each held wait with `server-stopped` at its stop | M `heldWaits`, `ServerStoppedError`, `NEXT_STEP` | verified |
| mcp_off | The wait ended 517 ms after the row turned off | SPEC `turn_delivery.ends` | verified (SPEC) |
| busy | A busy call gives no call record. The call before gives its own | `tools/widgets-runtime.mjs` `callRecords` busy case. SPEC `turn_delivery.call_record` | verified |
| busy | Busy: waited behind other writes and did not run | W:1434 | verified |
| split_reload | The proof disposed the plugin by hand and added it back | `tools/widgets-mcp.mjs` reload case, SPEC `turn_delivery.review` | verified |
| split_reload | A real reload logs removed and then added with no await between | W `entry.end` and `promote` | verified |
| split_reload | The rule went in (PR 242, `c24c3dc7a0`) and out (PR 243, `03bdb67d2d`) | `gh pr view 242`, `gh pr view 243`, commit messages | verified |
| real_run_setup | Prompt, model, flags, new `DSH_HOME` | `run/prompt.txt`, `run/command.txt`, `run/summary.json`, `run/mcp-config.json` | verified |
| real_run_setup | The person waited for a held wait, then 3 s, saveDraft, 200 ms plus 1800 ms, submit | `spike/run-experiment.mjs:276-292` | verified |
| six_calls | The six tool calls and their arguments | `run/summary.json` `toolCalls` | verified |
| six_calls | The server instructions say "Call deepwidgets_modes first." | `run/agent-mcp.jsonl` line 2 | verified |
| six_calls | The guide says to get the cursor before the read | `run/agent-mcp.jsonl` line 12 (guide text) | verified |
| six_calls | A mode is a group of tools. A setting can turn a gated mode off | `CLAUDE.md` `head.status` "MCP modes". `deepwidgets_modes` answer | verified |
| the_timeline | The times of records 4 to 8, the answer, 4 ms | `run/changes.json`, `run/timing.json` | verified |
| the_timeline | 7 turns, 555 output tokens, final text names `pro` | `run/summary.json` | verified |
| limits | One log for all widgets. No outcome filter. No turn in an idle chat | W:34. `awaitInput`. SPEC `turn_delivery.goal`, `turn_delivery.open` | verified |
| not_proven | Built-in plugins loaded in each run | `init.plugins` of `run/`, `haiku/`, `sonnet2/` `summary.json` | verified |
| not_proven | Nothing merged. Spec proposed | `git branch -r --contains 03bdb67d2d` gives no `main`. SPEC line 3 | verified |
| three_runs | Same prompt and harness in all three runs | `diff` of the three `prompt.txt`, `command.txt` (only `--model` differs) | verified |
| three_runs | Models `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-sonnet-5-5` | `summary.json` `init.model` of each run | verified |
| three_runs | Both Sonnet runs made the same six calls, with the guide, and one wait with `kinds: ["call"]`, `actions: ["submit"]` | `run/` and `sonnet2/` `summary.json` `toolCalls` | verified |
| three_runs | Haiku did not call `widget_guide`. Its first wait had only `since`, `slugs`, `timeoutMs` | `haiku/summary.json` `toolCalls`, `haiku/agent-mcp.jsonl` | verified |
| three_runs | The draft save ended the first Haiku wait with records 4 and 5 | `haiku/timing.json` `awaitAnswers[0]` | verified |
| three_runs | Haiku wrote that a draft was saved and waited again with `actions: ["submit"]` | `haiku/claude-stream.jsonl` text and tool use | verified |
| three_runs | All three runs answered `pro` | `lastText` of each `summary.json` | verified |
| second_wait | The second Haiku wait held past record 6 and ended with records 6, 7, 8, 323 ms after record 6 | `haiku/timing.json` `awaitAnswers[1]`, `haiku/changes.json` (`1796324296521 - 1796324296198`) | verified |
| second_wait | The first commit would end that wait at record 6 | `7b3ceabfa4` M: listener ends on the first match | inferred |
| second_wait | 4 ms from the submit call record to the answer in each run | `submitToAnswerMs` of each `timing.json` | verified |
| what_the_runs_show | The guide says to wait for kind call. The description of `widget_await` does not | `run/agent-mcp.jsonl` lines 8 and 12 | verified |
| what_the_runs_show | Each model gets the tool descriptions with `tools/list`. A model gets the guide only when it calls `widget_guide`. So the description is a surer place for the rule. | `tools/list` in each `agent-mcp.jsonl`. The Haiku run made no `widget_guide` call | inferred |
| what_the_runs_show | Cost about 0.3 cents (Haiku), about 5 cents (each Sonnet run) | `total_cost_usd` 0.00286, 0.04892, 0.04848 | verified |
| not_proven | Two Sonnet runs and one Haiku run, one client, the same fast person script, no failed submit | three `summary.json`, `changes.json` (every `call` outcome `ok`) | verified |
