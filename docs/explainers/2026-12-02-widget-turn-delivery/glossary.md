# Glossary `explainer_turn.glossary`

| Term | Meaning |
|---|---|
| adapter | A small program that the agent app starts. It reads MCP messages on standard input and sends each one to the widget host through HTTP. In the code: `deepwidgets/mcp/src/adapter.ts`. |
| agent app | A program that holds a model and shows a chat, such as Claude Code or Codex. The MCP specification names it the host. This video does not use that word, because "host" also names a deepWidgets process. |
| call record | A proposed line in the change log. The widget host writes it when a mutation action ends. It carries the outcome of the action. |
| change log | The list of changes that the widget host keeps in memory. It holds the last 1000 changes of all widgets. |
| client | The part of an agent app that talks to one MCP server. |
| cursor | A mark for a place in the change log, in the form `<epoch>:<seq>`. |
| held call | A tool request that the server answers later, when a change matches or a time limit passes. |
| MCP | The Model Context Protocol. It sets the messages between an agent app and a server. |
| notification | An MCP message with no id. The receiver sends no answer. |
| polling | A client asks for news on a schedule, with no knowledge of a change. |
| request | An MCP message that asks for something. It has an id. |
| reset | The answer when the change log can not answer from a cursor. It occurs after a start of the widget host, or when the cursor is older than the log. |
| resource | Data that a server offers under an address (a URI). |
| response | The answer to one request. It carries the id of that request. |
| tool | A function that the server offers and the model can use. |
| tool result | The data in the response to a tool request. It goes to the model. |
| transport | The way that MCP messages move: standard input and output, or HTTP. |
| turn | One round of work by the model: it reads input, uses tools, and stops. |
| widget host | The one deepWidgets process that runs the server code of each widget, the storage, and the MCP server. |
