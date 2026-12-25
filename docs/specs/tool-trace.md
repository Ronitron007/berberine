# Tool call trace `tool_trace`

The operator asked for a trace that shows which tool calls happened on the berberine side, and what was sent. Today no file and no page gives this. The change feed names only the actions that changed a widget. It has no arguments and no answers.

## What the operator sees `tool_trace.tab`

- The panel gets the tab Activity. It shows the newest call first, and a new call shows while the tab is open.

- A row has the time, the agent, the tool, the widget and the action, the duration, and the result: `ok` or the error code.

- A click on a row opens two blocks: what the agent sent, and what berberine sent back.

- Three filters narrow the list: one agent, one widget, and only errors. A call with the result `cancelled` is no error, because the agent stopped it.

- A call that has not ended shows as running. A call that was running when the host stopped shows as cut off.

## What one record has `tool_trace.record`

- The server writes one line when a call starts and one line when it ends. Thus a call that crashes the host still shows.

- Each line has the id of the call. The start line has the time, the agent, the tool, and the version of berberine. The end line has the duration and the result.

- The numbers and the contents are separate. The object `numbers` has the duration and the size of the input and of the answer. The object `contents` has the input and the answer. A later count of calls can thus use a record without its contents.

- The trace records each tool at the one place where the server registers its tools. A new tool is in the trace with no code of its own.

- A refused call is in the trace too, such as `invalid-args` or `mode-off`.

- A text over 64 KiB keeps its first 64 KiB and its real size. An image keeps only its width, height, and size.

- The trace never has a token or a request header.

## Where the records are `tool_trace.files`

- The folder is `$BERBERINE_HOME/berberine/calls/`, with JSON Lines files. Each UTC day has parts of 10 MiB, with names such as `2026-12-24.0001.jsonl`. Only the user of the computer can read them.

- A file older than 7 days goes away. The folder has at most 100 MiB, and the oldest part goes first. The part that is open never goes away.

- The start line is on disk before the tool runs, so that a call that ends the host still shows. This costs about 0.2 ms for each call. The end line never delays the answer.

- When a write fails, the host logs one warning, and the trace stays off until the next start.

- An end line can be in a later part than its start line. When the part with the start line went away, a reader skips the end line.

- The files stay on the computer. The spec `usage_data` sends the numbers of a call, and never its input or its answer.

## The operator can turn it off `tool_trace.off`

- The trace is on by default. The setting `trace.calls` in `settings.json` turns it off, and the Activity tab has the switch.

- Clear in the Activity tab deletes all the records.

- The records can have private text, because an agent sends it to a widget. The tab says this in one line next to the switch.

## Why berberine writes it `tool_trace.why_own`

- A proxy between the agent and the server, such as `mcpsnoop` or `mcp-debugger`, records the same messages. It needs a change in the settings of each agent, and it does not know the version of berberine or the widget.

- The names of the fields have a clear match in the MCP conventions of OpenTelemetry. An export can come later with no change of the records.

## Not in this spec `tool_trace.not_here`

- Counts across the computers of other people. That needs a server and the consent of each person.

- The time of the prompt and the thoughts of the agent. berberine does not see them.

- A request that failed because berberine did not run. The adapter answers it, and the host never gets it.

- A request whose `arguments` is not an object. The MCP library refuses it before a tool runs.
