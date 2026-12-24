# Comparison with well-kept public repositories `model_repos`

This review compares nine parts of berberine with 19 public repositories that solve similar problems. Of these, 17 are open source. SpacetimeDB and Convex publish their source under licences that limit its use. It is of 24 December 2026.

The results are in three other files. [The architecture patterns](architecture-patterns.md) say which shapes of the design to change. [The verification of the patterns](pattern-verification.md) says how to check them. [The change list](change-list.md) has each single change.

## What was done `model_repos.method`

1. One agent wrote a scale of 11 criteria. Two scorers tried it on two versions of a Babel package. The text was then corrected and frozen before berberine or a model was rated.

2. One agent for each part looked for faults in our code, with no view of a model.

3. Other agents looked for a model repository for each part. They saw only what the part must do. For `crash_containment`, no pick met the limits below on age and contributors. VS Code and the Home Assistant supervisor were used instead, although the search had rejected them as only a partial match.

4. One agent compared each part with one model.

5. One agent for each part tried to prove each proposed change wrong, at main `a09e0f9d`.

The ratings and the first faults are for commit `093236c8`, which is 44 commits older. A repository with fewer than 20 contributors, with less than 6 months of history, or with no commit in 90 days was not used.

Of 66 proposed changes, 61 stayed, most of them in a smaller form. Five went against a recorded decision of the operator and are not in the list.

## Rating `model_repos.rating`

The scale goes from 1 to 5. A difference under 0.5 counts as equal.

| | Code practices | Structure | Thought |
|---|---|---|---|
| berberine, mean of 9 parts | 4.0 | 3.1 | 3.9 |
| Models, mean of 21 ratings | 3.7 | 2.9 | 3.7 |

Thus berberine is equal to the models in all three. Structure is the lowest value on both sides.

| Part of berberine | Code practices | Structure | Thought |
|---|---|---|---|
| `generative_ui_runtime` | 3.7 | 1.6 | 3.0 |
| `widget_build_install` | 4.3 | 2.5 | 4.3 |
| `widget_runtime` | 3.5 | 2.8 | 4.3 |
| `component_library` | 3.3 | 3.0 | 4.3 |
| `mcp_tool_server` | 4.3 | 3.0 | 3.3 |
| `mcp_bridge` | 4.3 | 3.6 | 4.3 |
| `agent_authoring_guidance` | 4.0 | 3.8 | 3.7 |
| `agent_onboarding` | 4.7 | 3.8 | 3.7 |
| `crash_containment` | 3.7 | 4.0 | 4.3 |

| Model | Compared with | Code practices | Structure | Thought |
|---|---|---|---|---|
| pingdotgg/t3code | `widget_runtime` | 4.0 | 2.5 | 4.0 |
| effect-ts/effect | `widget_runtime` | 3.5 | 3.2 | 4.0 |
| clockworklabs/spacetimedb | `widget_runtime` | 4.3 | 3.0 | 3.7 |
| microsoft/vscode | `crash_containment` | 2.7 | 3.0 | 3.7 |
| home-assistant/supervisor | `crash_containment` | 3.3 | 3.2 | 3.0 |
| openclaw/openclaw | `widget_build_install` | 3.5 | 2.4 | 3.3 |
| get-convex/convex-backend | `widget_build_install` | 3.0 | 2.8 | 4.3 |
| a2ui-project/a2ui | `generative_ui_runtime` | 4.0 | 2.2 | 2.7 |
| phoenixframework/phoenix_live_view | `generative_ui_runtime` | 3.0 | 3.0 | 3.7 |
| get-convex/convex-backend | `generative_ui_runtime` | 4.0 | 2.8 | 4.7 |
| meta/astryx | `component_library` | 3.8 | 2.9 | 4.8 |
| cloudscape-design/components | `component_library` | 3.7 | 3.8 | 3.0 |
| primer/primitives | `component_library` | 2.7 | 2.8 | 2.7 |
| getpaseo/paseo | `mcp_tool_server` | 4.3 | 3.5 | 3.3 |
| tableproapp/tablepro | `mcp_tool_server` | 4.7 | 3.2 | 3.7 |
| basecamp/kamal-proxy | `mcp_bridge` | 4.0 | 3.0 | 4.0 |
| deusdata/codebase-memory-mcp | `mcp_bridge` | 4.0 | 3.9 | 3.7 |
| meta/astryx | `agent_authoring_guidance` | 3.7 | 2.2 | 3.3 |
| storybookjs/storybook | `agent_authoring_guidance` | 4.0 | 3.0 | 3.3 |
| morluto/rea | `agent_onboarding` | 4.3 | 3.0 | 3.7 |
| btsouth/toolport | `agent_onboarding` | 3.3 | 2.5 | 4.3 |

How to read the numbers `model_repos.rating.limits`:

- They rate code that agents read. No agent ran the app.

- The scorers of berberine were not blind. Each one knew the repository and had its project instructions in its context.

- The criterion `failure_handling` is not in the means. Two scorers differed by 2 points or more in 2 of the 7 ratings that have a second scorer.

- Only 7 of the 30 ratings have a second scorer.

- Most models are much larger than our part. Only `component_library` had a model of the same kind. The other models match in part.

## What repeats in many parts `model_repos.patterns`

A pattern is one cause that shows in several parts. The causes are inferred.

| Pattern | Kind | Parts | What happens |
|---|---|---|---|
| `fix_stops_at_the_place_it_was_found` | problem | 7 | A fault is found, understood and fixed at one place. The places next to it with the same fault stay as they were. Sometimes the fix itself lists the places that still have it. |
| `failure_loses_its_reason_before_the_one_who_must_act` | problem | 5 | The code that fails knows the reason. On the way to the agent or the user, the reason is dropped or changed into a general or wrong one. The reader then sees nothing, or advice for another problem. |
| `check_runs_on_a_different_path_than_the_user` | problem | 7 | A check exists and can pass, but it goes through a stand-in: a CLI host, a stub, a switch that turns the neighbour feature off, or another route. The fault sits in the part that the stand-in replaces. |
| `known_gap_recorded_then_built_upon` | problem | 6 | A gap is written down honestly as an open point in a spec or an exemption list. Later work then builds on the same place, and nothing brings the gap back. |
| `old_half_stays_after_a_decision_changes` | problem | 3 | A decision changes and the new path is built. A file, text, check or guide of the old decision stays. It is not harmless: some of these leftovers can stop or mislead the new path. |
| `copied_rule_tied_only_by_a_comment` | problem | 6 | The same rule, type or number is written by hand in two or three packages. At `093236c8`, only a comment such as 'same as' joined the copies. Those comments were removed on 24 December, so at `a09e0f9d` nothing joins them. In the places that were searched, no test compares them. |
| `one_bad_part_stops_everything` | problem | 5 | One bad or optional item takes down much more than itself, because it shares a strict load or a single await with things that matter more. |
| `system_rule_left_to_the_widget_author` | problem | 3 | The platform needs a rule to hold in each widget. Only guide text or a type comment states it, or nothing does. No gate checks it, so each generated widget can break it again. |
| `says_whether_the_call_may_have_run` | good habit | 3 | When a call is cut, the system says if it may already have run, and does not blindly retry it. |
| `build_whole_then_switch` | good habit | 4 | New content is made completely beside the old one, and one rename or commit makes it live. A stop in the middle leaves the old version working. |
| `generated_or_compiler_checked_second_copy` | good habit | 4 | When a second form of the same fact is needed, a script makes it, or the compiler or a test fails when it is not complete. |
| `checks_with_real_faults` | good habit | 3 | Checks cause the real fault: they kill the host, loop, cut a connection or act as an impostor. Some also prove that the check itself can fail. |

One likely cause of the first pattern is a rule of our own. `docs/tasks/README.md` tells an agent to change only the files that its task names. No step asks where else the same fault exists.

## Counted facts `model_repos.structure`

These counts are for main `a09e0f9d`, for our own code only.

| Fact | Count |
|---|---|
| Longest file | `berberine/widgets/src/index.ts`, 1,753 lines |
| Longest function | `apply` in the same file, 963 lines, of which 283 are its own |
| Files that change most, commits since 1 November 2026, without merges | `berberine/mcp/src/index.ts` in about 85 commits, `berberine/widgets/src/index.ts` in 76 |
| Names with the same text in two or more packages | 43 |
| Places with the pattern for the short name of a widget | 10 |
| Import cycles between packages | 1, for types only |
| Import cycles between the nine parts, without build-config files | 5, of which 3 are for code. 84 of our 363 files belong to none of the nine parts and are not covered |

## What to keep `model_repos.keep`

These choices are good. A change must not remove them by accident.

### `widget_runtime`

- `draft_and_one_commit`: Keep it. A widget action works on a private copy and stores one time at its end. If it throws, or runs past its time limit before the commit, nothing of its own state is stored, and other widgets are not held up. If the time limit comes during the commit, the caller is told `timeout-after-write`. A write to another widget inside the action stays when the action fails.

- `write_mark_and_fingerprint`: Keep the two writes. After a crash, a retry with the same request id does not store a second time, and the caller is told that only the answer was lost. An agent that uses one request id for two different calls gets an error, not a silent loss.

- `change_feed_in_memory`: Keep it. The list of recent changes lives in memory. After a restart or a gap, the reader is told `reset` and reads the state again, so nothing is missed in silence.

- `sqlite_on_host_thread`: Keep the database writes on the main thread of the host, because they are fast: 0.05 ms in the middle and 18 ms at worst in a run of 1,000 writes. A worker thread would add much code for no gain that you can feel. The cost is that one slow write holds all widgets for that time.

- `standby_replace`: Keep the sequence: the old version runs until the new one has registered, and a new version that fails to start does not take the widget away. Do not rely on `two versions never write at the same time`, because it is not true. While the new version waits, its timers already run and can write into the data of the old version.

### `crash_containment`

- `decision_in_one_pure_class`: Keep every limit on Host restarts in HostCrashPolicy, the small pure class in Electron main. Put each new limit there. If a retry before the first ready is added (there is none today), put it there too. Do not put one into main.ts or the Host, and do not write a second Host restart loop.

- `the_in_process_watchdog_thread`: Keep the heartbeat thread inside the Host, and keep its rule for sleep. Do not replace it with a slow poll from Electron main. It does not see everything: a host that hangs before the widget runtime starts, or an async wait that never ends, has no observer today.

- `slot_and_provisional_record`: Keep the running slot for synchronous widget code only, and keep the provisional record. A slot held across an await blamed innocent widgets, and commit 22cacd2b corrected that. The provisional record names the widget after an out-of-memory abort, when the Host can no longer write anything.

- `agent_row_gate_and_pid_binding`: Keep one gate in front of every load of an agent widget, and keep each crash record bound to the one process that wrote it. The first code of a bad widget is its top-level code, so the watchdog and the quarantine must exist before the import. The process id and the applied mark stop an old record from convicting a widget after another crash.

- `reload_as_the_release`: Keep Reload as the way out of a quarantine, also when the source did not change. A change of the source also ends a quarantine, but after a wrong blame there is nothing to change in the source. It needs an explicit action, runs the install checks again, and a second crash quarantines the widget again.

### `widget_build_install`

- `two_name_replace`: Keep the order: load the new version beside the old one, commit, then remove the old one, and roll back on a failure. A new version that fails to load leaves the old one running. Do not replace it with stop, load and restore.

- `trial_process`: Keep the trial run in a separate process with its limits, and keep installing exactly the code that passed it. A loop or a crash then never reaches the live widgets. Know its limit: it protects the host, not the Mac.

- `versioned_kit`: Keep the widget kit as whole numbered versions with one link to the current one. A failed package change then never touches the set that installed pages build with, and a start needs no network. Keep the lock, the fixed pnpm major version and the offline start.

- `render_check`: Keep the render check of the real page in a hidden window, also when a build is reused. It takes about 0.6 s and is the only check that finds a page which builds but does not show. Know its limit: it uses the answers of a fresh widget, so a page can still break on the data that a person already stored.

- `gate_refusals`: Keep one form for each refusal: a code, the gate, the place in the author's own files, and what to do next. The author is an agent that acts on this text. Keep the special next steps that exist, for the return types, the page gates, a bad window field and a missing description.

### `generative_ui_runtime`

- `ports_two_layers`: Keep it: host values in one layer, held values in another, with counted holds and one commit for each gesture. Use it as the example for new controls that a user and an agent can both move. It has two known limits, and each has its own item in [the change list](change-list.md): a refused write is silent for the user, and the page ignores new values whose `valuesRev` did not grow.

- `check_before_store`: Keep the check in the host, before the write, with the parser of the page. A bad drawing or a stale edit changes nothing. Do not write that page and host can never disagree.

- `guard_per_part`: Keep `Part` around each slot control, and keep `seen` as the way back to the agent. One broken control shows its error, the others work, and the agent gets the reason. Know its limit: only the ten slot parts have it.

- `hint_and_reread`: Keep the simple rule: the host sends a small notice, and the page reads again. A lost or repeated notice then does no harm, and older pages go on working. Keep ignoring unknown frame types. This is not yet a settled decision. The proposed spec `perf_refresh` wants to put small state into the notice. Decide between the two before anyone builds.

- `no_write_retry`: Keep the rule: the page never sends a write again by itself, because an action can send a message or start real work. If a Retry button for writes is added later, make one `requestId` for each press and reuse it, because the host already removes duplicates by it. The page sends no `requestId` today.

### `component_library`

- `token_source`: Keep the one JSON file with two full skin lists, the small script and the spec that runs it again. A forgotten light or dark value stops the script. Do not add tiers, an override form or a theme component.

- `closed_one_file_parts`: Keep one public file for each part, with our own props and no library type in them. An agent reads one file and knows the part, the guide comes from the same comments, and a change in UI SDK stays inside the file of each part that it touches. A large part can keep its inner pieces in files next to it, marked @internal.

- `storybook_browser_check`: Keep this check in its form. It is the only check that focuses each control in a real browser and measures the mark. Two things to know: it runs only when somebody starts Storybook and runs it, and its list of exempt controls is a list of open faults, not of accepted ones.

- `computed_contrast_spec`: Keep the contrast spec and its method. It reads the real colour files, tests both skins, needs no browser and runs with the shell specs. Its one weakness is that it tests only listed pairs, so add the missing pairs (chart colours, and muted text on the hover fill).

- `start_load_gate`: Keep each heavy control (Select, Combobox, Slider, Dialog, Popover) in its own lazy chunk, and keep tools/ui-sdk-load.mjs. A page then pays for UI SDK, charts or the code editor only when it uses them. When the older controls move to UI SDK, change one rule of the check in the same PR: replace 'the start load has no module of UI SDK' with the size limit that `docs/specs/ui-sdk.md` plans.

### `mcp_tool_server`

- `wait_with_cursor`: Keep widget_await with its cursor. When the user answers in a widget while the agent is busy, the next wait still returns that answer. After a host restart, or very many changes, it says `reset`, and the agent reads the widget again.

- `errors_with_next_step`: Keep the rule that each tool error has a code, a message and a next step, and keep our own check of the input, so that an agent can correct itself in one step. One place does not follow it yet: the adapter's messages for 'not running' and 'the request may have run' give no field for the next step. Two answers give a code, a message and a next step but are not marked as an error: `brief-required` of widget_template, which its spec asks for, and `stale-cursor` of widget_changes. The adapter's messages for 'not running' and 'the request may have run' give no field for the next step.

- `off_tools_listed`: Keep the tools of a mode that is off in the list, and read the switch at each call. The agent can then tell the user what is off, and a change works at once in every chat. Improve one text: the answer must name the switch in the Settings tab of berberine, not an edit of the settings file.

- `sdk_and_strict_fence`: Keep the official MCP package, and keep our own stricter check of each request in front of it. The check of the package lets through an address such as `evil.com@127.0.0.1`, and ours refuses it. Do not remove ours as a duplicate.

- `one_settings_writer`: Keep one writer for the settings file. Each new setting goes through McpSettingsService, which queues the changes, keeps the keys that it does not know, and never replaces a file that it cannot read. Two switches used together then keep both values, and a typo never loses the user's text.

### `mcp_bridge`

- `no_blind_resend`: Keep: a request that may have run is never sent again. Keep a new connection for each request, 503 for a POST only when no host was reached, 502 after a connection, SDK resumption off, and an adapter that stays alive after the error. Do not add keep-alive or a connection pool.

- `one_parent_one_host`: Keep: Electron main is the only process that starts a host, with one link for each host, and a late `null` of an old link changes nothing. No health polling, no two hosts at a time, no drain timers. The reasons: the storage has one writer lock, the exit event reports a dead host at once, and the watchdog stops a host that hangs.

- `fence_and_proof`: Keep: the loopback, browser and Host checks in Electron main, the secret for each host, and the nonce proof before a token is used. They stop a web page in the person's browser from calling widgets through 127.0.0.1, and they stop another program on the port from getting messages. Do not move the adapter to a Unix socket for security alone.

- `fixed_port_no_fallback`: Keep: one fixed port for the life of the app, open through host restarts, and a loud failure when it is taken. The reason is the recorded decision (`widget.mcp_v1`, `safe_host.port`) and one known place for direct clients and scripts. It is not needed to keep chat apps connected, because their entries name the adapter, and the adapter reads the port from mcp.json each time.

- `parallel_requests_on_sdk_transport`: Keep: each line from the chat app is its own request, and the SDK does the headers and the streams. Claude Code holds one listen request open for the whole chat, and `widget_await` holds a call for up to 45 s. With a queue, every other widget call of that chat would wait behind them.

### `agent_authoring_guidance`

- `generated_part_facts`: Keep parts.ts and its one output file. The facts that an agent reads about a part come from the source of the part at each build, so a renamed prop reaches the agent with no extra work. Add no hand-written prop tables.

- `scan_rules_beside_parts`: Keep the scan rule in the comment of each part, and keep the scan as a hint that never blocks an install. Do not count on the scan to make agents use the parts. The part list in the guide must do that. One small fix: the hint for `role="alert"` tells an agent to put any small error line into the boxed alert part, but our design rule asks for a quiet error beside the control.

- `bounded_guide_answers`: Keep the size limits on the guide and the design text as tests, and keep the full list of names as the answer to a wrong part name. Add no fuzzy name matcher. When you raise the guide limit for the part list, also add one limit on the whole answer of the create guide, about 35,000 characters.

- `examples_through_real_gates`: Keep the check that builds the guide's example and the template with the real page gates. Agents copy this code, so it must always build. Update its call of createGuideText when the arguments change.

### `agent_onboarding`

- `small_port_and_writers`: Keep the shape: one small interface and one small file for each agent. To add an agent, add its ID to the list, write one file, and add one line to the table of writers. The compiler refuses a forgotten writer.

- `safe_edit_committer`: Keep the one function that writes the agent settings files that berberine edits itself. It keeps links and file permissions, makes a backup before the first change, and refuses when the file keeps changing. Do not add locks, forced disk writes, or rollback.

- `vendor_cli_for_codex_and_claude_code`: Keep changing Codex and Claude Code through their own command-line tools. Claude Code rewrites its settings file often, so a direct edit could lose data, and a safe editor for the Codex file format is large. Fix only how berberine finds the tool.

- `connected_means_a_real_call`: Keep the rule that Connected needs a real call from that agent after the add, and keep the one fixed adapter path with Needs repair and a click. An entry in a settings file alone proves nothing. Do not repair other apps' settings at the start of berberine, and do not keep a separate record of ownership.

- `vscode_copilot_file`: Keep the file `~/.copilot/mcp-config.json` for VS Code. Microsoft's current reference names it for new setups, and VS Code looks in it by default. Do not move to the profile file `mcp.json`, which belongs to a mode that goes away in February 2027.

## Licences `model_repos.licences`

SpacetimeDB, Convex, and TablePro have licences that limit reuse. Take ideas from them, and copy no code.
