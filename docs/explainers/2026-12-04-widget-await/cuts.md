# Cuts of the explainer `widget_await` `explainer_await.cuts`

Facts that are true but do not pass `rules.keep_test`. The operator can move one back into the voice.

| Scene | Cut fact | Source |
|---|---|---|
| request_and_response | Each request of revision 2026-07-28 carries `_meta` with the protocol version, the client info, and the client capabilities, because the protocol is stateless. The screen folds `_meta` to `…`. | MCP-basic |
| request_and_response | Claude Code first sent `server/discover` two times (one probe), then `tools/list`. | `run/agent-mcp.jsonl` |
| notification | `notifications/cancelled` asks the server to stop a request. So "a notification only informs" is not true of each notification. | MCP cancellation |
| transports | On stdio a client cancels with `notifications/cancelled`. On HTTP it closes the response stream. | MCP-transports |
| transports | In the run, `tee.mjs` sat between Claude Code and the adapter and logged each JSON-RPC line. The product path has no `tee.mjs`. | `spike/reuse.md` |
| the_rule | Claude Code channels (a research preview, opt-in at each launch) and finished MCP tasks can start work in an idle session. DeepWidgets uses neither. | CC, SPEC `turn_delivery.clients` |
| time_limits | `CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS` changes the two-minute background move. A subagent call never moves. | CC |
| cursor | A cursor with a sequence number higher than the newest record also gives reset. | W:1277 |
| the_by_field | The seed writes `by: "seed"` for the program of a built-in widget. | W:1850 |
| held_call | The listener only ends the round. The tool reads the log again after the write, so a slow reader can not delay a write. | M `widget_await` |
| held_call | 32 held calls of 1 s ended in 1036 ms in one process. | SPEC `turn_delivery.costs` |
| await_inputs | `actions` narrows only `state` and `call` records. Other kinds in `kinds` still match. The tool refuses the slug `main`. | M `matches` |
| call_record | Outcomes besides `ok`: `handler-error`, `timeout-after-write`. The check `tools/widgets-runtime.mjs` covers both. | `callRecords` |
| the_fix | A timer write during a call that the wait already saw ends the wait with that call, not at once. | SPEC `turn_delivery.tool` |
| mcp_off | A client that closes during a wait: the handler gets an abort signal about 300 ms later and removes its listener. The wrapper `tool()` now passes `ctx.mcpReq.signal`. | SPEC `turn_delivery.ends`, M `tool()` |
| split_reload | The rule of `c24c3dc7a0` held a `removed` record during an installer job (`WidgetInstaller.working`). `03bdb67d2d` removed it with its 300 ms job case. | commit messages |
| real_run_setup | The run set `--max-turns=12`, `--max-budget-usd=1.00`, `--permission-mode=dontAsk`, `--no-session-persistence`. Its cost was about 0.049 USD. | `run/command.txt`, `run/summary.json` |
| the_timeline | The answer at 5.550 s. The agent called `widget_describe` again 908 ms later. Claude Code exited 3.0 s after the answer. | `run/timing.json`, `run/events.jsonl` |
| not_proven | Two dry runs with a scripted agent exist in `spike/runs/dry-*`. | folder listing |
| not_proven | The plan unit `turn.client_runs` asks for a run through the Connect entry of the packaged app and a Codex run. Neither happened. | PLAN |
| three_runs | The Haiku run wrote 731 output tokens. The Sonnet runs wrote 555 and 535. Each run counted seven turns. | `summary.json` of each run |
| three_runs | In both Sonnet runs, the guide, `widget_list`, and `widget_describe` came in one answer of the model. | `claude-stream.jsonl` |
| three_runs | The Haiku and second Sonnet runs loaded four built-in plugins, the first run five. | `summary.json` `init.plugins` |
