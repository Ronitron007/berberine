# Tracker widget

This folder is an agent widget bundle with the slug `tracker`. The widget shows where the work on one repository stands. Its window has a `Tree | Kanban` view of the facets, the specs, the units, the pull requests (PRs), the GitHub issues, and the chats, a 3-way `Not done | All | Done` filter (defaulting to `Not done`), a collapsible `Chats` side rail (including a repo-scoped `Board` section from the Message Board widget), and a detail card for the selected node showing `Owner` (assignee) and `Last` (last actor) badges. The old spec `tracker` (`docs/specs/tracker.md` of deepWidgets commit `8c36d75687`) gives the base behavior.

The bundle is not part of the app. It installs over MCP, as each agent widget does.

## Contents

| Path | Content |
|---|---|
| `src/` | The host half: the collectors (`docs`, `prs`, `issues`, `events`, `sessions`, `board`, `machine`), assignee/last-actor resolution (`src/tree.ts`, `src/board.ts`, `src/github.ts`), and the actions `view`, `refresh`, `setRepo`, `setSpecState`, `setOrder`, `setSearch`, `dropPr`, `dismiss`, and `open`. |
| `page/` | The page of the window, with the component set `tracker@1` (`Tree | Kanban` via `kanban.ts`, 3-way status filter via `order.ts`, actor search via `search.ts`, collapsible Chats/Board rail, and `Owner`/`Last` actor badges). |
| `hooks/claude-hook.mjs` | The Claude Code hook that records the chats. |
| `map.example.yml` | An example map file. |
| `check/` | The host check of the bundle and its fixture (set `TRACKER_BOARD_FILE` to inject a deterministic board file). |

## Install the widget

Ask an agent that has the berberine MCP server to call this tool:

```text
widget_install { "dir": "/Users/rohanmalik/berberine-widgets/tracker" }
```

The modes `create` and `library` must be on. The tracker runs `git` and `gh`. Thus `git` and `gh` must be on the path of the app, and `gh` must have a login (`gh auth login`).

## Set the repository

1. Open the window of the tracker.

2. Type the absolute folder of the repository in the field. The field shows `/Users/rohanmalik/deepWidgets` first.

3. Click Set.

The widget keeps the folder in its state. It also writes the folder to `<data home>/berberine/tracker/repo.json`, because the hook reads that file. The data home is `$BERBERINE_HOME`, else `$DSH_HOME`, else `~/.berberine`, as in the app.

To change the folder, click the folder name in the header. To stop the tracker, click Clear. With no folder, the tracker reads nothing.

## Private comments

Select any Tree row or Kanban card and choose **Private comments** in its detail panel. A unit or spec can also list linked issues and PRs. Select one by number to open its own details.

The speech bubble next to the Tree and Kanban switch opens the current view’s thread. Each Kanban column, Board post, and session has its own bubble. A session shares its comments across the rail and all of its tree entries. Clicking a Board post’s bubble keeps your comments on that post, separate from its linked work.

Type a comment and click **Add comment** or press ⌘ Enter or Ctrl Enter. Enter adds a new line. The newest comment appears first. Use **Edit** to revise a comment or **Delete** and **Confirm delete** to remove it. A speech bubble on an item shows the saved count.

Saved comments live in the tracker window’s local storage on this device, keyed by GitHub URL for issues and PRs, or by repository folder and item identifier for other threads. They stay out of GitHub, Board posts, and the state and actions exposed to agents. They are plain text, accessible to anyone using this app profile. Clearing the profile’s web storage removes them. A new comment draft stays in memory while you switch items and clears when the page reloads.

## Give a map file

The tracker reads `docs/map.yml` from `origin/main` of the repository. When the repository has no such file, the tracker reads `<data home>/berberine/tracker/map.yml`. To use the example map, do this step:

```bash
cp /Users/rohanmalik/berberine-widgets/tracker/map.example.yml ~/.berberine/berberine/tracker/map.yml
```

The map file uses only the block form of YAML: lists, keys with values, and comments. A value in brackets or braces gives an error.

A spec item can have a `state` and a `why`:

- `state: done` makes the spec and its units done. A unit with an open PR, or with a chat that works now, still shows its own state.

- `state: deferred` and `state: dropped` move the spec into the group "Deferred and dropped". Its units count in no progress. A unit row with the same name in another plan takes the same state. Give a short `why`.

The buttons Mark done, Defer, and Drop of a spec write `state` and `why` into the local map file, in one rename, and keep each comment. The tracker does not write `docs/map.yml` of the repository. When the map comes from there, the buttons do not show.

## Add the hook to Claude Code

The hook tells the tracker about each Claude Code chat. Add it one time to the user settings of Claude Code, `~/.claude/settings.json`. Merge these lines into the key `hooks`:

```json
{
  "hooks": {
    "SessionStart": [{ "hooks": [{ "type": "command", "command": "node \"/Users/rohanmalik/berberine-widgets/tracker/hooks/claude-hook.mjs\"", "timeout": 5 }] }],
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node \"/Users/rohanmalik/berberine-widgets/tracker/hooks/claude-hook.mjs\"", "timeout": 5 }] }],
    "Notification": [{ "hooks": [{ "type": "command", "command": "node \"/Users/rohanmalik/berberine-widgets/tracker/hooks/claude-hook.mjs\"", "timeout": 5 }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "node \"/Users/rohanmalik/berberine-widgets/tracker/hooks/claude-hook.mjs\"", "timeout": 5 }] }],
    "SessionEnd": [{ "hooks": [{ "type": "command", "command": "node \"/Users/rohanmalik/berberine-widgets/tracker/hooks/claude-hook.mjs\"", "timeout": 5 }] }]
  }
}
```

For each event, the hook adds one line to `<data home>/berberine/tracker/events.jsonl`. The line has the session ID, the event, the time, the folder, and the branch. At `Stop`, it also has the first line of the last message and the line that starts with `NEEDS YOU:`. The line has no other text of the chat.

At `SessionStart`, the hook prints the four rules of `tracker.rules`. Claude Code adds them to the context of the chat.

The hook acts only when the folder of the chat is in the folder of `repo.json`, or in a folder below it. In other folders, it writes nothing and prints nothing. The hook never writes under the old home `~/.deepwidgets`, which is a stop file after the app moves its data to `~/.berberine`. The hook ends within 1 s and always exits with code 0. Thus it never stops a chat.

## Buttons

Each item that needs you, and each stale item, shows its next step and the buttons that do it:

- Open the chat, and Open PR: the action `open`.

- Dismiss: the action `dismiss`. The chat leaves "needs you" in the tracker only, until its next event. The chat itself does not change.

- Mark done, Defer, and Drop: the action `setSpecState`. Defer and Drop ask for a short why.

An item is stale when old data is its only cause. A session that asked a question before each of its PRs merged is stale, and its button Mark done dismisses it. A spec with no plan and a merged PR of one of its units, such as `rename.all` of `rename`, is stale, and its button Mark done writes the map.

When `gh` or `git fetch` fails on the network, the page shows one quiet line, "GitHub unreachable, data from <time>", and keeps the last good data.

## Limits

- The runtime has no page-only action for an agent widget. Thus an agent can call `setRepo`, `setSpecState`, `dismiss`, and `open` with `widget_call`. The action `open` opens only a link or a file that the state of the tracker names.

- The page draws its icons with the shapes of Lucide 0.575.0 (ISC license). The page cannot import `lucide-react`, because it is not on the import list of the page gates.

## Check the bundle

The check starts a CLI host with a temporary data folder. It does not use the app. It needs a berberine checkout with the built `lib/` folders. Do this step:

```bash
TRACKER_DSH_ROOT=/Users/rohanmalik/deepWidgets/.worktrees/build-c5452dba7e node /Users/rohanmalik/berberine-widgets/tracker/check/tracker-check.mjs
```

The check prints `tracker-check: pass` and exits with code 0 when each check passes.

The private comment check uses synthetic issues in a disposable Chrome profile. From the berberine checkout with dependencies installed and Google Chrome available, run `node ~/berberine-widgets/tracker/check/comments-check.mjs`.
