# `@deepwidgets/widget-tracker`

This package is the built-in widget `tracker` (spec `tracker`, `docs/specs/tracker.md`). Its window shows where the work on one repository stands. The window has a tree of the facets, the specs, the units, the PRs, and the chats. It also has a rail of the chats and a card for the node that you click.

## Set the repository

1. Open the panel of the menu bar.

2. Open the tab Settings.

3. Type the absolute folder of the repository in the field Tracker repository.

4. Click Save.

The field writes the key `tracker.repo` of `$DSH_HOME/deepwidgets/settings.json`. When the file has no key `tracker.repo`, the tracker reads nothing.

The tracker reads the files of `docs/` from `origin/main`, and the PRs with `gh`. Thus `git` and `gh` must be on the path of the app, and `gh` must have a login (`gh auth login`).

## Add the hook to Claude Code

The hook `hooks/claude-hook.mjs` tells the tracker about each Claude Code chat. Add it one time to the user settings of Claude Code, `~/.claude/settings.json`. Merge these lines into the key `hooks`. Put the absolute path of your clone in place of `<repo>`:

```json
{
  "hooks": {
    "SessionStart": [{ "hooks": [{ "type": "command", "command": "node \"<repo>/deepwidgets/widget-tracker/hooks/claude-hook.mjs\"", "timeout": 5 }] }],
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node \"<repo>/deepwidgets/widget-tracker/hooks/claude-hook.mjs\"", "timeout": 5 }] }],
    "Notification": [{ "hooks": [{ "type": "command", "command": "node \"<repo>/deepwidgets/widget-tracker/hooks/claude-hook.mjs\"", "timeout": 5 }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "node \"<repo>/deepwidgets/widget-tracker/hooks/claude-hook.mjs\"", "timeout": 5 }] }],
    "SessionEnd": [{ "hooks": [{ "type": "command", "command": "node \"<repo>/deepwidgets/widget-tracker/hooks/claude-hook.mjs\"", "timeout": 5 }] }]
  }
}
```

For each event, the hook adds one line to `$DSH_HOME/deepwidgets/tracker/events.jsonl`. With no `DSH_HOME`, the folder is `~/.deepwidgets`. The line has the session id, the event, the time, the folder, and the branch. At `Stop`, it also has the first line of the last message and the line that starts with `NEEDS YOU:`. The line has no other text of the chat.

At `SessionStart`, the hook prints the four rules of `tracker.rules`, and Claude Code adds them to the context of the chat.

The hook runs in each project, but it does nothing in most of them. It writes a line and prints the rules only when the folder of the chat is in the folder `tracker.repo`, or in a folder below it. With no `tracker.repo`, it does nothing.

The hook ends within 1 s and always exits with code 0. Thus it never stops a chat, also when it cannot write the file.

## Check

Run `node tools/tracker.mjs` and `DSH_SMOKE_TRACKER=1 node tools/smoke-desktop.mjs`. Each run starts a host, so take the machine lock first (`CLAUDE.md`, `head.commands`).
