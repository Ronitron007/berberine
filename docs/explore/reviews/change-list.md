# Architecture change list `change_list`

This list gives what to change, delete, or replace in nine parts of berberine. It is the result of [the comparison with other repositories](model-repos.md) of 24 December 2026.

The code was read at main `a09e0f9d`. One item is built: `one_bad_value`. The checks under "Done when" are not written yet. "Fails today" is what we expect from reading the code, not the result of a run. A changed file can make an item wrong, so check the cited code before the work starts.

## How the order was made `change_list.order`

- Harm in normal use comes first.

- Harm to agents that build widgets comes second.

- A rare loss of everything comes third.

- Maintenance comes last.

Inside a class, small work comes first. A size is an estimate.

## All items `change_list.all`

| Name | What | Size | Group |
|---|---|---|---|
| `show_failed_writes` | Show failed writes | medium | now |
| `claude_desktop_connection` | Claude Desktop keeps its connection | medium | now |
| `connect_without_terminal` | Connect without a terminal tool | small | now |
| `setup_ignores_canvas` | Setup ignores our own Canvas | small | now |
| `keep_source` | Keep each widget's source | medium | now |
| `slot_keeps_typing` | Keep what the user typed in a Slot | medium | now |
| `focus_and_progress` | Show focus and progress | small | now |
| `chart_colours` | Chart colours that can be seen | small | now |
| `size_classes` | Size classes that work | small | now |
| `part_list` | Give agents the part list | small | now |
| `one_bad_value` | One bad value must not stop all widgets | small | built |
| `install_test_channel` | Own channel for the install test | small | next |
| `query_copy` | Queries read a copy | small | next |
| `slot_values_fresh` | Slot values never go stale | small | next |
| `try_real_data` | Try a new version on real data | small | next |
| `refuse_broken_programs` | Refuse broken widget programs | medium | next |
| `refuse_dead_controls` | Refuse dead Slot controls | small | next |
| `lazy_toolchain` | Load and build only when needed | medium | next |
| `misleading_answers` | Two misleading tool answers | small | next |
| `say_if_call_ran` | Say if a call ran | small | next |
| `drop_guide_experiment` | Drop the unused guide experiment | medium | next |
| `drop_part_search` | Then drop the part search | medium | next |
| `short_reads` | Short reads of big widgets | small | next |
| `name_the_hang` | Name the widget that hangs | medium | next |
| `panel_returns` | The panel comes back after a restart | small | next |
| `check_connection` | Check a connection at any time | small | next |
| `leave_settings_alone` | Leave users' settings files alone | small | next |
| `recover_first_start` | Recover a failed app start | medium | when touched |
| `port_message` | Say which port is taken | small | when touched |
| `chat_identity` | A stable identity for each chat | medium | when touched |
| `reread_on_reconnect` | Read everything after a reconnect | small | when touched |
| `keep_last_pick` | Keep the last pick | small | when touched |
| `broken_agent_alone` | One broken agent hides only itself | small | when touched |
| `bad_recovery_file` | Survive a bad recovery file | small | when touched |
| `app_writes_fixed_files` | The app writes the fixed page files | small | when touched |
| `one_copy_of_rules` | One copy of the widget rules | medium | when touched |
| `fast_write_tests` | Fast tests for failed writes | medium | when touched |
| `run_style_scan` | Run the style scan by itself | small | when touched |
| `one_colour_list` | One colour list for panel and pages | small | when touched |
| `close_props` | Close the props before UI SDK | medium | when touched |
| `tool_mode_table` | One place for tool switches | small | when touched |
| `forwarder_tests` | Test and log the forwarder | small | when touched |
| `no_fixed_port_in_builds` | No fixed port in build checks | small | when touched |
| `drop_old_names` | Drop names from before the first release | small | when touched |
| `clicks_wait` | Clicks do not wait for installs | medium | not now |
| `drop_storage_move` | Drop the old storage move | small | not now |
| `limit_drawings` | Limit huge drawings | small | not now |

## Do now `change_list.now`

### Show failed writes `change_list.show_failed_writes`

**Problem.** A person presses Save or ticks a box. The action refuses, or the host (the background process that runs all widgets) is restarting. Nothing changes on screen. Also, when two list rows share one write, a press on the second row is lost while the first one runs, with no error.

**Who feels it.** Anyone who uses a widget whose program does not print its own errors.

**What to do.** Show one small line below the content, with the plain reason and a close button. Clear it at the next write. The program library keeps an old error after another write succeeds, so our page must clear the line itself. Do it in the core page and in the Slot (the area where an agent draws controls). In a Slot, show failed reads too.

While a write runs, mark the pressed control as busy, but do not disable it, because that drops the keyboard focus. For two rows with one shared write, run the second press after the first, or say that it was not taken. For no answer, say 'it may have been saved'. Never send a write again by itself. A widget with its own page gets this at its next Reload.

**Done when.** A new shell spec fails on today's code and passes after: (1) a refused write shows its reason, and the line goes at the next write; (2) a host that does not answer shows a text; (3) row 2 pressed while row 1 runs gives a second host call or a visible text.

**Model.** phoenixframework/phoenix_live_view assets/js/phoenix_live_view/view.ts:1682-1731

**Our code.** `berberine/widget-kit/src/index.tsx:268-271`, `berberine/shell/src/program/controls.tsx:27`, `berberine/shell/src/program/controls.tsx:66`, `berberine/widget-kit/src/channel.ts:69-81`, `berberine/shell/src/slot/frame.tsx:71-74`

### Claude Desktop keeps its connection `change_list.claude_desktop_connection`

**Problem.** When Claude Desktop starts before berberine, its first request fails, and its chats have no berberine tools until Claude connects again.

**Who feels it.** People who chat in Claude Desktop. Claude Code already recovers by itself.

**What to do.** First a short trial with a stub (a stand-in) for the adapter, the small program that Claude starts to reach berberine. Try a normal chat and a Cowork or Code session. The stub answers the first request (`initialize`), fails the tool list, then says that the list changed. Go on only if Claude asks for the list again. If it does not, try a tool list that waits for berberine.

If the trial passes, the first commit moves the code that finds the host into one object, with no change in behaviour. Then the adapter always answers `initialize` itself, with the same version choice as the official MCP package, looks for the host about once a second, and sends the notice after a failed list. Change the two spec lines and the one test that state today's behaviour. Without a passed trial, stop: a connected berberine with no tools is worse than a visible failure.

**Done when.** connect-adapter.spec.ts: with no host, `initialize` gets a good answer; after the host appears, one list-changed notice goes out and tools/list works. By hand: Claude Desktop opened first shows the tools after berberine starts, with no restart.

**Model.** basecamp/kamal-proxy internal/server/service.go:744-752 answers a health check by itself while the service is stopped. No model answers `initialize` without its host.

**Our code.** `berberine/mcp/src/adapter.ts:193-248`, `berberine/mcp/src/adapter.ts:280-326`, `apps/desktop/tests/connect-adapter.spec.ts:415-444`, `docs/specs/connect.md:158`, `docs/specs/agent-fixes.md:73`

### Connect without a terminal tool `change_list.connect_without_terminal`

**Problem.** A person with only the ChatGPT desktop app cannot connect: setup turns Connect off and asks for a command-line tool. ChatGPT.app already contains that tool. A person who picks Claude Code without its tool is told to install the Codex tool, which cannot help.

**Who feels it.** New users who do not use a terminal. ChatGPT is one of the two apps that setup shows first.

**What to do.** Do the text fix first, because it needs no trial: each agent carries its own install text. Then run one short trial with a temporary settings folder: can the tool inside ChatGPT.app add and remove our entry when berberine starts it? If yes, search these folders after the PATH (the normal list of folders for tools): the tool folder in ChatGPT.app, ~/.local/bin, /opt/homebrew/bin and /usr/local/bin. In the same change, read LM Studio's home pointer file, and COPILOT_HOME for VS Code.

**Done when.** A connect test with an empty PATH finds a stub codex in the ChatGPT folder and connects. The blocked screen for claude-code has no text about Codex. Both fail today.

**Model.** morluto/rea src/cli/interactiveSetup.ts:387-388

**Our code.** `berberine/shell/src/setup/steps.tsx:221-235`, `berberine/widget-main/src/connect/cli.ts:8-22`, `berberine/widget-main/src/connect/cli-writer.ts:43`, `berberine/widget-main/src/connect/lm-studio.ts:12`, `berberine/widget-main/src/connect/vscode.ts:12`

### Setup ignores our own Canvas `change_list.setup_ignores_canvas`

**Problem.** On a new install, the app installs its own Canvas widget in the background. If Canvas lands after the person picks a chat app, setup jumps to its last step, says 'Your widget is ready', and records the setup as done, with no chat app connected. It does not open by itself again. The person must find Setup Guide in the menu of the menu bar icon.

**Who feels it.** A new user in the first minutes. How often it happens is not measured.

**What to do.** Mark a widget that the app installed in the widget list. The host already knows its source folder, and isSeedFolder tells it apart. Setup skips marked widgets.

**Done when.** A case in setup-wizard.spec.mjs adds 'canvas' during the step Connect, and the step stays on Connect. It fails today. A normal new widget still moves the step to Done.

**Model.** morluto/rea src/application/SetupNextStep.ts:46-56

**Our code.** `berberine/shell/src/setup/wizard.tsx:84-94`, `berberine/widget-main/src/index.ts:267-283`, `berberine/mcp/src/seed.ts:26-29`

### Keep each widget's source `change_list.keep_source`

**Problem.** The app stores only the path of a widget's source folder. When that folder goes, Reload fails and nobody can change the widget. A second fault in the same record: a quit in the few seconds between the code switch and the page switch leaves new code with an old page.

**Who feels it.** People who asked an agent for a widget and need a Reload after an app update.

**What to do.** Ship it before, or in, the release with the page changes of this list, because that release shows Reload on every older agent page. At the start of an install, copy src/ and page/ one time to a work folder, and let each check read that copy. Then keep it in the bundle folder under source/. Reload uses the original folder while it exists, else the copy. widget_describe names the copy and tells the agent to work in a folder of its own. Copy the installed widgets one time at a host start, and mark such a copy as possibly newer than the running code.

It cannot bring back a folder that is already gone. In the same record, store the name of the page build. At start, repair the page link of the bundle that runs.

**Done when.** tools/widgets-create.mjs: delete the source folder, Reload works, and the state stays. A replay that stops the host between the code switch and the page switch shows the matching page after the restart. Both fail today.

**Model.** openclaw src/infra/install-package-dir.ts:499

**Our code.** `berberine/mcp/src/creation.ts:92-96`, `berberine/mcp/src/creation.ts:195-201`, `berberine/mcp/src/creation.ts:398`, `berberine/mcp/src/creation.ts:703-705`, `berberine/mcp/src/creation.ts:811`

### Keep what the user typed in a Slot `change_list.slot_keeps_typing`

**Problem.** Each time the agent edits a drawing in a Slot, every control is built again. Typed text, focus, a running drag and the check marks of goals are lost. Closing another tab of the Slot does the same.

**Who feels it.** A user who works in a Slot while the agent changes it.

**What to do.** Key the drawing by its name and a draw count from the host. A new draw then starts fresh, and an edit keeps the controls. A stored drawing with no count reads as count 0. Key each control by its ports (the named values it is bound to). At a new revision (the number that goes up with each change), clear only the broken parts, and send the last renderer errors again.

**Done when.** Slot specs fail today and pass after: typed text survives an edit of another part; closing another tab keeps it; an unchanged error is reported again. Two cases must keep passing: a new draw under the same name starts fresh, and a drag ends well when its port changes.

**Model.** a2ui-project/a2ui typescript/core/web_core/src/processing/message-processor.ts:1745-1763

**Our code.** `berberine/shell/src/slot/frame.tsx:86`, `berberine/shell/src/slot/controls.tsx:332-343`, `berberine/widgets/src/composable/actions.ts:126-131`

### Show focus and progress `change_list.focus_and_progress`

**Problem.** A person who uses the Tab key cannot see which input, switch, checkbox, select or tab has the focus. A progress bar at 60% tells a screen reader only that something runs. The saved HTML of a test protects both faults, so fix both and save it one time.

**Who feels it.** Keyboard and screen reader users, in widgets and in our own Settings tab.

**What to do.** Delete the class outline-none from the listed controls. Give TabsContent an inset mark and the chart a normal one. Keep the class on popup boxes and list options. Empty the list NO_FOCUS_MARK in the check of Storybook (the tool that shows each part on its own). Limit Progress to 0 to 100, and pass the value and the label on.

Ship this, the chart colours and the size classes in one release, because each release that changes the shell (the shared page code) shows Reload on every older agent page.

**Done when.** berberine/storybook/check.mjs passes with an empty NO_FOCUS_MARK. A test reads role progressbar, the name, and aria-valuenow 60. Both fail today.

**Model.** meta/astryx packages/core/src/utils/focusOutline.stylex.ts:96-111

**Our code.** `berberine/shell/src/ui/input.tsx:17`, `berberine/shell/src/ui/switch.tsx:17`, `berberine/shell/src/ui/checkbox.tsx:20`, `berberine/shell/src/ui/select.tsx:56`, `berberine/shell/src/ui/tabs.tsx:34`, `berberine/shell/src/ui/tabs.tsx:43`

### Chart colours that can be seen `change_list.chart_colours`

**Problem.** In the light skin, a chart with one series is bright yellow on near white: contrast 1.46, and a graphic needs 3. Chart colour 3 on light (2.37) and colour 4 on dark (2.65) fail too. In the dark skin, the second line of a list row drops to 3.99 under the pointer, and text needs 4.5.

**Who feels it.** Anyone who looks at a chart in the light skin, or points at a list row in the dark skin.

**What to do.** Give charts 1 and 3 a darker value for light, and chart 4 a lighter one for dark. Make the dark muted text a little lighter (#948F82 gives 4.55). These need palette entries of their own, because the accent and error colours share the old ones. The spec keeps the chart colours open until the operator sees screenshots, so the pull request shows them in both skins. Ship it in one release with the focus fix.

**Done when.** contrast.spec.mjs checks the five chart colours on a card (at least 3) and muted text on the hover fill (at least 4.5), in both skins. It fails with today's values.

**Model.** primer src/tokens/functional/color/data-vis.json5:3-109

**Our code.** `berberine/shell/src/skins.json`, `berberine/shell/src/skins.tokens.json:535`, `berberine/shell/tests/contrast.spec.mjs:69`, `docs/specs/skins.md:342`

### Size classes that work `change_list.size_classes`

**Problem.** The title of a plain Card touches its border, because its header has no side padding and the content has 24 points. Also, an agent writes a small Card with gap-2 p-3, and the large gap and the large top and bottom padding stay, with no error.

**Who feels it.** Everyone who looks at a widget page with a plain Card, and agents that build pages.

**What to do.** Write the default sizes of Card, CardContent, CardFooter and Input in the [:where(&)]: form that Stage uses, so that a caller's class wins. Give CardHeader the same side padding in that form. The Card header of widget programs sets its own padding to 0, so it stays as it is. Remove the three ! in settings.tsx. Do it after the focus fix, because both change the same saved test file, and ship both in one release.

**Needs first.** `change_list.focus_and_progress`

**Done when.** A compiled-style test: <Card className="gap-2 p-3"> has the small gap and padding, and the header of a plain Card has the same side padding as the content. Both fail today.

**Model.** meta/astryx packages/core/src/Card/Card.tsx:215-225

**Our code.** `berberine/shell/src/ui/card.tsx:16`, `berberine/shell/src/ui/card.tsx:28`, `berberine/shell/src/ui/card.tsx:63-76`, `berberine/shell/src/ui/input.tsx:17`, `berberine/shell/src/main-widget/settings.tsx:198`

### Give agents the part list `change_list.part_list`

**Problem.** An agent describes each component in a full line, as our guide asks. In a test of 20 such lines, the search said 'no part fits, make your own' for 12 parts that exist. For Switch, Checkbox, Tabs, Progress and Separator, the props answer (the list of settings of a part) only points at another library.

**Who feels it.** Every agent that builds a widget, then the user who gets home-made controls.

**What to do.** This needs the yes of the operator, because the approved spec of 18 December says that the guide gives part names only. Put the existing one-line list of parts in the create guide in place of bare names. Raise its limit to about 25,500 characters, in the test and in the spec, and add one limit of about 35,000 for the whole answer. Change the search answer to 'no match found, check the list'. Name the main props in the comment of those five parts, after the first sentence.

Add one line to the guide: an action with no required argument really runs at each install and Reload. The brief and the search stay for now; the item `change_list.drop_part_search` decides on them. No paid run.

**Done when.** A test fails when the guide lacks the line of any part, when the guide or the whole answer passes its limit, or when the props of switch do not name onCheckedChange.

**Model.** storybookjs/storybook code/core/src/shared/open-service/toolsets/docs/definition.ts:200-202

**Our code.** `berberine/mcp/src/create-guide.ts:8-20`, `berberine/mcp/src/create-guide.ts:183-187`, `berberine/mcp/src/kit-search.ts:23`, `berberine/mcp/src/kit-search.ts:95-115`, `berberine/mcp/src/kit-tools.ts:177-186`

## Do next `change_list.next`

### One bad value must not stop all widgets `change_list.one_bad_value`

**Built on 26 December 2026,** with version 0.3.16. [The spec](../../specs/one-bad-record.md) tells what the app does now. The text below is from before the change.

**Problem.** If widget code stores nothing or a function as its new state, the app says ok and writes a broken record. At the next start the storage does not open, and no widget works until a person repairs the file by hand.

**Who feels it.** Rare, and not seen. The type check at install stops the usual form of the mistake. But the user then loses all widgets at once, so it is the first item of this group.

**What to do.** Refuse a value with no JSON form before the write, with a clear error. (JSON is the text form in which the state is stored.) Do it at the commit, the first start state, and the stored answer of a call. A look at the top-level value is enough, so big states cost nothing extra (inferred). In the install test, warn about a value that JSON changes, such as a Set. On the read side, accept a record with no data as null, and ignore unknown fields.

For records that can be lost (requests, windows, notes), use a harmless default.

**Done when.** Tests on real SQLite in a temporary file: each of the three writes with a function gives an error and stores nothing. A database with one state without data opens, and the other widgets answer. Both fail today.

**Model.** effect-ts/effect packages/effect/src/cluster/MessageStorage.ts:816-831

**Our code.** `berberine/widgets/src/index.ts:284-334`, `berberine/widgets/src/index.ts:1052-1075`, `berberine/widgets/src/index.ts:1242`, `berberine/widgets/src/index.ts:1390`

### Own channel for the install test `change_list.install_test_channel`

**Problem.** The install test sends its result over the same output that the widget logs to. A widget whose queries answer more than about 64 KB is refused with a text that explains nothing. A log line that starts with 'RESULT ' can end the host, and all widgets with it.

**Who feels it.** Agents that build widgets with much data. The second case hits everyone, but is unlikely.

**What to do.** Send steps and the result over a separate process channel. Keep the heartbeat (a sign of life each 0.1 s), because the rule for stuck widgets reads it. Let the child exit only after the send is confirmed. Check the shape of the message. Turn a failed start of the test process into a normal install error, also in the page check.

**Done when.** tools/widgets-test-gate.mjs has two new cases that fail today: a widget that logs 'RESULT 3-1' passes, and a query that answers 200 KB passes. The present stall cases still pass.

**Model.** openclaw src/plugins/runtime-compiler.ts:32

**Our code.** `berberine/mcp/src/test-gate.ts:30-74`, `berberine/mcp/src/testrun-child.ts:314-315`, `berberine/mcp/src/page-gate.ts:277`

### Queries read a copy `change_list.query_copy`

**Problem.** A query (an action that only reads) gets the real stored state. An ordinary sort() in a query reorders the data for everyone with no new revision, and the next save writes that order. A timer write that changes its input and then throws leaves half a change live.

**Who feels it.** Agents that build widgets, and users who see data move with no cause.

**What to do.** Give a query a copy, one for each revision in a call. Run timer writes on a copy too, and do the same in the install test. If the state cannot be copied, give the old object, so that no installed widget stops.

**Done when.** Runtime tests that fail today: a sorting query leaves the state as it was, and a write that throws half way leaves nothing. A state with a nested function still answers.

**Model.** pingdotgg/t3code apps/server/src/persistence/OrchestrationCommandReceipts.ts:98-115

**Our code.** `berberine/widgets/src/index.ts:1052-1062`, `berberine/widgets/src/index.ts:1093-1096`, `berberine/mcp/src/testrun-child.ts:166-177`

### Slot values never go stale `change_list.slot_values_fresh`

**Problem.** A widget's own action changes the Slot values but does not raise the counter valuesRev. The host has the new values, and the open window keeps the old knobs with no error. After a reset to the start state, the page also ignores the next moves.

**Who feels it.** Agents that build Slot widgets, and their users.

**What to do.** Let the runtime raise the number at the commit when the values changed, and never let it go down. Correct the comment in widget.d.ts. Do it after `change_list.query_copy`, because a write that changes its input in place hides the difference.

**Needs first.** `change_list.query_copy`

**Done when.** Tests that fail today: an own action, a timer, and a reset to the start state each give a higher number, and the page then takes the next move.

**Model.** phoenixframework/phoenix_live_view lib/phoenix_live_view/channel.ex:957-966

**Our code.** `berberine/widgets/src/index.ts:1052-1067`, `berberine/widgets/src/composable/actions.ts:145-156`, `berberine/shell/src/slot/ports.ts:65-70`, `berberine/mcp/widget/widget.d.ts:166-167`

### Try a new version on real data `change_list.try_real_data`

**Problem.** A new version is tested only on its own empty start state. An agent that renames a field passes the install, and the user then sees an empty list or an error.

**Who feels it.** Agents that change a widget, and its user.

**What to do.** After a reinstall is live, call each query that takes no arguments one time on the real state. Put each error or type mismatch in the install answer as a warning that says to read the old shape too. Do not refuse the install. When an answer does not match its declared type, the host makes a warning, but the route that the page calls leaves it out. This change gives that warning to the agent.

**Done when.** tools/widgets-create.mjs: reinstall with a renamed field over stored data, and the answer has a warning that names the query. It fails today.

**Model.** none for this small form; clockworklabs/spacetimedb crates/core/src/host/host_controller.rs:1656-1688 does the check before the switch (idea only, no copied code)

**Our code.** `berberine/mcp/src/creation.ts:845-863`, `berberine/mcp/src/testrun-child.ts:161`, `berberine/widgets/src/index.ts:1331-1332`

### Refuse broken widget programs `change_list.refuse_broken_programs`

**Problem.** An agent misspells a component in a widget program (the short text that says what the window shows). Without a page of its own, the install says success and the user sees 'The program has errors'. With a page, the agent gets only 'unknown-component', with no name. A name that is used but never defined is not reported at all.

**Who feels it.** Agents that build widgets, then their users.

**What to do.** With no page, parse the program at install, and refuse parser errors and undefined names. With a page, keep the full message and the statement, add undefined names, and refuse parser errors. Query and Mutation errors stay warnings. Skip a widget with its own component set in the no-page case. If the component list is missing, warn and go on.

**Done when.** Install cases that fail today: 'Buton' and an undefined name are each refused with the name and the statement, with and without a page. A query error only warns.

**Model.** a2ui-project/a2ui typescript/core/web_core/src/processing/message-processor.ts:1832-1858

**Our code.** `berberine/mcp/src/creation.ts:355`, `apps/desktop/src/berberine-render-check.ts:225-241`, `berberine/widget-kit/src/index.tsx:268-271`

### Refuse dead Slot controls `change_list.refuse_dead_controls`

**Problem.** The host accepts a knob on a choice value, and a Look (a preset button) with a value that does not exist. The control then does nothing useful, and the agent hears at most later that something is wrong.

**Who feels it.** Agents that draw in a Slot, then the user who presses the dead control.

**What to do.** At draw and edit, check the kind of each port and each plain Look value. Let variables, Query fields and numbers out of range through, because they work today. Name the statement and the component in each error. Do not apply this when a stored drawing is only read. If the page of the widget is from an older app version, say so in the draw answer, because that page can lack newer components.

**Done when.** slot-validate.spec.ts: a Knob on a choice port and Look {mode: "warm"} are refused with the statement name. Both pass the check today. A stored drawing with one dead control still shows.

**Model.** a2ui-project/a2ui typescript/core/web_core/src/validation/payload-validator.ts:314-329

**Our code.** `berberine/widgets/src/composable/validate.ts:17-80`, `berberine/widgets/src/composable/actions.ts:61-88`, `berberine/shell/src/slot/controls.tsx:270`

### Load and build only when needed `change_list.lazy_toolchain`

**Problem.** Each start loads the TypeScript compiler, about 78 MB and 0.1 s, also on days with no install. An install of an unchanged page builds it again, 1 to 6 s, and throws the result away.

**Who feels it.** Everyone pays the memory, but few will notice. Agents that change only src/ feel the wait.

**What to do.** Two separate pull requests. (1) Load the two files that import TypeScript at first use. Both are needed; one alone saves nothing. (2) When the build of the same content exists, skip the build and run only the render check on it. Electron main (the desktop app process) refuses such a folder today, so change isCheckBuild too.

Store the build warnings, so that a reused build still reports them.

**Done when.** A test fails when a host start loads typescript. In the real app, a second install of the same page reports a reused build with no run of Vite (the page builder), passes the render check, and gives the same warnings.

**Model.** openclaw src/plugins/runtime-compiler.ts:27

**Our code.** `berberine/mcp/src/loop-check.ts:1`, `berberine/mcp/src/kit-scan.ts:3`, `berberine/mcp/src/page-gate.ts:339-350`, `apps/desktop/src/berberine-page-path.ts:4`, `apps/desktop/src/berberine-page-path.ts:31-33`

### Two misleading tool answers `change_list.misleading_answers`

**Problem.** An agent that asks for changes of a misspelled widget hears 'nothing changed' again and again, so it can tell the user that they did not answer. Also, the text for a mode (a group of tools) that is off tells the user to edit the settings file, although Settings has a switch.

**Who feels it.** Agents, and the user they talk to. Rare, because a normal listener reads the slug (the short name of a widget) first.

**What to do.** When a cursor (the place in the change list) and a slug match nothing and no such widget is installed, answer unknown-widget. Keep the feed for a widget that is off, failed or just removed. Change the one mode-off sentence so that it names Settings, MCP modes. Change the check that expects the empty list today.

**Done when.** tools/widgets-mcp.mjs: a wrong slug with a cursor gives unknown-widget, and a turned-off widget still gives its feed. A test fails when the mode-off text names the file.

**Model.** getpaseo/paseo packages/server/src/server/agent/tools/paseo-tools.ts:4186-4197

**Our code.** `berberine/mcp/src/index.ts:656-669`, `berberine/mcp/src/index.ts:118`, `tools/widgets-mcp.mjs:374-376`

### Say if a call ran `change_list.say_if_call_ran`

**Problem.** When berberine quits or restarts, a request that was never sent gets the same error as one that may have run. The agent then drops a safe write or risks a double one.

**Who feels it.** Chats that send something at that moment.

**What to do.** Add the reason handshake-failed with the text: the request did not run, send it again. Keep the old reason for every failure after the send, and say that the request may have run. For a refused header, say that it did not run, but do not advise a second send. Try the token step (the short check before each connection) one more time after a drop or a 502, and after a time-out only if the message has time left. If `change_list.claude_desktop_connection` goes ahead, do this after it, because both change the same function.

**Done when.** connect-adapter.spec.ts: one drop of the token step succeeds with one request sent, and two drops give the new text with none sent. Both fail today.

**Model.** codebase-memory-mcp src/daemon/runtime.c:4217-4223

**Our code.** `berberine/mcp/src/adapter.ts:26-42`, `berberine/mcp/src/adapter.ts:199-222`, `berberine/mcp/README.md:218-225`

### Drop the unused guide experiment `change_list.drop_guide_experiment`

**Problem.** The app carries a second version of the widget guide, two switches in Settings, and a log, all for a comparison that never ran. Two check scripts still expect the old behaviour and should fail today.

**Who feels it.** Whoever changes the guide: each text change must keep two versions in step. A user loses two puzzling switches.

**What to do.** One question for the operator: is the comparison of version A with version B still wanted? If no, delete the version B texts, both switches, the Settings section, the log code and both scripts, and correct the two specs that describe version B. The scan for home-made controls then always runs. Keep the log file on disk. Add two small cases to tools/widgets-create.mjs.

If yes, run the comparison first and repair the scripts.

**Done when.** A search for versionB, askFirst and kit-metrics finds nothing in the code. widgets-create.mjs fails when a raw <select> gives no hint.

**Our code.** `berberine/mcp/src/create-guide.ts:183-187`, `berberine/mcp/src/kit-metrics.ts:32`, `berberine/mcp/src/kit-matching-settings.ts:1`, `berberine/shell/src/main-widget/kit-matching.tsx:1`, `tools/widgets-kit-matching.mjs:126`

### Then drop the part search `change_list.drop_part_search`

**Problem.** With the list in the guide, the search and the required brief (a form that the agent fills in before it gets files) may be a second, worse way to find a part. Also, some parts look alike, and nothing says which one to use. An example is an alert or a status line for an error beside a button.

**Who feels it.** Agents that build pages. That they confuse look-alike parts is inferred.

**What to do.** Compare list and search on about 15 needs. This is a paid run, and deleting the brief reverses a choice of the operator of 19 December, so both need the yes of the operator. If the list wins, first put the argument lines of all program entries in the Slot's own guide, then delete the search, the needs and the required brief. After that, name the neighbour in the first sentence of each look-alike part. If the search stays, first stop it from reading that sentence, because it would match the wrong part.

**Needs first.** `change_list.part_list`, `change_list.drop_guide_experiment`

**Done when.** The paid run gives a count of right parts for both ways, and the search is deleted only if the list has more. A test on the part list fails when one of the named pairs does not mention its neighbour, or when the guide passes its limit.

**Model.** meta/astryx packages/core/src/Popover/Popover.doc.mjs:222-266

**Our code.** `berberine/shell/scripts/parts.ts:142`, `berberine/shell/src/ui/alert.tsx:26`, `berberine/shell/src/ui/status-line.tsx:14`, `berberine/mcp/src/kit-search.ts:58`, `berberine/mcp/src/kit-tools.ts:177-186`

### Short reads of big widgets `change_list.short_reads`

**Problem.** An agent that reads a widget gets the whole stored state each time. For a canvas with a pasted image, that is the whole image as text.

**Who feels it.** Agents that listen to a large widget. No real size is measured.

**What to do.** Now, add one guide line: read a big widget again through its own short query, such as `tree` of the canvas. Merge the call trace (a log of each tool call) first, [Ronitron007/berberine#545](https://github.com/Ronitron007/berberine/pull/545), and read the real sizes. If the trace shows large answers, add one size limit that gives the size and the names of the queries. The written contract says 'the full state', so the limit needs the yes of the operator.

**Done when.** A test on the interact guide fails without the new line. If a limit follows, a test with a 1 MB state fails when the answer is not the short form.

**Model.** TableProApp/TablePro apple/TablePro/Core/Database/Access/ExternalAnswerBudget.swift:56-138 (idea only, no copied code)

**Our code.** `berberine/mcp/src/index.ts:656-664`, `berberine/mcp/src/interact-guide.ts:69-75`, `docs/specs/widget-contract.md:69`

### Name the widget that hangs `change_list.name_the_hang`

**Problem.** When a widget loops in a timer or after a wait, all widgets freeze for 10 s and the panel names nobody. Two such crashes in 60 s turn off every agent widget. The add-on that should name the culprit never loads in the shipped app.

**Who feels it.** Agents that build widgets, and the user of such a widget. This is insurance. No such crash is known from normal use.

**What to do.** Replace the add-on with Node's own inspector in the watchdog thread (the helper that stops a frozen host). Pause, read the innermost frame (the code that runs now), and blame only a frame inside a widget folder. Allow one read at a time, with a time limit. Confirm it first in the packaged app. Then delete the add-on and correct the two specs.

If the trial fails, delete the add-on anyway and count timer callbacks as running widget code.

**Done when.** tools/widgets-watchdog.mjs on Electron's Node: a widget that loops in a timer is named, and the other widgets come back. It fails today.

**Model.** microsoft/vscode src/vs/workbench/contrib/extensions/electron-browser/extensionsAutoProfiler.ts:91-115

**Our code.** `berberine/widgets/src/watchdog.ts:69-86`, `berberine/widgets/src/watchdog-worker.ts:52-69`, `berberine/widgets/src/watchdog-worker.ts:180-188`, `berberine/widgets/package.json:47`, `docs/specs/safe-host.md:19`

### The panel comes back after a restart `change_list.panel_returns`

**Problem.** One freeze of 2 s in the panel's own code puts the panel into quarantine (the stored list of widgets that may not run). The panel holds the widget list, Reload, Settings and Connect. An app restart does not bring it back.

**Who feels it.** A user on a slow Mac. Never seen, but then the app has no controls.

**What to do.** A decision of the operator, open in `widget_fv.open`: end the quarantine of a built-in widget at the next app start, and say so in the failure text. A panel that really fails again still leaves the other widgets running. The 2 s limit counts waiting time and not work, so a busy Mac can cause a wrong blame.

**Done when.** tools/widgets-watchdog.mjs: block main, see it held, start with a new Electron process id, and main is live. It fails today. An agent widget stays held. The formal model says the same.

**Model.** home-assistant/supervisor supervisor/plugins/base.py:194-230

**Our code.** `berberine/widgets/src/isolation.ts:204-228`, `berberine/widgets/src/isolation.ts:278-286`, `berberine/widgets/src/watchdog.ts:14`, `docs/specs/widget-fv.md:101`

### Check a connection at any time `change_list.check_connection`

**Problem.** When a connected agent stops working, its row still shows a green Connected, and the check that could help is hidden. A row whose entry was copied from another agent waits for ever with no reason.

**Who feels it.** A user whose connection broke. Rare.

**What to do.** Add one check button for the whole tab, not one for each row, because it tests the adapter that all agents share. A good result says: berberine's side works, restart the agent. Refresh the page while it runs. Compare the arguments of the entry too, and show Needs repair when they differ.

**Done when.** A shell spec with all rows connected runs the check and sees its result with no other refresh. An entry with a foreign --app shows Needs repair. Both fail today.

**Model.** morluto/rea src/mcpDoctor.ts:116-197

**Our code.** `berberine/shell/src/main-widget/connect.tsx:21-26`, `berberine/shell/src/main-widget/connect.tsx:194-196`, `berberine/widget-main/src/connect/actions.ts:46-64`

### Leave users' settings files alone `change_list.leave_settings_alone`

**Problem.** Repair replaces the whole berberine entry, so a time limit that the user added is lost. Disconnect can delete the user's own comments beside our entry. Connect can move a comment and format the entry before ours again.

**Who feels it.** The few people who edit these files by hand. It is their file, so trust is at stake.

**What to do.** In files that we edit, change only our command, arguments and off switch. Insert or cut only our entry, read the file again, and refuse if any other value changed. For Codex and Claude Code, one sentence beside Repair says that added settings are lost.

**Done when.** connect-writers.spec.ts with exact text: our entry first, last and only, with comments on each side and Windows line ends. An added timeout survives Repair for JSON and Hermes. Both fail today.

**Model.** morluto/rea src/application/ClientConfigurationDocument.ts:840-890

**Our code.** `berberine/widget-main/src/connect/safe-edit.ts:62-76`, `berberine/widget-main/src/connect/common.ts:50-51`, `berberine/widget-main/src/connect/hermes-yaml.ts:88`

## Do when the code changes anyway `change_list.when_touched`

### Recover a failed app start `change_list.recover_first_start`

**Problem.** If the host dies while the app starts, a fatal dialog opens at once. If no widget is named, its button Restart repeats the same failure. The spec promises safe mode (a start without agent widgets) here, and that is not true.

**Who feels it.** A user with an agent widget that blocks at launch. All widgets are down until they find the third button. Rare, not seen.

**What to do.** Do it only if a start still fails after `change_list.name_the_hang`, which removes most cases. Allow one automatic try: a normal start when a widget is named, safe mode when none is. A second failure opens the dialog. Put the rule in HostCrashPolicy, the class that holds the restart limits. A host started after a failed update must stay loud.

Correct the sentence in the spec now, in a docs change.

**Needs first.** `change_list.name_the_hang`

**Done when.** A supervisor test and a boot-loop check: a widget that blocks at launch ends in a usable app with no click. It fails today. Two failures open the dialog.

**Model.** home-assistant/supervisor supervisor/homeassistant/core.py:132-136

**Our code.** `apps/desktop/src/berberine-supervisor.ts:105-109`, `apps/desktop/src/main.ts:865-866`, `apps/desktop/src/main.ts:949-980`, `docs/specs/safe-host.md:81`

### Say which port is taken `change_list.port_message`

**Problem.** When another program holds port 47615 (the fixed local address that agents call), berberine does not start. The dialog blames another berberine and names no port, and Restart shows the same dialog.

**Who feels it.** A person who runs another program on that port. For a second berberine, today's text is right.

**What to do.** Do it with the next change of the start dialogs. Throw a named error for this one case. The dialog names the port and the two cures: quit the other program, or set BERBERINE_MCP_PORT in the .env file. Write it in all 8 languages. Keep the log line.

Add no fallback port.

**Done when.** fatal-recovery.spec.ts: the error of the port owner shows 47615 and the variable name. It fails today. The same words from a plugin keep the old text.

**Model.** codebase-memory-mcp src/daemon/bootstrap.c:917-942

**Our code.** `apps/desktop/src/berberine-mcp-port.ts:277-285`, `apps/desktop/src/fatal-recovery.ts:78-90`, `apps/desktop/src/locale.ts:70`

### A stable identity for each chat `change_list.chat_identity`

**Problem.** The host promises that a retry with the same request id does not run twice. Each reconnect gives the agent a new identity, so the promise fails, and a message can appear twice. Also, the host reads a token file (stored access keys) at each start and then drops everything in it, because old keys are not valid. When that file is damaged, the whole agent server does not start.

**Who feels it.** A chat whose host dies in the short time between a write and its answer. Rare, never seen.

**What to do.** Do it at the next change of the token step, and in any case before remote access. Three commits in this order. (1) Keep the tokens in memory only, and delete mcp-tokens.json and its code. (2) Move the access checks into one file with fast tests over real HTTP. (3) The adapter makes one random id at its start and sends it at each token request.

The host builds the identity from it. The 'may have run' text then says: retry with the same request id.

**Needs first.** `change_list.say_if_call_ran`

**Done when.** A crash check through the adapter: kill the host after the commit, retry with the same id, and the state changes one time. It fails today. The host never writes a token file.

**Model.** getpaseo/paseo packages/server/src/server/agent/mcp-token-registry.ts:12-33

**Our code.** `berberine/mcp/src/index.ts:419-436`, `berberine/mcp/src/index.ts:862-963`, `berberine/mcp/src/adapter.ts:204`, `docs/specs/widget-fv.md:33`

### Read everything after a reconnect `change_list.reread_on_reconnect`

**Problem.** If the host dies just after it announces a program change, the page shows 'Could not load the widget' until the user presses Retry. If program and data both changed while the line was down, the page can show old data.

**Who feels it.** A user after a host crash at a bad moment. Rare.

**What to do.** Do it with the next change of the page's load code. On each reconnect, load the program and run the queries again, with no comparison. Number the loads, so that only the newest one sets the page. Keep a working program when a load gets no answer.

**Done when.** Specs that fail today: a failed load recovers at the next reconnect with no press, and a change of both revisions reads both.

**Model.** phoenixframework/phoenix_live_view assets/js/phoenix_live_view/view.ts:509-523

**Our code.** `berberine/widget-kit/src/index.tsx:159-240`, `berberine/widget-kit/src/channel.ts:51-66`

### Keep the last pick `change_list.keep_last_pick`

**Problem.** A person picks Warm and then Formal while the first write still runs. The second pick is dropped, and the control goes back to Warm.

**Who feels it.** Users of a control that starts a slow outside service. Rare: a local write takes milliseconds, so there is no time for a second pick.

**What to do.** Remember the last pick and run the action once more when the first ends. End the hold (the time in which the control shows the pick before the host confirms it) early after a refusal. Keep 1.5 s as the upper limit.

**Needs first.** `change_list.show_failed_writes`

**Done when.** control-hold.spec.mjs with a host whose answers the test releases: two picks give two calls, and the last one shows. It fails today.

**Model.** phoenixframework/phoenix_live_view assets/js/phoenix_live_view/element_ref.ts:183-190

**Our code.** `berberine/shell/src/program/value.ts:10-29`, `berberine/shell/tests/control-hold.spec.mjs:83-98`

### One broken agent hides only itself `change_list.broken_agent_alone`

**Problem.** One broken Hermes file hides all ten agents in Connect, and setup then loads for ever. An entry that the user switched off can still show as connected.

**Who feels it.** Almost nobody: that file is broken for Hermes too.

**What to do.** Do it with the next new agent or writer change. Catch the failure of each agent on its own row. Setup shows Try again. Show an entry as off only for agents whose own docs prove the setting. Leave the larger rewrite.

**Done when.** A test with a Hermes file that has an unresolved alias gives nine good rows and one row with a problem. It fails today.

**Model.** btsouth/toolport src-tauri/src/clients.rs:5710-5909

**Our code.** `berberine/widget-main/src/connect/actions.ts:46-65`, `berberine/widget-main/src/connect/hermes-yaml.ts:30-35`, `berberine/shell/src/setup/wizard.tsx:19-30`

### Survive a bad recovery file `change_list.bad_recovery_file`

**Problem.** An error while a crash record is applied stops all widgets, and can come back at each start. The one real cause found is a full disk.

**Who feels it.** Almost nobody. Never seen.

**What to do.** One catch around reading and applying the files, and one around the write. Log one line, keep the quarantine in memory, and go on. Write no separate parsers.

**Needs first.** `change_list.panel_returns`

**Done when.** A start with a null crash record, and one with a write that fails, each end with live widgets and one log line. Both fail today.

**Model.** home-assistant/supervisor supervisor/utils/common.py:88-113

**Our code.** `berberine/widgets/src/isolation.ts:204-221`, `berberine/widgets/src/isolation.ts:278-286`, `berberine/widgets/src/records.ts:49-62`

### The app writes the fixed page files `change_list.app_writes_fixed_files`

**Problem.** An install refuses a page when index.html, main.tsx, or the fixed style block of styles.css differs from our template. The template of these parts has not changed since the first release, so a page that keeps them passes today. The first release that changes the template would make Reload refuse every existing page, and the user cannot fix that.

**Who feels it.** Nobody today. Everyone with agent widgets on the day the template changes.

**What to do.** Do it before the next template change, never after. Write index.html and main.tsx from the template into the work copy of the install, replace the fixed style block of styles.css where it stands, and install with a warning that names the file. Keep the refusal for a missing or doubled style block and for links.

**Needs first.** `change_list.keep_source`

**Done when.** tools/widgets-create.mjs: a page with an old main.tsx installs with a warning and renders. It is refused today.

**Model.** openclaw src/cli/plugins-control-ui-build.ts:64

**Our code.** `berberine/mcp/src/page-gate.ts:92`, `berberine/mcp/src/page-gate.ts:117`, `berberine/mcp/src/page-gate.ts:163-186`, `docs/specs/agent-library.md:69`

### One copy of the widget rules `change_list.one_copy_of_rules`

**Problem.** The rules for a widget definition (slug, actions, window, icon, colour) exist two times, in the app and in the install test. They already differ in one tiny case. Past fixes had to repair a missed copy.

**Who feels it.** Whoever adds a field to a widget definition. At times an agent gets a misleading error.

**What to do.** Do it as the first commit of the next new definition field. Move the rules and their texts into widgets/src/composable, call them from both places, and delete the copy. The install test keeps only its icon name check.

**Done when.** A search finds each rule text one time. The icon { lucide: 'bell', glyph: undefined } gets the same answer from both sides. Both fail today.

**Model.** openclaw src/gateway/server-plugin-reload.ts:330

**Our code.** `berberine/mcp/src/testrun-child.ts:36-45`, `berberine/mcp/src/testrun-child.ts:78-130`, `berberine/widgets/src/index.ts:404-484`, `berberine/widgets/src/look.ts:24-66`

### Fast tests for failed writes `change_list.fast_write_tests`

**Problem.** The code that runs an action and stores its result has fast tests only for the normal case, on memory storage. A failed or slow write is tested only with a built host.

**Who feels it.** Whoever changes this code. No user.

**What to do.** Add cases on the present test fixture, with real SQLite in a temporary file and a write that fails or waits. The item `change_list.one_bad_value` brings the first ones. Do not move the 285 lines now. Move them only if the app and the install test are to share one executor (the code that runs an action).

**Needs first.** `change_list.one_bad_value`

**Done when.** vitest (the fast test runner) covers throw, timeout, failed commit, failed stored answer, retry and reopen with no host, and a case fails when the commit is moved before the handler returns.

**Model.** pingdotgg/t3code apps/server/src/orchestration-v2/EventSink.test.ts:1910-2005

**Our code.** `berberine/widgets/src/index.ts:974-1257`, `berberine/widgets/tests/runtime-fixture.ts:23-46`

### Run the style scan by itself `change_list.run_style_scan`

**Problem.** The scan that keeps fixed colours out of the parts fails today with 13 findings in slot.css, and nobody noticed, because nothing runs it. The update message window has two colours typed by hand, and the scan does not read that file.

**Who feels it.** Whoever changes a colour next. Nothing looks wrong today.

**What to do.** With the next colour or Slot style change: correct slot.css or record why it keeps its colours. Run the static scan as one shell spec. Add the folders slot and switcher and the message window. Delete the hand-kept lists.

**Needs first.** `change_list.focus_and_progress`

**Done when.** The shell specs fail when a fixed hex colour is added to a part, to slot.css or to the message window.

**Model.** cloudscape src/__tests__/utils.tsx:13

**Our code.** `tools/brand-classes.mjs:44-46`, `tools/brand-classes-main.mjs:1`, `berberine/shell/src/slot/slot.css:1`, `apps/desktop/src/berberine-message-window.ts:26`

### One colour list for panel and pages `change_list.one_colour_list`

**Problem.** The list that gives each colour its class name exists two times, so each new colour needs two edits. The list that page authors read misses two colours, well and focus. The check page with each component leaves out 16 parts, among them Card, Input and Tabs.

**Who feels it.** Whoever adds a colour or a part. Agents miss two colour names.

**What to do.** With the next new colour: move the map into glass.css and delete both copies. Compare the authors' list with it in both directions. Add the 16 parts to tools/kit-parts.mjs. Leave color-scheme out, because its gain is not proven.

**Done when.** A colour that is in only one of the two places fails the check. kit-parts.mjs fails when a public part is missing from its page.

**Model.** meta/astryx packages/core/src/tailwind-theme.css:3-41

**Our code.** `berberine/shell/page.css:22-118`, `berberine/shell/src/styles.css:24-122`, `berberine/mcp/widget/template/page/styles.css:5-12`, `tools/kit-parts.mjs:20-55`

### Close the props before UI SDK `change_list.close_props`

**Problem.** Five older controls accept every prop (setting) of the library under them. A widget that uses such a prop cannot install again after these controls move to UI SDK, the newer control library.

**Who feels it.** Agents, on the day of that move.

**What to do.** As the first commit of the move: search the installed widgets for the props that they pass. Then give the five controls their own list with those, the normal HTML props and aria-label. Do not make label required, because that would refuse pages that are correct today.

**Done when.** asChild on Switch fails the type check, and each installed page still passes it. asChild passes today.

**Model.** cloudscape src/__tests__/functional-tests/base-props-support.test.tsx:54

**Our code.** `berberine/shell/src/ui/switch.tsx:12`, `berberine/shell/src/ui/checkbox.tsx:15`, `berberine/shell/src/ui/tabs.tsx:12`, `docs/specs/ui-sdk.md:158`

### One place for tool switches `change_list.tool_mode_table`

**Problem.** The on/off mode of a tool is written in two places, and nothing compares them. A later tool could run while its mode is off.

**Who feels it.** Nobody today: all eight tools are correct.

**What to do.** With the next new tool that a mode can turn off, after the call trace is merged: read the mode from the tool name in one place, with a short list of tools that answer on purpose while off.

**Done when.** One test turns each mode off, calls each of its tools, and fails for a registered tool with no entry.

**Model.** getpaseo/paseo packages/server/src/server/agent/tools/tool-metadata.ts:27-122

**Our code.** `berberine/mcp/src/settings-service.ts:20-31`, `berberine/mcp/src/index.ts:559-572`

### Test and log the forwarder `change_list.forwarder_tests`

**Problem.** Each desktop call goes through the forwarder of Electron main (the part that passes requests to the host), but no fast test runs it. If a change breaks how it ends a request, each closed chat leaves an open request behind. When a call is cut, the log does not show it.

**Who feels it.** Whoever changes the forwarder next, and the operator who helps a user.

**What to do.** One spec with the real forwarder, a fake host and the real adapter, in five cases. In the same change, log one line for each request that was cut after it reached the host. Only count refusals. Never log headers, the query or the body.

**Done when.** The spec fails when the close handler or the header flush is removed. A host that dies in the middle of an answer gives one log line.

**Model.** kamal-proxy internal/server/target_test.go:39-94

**Our code.** `apps/desktop/src/berberine-mcp-port.ts:121-146`, `apps/desktop/src/berberine-mcp-port.ts:193-231`, `tools/widgets-mcp-port.mjs:191-232`

### No fixed port in build checks `change_list.no_fixed_port_in_builds`

**Problem.** The desktop host has its own copy of the port rule. Only the build smoke and two end-to-end tests reach it. There it takes the fixed port 47615, so a build can collide with the open app.

**Who feels it.** The operator at a release build with berberine open. Inferred, never seen.

**What to do.** Delete mcp-port.ts and always pass port 0 (the system picks a free one) there. Remove the unused parameter exitedPid. Keep BERBERINE_MCP_FORWARDED.

**Done when.** One packaging smoke (a run of the built app) passes while berberine is open.

**Our code.** `apps/desktop-host/src/mcp-port.ts:1-24`, `apps/desktop-host/src/index.ts:58-73`, `apps/desktop/src/berberine-mcp-port.ts:278`

### Drop names from before the first release `change_list.drop_old_names`

**Problem.** The installer still supports bundle names that ended on 3 November, before the first release. Each change of install or remove must carry the extra case.

**Who feels it.** Whoever changes the installer.

**What to do.** As the first commit of the next installer change: make sure that no Mac that ran an early build still has these names, then delete the listed branches and their checks. Keep adoptSeed and the rename migration. In the docs PR, correct widget-phase2.md: line 100 is out of date today, and line 86 becomes out of date with this deletion. With the correction of line 100, note one rare case that remains (read, not run): if the old version is already removed and the new one does not start in time, the undo removes the new one too, and no version stays installed.

**Done when.** A search for legacyBundleName and LEGACY_SEEDS_DIR finds nothing, and the install replays pass.

**Our code.** `berberine/mcp/src/creation.ts:29`, `berberine/mcp/src/creation.ts:173-175`, `berberine/mcp/src/creation.ts:514-589`, `berberine/mcp/src/creation.ts:682`, `berberine/widgets/src/index.ts:1414`

## Do not do now `change_list.not_now`

### Clicks do not wait for installs `change_list.clicks_wait`

**Problem.** A click on Turn off, Turn on or Remove waits until each queued install ends. That is usually seconds. With several installs it can pass 60 s, and then the panel reports a failure although the change still happens.

**Who feels it.** A person who clicks while an agent installs.

**What to do.** Not now: the harm is a wait, and the cure needs two queues, new race rules and a new formal model. Look again when several agents often install at one time. A line 'waiting for an install' in the panel would remove most of the confusion at a small cost (an idea, not checked).

**Needs first.** `change_list.keep_source`, `change_list.install_test_channel`

**Done when.** If built: a Remove during a 10 s check ends in under 1 s, and the install then refuses with a clear next step.

**Model.** get-convex/convex-backend crates/application/src/deploy_config.rs:242 (idea only, no copied code)

**Our code.** `berberine/mcp/src/creation.ts:450`, `berberine/mcp/src/creation.ts:696-709`, `berberine/widget-main/src/index.ts:32`, `.agents/skills/widget-state-models/widget_install/WidgetInstall.tla:10`

### Drop the old storage move `change_list.drop_storage_move`

**Problem.** About 580 lines still move data from the storage file of 0.3.1 and 0.3.2 to the database.

**Who feels it.** Only maintainers.

**What to do.** Not now: 0.3.1 was a public release, and nobody knows who still has it. In-app updates failed up to 0.3.5, so such a person lands on exactly this code. When it is known that nobody has 0.3.2 or older, delete it. First move the tests of the writer lock (it lets only one host write the data), and keep a guard that names the last version that can move the data.

**Done when.** A start with only widgets.json stops with that text, and the lock tests with several processes still run.

**Our code.** `berberine/widgets/src/storage-legacy.ts:1-245`, `berberine/widgets/src/storage-migrate.ts:1-337`, `tools/widgets-storage-migrate.mjs:307-347`

### Limit huge drawings `change_list.limit_drawings`

**Problem.** A drawing with about 19 rows that each name the next row twice takes more than 2 s to check. The host then restarts and blames the widget.

**Who feels it.** Nobody. No agent writes this by accident, and nothing is stored.

**What to do.** Not now: write it down as a known limit. If a crash record ever shows a drawing check as the cause, count the parts first and refuse above 10,000.

**Done when.** If built: a test drawing of this kind (452 characters, 4.3 s in an earlier measurement) is refused in under 0.1 s.

**Model.** a2ui-project/a2ui typescript/core/web_core/src/validation/integrity-checker.ts:20-25

**Our code.** `berberine/widgets/src/composable/validate.ts:17-21`, `docs/specs/safe-host.md:15`
