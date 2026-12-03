# Script of the explainer `widget_await` `explainer_await.script`

**Status.** Script for the voice. The spec `turn_delivery` is a proposal, and the code is on the experiment branch `rohan/spike-widget-await` at `03bdb67d2d`. Main has none of this code.

The viewer is the operator (`~/kyaloon-media/viewer/viewer-rohan.md`). The narration is in `narration.md`. The terms are in `terms.md`. The look is in `video/style.md`.

Each scene lists its data on screen. Every value comes from a file, through `video/scripts/extract_data.py` into `video/src/data.json`. The run folder is `~/.deepwidgets/spikes/widget-await/runs/claude-2026-12-03T17-46-30-002Z/` (below: `run/`). A value marked "illustrative" is not from a file.

Target length: the words of the scene at 150 words a minute. The real length comes from the real take.

## Parts `explainer_await.script.parts`

| Part | Scenes |
|---|---|
| `part.problem` | the_gap, the_page_route |
| `part.mcp` | client_and_server, request_and_response, notification, transports, tools, resources, the_rule, time_limits |
| `part.had` | change_log, cursor, reset, the_by_field, polling |
| `part.design` | held_call, await_inputs, call_record |
| `part.experiment` | the_experiment, split_wake, the_fix, mcp_off, busy, split_reload |
| `part.run` | real_run_setup, six_calls, the_timeline |
| `part.limits` | limits, not_proven, recap |

## Recurring visual `explainer_await.script.outline`

The outline is one row of five boxes: `page` → `widget host` → `change log` → `?` → `agent`. Its arrows are the path of one submit. It opens the video, comes back at the start of each part with the current box lit, and closes the video. In `part.design` the `?` box becomes `widget_await`.

## Scenes `explainer_await.script.scenes`

| Scene | Target s | Visuals | Data on screen (real values) |
|---|---|---|---|
| the_gap | 56 | The review widget as a card (title "Pick a plan", buttons "Save Basic draft", "Submit Pro"). Then the outline builds box by box. The last arrow has a red dash pattern. | Widget program text of `review` (`widget/src/index.ts`, `PROGRAM`), `finalState` `{"title":"Pick a plan","choice":"pro","status":"complete"}` (`run/outcome.json`) |
| the_page_route | 52 | An HTTP card: method, path, body. The handler code of `submit` beside it, with each `w.update` lit when the voice names the write. The answer card lands on the page side. | `POST /api/widgets/review/call`, body `{"action":"submit","args":{"choice":"pro"}}` (`run-experiment.mjs:292`), answer `{"ok":true,"result":{"title":"Pick a plan","choice":"pro","status":"complete"},"rev":3}` (`run/events.jsonl`), handler lines of `submit` (`widget/src/index.ts`) |
| client_and_server | 36 | Three nested boxes: agent app (Claude Code), model inside, client inside. A line to the MCP server box inside the widget host. | Client info from the run: `"name":"claude-code","version":"2.1.330"`. Server info `"name":"deepwidgets"` (`run/agent-mcp.jsonl`, first lines) |
| request_and_response | 46 | Two JSON cards, left request, right response. The two `id` values pulse together. | Request `{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"widget_list","arguments":{}}}` and response `{"jsonrpc":"2.0","id":4,"result":{"structuredContent":{"cursor":"de9ec3a5:3","widgets":[{"slug":"sample",…},{"slug":"review","title":"Review","rev":0,"programRev":1}]},"resultType":"complete"}}` (`run/agent-mcp.jsonl`, `_meta` folded to `…`) |
| notification | 38 | One JSON card with no `id`. A red slot where the id would be. | `{"jsonrpc":"2.0","method":"notifications/subscriptions/acknowledged","params":{"_meta":{"io.modelcontextprotocol/subscriptionId":"listen:0"},"notifications":{"toolsListChanged":true}}}` (`run/agent-mcp.jsonl`) |
| transports | 39 | Two pipes. Top pipe: stdio, lines of JSON. Bottom pipe: HTTP POST to `/mcp`. Then our chain: Claude Code → `tee.mjs` → `adapter.js` → widget host. | `run/mcp-config.json`: `"type":"stdio"`, `"command": node`, args `tee.mjs … adapter.js --app claude-code-experiment` (paths shortened) |
| tools | 46 | A request card and a result card. The `content[0].text` and `structuredContent` fields light in turn. Arrow from result to the model. | Request `{"method":"tools/call","params":{"name":"widget_describe","arguments":{"slug":"review"}},"id":5}`. Result `structuredContent.state` `{"title":"Pick a plan","choice":null,"status":"pending"}`, `rev: 0` (`run/agent-mcp.jsonl`) |
| resources | 46 | Spec example of `notifications/resources/updated` with only `uri`. Then the real listen request of Claude Code, with its filter. | Spec example `{"method":"notifications/resources/updated","params":{"uri":"file:///project/src/main.rs"}}` (labeled "example from the MCP specification"). Real `{"id":"listen:0","method":"subscriptions/listen","params":{"notifications":{"toolsListChanged":true}}}` (`run/agent-mcp.jsonl`) |
| the_rule | 48 | Two lanes: notification → client (stops), tool result → model. Final card with the rule. | The rule text: "A notification reaches the client. A tool result reaches the model." |
| time_limits | 31 | Three bars on a log time axis. A line at 45 s and 60 s. | Codex `tool_timeout_sec` 60 s. Claude Code `MCP_TOOL_TIMEOUT` about 28 h, background after 2 min (`CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS`). `AWAIT_MAX_MS = 45_000`, `AWAIT_DEFAULT_MS = 25_000` (`mcp/src/index.ts` on the branch) |
| change_log | 45 | A ring of 1000 slots, then one record card with each field lit as the voice names it. | `CHANGE_LOG_SIZE = 1_000` (`widgets/src/index.ts:34`). Record `{"at":1796320010076,"seq":4,"slug":"review","kind":"state","by":"user","action":"saveDraft","rev":1}` (`run/changes.json`). Kinds `state | program | added | removed` (`WidgetChange`) |
| cursor | 35 | The cursor string, split in two parts. Records 1 to 8 on a strip, with a mark after 3. | `"de9ec3a5:3"` (`run/agent-mcp.jsonl` line 14, the `widget_list` answer). `cursor = () => \`${epoch}:${seq}\`` and `epoch = randomUUID().slice(0, 8)` (`widgets/src/index.ts`) |
| reset | 39 | The `changes()` test as code, with its two cases lit. Then a reset result. | Lines of `changes()`: `sinceEpoch !== epoch`, `sinceSeq + 1 < oldest` (`widgets/src/index.ts:1271-1281` on the branch). Result shape `{"status":"reset","cursor":"<epoch>:<seq>"}` (`mcp/src/index.ts`) |
| the_by_field | 50 | A table of doors: page route, MCP, host code, host. Each row shows the code that sets `by`. Then the real record with `by: "user"` and a note "written by a script". | `caller: 'user'` (page route, `widgets/src/index.ts:1773`). `caller: agentId` (`mcp/src/index.ts:1117`). `` `plugin:${this.ctx.fiber.name}` `` (`:821`). `by: 'host'` (`:2024,2040`). Run record `seq 4 … "by":"user"` |
| polling | 35 | A loop arrow: `widget_changes` → empty answer → again. A counter of calls. | `widget_changes` input `{since}` and answer shape `{"cursor":"…","changes":[]}` (tool schema in `run/agent-mcp.jsonl`). The count of calls in the loop is illustrative. |
| held_call | 53 | A clock that holds the request open. The code block "examine, then listen" with no `await` between, lit line by line. | The lines `const read = widgets.changes(since)` … `const off = widgets.listen(…)` (`mcp/src/index.ts`, `widget_await` body on the branch) |
| await_inputs | 43 | The real `inputSchema` of `widget_await`. Then three result cards. | `inputSchema` properties `since, slugs, kinds, actions, excludeSelf, timeoutMs` (max 45000) (`run/agent-mcp.jsonl`, `tools/list`). Results `changed`, `timeout`, `reset` |
| call_record | 52 | The submit handler again, next to the three records of the submit as they land. | Records seq 6, 7, 8 of `run/changes.json` with every field. The new field `outcome?: 'ok' | WidgetErrorCode` (`WidgetChange`) |
| the_experiment | 50 | A git graph: base `f0f0b7f3f5`, then three commits with their subjects. A check line in green, a mutant line in red. | Commit subjects of `7b3ceabfa4`, `c24c3dc7a0`, `03bdb67d2d`. Check name "a write before the wait gives changed at once" (`tools/widgets-mcp.mjs`). Mutant of `turn.await` (plan) |
| split_wake | 43 | The three records of the submit on a time line. The old wake marker falls at record 6. | Records seq 6 `at …2111`, seq 7 `at …2426`, seq 8 `at …2426` (`run/changes.json`). Gap 315 ms. Old code `widgets.listen((change) => { if (matches(change)) end() })` (`7b3ceabfa4`). The wake at seq 6 is an inference: the old code applied to the real records. |
| the_fix | 50 | The new `openWork` code, then the same time line with the wake marker at record 8 and one result card with three records. | `openWork` lines (`03bdb67d2d`). The check shape `[state submit, state submit, call submit ok]` (`tools/widgets-mcp.mjs`, split_wake case) |
| mcp_off | 36 | The `heldWaits` set and the `ctx.effect` disposer. The error card. | Code `const heldWaits = new Set<() => void>()`. `'server-stopped'` and its `NEXT_STEP` text (`mcp/src/index.ts`). 517 ms (spec `turn_delivery.ends`) |
| busy | 31 | Two calls on one queue. The second gets `busy`. The feed shows only the records of the first. | Check result `["state:slow:", "call:slow:ok"]` and `quick === 'busy'` (`tools/widgets-runtime.mjs`, `callRecords`) |
| split_reload | 47 | `entry.end` code: `logChange removed` → `promote` → `start` → `logChange added`, with no `await` between, lit. Then two rows of history. Spec: rule in by PR 242, rule out by PR 243. Code on the branch: rule in by `c24c3dc7a0`, rule out by `03bdb67d2d`. | Lines of `entry.end` and `promote` (`widgets/src/index.ts:1991-2043` on the branch). PR titles of [Ronitron007/deepWidgets#242](https://github.com/Ronitron007/deepWidgets/pull/242) and [Ronitron007/deepWidgets#243](https://github.com/Ronitron007/deepWidgets/pull/243) |
| real_run_setup | 55 | The prompt text in full. The `claude` command with its flags. The widget code with its three actions `get`, `saveDraft`, `submit`. The person script as a time line. | `run/prompt.txt`. `run/command.txt` (`--model=sonnet --max-turns=12 --tools= --allowedTools=mcp__deepwidgets …`). `summary.json` `init.model = "claude-sonnet-5-5"`. Person steps `sleep(3_000)`, `sleep(200)`, `sleep(1_800)` (`run-experiment.mjs:285-291`) |
| six_calls | 54 | Six rows appear one by one, each with its tool name and real arguments. | `summary.json` `toolCalls` (six entries), with `widget_await` input `{"since":"de9ec3a5:3","slugs":["review"],"kinds":["call"],"actions":["submit"],"timeoutMs":45000}` |
| the_timeline | 53 | A time axis from 0 (wait start) to 6.5 s. Records 4 to 8 land as dots. The answer arrow at 5.550 s. Then the answer JSON and the run totals. | `timing.json` times minus the wait start `1796320006880`: seq 4 3.196 s, seq 5 3.197 s, seq 6 5.231 s, seq 7 and 8 5.546 s, answer 5.550 s. `submitToAnswerMs: 4`. Answer `{"status":"changed","cursor":"de9ec3a5:8","changes":[{"seq":8,…,"kind":"call","by":"user","action":"submit","outcome":"ok","rev":3}]}`. `num_turns: 7`, `output_tokens: 555`, `cache_read_input_tokens: 33412`, `cache_creation_input_tokens: 10002`, `input_tokens: 10`, `duration_ms: 16730` (`summary.json`). Last text of the agent |
| limits | 42 | Three limit cards, each with its number. | `CHANGE_LOG_SIZE = 1_000`. No `outcome` input in the `inputSchema`. Idle chat: no open request |
| not_proven | 48 | A checklist with open boxes. | One run. CLI host, no desktop app (`run-experiment.mjs:27,137`, `apps/cli/lib/bin.js`). `earlyAnswers: []`. No `timeout` answer in `awaitAnswers`. `init.plugins` of five built-in plugins (`summary.json`). "Proposed. 2 December 2026." (spec) |
| recap | 36 | The outline with all five boxes lit, `?` now `widget_await`. The rule card. | The rule text |
