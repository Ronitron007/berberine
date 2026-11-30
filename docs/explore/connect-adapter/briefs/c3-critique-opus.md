DOCS TASK, NOT A CODE TASK. The whole output of this task is ONE new Markdown file: `.mr-plans/critique3-opus.md`.
scope.create = [".mr-plans/critique3-opus.md"], scope.modify = []. Do not create or edit any other file; no tests are needed.

Round-3 (final) critique of the task file `docs/tasks/connect-adapter.md` (the merged implementation plan for the deepWidgets
unit `connect.adapter`, after two critique rounds by OpenAI Codex, Moonshot Kimi and xAI Grok). Be adversarial ("grill" it): read it against the spec
`docs/specs/connect.md`, `docs/plans/connect.md`, `deepwidgets/mcp/src/index.ts`, `deepwidgets/mcp/README.md`,
`apps/desktop/src/main.ts`, `apps/desktop/src/deepwidgets-mcp-port.ts`, the MCP SDK 2.2.0 under
`deepwidgets/mcp/node_modules/@modelcontextprotocol/` if present (else trust the task file's "Facts checked"), and
`tools/widgets-mcp.mjs`. Find what is still wrong, missing, over-built, or untestable. In particular judge the
"Decisions" section and the rejected item (proof bound to the TCP connection).
Write a numbered list, each item tagged MUST-FIX / SHOULD-FIX / NIT with the concrete correction, then a short verdict:
"ready to implement" or "revise". Max ~80 lines.

You are the Anthropic member of the ensemble. Prefer cutting complexity where the spec allows. Note anything the other reviewers pushed that is over-built for this unit.
