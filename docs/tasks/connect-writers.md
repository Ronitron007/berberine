# Task `connect.writers`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `connect.writers.goal`

Implement the unit `connect.writers` of `docs/plans/connect.md`. Cover the spec section `connect.writers` of `docs/specs/connect.md`, and the actions `connectApps`, `connectApp`, and `disconnectApp` of `connect.host`.

## Setup `connect.writers.setup`

| Item | Value |
|---|---|
| Base | `origin/main` at `0e7fa804b8` |
| Branch | `rohan/connect-writers` |
| Worktree | `.worktrees/rohan-connect-writers` |
| Temporary files | `$TMPDIR/deepwidgets-connect-writers/` |

Read `CLAUDE.md`, `docs/specs/connect.md`, `docs/plans/connect.md`, `docs/tasks/connect-adapter.md`, and `deepwidgets/mcp/README.md` (section `mcp_readme.adapter`) before you edit code.

## Scope `connect.writers.scope`

- These items are out of scope:

  - the tab Connect and its states on the page

  - the spikes, the consent, and Windows

  - the chat apps outside the first set

- Do not edit `CLAUDE.md`. Write proposed changes under `Findings` in the PR body.

- Do not change the adapter or the fixed path. Use the fixed path `$DSH_HOME/bin/deepwidgets-mcp` as `connect.path` gives it.

## Facts `connect.writers.facts`

The research of 2026-11-29 read the vendor documents. Nobody tested these on a live app.

| Chat app | ID | Config | How to add | How to remove |
|---|---|---|---|---|
| Claude Desktop | `claude-desktop` | `~/Library/Application Support/Claude/claude_desktop_config.json`, `{"mcpServers":{"<name>":{"command","args","env"}}}` | Edit the file | Edit the file |
| Claude Code | `claude-code` | `~/.claude.json`, written by Claude Code itself | `claude mcp add --scope user deepwidgets -- <path> --app claude-code` | `claude mcp remove --scope user deepwidgets` |
| Cursor | `cursor` | `~/.cursor/mcp.json`, `{"mcpServers":{...}}` with the same fields | Edit the file | Edit the file |
| VS Code with Copilot | `vscode` | `~/.copilot/mcp-config.json`, `{"mcpServers":{"<name>":{"type":"stdio","command","args"}}}` | Edit the file | Edit the file |
| Codex and ChatGPT desktop | `codex` | `~/.codex/config.toml`, table `[mcp_servers.deepwidgets]` | `codex mcp add deepwidgets -- <path> --app codex` | `codex mcp remove deepwidgets` |

- Without `--scope`, `claude mcp add` uses the local scope. Always pass `--scope user`.

- Claude Code rewrites `~/.claude.json` often. A direct edit can lose a server. Never edit that file. Read it only to learn the state.

- Codex edits its TOML file with comments kept. Never edit `~/.codex/config.toml`. Read it only to learn the state. `smol-toml` is already in the lockfile.

- A chat app that the Finder starts does not get the `PATH` of the login shell. The host must find `claude` and `codex` on the `PATH` of the login shell. Check that the host gets that `PATH` from Electron main (`apps/desktop/src/login-shell-environment.ts`). If it does not, stop and report.

- The MCP server gives the time of the last request for each agent name through `mcpSettings.lastRequests()` (`connect.host`, merged in PR #188). The agent name is the value of `--app`.

## Writers `connect.writers.writers`

- Put the writers in `deepwidgets/widget-main/src/connect/`, one file for each chat app, and one shared file for the safe edit.

- Each writer gives `detect()`, `state()`, `preview(path)`, `add(path)`, `remove()`, and the text `afterAdd` of the spec table.

- `detect()` looks for the app bundle in `/Applications` and `~/Applications`, and for the CLI on the `PATH`. The roots, the home folder, the `PATH`, and the command runner come from options, so a test can replace them.

- `state()` tells if the entry `deepwidgets` is in the config. It reads the file and does not change it.

- `preview(path)` gives the exact entry or the exact command that `add` writes or runs.

## The safe edit `connect.writers.safe_edit`

- Use `jsonc-parser` (Microsoft, MIT) `modify` and `applyEdits` for each JSON file. These keep the comments and the format. Add it as a dependency of `@deepwidgets/widget-main`.

- Add or replace only the key `mcpServers.deepwidgets`. Keep each other key.

- Before the first change, copy the file to `<file>.deepwidgets-backup`. Do not overwrite a backup that exists.

- Write a temporary file beside the config, with the mode of the old file. Rename it over the config in one step.

- When the file does not exist, make it, and make its folder.

- When the file does not parse, change nothing. Give the error `config-unreadable` with the path.

- The removal removes only `mcpServers.deepwidgets`, with the same rules.

## The CLI writers `connect.writers.cli`

- Run the CLI with `execFile`, never through a shell. Give it 30 s.

- When the CLI is not on the `PATH`, change nothing. Give the error `cli-not-found` with the exact command, so that the page can show it.

- When the CLI exits with an error, give `cli-failed`. Add the exit code and the last 300 characters of its output.

## Actions `connect.writers.actions`

- Add to the main widget (`deepwidgets/widget-main/src/index.ts`): the query `connectApps`, and the mutations `connectApp({ app })` and `disconnectApp({ app })`.

- `connectApps` gives one row for each chat app of the first set. A row has these fields:

  - `id`, `name`, `found`, `preview`, and `afterAdd`

  - `entry`: true when `state()` finds the entry

  - `lastRequestAt`: the value of `mcpSettings.lastRequests()[id]`

- `connectApp` runs `add` with the fixed path. `disconnectApp` runs `remove`. Each answers the result or the error code.

- The actions never throw for an expected error. The page shows the code and the text.

## Checks `connect.writers.checks`

- Add the vitest spec `apps/desktop/tests/connect-writers.spec.ts`. It runs each writer with a temporary home folder and temporary app roots. Stub `claude` and `codex` scripts are on its `PATH`. The stubs record their arguments.

- The spec proves these items:

  - An add keeps each other entry and each comment, and it makes one backup.

  - A second add keeps the first backup.

  - A file that does not parse stays the same byte for byte, and the answer is `config-unreadable`.

  - A missing CLI changes nothing, and the answer is `cli-not-found` with the exact command.

  - The stub `claude` gets exactly `mcp add --scope user deepwidgets -- <path> --app claude-code`.

  - A removal removes only `deepwidgets`.

  - `detect()` finds an app bundle in the temporary roots.

- Extend `node tools/widgets-main.mjs`, with a temporary `HOME`:

  - `connectApps` gives 5 rows.

  - `connectApp({ app: 'cursor' })` writes `~/.cursor/mcp.json`.

  - `disconnectApp` removes the entry.

- Mutant (by hand): make the JSON writer replace the whole file with its own entry. The test that each other entry stays must fail. Restore it.

- Run also these commands:

  - `corepack pnpm run build:artifacts`

  - `corepack pnpm exec vitest run apps/desktop/tests`

  - `node tools/widgets-main.mjs`

  - `node tools/widgets-install-replay.mjs`, `node tools/widgets-action-replay.mjs`, and `node tools/widgets-crash-replay.mjs`

## Report `connect.writers.report`

- Capture each exit code. Commit only when each exit code is 0.

- Push normally. Never force-push. Open a PR against `main`.

- Report in at most 300 words.

- Do not start background sub-agents.
