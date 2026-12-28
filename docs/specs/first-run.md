# First run and sturdy Connect `first_run`

This spec adds a setup wizard for the first start of berberine. It also makes the Connect step sturdy, and it adds more agents, Hermes included. The issue is [Ronitron007/berberine#368](https://github.com/Ronitron007/berberine/issues/368). This spec extends `docs/specs/connect.md`. Each rule of `connect` stays, unless a part below changes it.

## Words `first_run.words`

- **Agent**: an MCP client that connects to berberine through the adapter. The spec `connect` calls an agent a chat app. Claude Desktop, Cursor, and Hermes are agents.

- **Named agent**: an agent that has its own writer and its own row in the Connect tab.

- **Custom agent**: an agent with no writer. The operator gives it a name, and copies its entry by hand.

- **Setup window**: the window of the wizard. It is not the panel of the menu bar.

- **First call**: the first request of an agent that reaches the MCP server after its add. The request carries the agent name.

## Decisions of the operator `first_run.decisions`

The operator gave these decisions on 2026-12-14, in the session that took the issue.

| Name | Decision |
|---|---|
| `first_run.decisions.window` | The wizard shows in its own window, not in the panel. The panel closes when the operator clicks another app, for example to restart Claude. |
| `first_run.decisions.agents` | Hermes, Gemini CLI, Zed, Windsurf, and LM Studio become named agents. The five agents of `connect.writers` stay. A row Other MCP agent comes for each other agent. |
| `first_run.decisions.search` | The list of agents has a search field. |
| `first_run.decisions.try_it` | The wizard keeps the step Try it. Later, Try it grows into a showcase of demo apps with a search (`first_run.later.showcase`). |

The issue gives three goals: a first-run guide, a sturdy Connect flow, and Hermes with the other agents.

## The research `first_run.research`

The research ran on 2026-12-14. The notes are in the scratchpad of the session, and this part keeps the facts that the spec uses.

- Hermes Agent of Nous Research reads `$HERMES_HOME/config.yaml`, key `mcp_servers`. With no `HERMES_HOME`, the folder is `~/.hermes`. A stdio entry has `command`, `args`, `env`, and `enabled`.

- A running Hermes session loads a change of `config.yaml` by itself in about 30 s. The Hermes gateway loads it in about one minute. The command `/reload mcp` loads it at once.

- Hermes writes `config.yaml` with a writer that keeps the comments. The command `hermes mcp add` exists, but it connects to the server before it saves. It also refuses some stdio commands that start a shell.

- `Hermes.app` (`com.nousresearch.hermes.setup`) is the installer of Hermes, not the agent. On the Mac of the operator, the `hermes` command points to a missing file. Thus the writer of Hermes edits the file, and it does not need the CLI.

- Gemini CLI reads `~/.gemini/settings.json`, key `mcpServers`. It loads its servers at the start of a session.

- Zed on macOS reads `~/.config/zed/settings.json`, key `context_servers`. An entry has `command`, `args`, and `env`. The file can have comments.

- Windsurf reads `~/.codeium/windsurf/mcp_config.json`, key `mcpServers`. Windsurf is now Devin Desktop, which also imports this file.

- LM Studio reads `~/.lmstudio/mcp.json`, key `mcpServers`. One bug report says that the file is missing on some Macs. The spike `first_run.spikes.lm_studio` checks the path.

- Other MCP hosts check a connection with an active probe, such as `hermes mcp test`. Some only tell the operator to restart the client. berberine also waits for the first call, which proves more than a probe.

- For an agent with no writer, the usual way is a JSON entry in the notation `mcpServers` to copy.

- The package `add-mcp` 2.8.0 writes the config of 28 agents, and it keeps comments. The spec does not use it for the writes. The writers of `connect` already keep a backup, write in one rename, and refuse a file that does not parse. Five new writers with the safe edit need less code than an adapter for `add-mcp`. Its table of paths is a source of facts.

- The package `yaml` 2.9.0 is already in the workspace. Its document API keeps comments. The writer of Hermes uses it.

- A menu bar app has no Dock icon, so a first start must open a window by itself. The human interface guide of Apple says that a skipped guide does not show again, but stays easy to find.

## What is flimsy today `first_run.flimsy`

These items come from the code on 2026-12-14.

| Name | Fact |
|---|---|
| `first_run.flimsy.restart` | The host keeps the time of the last call only in memory. After each start of berberine, each row shows Waiting for the first call, until its agent calls again. |
| `first_run.flimsy.drift` | A row shows Connected or Waiting when the config has the entry `berberine`. The row does not compare the command of the entry with the fixed path. An entry of another home, or an old path, looks correct. |
| `first_run.flimsy.silent` | When the fixed path or the adapter fails, the row waits with no end and no hint. |
| `first_run.flimsy.custom` | An agent with no writer has no row and no entry to copy. |
| `first_run.flimsy.first_start` | The first start opens the panel on the tab Connect. The panel closes when the operator clicks another app. Nothing tells the operator what berberine is, or what to do after the first call. |

## Sturdy rows `first_run.connect`

### The time of the last call `first_run.connect.seen`

- The MCP server keeps the time of the last call of each agent name in the file `$DSH_HOME/berberine/agents-seen.json`.

- The server writes the file at most one time in 60 s, and at the stop of the host. It writes a new file and renames it over the old one.

- The server reads the file at its start. A file that does not parse counts as empty, and the server logs one warning.

- The file holds at most the 256 names of the newest calls, as the memory map does (`MAX_LAST_REQUEST_NAMES`). The code is `berberine/mcp/src/agents-seen.ts`.

- A row shows the time of the last call, such as "Last call 2 h ago".

- The rule of `stale_request_shows_connected` stays. After an add, only a call at or after the start of the add makes the row Connected.

### The entry that points elsewhere `first_run.connect.drift`

- The query `connectApps` gives the command of the entry of each row.

- The entry `berberine` can have a command that is not the fixed path. The row then shows the state Needs repair.

- The row then shows the command that is there now, and the button Repair.

- Repair is the add of `connect.writers`, with the same approval. The row shows the exact entry or command that Repair writes.

- The order of the state rules is Needs repair, Connected, Waiting for the first call, Not found, Not connected.

### The check of the adapter `first_run.connect.check`

- The main widget gets the mutation `checkAdapter`. It starts the fixed path with `--app berberine-check`, sends `initialize` and `tools/list`, and stops the adapter.

- The check answers in at most 15 s. It gives `ok`, or one error code with its text.

| Code | Meaning |
|---|---|
| `adapter-missing` | The fixed path does not exist. |
| `adapter-not-executable` | The fixed path is not a file that the operator can run. |
| `adapter-failed` | The adapter exited, did not start, or gave an error answer, before it answered `tools/list`. The message adds the text of standard error. |
| `no-answer` | The adapter gave no answer to `tools/list` in the time limit. |
| `bad-answer` | The answer to `tools/list` has no tool `widget_list`, or the adapter wrote a line that is not JSON-RPC to standard output. |

- Text on standard error alone is not a failure, because the app binary that runs as Node can write warnings there.

- The agent name `berberine-check` never shows in a list of agents, and it never makes a row Connected.

- A row that waits for 60 s or more shows the hint of its agent and the button Check the connection. It also shows the result of the last check.

- The hint of a row tells the step that the agent needs, such as a restart. The hint comes from `afterAdd` of the writer.

## The agents `first_run.agents`

### The named agents `first_run.agents.named`

The writers of this table follow the rules of `connect.writers`. Each entry has the name `berberine`, the fixed path, and the arguments `--app <ID>`.

| Agent | ID | How the writer adds the entry | Found by | After the add |
|---|---|---|---|---|
| Hermes | `hermes` | It edits `$HERMES_HOME/config.yaml`, else `~/.hermes/config.yaml`, key `mcp_servers`. | the folder of the config, `Hermes Agent.app`, `Hermes.app`, or the CLI `hermes` | Start a new chat in Hermes and send a message. |
| Gemini CLI | `gemini-cli` | It edits `~/.gemini/settings.json`, key `mcpServers`. | the CLI `gemini` | Close the Gemini CLI session, then start a new one. |
| Zed | `zed` | It edits `~/.config/zed/settings.json`, key `context_servers`. | `Zed.app` or the CLI `zed` | Zed loads berberine at once. Open the Agent panel to see the tools. |
| Windsurf | `windsurf` | It edits `~/.codeium/windsurf/mcp_config.json`, key `mcpServers`. | `Windsurf.app` or `Devin.app` | Quit Windsurf with ⌘Q, then open it again. |
| LM Studio | `lm-studio` | It edits `~/.lmstudio/mcp.json`, key `mcpServers`. | `LM Studio.app` | Quit LM Studio with ⌘Q, then open it again. |

- The writer of Hermes edits YAML with the document API of the package `yaml`. It keeps the comments, the order, and the other keys. It changes only the key `mcp_servers.berberine`.

- A Hermes entry that has `enabled: false` counts as no entry, as a Codex entry with `enabled = false` does.

- When `config.yaml` of Hermes has no key `mcp_servers`, the writer adds the key at the end of the file.

### The search `first_run.agents.search`

- The Connect tab and the wizard show one search field above the list of agents.

- The field filters the rows by the name and the ID of each agent. Case does not count.

- The list shows the agents that this computer has first, in the order of the tables. Then it shows the agents that it does not find. The row Other MCP agent is always last, and the search never hides it.

### Other MCP agent `first_run.agents.custom`

- The row Other MCP agent has a field for the name of the agent.

- The ID of a custom agent is the name in lower case. Each run of characters other than `a-z` and `0-9` becomes one `-`. The ID has 1 to 48 characters.

- The ID of a custom agent can not be the ID of a named agent, or `berberine-check`.

- The row shows the entry to copy in two forms: the JSON of `mcpServers`, and the command line. Each form has a Copy button.

- The JSON form is `{"mcpServers": {"berberine": {"command": "<fixed path>", "args": ["--app", "<ID>"]}}}`.

- A copy is the approval of the operator. berberine writes no file for a custom agent.

- The main widget keeps each custom agent in `$DSH_HOME/berberine/custom-agents.json`, with its ID, its name, and the time of the add.

- A custom agent gets its own row, with the states Waiting for the first call and Connected of `connect.wizard`.

- Forget removes the row and the record. It does not change the config of the agent, and the row says so.

## The wizard `first_run.wizard`

### The setup window `first_run.wizard.window`

- The setup window is a normal window of 640 by 560 points. It opens at the center of the display of the menu bar icon. It has a title bar with the close button.

- It loads the page `setup.html` of the shared shell from the widget origin of `main`. The page calls the queries and the actions of `main`.

- While the setup window shows, the app shows its Dock icon. Thus Command-Tab and the Dock reach the window after the operator restarts an agent. The Dock icon goes away when the window closes.

- The window is not on top of other windows.

- One setup window at most exists. A second open shows the window that exists.

### The first start `first_run.wizard.first_start`

- With no record `$DSH_HOME/berberine/first-run.json`, the start is a first start. The setup window then opens by itself, after the page of the panel loads.

- The record holds `status` (`done` or `skipped`), the last step, and the time.

- The wizard writes `done` after the step Done shows. It writes `skipped` when the operator skips the wizard, or closes the window before the end.

- With a record, no start opens the setup window again.

- When the operator closes the setup window before the end, the page writes `skipped` with its step. Electron main also writes `skipped` 5 s after the close, when no record exists. This write never replaces a record.

- A home that has the marker `connect-seen` of `connect.wizard` and no record is not new. The first start of this version writes the record with `skipped` and opens no window. Thus an operator who used berberine before sees no wizard.

- This part replaces the opening of the panel on the tab Connect at a first start (`connect.wizard.first_start`).

- `BERBERINE_FIRST_RUN=off` stops the open at a first start. Each smoke run sets it, except the run of `DSH_SMOKE_FIRST_RUN`.

### Open the wizard again `first_run.wizard.reopen`

- The right-click menu of the menu bar icon gets the item "Setup Guide…".

- The Connect tab of the panel gets the button Setup guide at its top.

- Each one opens the setup window at the step Welcome. A wizard that the operator opens again changes the record only when it reaches Done.

### The steps `first_run.wizard.steps`

On 2026-12-24 the operator changed the steps after the pick. `docs/specs/setup-flow.md` replaces the steps Connect and More ideas below, the move to Done at a new widget, and the part `first_run.wizard.first_request`.

The wizard has five steps. A row of dots shows the step. Each step has Back, and each step except Done has Skip setup. The page of the wizard takes the list of widgets at the first answer of the query `widgets`, and again at each pick of an agent, before the operator copies a request. In the steps Connect and More ideas, the first widget that is not in that list moves the wizard to Done. Thus a widget that the first call makes counts, also when it comes before a step shows (`first_run.wizard.first_request`).

1. **Welcome.** The step tells what berberine does, in three short lines. Ask your chat app for a widget in plain words. The widget stays on your desktop when the chat ends. Find your widgets from the menu bar icon. The button is Get started.

2. **Choose your chat app.** The title is "Which chat app do you use on this Mac?" The step shows Claude Desktop and Codex as Claude and ChatGPT, the found one first (`first_run.wizard.plain`). Each choice has a mark in words: Connected, Needs repair (an entry that names another adapter, `first_run.connect.drift`, with the same words as the row of the step Connect), Needs setup (an entry that waits for its first call, or a missing CLI of `first_run.connect.prereq`), or Installed. With no found agent and no custom agent, a note tells what berberine needs, with Check again and Set up later. Set up later is Skip setup. Under Other apps, the step shows the search field and the list of `first_run.agents.search`, the custom agents, and Other MCP agent last. A search opens Other apps. A click on an agent picks it, and the wizard goes to the next step.

3. **Connect.** Before the add, the step tells what Connect changes, how Disconnect removes it, and that widgets run with the permissions of the Mac user. For ChatGPT, it tells that ChatGPT and Codex share the entry. The row of the picked agent shows its state, and its exact entry or command under Details, which the operator can open before Connect. A missing CLI turns Connect off and shows "<app> needs one more setup step on this Mac.", the manual steps under a fold, and Check again (`first_run.connect.prereq`). For a custom agent, the step shows the name field and the two forms to copy. When the entry is saved, the title becomes "Send your first request in <app>", and the step shows the first request at once, with Copy (`first_run.wizard.first_request`). The step does not go on at the first call. The button Choose another app goes back to the pick. After the save, More ideas goes to the next step, and I made a widget goes to Done.

4. **More ideas.** The step shows the example requests of `first_run.wizard.examples`, each with a Copy button. The button I made a widget goes to Done.

5. **Done.** With a new widget, the title is "Your widget is ready", the step names the widget, and Open widget calls the action `open` of main with the slug and `front`. The step tells where to find the widgets again (the capsule icon in the menu bar, then Widgets), that the widget stays when the chat ends, and that a change is a request in the chat. The button Finish closes the window.

### The first request `first_run.wizard.first_request`

The step Connect shows the first request as soon as the entry of the picked agent is saved. It never waits for the first call before it shows the request that makes that call. The first request is the first item of `first_run.wizard.examples`. After the save, the state line and the request come first in the step, and the row of the agent folds under Connection details. Thus the request and Copy show in the setup window with no scroll, also for a custom agent with its long entry. The state line under the row has words, not only colour:

| State | Line | Next action |
|---|---|---|
| Entry saved, wait under 60 s | "One more step." and the step that the agent needs after the add | Copy the request |
| Entry saved, wait of 60 s or more | "We have not heard from <app> yet." and the same step | Copy the request, copy the test request "Can you list my berberine widgets?", Check the connection |
| First call after the add | "Connected to <app>." | The request stays until a new widget comes |
| New widget | The step Done | Open widget, Finish |

A copied request is not a connection: only a call after the add makes the state Connected. Copy shows "Copied. Paste it into a new chat." A failed copy shows "Copy did not work. Select the request and press ⌘C.", and the text of the request can be selected. The page never sends a request for the operator.

### The missing CLI `first_run.connect.prereq`

A chat app whose writer runs a CLI, such as Codex and ChatGPT desktop with `codex`, can be found by its app bundle while the CLI is not on the `PATH`. The row of `connectApps` then has `missing`, the name of the CLI. The page reads it before Connect. With `missing` and no valid entry, the wizard marks the app Needs setup and turns Connect off. An entry that is there already still works without the CLI, so it is not blocked. The add still refuses with `cli-not-found` when the CLI is missing.

### The examples `first_run.wizard.examples`

The first list has these requests. Each one makes a widget with no account and no key.

- "Make me a berberine widget: a pomodoro timer with start, pause, and reset."

- "Make me a berberine widget: a to-do list that I can check off."

- "Make me a berberine widget: a clock that shows the time in London, New York, and Tokyo."

## Checks `first_run.checks`

- `tools/connect-adapter.mjs` checks that a call time stays after a host restart, and that `berberine-check` gets no time.

- `corepack pnpm exec vitest run --root berberine/shell` checks the state rules, the search, the custom ID, and the steps of the wizard in jsdom.

- A vitest spec of `@berberine/widget-main` checks each new writer with a temporary home folder. An add keeps the other entries and the comments, and it makes a backup. A file that does not parse stays the same. A removal removes only `berberine`.

- `node tools/widgets-main.mjs` checks `checkAdapter` with a good fixed path, a missing one, and one that never answers.

- `DSH_SMOKE_FIRST_RUN=1 node tools/smoke-desktop.mjs` checks the setup window at a first start. It checks the Dock icon, the steps with a stub agent, the first request in view with no scroll after the first call, the record, and no window at the next start. It saves `steps-<name>.png` for each step in `$TMPDIR/berberine-first-run/`.

## Spikes `first_run.spikes`

The operator runs these spikes with the real apps. A spike result can change only its own row of `first_run.agents.named`.

| Name | Question | Blocks |
|---|---|---|
| `first_run.spikes.hermes` | Does Hermes start the fixed path, a shell script, from `config.yaml`, and list the tools of berberine? Does its check of shell commands refuse the entry? | nothing. On 2026-12-14, the `hermes` command on the Mac of the operator points to a missing file, so the spike waits for a new install of Hermes. |
| `first_run.spikes.lm_studio` | Does LM Studio on macOS read `~/.lmstudio/mcp.json`? | nothing |
| `first_run.spikes.zed` | Does Zed take the entry with no `source` key, and does it start the fixed path at once? | nothing |

## Provisional choices `first_run.provisional`

The operator has not decided these items. A later decision can change each one.

| Item | Choice |
|---|---|
| The size of the setup window | 640 by 560 points |
| The Dock icon while the setup window shows | shown |
| The time before a waiting row shows its hint | 60 s |
| The texts of the steps and the examples | as in `first_run.wizard.steps` and `first_run.wizard.examples` |
| The rule of the custom ID | `first_run.agents.custom` |

## Status `first_run.status`

On 2026-12-15, each code unit of `docs/plans/first-run.md` is merged.

| Unit | PR |
|---|---|
| `first_run.seen` | [Ronitron007/berberine#379](https://github.com/Ronitron007/berberine/pull/379) |
| `first_run.check` | [Ronitron007/berberine#381](https://github.com/Ronitron007/berberine/pull/381) |
| `first_run.agents` | [Ronitron007/berberine#384](https://github.com/Ronitron007/berberine/pull/384) |
| `first_run.custom` | [Ronitron007/berberine#386](https://github.com/Ronitron007/berberine/pull/386) |
| `first_run.wizard` | [Ronitron007/berberine#388](https://github.com/Ronitron007/berberine/pull/388) |
| `first_run.window` | [Ronitron007/berberine#391](https://github.com/Ronitron007/berberine/pull/391) |

The spikes of `first_run.spikes` are still open. The operator runs them with the real apps.

## Open points `first_run.open`

The reviews found these edge cases. The coordinator accepted them, because they do not break normal use.

- `first_run.open.stale_add`: the record of the last add lives only in memory. After a Disconnect, a Connect, and a restart with no new call, an old call makes the row Connected.

- `first_run.open.dock_quick_close`: a close of the setup window within about 1 s of its open can leave the Dock icon, because macOS ignores a second Dock change in that time.

- `first_run.open.custom_record`: a hand edit of `custom-agents.json` can give a custom row the ID of a named agent.

- `first_run.open.smoke_flakes`: under heavy load, `DSH_SMOKE_CONNECT` and `DSH_SMOKE_MAIN` failed at different steps, also on the base. The review of `first_run.window` found no cause in that unit.

## Not in this spec `first_run.later`

- `first_run.later.showcase`: a showcase of demo apps with a search, which grows from the step Try it.

- `first_run.later.consent`: a step for the approval of `mcp_consent`, when the consent server ships.

- `first_run.later.deeplinks`: one-click install links, such as `hermes://mcp/install` and the links of Cursor and LM Studio.

- `first_run.later.more_agents`: Goose, opencode, and the other agents of `add-mcp`.
