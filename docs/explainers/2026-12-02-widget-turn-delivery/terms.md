# Terms of the narration `explainer_turn.terms`

Every technical term that the voice says. `known`: in the viewer model (`viewer-rohan.md`, `viewer.knows`), or a word that a developer with 3 years of work uses each day. `teach`: the scene in "Taught in" defines it before any use. The operator was away, so each term in doubt is `teach`.

Check: `python3 ~/.claude/skills/explainer-video/scripts/term_gate.py docs/explainers/2026-12-02-widget-turn-delivery/narration.md docs/explainers/2026-12-02-widget-turn-delivery/terms.md`

| Term | Status | Taught in | Spoken forms | Evidence or note |
|---|---|---|---|---|
| widget | known | | widget, widgets | his product |
| agent, model | known | | agent, model | `viewer.knows`: LLM agent |
| MCP server | known | | server | `viewer.knows`: MCP server |
| JSON | known | | json | `viewer.knows` |
| process | known | | process | `viewer.knows` (the idea) |
| standard output | known | | standard output, standard input | `viewer.knows`: stdout. Standard input is its pair. |
| HTTP | known | | http | his projects are web apps. A guess: not in `viewer.knows` by name. |
| state, action | known | | state, action | his product: widget state and widget actions |
| pull request | known | | pull request | his daily work |
| widget host | teach | the_gap | widget host | `viewer.new`: host vs process |
| change log | teach | the_gap | change log | new |
| agent app | teach | client_and_server | agent app, agent apps | new name for Claude Code, Codex |
| client | teach | client_and_server | client | in doubt |
| request | teach | request_and_response | request, requests | `viewer.new`: RPC |
| response | teach | request_and_response | response | `viewer.new`: RPC |
| notification | teach | notification | notification | new |
| transport | teach | two_pipes | transport, transports | new |
| adapter | teach | two_pipes | adapter | new |
| tool | teach | tools | tool, tools | in doubt |
| tool result | teach | tools | tool result | in doubt |
| resource | teach | resources | resource, resources | new |
| turn | teach | who_acts | turn | new in this sense |
| cursor | teach | what_exists_today | cursor | new |
| polling | teach | what_exists_today | polling | new |
| held call | teach | held_call | held call, held calls | new |
| call record | teach | call_record | call record | new |
| reset | teach | what_ends_a_wait | reset | new |
