# Sources of the narration `explainer_turn.sources`

"read" names a file of the repository at `94a4cc59aa`. "web" names a page that a checker read on 2 December 2026. "proposed" names the spec or the plan: the thing is not built.

| Scene | Claim | Source | Label |
|---|---|---|---|
| `the_gap` | The page sends a call to the widget host, which writes state and logs a change. | `deepwidgets/widget-kit/src/channel.ts:84-96`, `deepwidgets/widgets/src/index.ts:1369` | read |
| `the_gap` | Nothing sends a change to the agent. The agent must ask. | `deepwidgets/mcp/src/index.ts:1077` (`widget_changes` is a tool) | read |
| `client_and_server` | Roles: an application with the model, a client for each server, a server. | https://modelcontextprotocol.io/specification/2026-07-28/architecture | web |
| `client_and_server` | The MCP server of deepWidgets is in the host process. | `deepwidgets/mcp/src/index.ts:1274` | read |
| `request_and_response` | A request has an id. A response carries the same id. | https://modelcontextprotocol.io/specification/2026-07-28/basic/index | web |
| `notification` | A notification has no id, and the receiver must not send a response. | same page | web |
| `two_pipes` | Two transports: stdio and Streamable HTTP. | https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http and `/stdio` | web |
| `two_pipes` | In revision 2026-07-28 a client gets change notifications only after a `subscriptions/listen` request. | https://modelcontextprotocol.io/specification/2026-07-28/changelog | web |
| `two_pipes` | The agent app starts the adapter on stdio, and the adapter uses HTTP to the host. | `deepwidgets/mcp/src/adapter.ts`, `docs/specs/connect.md` | read |
| `tools` | The model decides to use a tool. The result returns in the response. | https://modelcontextprotocol.io/specification/2026-07-28/server/tools | web |
| `tools` | The tools `widget_list`, `widget_describe`, `widget_call` exist. | `deepwidgets/mcp/src/index.ts:1044,1050,1066` | read |
| `resources` | An update notification carries only the URI. | https://modelcontextprotocol.io/specification/2026-07-28/server/resources | web |
| `who_acts` | The specification does not say what a client or a model does with a notification. | architecture and tools pages. The checker found no such text. | web, absence |
| `time_limits` | The specification gives no time limit for a tool call. | https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/cancellation | web |
| `time_limits` | Codex: 60 s by default. | https://learn.chatgpt.com/docs/extend/mcp?surface=cli | web |
| `time_limits` | Claude Code moves a call to the background after two minutes. | https://code.claude.com/docs/en/mcp | web |
| `what_exists_today` | `widget_changes` takes a cursor and gives the changes after it and a new cursor. | `deepwidgets/mcp/src/index.ts:1077-1086`, `deepwidgets/widgets/src/index.ts:1171` | read |
| `held_call` | `widget_await`: examine the log, then hold. Default limit 25 s. | `docs/specs/widget-turn-delivery.md`, `turn_delivery.tool` | proposed |
| `call_record` | The log records each write of a call, also for a call that fails later. | `deepwidgets/widgets/src/index.ts:1369` | read |
| `call_record` | The `call` record with an outcome. | spec, `turn_delivery.call_record` | proposed |
| `worked_example` | The fields of a change. A page call has `by: user`. | `deepwidgets/widgets/src/index.ts:412-420,1632` | read |
| `worked_example` | The numbers 40 to 43 and the widget `review`. | Example values | illustrative |
| `what_ends_a_wait` | Each host process has a new epoch, and an old cursor gives `reset`. | `deepwidgets/widgets/src/index.ts:1149,1177` | read |
| `what_ends_a_wait` | A closed connection aborts the handler. | Probe of SDK 2.2.0 by the spec reviewer | ran |
| `own_write` | `excludeSelf`. | spec, `turn_delivery.tool` | proposed |
| `what_mcp_cannot_do` | Claude Code documents channels, a preview feature that puts a server event into an open session. Codex documents no such way. | https://code.claude.com/docs/en/channels-reference and the Codex page above | web |
| `what_mcp_cannot_do` | One log of 1000 changes for all widgets. | `deepwidgets/widgets/src/index.ts:34,1155` | read |
| `the_plan` | Four units and their checks. | `docs/plans/widget-turn-delivery.md` | proposed |
