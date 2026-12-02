# Explainer script: how an agent learns about a widget change `explainer_turn.script`

2 December 2026. Script and fact-check stages only. No render and no recording exist.

- The viewer: a developer with 3 years of work and average computer science foundations.

- The voice text is in [narration.md](narration.md), one block for each scene. The terms are in [terms.md](terms.md) and [glossary.md](glossary.md). The sources are in [sources.md](sources.md). The cut facts are in [cuts.md](cuts.md).

- The video explains the proposal of `docs/specs/widget-turn-delivery.md` and its plan. The tool `widget_await` and the `call` record are not built.

## The outline picture `explainer_turn.outline`

One picture opens the video, returns between the two parts, and closes the video.

```text
person -> widget page -> widget host -> change log -> ( ? ) -> agent app [ client | model ]
```

In the first scene the link `( ? )` is a gap. In the last scene the link is a held call.

## Scenes `explainer_turn.scenes`

| Scene | Seconds | Question | Visual |
|---|---|---|---|
| `the_gap` | 55 | Why does the agent not know? | The outline picture. Each box lights in order. The last link stays a red gap. |
| `client_and_server` | 40 | Who talks to whom? | Two boxes. Left: agent app, with the model and the client inside. Right: widget host, with the MCP server inside. |
| `request_and_response` | 40 | How does an answer find its question? | A message `{"id": 7, "method": ...}` goes right. A message `{"id": 7, "result": ...}` returns. A shop ticket with the number 7. |
| `notification` | 35 | What is a message with no answer? | A message with no `id` goes one way. A note on the shop counter. A table: request gets a response, notification gets nothing. |
| `two_pipes` | 55 | How do the messages move? | Pipe one: standard input and standard output. Pipe two: HTTP. Then the deepWidgets path: agent app, adapter, widget host. |
| `tools` | 45 | What can the client ask for? | The loop: model, client, server, function, tool result, model. The tool names `widget_list`, `widget_describe`, `widget_call` on screen. |
| `resources` | 40 | What is a resource update? | A resource box with an address. A notification leaves the server with only the address inside. It stops at the client. |
| `who_acts` | 45 | Which message reaches the model? | Two arrows side by side. The tool result goes through the client into the model. The notification stops at the client wall. |
| `time_limits` | 30 | How long can a server wait? | A clock. Codex: 60 s. Claude Code: background after 2 minutes. Our line below 60 s. |
| `what_exists_today` | 50 | What does deepWidgets have now? | The change log as a numbered list. A cursor mark moves down it. Five `widget_changes` requests, four with an empty answer. |
| `held_call` | 60 | What does the spec add? | One `widget_await` request stays open as a long bar. A change lands. The bar ends with a result. A second bar ends at 25 s with "timeout". |
| `call_record` | 60 | When is a Submit complete? | One Submit as a bracket over two state writes. The agent wakes too early at the first write (red). Then a `call` line with `outcome: ok` at the end (green). |
| `worked_example` | 75 | What does one Submit look like, end to end? | The outline picture with real values: cursor 40, the request, changes 41, 42, 43, the result, then `widget_describe`. A label "example values" stays on screen. |
| `what_ends_a_wait` | 50 | How does a wait end? | Four exits from the long bar: changed, timeout, error, closed. For the error, the widget host box restarts, and the next call shows "reset". |
| `own_write` | 35 | Why does the agent wake on its own move? | A board game. The agent's move ends its own wait (red). With `excludeSelf`, only the person's move ends it (green). |
| `what_mcp_cannot_do` | 60 | What are the limits? | Four cards: idle chat (Claude Code has a preview feature, deepWidgets does not use it), address only, below 60 s, one log of 1000 changes. |
| `the_plan` | 50 | What do we build, in which order? | Four boxes in a row: `turn.call_record`, `turn.await`, `turn.desktop_path`, `turn.client_runs`. Each box shows its check. |
| `recap` | 35 | What is the one rule? | The outline picture. The gap closes with the long bar. Final card: "In MCP without extensions, a notification reaches the client. Only a response reaches the model." |

The scene times add to about 14 minutes.
