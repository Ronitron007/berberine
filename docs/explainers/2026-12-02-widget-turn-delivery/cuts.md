# Facts cut from the voice `explainer_turn.cuts`

Each fact is true to its source but does not change the mental model of the viewer.

## `two_pipes`

- The name of the HTTP transport is Streamable HTTP. The listen request is `subscriptions/listen`, new in revision 2026-07-28. Revision 2025-11-25 used a GET stream and `resources/subscribe`.

- The adapter has a send budget of 10 s. It does not limit an open answer.

- Electron main forwards each request from a fixed port to the widget host.

## `tools`

- The request names are `tools/list` and `tools/call`. The notification `notifications/tools/list_changed` tells a client to read the tool list again.

## `time_limits`

- Claude Code has `MCP_TOOL_TIMEOUT`, with a default of about 28 hours. The Codex setting is `tool_timeout_sec`.

- Progress notifications and cancellation exist in the specification.

## `held_call`

- The maximum time limit is 45 s. The tool gives each match after the cursor, not only the first one.

- The widget host examines the log and adds its listener in one synchronous block.

## `what_ends_a_wait`

- When the widget host stops during a wait, the agent first gets the error `outcome-unknown`. The next call gives the reset.

- A direct HTTP client that sends only a cancel message does not end the wait.

## `what_mcp_cannot_do`

- Claude Code channels can put an event into an open session. They are a research preview with a flag at each launch.

- Codex App Server has `turn/start`. MCP Apps has `ui/message`. The MCP Tasks extension exists.

## `the_plan`

- The request id from the page, the durable decision, and resource subscriptions have no unit.
