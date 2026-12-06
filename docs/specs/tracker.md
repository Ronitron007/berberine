# Tracker of the repo work `tracker`

The tracker is a widget that shows the operator where the work on berberine stands. The operator manages this project as a product manager. Thus the tracker shows the parts of the product first. The pull requests (PRs) and the chats of the agents go under them. The operator gave this direction on 2026-12-06, and the master session made the detail calls at the request of the operator.

## Not part of the app `tracker.separate`

The operator decided on 2026-12-06 that the tracker is not part of the app. This section overrides each other part of this spec that says otherwise.

- The tracker is an agent widget. It installs into the app over MCP with `widget_install`, as any other agent widget does.

- No app build includes the tracker. The tracker adds no package to the built-in bundles, no tile that the app adds by itself, and no section to the Settings tab of `main`.

- The tracker changes no code of the app. When the tracker needs a feature that the app does not have, the unit stops and the operator decides.

- The source of the widget is in the folder `agent-widgets/tracker/` of the repository. A build of the app does not read this folder.

- The unit of the tracker selects how the widget gets its data, such as the PRs, the docs, and the chats. The unit records its research and its choice in its task file.

## Terms `tracker.terms`

| Term | Meaning |
|---|---|
| node | One row of the tree. A node is the root, a facet, a spec, a unit, a PR, or a chat. |
| facet | A group of specs or of other facets, such as "Interface". The map file names each facet. |
| map file | The file `docs/map.yml`. It gives the facets, their order, and the specs in each facet. |
| spec node | A node for one spec in `docs/specs/`. The name of the node is the backticked name in the first heading of the spec, such as `ui_sdk`. |
| unit node | A node for one unit of a plan. The name is the backticked name in the first column of the table `## Units` of the plan, such as `ui_sdk.select`. |
| chat | One conversation of an agent: a Claude Code session, a Cursor agent, or a Codex task. |
| events file | The file `$DSH_HOME/deepwidgets/tracker/events.jsonl`. The Claude Code hook of the tracker adds one line to it for each event of a chat. |
| status line | The first line of the last message of a chat in a turn. It tells where the work stands, in one plain sentence. |
| needs-you line | A line that starts with `NEEDS YOU:` in the last message of a chat in a turn. It asks the operator for a decision. |
| Loose ends | A node at the end of the tree. It holds each PR, branch, chat, or spec that the tracker cannot put in its place. |

## Decisions `tracker.decisions`

The operator decided these points on 2026-12-06:

- The tracker is a tree of any depth. The project has facets, each facet has parts, and each part can have more parts. The operator moves through the work by opening and closing nodes ("that is how I want to traverse thru things").

- The tracker shows actionables, the active chats with their content, and the PRs of each chat. More than the PRs, it shows where the feature of each PR stands.

- Each node tells in plain words what it is about. A name alone does not tell the operator what goes on.

- Each node leads back to the exact chats that worked on it, in Claude Code, Cursor, or Codex.

- A hover on a node shows its chats. A hover on a chat shows its nodes.

- The page uses icons.

- The rules for the agents are simple enough that a weak model follows them. Each agent knows what to do and when.

The operator asked the master session to make the detail calls ("make calls for me"). The master session decided these points on 2026-12-06:

- The tree comes from the files of the repository and from GitHub. The tracker does not read the Notion database "Units".

- A built-in package collects the data, as the package of `main` does. The reason is that a built-in package can run `gh` and `git` and read files today.

- The tracker reads the chats of Claude Code from its hooks. It does not read the session files of the desktop app, because their format is not documented.

- The tracker is read-only. Its only actions open a chat, a PR, or a file.

- The tracker reads one repository, the one that the setting `tracker.repo` names.

## Facts `tracker.facts`

The research of 2026-12-06 found these facts. The label tells how each fact is known.

| Fact | Label |
|---|---|
| The page of a widget cannot reach the network. The `Content-Security-Policy` of a widget origin has `connect-src 'self'` (`apps/desktop/src/deepwidgets-origin.ts`). | verified (read) |
| A built-in package can run a program and read the files of the home folder. `main` runs `claude` and `codex` with `execFile` (`deepwidgets/widget-main/src/connect/cli.ts`). | verified (read) |
| Each agent can read the state of a widget with `widget_describe`. Thus the state of the tracker holds no token. | verified (read, `docs/specs/grants.md`) |
| The repository is private. A call to GitHub needs the login of `gh`. | verified (ran `gh repo view`) |
| One GraphQL query gives each open PR with its draft flag, review, checks, and merge state. It costs 1 point of the 5000 points of each hour. The first read can give `mergeable` as `UNKNOWN`. | verified (ran) |
| Most PR titles start with the name of a unit or a spec and a colon, such as `ui_sdk.controls: Combobox, Slider, Dialog, and Popover`. | verified (read the last 25 merged PRs) |
| `rohan/ui_sdk.existing` is a valid branch name. | verified (ran `git check-ref-format`) |
| The shell has the icon set `lucide-react`. | verified (read `deepwidgets/shell/package.json`) |
| The tool `get_session` of the desktop app gives the link of a session, such as `claude://claude.ai/epitaxy/local_<id>`. | verified (called) |
| A Claude Code hook gets the session id, the folder, and the path of the transcript. | inferred (documented hook input, not run here) |
| The output of a `SessionStart` hook goes into the context of the session. | inferred (not run here) |
| The PR of a Cursor background agent has a link to that agent. | inferred (not checked) |

## The tree `tracker.tree`

The tree has these levels. A level can repeat, because a facet can hold facets.

1. The root, `berberine`.

2. The facets, from the map file.

3. The spec nodes, from the map file.

4. The unit nodes, from the plan of the spec. The plan is the file in `docs/plans/` whose first heading has the name `<spec>.plan`.

5. The leaves: the PRs and the chats of a unit or of a spec.

The tracker reads the files of `docs/` from `origin/main`, with `git show`. Thus a change in a worktree does not change the tree before it merges.

A PR goes under the unit or the spec whose name starts its title. A chat goes under the node of its branch (`tracker.chats.join`). A node shows each open PR. It shows a merged PR only under a unit, as the proof that the unit is done.

The last node of the root is Loose ends. These things go into it:

- A spec that is in `docs/specs/` and not in the map file.

- An open PR whose title starts with no known name.

- A chat whose branch matches no node and has no PR.

## The map file `tracker.map`

The map file is a YAML list of facets. An agent or the operator edits it. This example shows each form:

```yaml
- facet: Interface
  icon: layout-dashboard
  about: What the operator sees and touches.
  parts:
    - spec: ui_sdk
    - spec: design
    - spec: rename
      waits: ui_sdk
    - facet: Windows
      about: How each widget window moves and shows.
      parts:
        - spec: window_manager
- facet: Fork upkeep
  icon: git-fork
  about: Staying close to DeepSeek Harness.
  parts:
    - spec: fork_trim
      state: done
```

- `facet` names a group. `about` is its plain sentence. `icon` is the name of a `lucide-react` icon.

- `spec` names a spec node. `waits` names a node that must be done first. `state: done` marks an old spec that has no plan.

- A name in `spec` or `waits` that the tracker does not find goes into Loose ends.

The first unit writes the map file with the facets of `tracker.first`. The operator can rename a facet or move a spec at any time.

## States `tracker.states`

Each leaf and each unit has one state. Each state has one icon.

| State | Icon | Rule |
|---|---|---|
| done | `circle-check` | A unit has a merged PR and no open PR. A spec has `state: done`, or each of its units is done. |
| active | `loader-circle` | The node has an open PR, or a chat on it had an event in the last 24 hours. |
| needs you | `hand` | A chat on the node has a needs-you line, or the chat waits for the operator (`tracker.chats.claude`). The state stays until the operator writes in that chat. |
| blocked | `lock` | `waits` names a node that is not done. |
| to do | `circle-dashed` | No other rule applies. |

When two rules apply, the higher row of the table wins, except that needs you always wins.

A facet and the root have no state of their own. Each one shows a roll-up of the units under it:

- A bar with the parts that are done, active, and blocked.

- The count of the units that are done, of all units, such as `2/5`.

- The count of the nodes that need the operator, with the icon `hand`.

- The count of the chats under it, with the icon `message-circle`.

## The plain sentence `tracker.summary`

Each node shows one plain sentence under its name. The tracker takes it from these places:

| Node | The sentence "what it is" | The sentence "where it stands" |
|---|---|---|
| facet | `about` in the map file | none |
| spec | the first sentence of the spec | none |
| unit | the cell "Change" of its row in the plan, as names | the status line of the last chat on it, else the state of its PR |
| PR | its title | its review and merge state |
| chat | its title | its status line |

When a node has no sentence, it shows "No summary".

## The chats `tracker.chats`

### Claude Code `tracker.chats.claude`

The tracker gives a hook script, `deepwidgets/widget-tracker/hooks/claude-hook.mjs`. The operator adds it once to the user settings of Claude Code, for these events: `SessionStart`, `UserPromptSubmit`, `Notification`, `Stop`, and `SessionEnd`.

The hook acts only when the folder of the chat is inside the folder of `tracker.repo`. For a chat in another folder, it writes nothing and prints nothing.

For each event, the hook adds one JSON line to the events file. The line has the session id, the event, the time, the folder, and the branch of the folder. At `Stop`, the line also has the status line and the needs-you line of the last message, from the transcript. The line has no other text of the chat.

| Event | State of the chat |
|---|---|
| `SessionStart`, `UserPromptSubmit` | working |
| `Notification` with a `notification_type` that waits for the operator, such as a permission prompt | waits for the operator |
| `Notification` for an idle prompt | no change |
| `Stop` | idle, or needs you when the message has a needs-you line |
| `SessionEnd` | ended |

At `SessionStart`, the hook also prints the rules of `tracker.rules`, so that they go into the context of the session.

The hook must never stop or slow a chat. It writes the line, ends within 1 s, and gives exit code 0, also when the write fails.

### Cursor and Codex `tracker.chats.other`

Cursor and Codex do not run the hooks of Claude Code. The tracker finds their chats in two ways:

- A PR body has the line `Chats:` with the link of each chat.

- The branch of a Cursor background agent starts with `cursor/`. The PR of that branch gives the link of the agent.

### The join `tracker.chats.join`

The tracker puts a chat under a node by its branch, in this order:

1. When an open or merged PR has the branch, the chat goes under the node of that PR.

2. Else, the tracker makes the branch name plain. A chat goes under the unit or the spec with the same plain name. To make a name plain, the tracker does these steps:

   - It removes `rohan/`, `cursor/`, or `codex/` at the start.

   - It removes a last part after `-` that has 4 or more letters and digits.

   - It removes each `-`, `_`, and `.`.

   The tracker makes each unit name and each spec name plain in the same way.

3. Else, the chat goes into Loose ends.

### The link `tracker.chats.link`

Each chat has an Open link:

- A `Chats:` line in a PR gives the link as it is written.

- For a Claude Code chat with no such line, the card shows the command `claude --resume <session id>` and the folder.

## The rules for agents `tracker.rules`

Each agent follows these four rules. They are the only work that the tracker asks of an agent.

| When | The agent does this | The tracker gets |
|---|---|---|
| You start a unit | Work on the branch `rohan/<unit name>`, such as `rohan/ui_sdk.existing`. | The node of the chat. |
| You open a PR | Start the title with `<unit name>:`. Put the line `Chats: <link of this chat>` in the body. In the desktop app, `get_session` with `self` gives the link. | The PR, its node, and its chat. |
| You end a turn | Make the first line of your last message one plain sentence about where the work stands. | The status line. |
| You need the operator | Write one line `NEEDS YOU: <question>` in your last message. | The needs-you state. |

The rules are in three places:

- `CLAUDE.md`, item `head.rules`, for Claude Code.

- `AGENTS.md`, in a block at the top, for Cursor and Codex.

- The output of the hook at `SessionStart`.

An agent that breaks a rule breaks nothing. Its PR or its chat goes into Loose ends, where the operator sees it.

## The collector `tracker.collector`

The package `@deepwidgets/widget-tracker` is a built-in widget, as `main` is. Its host half collects the data and writes the state of the widget.

| Source | How | How often |
|---|---|---|
| The files of `docs/` | `git fetch origin`, then `git show origin/main:<path>` | each 2 minutes |
| The PRs | one `gh api graphql` query for the open PRs, and one for the PRs merged in the last 30 days | each 2 minutes |
| The events file | read the new lines | when the file changes, and each 10 s |
| Free disk and the machine lock | `statfs` of the home folder, and `stat` of `/tmp/deepwidgets-smoke.lock` | each 30 s |

The collector obeys these rules:

- It keeps the events of the last 7 days. It drops older lines from the events file and reads only the new bytes of the file.

- It runs `gh` and `git` with `execFile`, with a time limit of 30 s, and never with a shell. It finds them on the path as `main` does (`connect/cli.ts`).

- It never blocks the event loop of the host. It reads each file with an async call.

- It writes the state only when a value changes.

- It puts no token and no full chat text in the state.

- When a source fails, it keeps the last good data and records the error and its time. The page shows the age of each source.

- When `tracker.repo` is not set, it reads nothing. The page then tells the operator to set the folder in Settings.

The setting `tracker.repo` is in `$DSH_HOME/deepwidgets/settings.json`. `mcpSettings` writes it, because `mcpSettings` is the only writer of that file.

## The widget `tracker.widget`

The widget has the slug `tracker`. It has a floating window, as `sample` has.

The state holds the tree with the state of each node, the chats, and the PRs. It also holds the free disk, the lock, and the age and the last error of each source.

The widget has these actions:

| Action | Kind | Result |
|---|---|---|
| `view` | query | The tree and the chats, as the page shows them. |
| `refresh` | mutation | Starts a read of each source and answers at once. |
| `open` | mutation | Opens a chat link, a PR, or a file with the operator's default app. Only the page can call it. The MCP server hides it, so an agent cannot open a link without a click of the operator. |

The chip of the window shows two counts: the nodes that need the operator, and the working chats. An example is `2 need you · 3 working`.

## The page `tracker.page`

The page has three areas:

- The tree, on the left. A click on a node with children opens or closes it. A click on a leaf opens its card.

- The chats rail, on the right. It lists each chat that had an event in the last 7 days, the newest first. Each row has the icon of its tool, the title, the state, and the status line.

- The card, under the tree. It shows the path of the node, the plain sentence, where it stands, and the next step. It also shows the chats with an Open link each, and the links of the PR, the branch, and the spec.

A hover links the tree and the rail in both directions:

- A hover on a node marks each chat under it in the rail, and dims the other chats. A small box under the node lists those chats.

- A hover on a chat marks each node that the chat worked on, and each node above it. It dims the other nodes.

Each icon comes from `lucide-react`:

| Thing | Icon |
|---|---|
| A facet | the icon of the map file, else `folder` |
| A spec | `file-text` |
| A PR | `git-pull-request` |
| A chat of Claude Code | `asterisk` |
| A chat of Cursor | `mouse-pointer-2` |
| A chat of Codex | `terminal` |
| A chat count | `message-circle` |
| Loose ends | `unlink` |

The page follows spec `design` and the brand in `docs/brand/README.md`. It has Ink and Flashbang surfaces and square corners. Hive is a fill only. Root and Bark are for borders, and Berry is for blocked.

## First version `tracker.first`

The first version has each part of this spec except these:

- The automatic links of Cursor agents. A `Chats:` line in a PR still works.

- The facets past the first ones. The first map file has these facets: Widget runtime, Agent surface, Interface, Shipping, Fork upkeep, and Tracker.

## Open points `tracker.open`

- `tracker.open.desktop_link`: the hook knows the id of a Claude Code session, not the `local_` id of the desktop app. Thus the tracker cannot make the desktop link from the hook. Until a documented way exists, the link comes from the `Chats:` line, and the card shows the resume command.

- `tracker.open.context`: the first unit checks that the output of the `SessionStart` hook goes into the context of the session. If it does not, the rules stay only in `CLAUDE.md` and `AGENTS.md`.

- `tracker.open.cursor_link`: the first unit checks that the PR of a Cursor background agent has the link of the agent.

## Later `tracker.later`

- The disk size of each worktree, and a mark for each worktree of a merged PR.

- Actions that change things, such as the removal of a worktree. Each one needs the consent of the operator.

- More than one repository.

- A move of the collector into a catalog plugin of spec `grants`, when the plugin bridge exists.
