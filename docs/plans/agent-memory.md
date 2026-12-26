# Plan for agent memory `agent_memory.plan`

This plan implements `docs/specs/agent-memory.md`. Each unit is one PR. The checks are in `agent_memory.checks`.

| Unit | Change | Check | Mutant that must fail the check | Base |
|---|---|---|---|---|
| `agent_memory.try` | No code: the first try with a text written by hand | `agent_memory.checks.first_try` | Ask in an app with no saved rule. The chat then opens no widget. | None |
| `agent_memory.store` | The table of the personal memories, `kind` of `widget_memory`, `memories` in `widget_describe`, `widget_install`, and `widget_reload`, `part` of `widget_describe`, `mark` in `widget_list`, the guide of the mode `memory`, and `SERVER_INSTRUCTIONS` | The specs of `berberine/widgets` and `berberine/mcp`, and `tools/widgets-mcp.mjs` with a CLI host | Leave the personal memories out of the mark. The spec of the mark then fails. | `main` |
| `agent_memory.teach` | The step Teach with the live list, the new text, the place for each app, and `about` in the query `widgets`, with `LIST_FIELDS` of `tools/widgets-main.mjs` | The setup specs of `berberine/shell`, and the connect specs | Build the text from the four fixed widgets. The spec with a fifth widget then fails. | `main` |
| `agent_memory.edit` | The section "When agents use this" in the detail of a widget | The main widget specs of `berberine/shell`, and a CLI host check of the new actions | Write the change as a note. The check of the mark then fails. | `agent_memory.store` |
| `agent_memory.loop` | No code: the check with real agents, and its record | `agent_memory.checks.loop` | Paste the old text of the setup guide. The new chat then opens no widget. | A build with the three units |

- `agent_memory.try` needs the operator for the Claude app. `agent_memory.store` does not wait for it. `agent_memory.teach` merges only after it.

- `agent_memory.store` and `agent_memory.teach` touch no common file, so they run at the same time. The text of `agent_memory.teach` names the field `memories`. Merge `agent_memory.store` first.

- `agent_memory.edit` starts after both, because it changes the queries of `main` too.

- `agent_memory.loop` needs an app run and paid agent runs. The operator gives a yes for each one.
