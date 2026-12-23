# Plan of the tool call trace `tool_trace.plan`

Each unit is one PR. Each check must fail when its part is removed.

| Unit | Spec | Check | A change that must make it fail |
|---|---|---|---|
| `trace.record` | `tool_trace.record`, `tool_trace.files`, the setting of `tool_trace.off` | Specs of `mcp`, and a CLI host over MCP: each registered tool gives one start line and one end line, also a refused call, a held `widget_await`, and a call that is running when the host is killed | One tool skips the trace. The end line comes only for `ok`. A write waits before the answer. |
| `trace.tab` | `tool_trace.tab`, the switch and Clear of `tool_trace.off` | `tools/widgets-main.mjs` for the queries, a spec of the page for the rows, filters, and states, and the panel app test | The contents are in the list query. A running call has no row. Clear leaves a file. |

`trace.tab` starts after `trace.record` merges.
