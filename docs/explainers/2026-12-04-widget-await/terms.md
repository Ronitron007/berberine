# Terms of the narration `explainer_await.terms`

Every technical term that the voice says. `known`: in the viewer model (`viewer-rohan.md`, `viewer.knows`), or a word that a developer with 3 years of work uses each day. `teach`: the scene in "Taught in" defines it before any use. The operator was away, so each term in doubt is `teach`. The operator can skim this list and move a term to `known`.

Check: `python3 ~/.claude/skills/explainer-video/scripts/term_gate.py docs/explainers/2026-12-04-widget-await/narration.md docs/explainers/2026-12-04-widget-await/terms.md`

| Term | Status | Taught in | Spoken forms | Evidence or note |
|---|---|---|---|---|
| widget | known | | widget, widgets | his product |
| agent, model | known | | agent, model | `viewer.knows`: LLM agent |
| MCP, MCP server | known | | mcp | `viewer.knows`: MCP server |
| JSON | known | | json | `viewer.knows` |
| process | known | | process | `viewer.knows` (the idea) |
| thread | known | | thread | `viewer.knows` (the idea) |
| standard output | known | | standard output, standard input | `viewer.knows`: stdout |
| HTTP | known | | http | his projects are web apps. A guess: not in `viewer.knows` by name. |
| state, action | known | | state, action | his product: widget state and widget actions |
| await | known | | await | `viewer.knows`: promise, await |
| plugin | known | | plugin | his codebase (Cordis plugins) |
| commit, branch | known | | commit, commits, branch | daily git work |
| token | known | | tokens | `viewer.knows`: LLM agent |
| spec | known | | spec | his own docs |
| guide | known | | guide | a plain word: the text of `widget_guide` |
| widget host | teach | the_gap | widget host | `viewer.new`: host vs process |
| change log | teach | the_gap | change log | new |
| slug | teach | the_page_route | slug, slugs | project word |
| revision | teach | the_page_route | revision | project word |
| agent app | teach | client_and_server | agent app | new name for Claude Code, Codex |
| client | teach | client_and_server | client | in doubt |
| request | teach | request_and_response | request, requests | `viewer.new`: RPC |
| response | teach | request_and_response | response | `viewer.new`: RPC |
| notification | teach | notification | notification, notifications | new |
| listen request | teach | notification | listen request | new in this revision of MCP |
| transport | teach | transports | transport, transports | new |
| adapter | teach | transports | adapter | new |
| tool | teach | tools | tool, tools | in doubt |
| tool result | teach | tools | tool result | in doubt |
| resource | teach | resources | resource, resources | new |
| turn | teach | the_rule | turn, turns | new in this sense |
| core MCP | teach | the_rule | core mcp | new |
| record | teach | change_log | record, records | new in this sense |
| cursor | teach | cursor | cursor | new |
| epoch | teach | cursor | epoch | new |
| reset | teach | reset | reset | new |
| page route | teach | the_by_field | page route | project word |
| polling | teach | polling | polling | new |
| held call | teach | held_call | held call | new |
| listener | teach | held_call | listener | `viewer.new`: observer pattern, emitter |
| exclude self | teach | await_inputs | exclude self | new input |
| timeout | teach | await_inputs | timeout | a result of the tool |
| call record | teach | call_record | call record | new |
| mutation | teach | call_record | mutation | project word |
| check | teach | the_experiment | check, checks | project word in this sense |
| mutant | teach | the_experiment | mutant | new |
| split wake | teach | split_wake | split wake | the name of a finding |
| mode | teach | six_calls | mode | project word |
| description | teach | what_the_runs_show | description | the `description` field of an MCP tool |
