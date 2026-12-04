# Glossary of the explainer `widget_await` `explainer_await.glossary`

Each term that the voice teaches, with its meaning in this video.

| Term | Meaning |
|---|---|
| widget host | The deepWidgets process that runs the server code of each widget. It holds the change log and the MCP server. |
| change log | The list of the last 1000 changes of all widgets, in the memory of the widget host. |
| slug | The short name of a widget, such as `review`. |
| revision | A number of the state of a widget. It grows by one at each write of state. |
| agent app | A program that holds the model and shows the chat, such as Claude Code or Codex. |
| client | The part of the agent app that talks to one MCP server. |
| request | A JSON message that asks for something. It has an id. |
| response | The answer to one request. It has the same id as the request. |
| notification | A JSON message with no id. The receiver does not answer it. |
| listen request | The MCP request `subscriptions/listen`. It stays open, and the server sends notifications on it. |
| transport | The pipe that carries MCP messages. MCP defines stdio and Streamable HTTP. |
| adapter | The deepWidgets program `adapter.js` that takes MCP on stdio and sends it to the widget host over HTTP. |
| tool | A function that an MCP server offers and the model can use. |
| tool result | The response to a tool call. It goes back to the model. |
| resource | A piece of data with an address (a URI) that an MCP server offers. |
| turn | One round of work by the model: it reads its input, uses tools, and stops. |
| core MCP | MCP with no extensions. |
| record | One line of the change log, such as `{"seq":4,"kind":"state","by":"user",…}`. |
| cursor | A mark for a place in the change log: `<epoch>:<seq>`, such as `de9ec3a5:3`. |
| epoch | The random code of one start of the widget host. It is the first part of a cursor. |
| reset | The answer when the change log can not answer from a cursor: another epoch, or a cursor older than the log. |
| page route | The address `POST /api/widgets/<slug>/call` that the page sends its calls to. Its writes have `by: "user"`. |
| polling | Asking on a schedule, with no knowledge of a change. |
| held call | A request that the server answers later, when it has news. |
| listener | A function that the change log calls for each new record. |
| exclude self | The input `excludeSelf` of `widget_await`. With `true`, the records of the calling agent do not match. |
| timeout | The result `{status: "timeout", cursor}`: no match in the time limit. |
| call record | A record of the kind `call`. The widget host adds it when a mutation call ends, with `outcome` and `rev`. |
| mutation | An action of the kind `mutation`: an action that can change state. |
| check | A script in `tools/` that starts a widget host, runs cases, and fails on a wrong result. |
| mutant | A small wrong change to the code. A good check fails on it. |
| split wake | The finding `await.split_wake`: a held wait that ended after the first write of a call. |
| description | The `description` field of an MCP tool: a short text that the server sends with the tool list. |
| mode | A group of MCP tools of deepWidgets, such as `interact`. A setting can turn a gated mode off. |
