# Plan for the Connect step `connect.plan`

This plan implements `docs/specs/connect.md`. Each unit is one PR.

## Units `connect.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `connect.adapter` | The adapter in `@deepwidgets/mcp` (`connect.adapter`). Electron main writes the fixed path (`connect.path`). The MCP server records the time of the last request for each agent name, and `mcpSettings` gives it (`connect.host`). | `node tools/connect-adapter.mjs` starts a CLI host and the adapter with `--app test-app`. A `tools/list` request on standard input gets one result line on standard output, and standard output has no other text. After a restart of the host, the next request works. A fake server on the port with a wrong proof gets no POST to `/mcp`, and the adapter answers with a JSON-RPC error. `mcpSettings` gives a time for `test-app`. `node tools/smoke-packaged-app.mjs` also checks that the fixed path in a packaged app answers `tools/list`. | Remove the proof check from the adapter. The fake server then gets a POST to `/mcp`, and the check fails. | none |
| `connect.writers` | The writers of `connect.writers` for the first set, and the actions `connectApps`, `connectApp`, and `disconnectApp` of the main widget. | A vitest spec runs each writer with a temporary home folder and stub `claude` and `codex` commands on the `PATH`. An add keeps the other entries and the comments, and it makes a backup. A file that does not parse stays the same. A missing CLI gives the exact command and changes nothing. A removal removes only `deepwidgets`. | Make a writer replace the whole file with its own entry. The test that the other entries stay then fails. | `connect.adapter` |
| `connect.wizard` | The tab Connect of the main widget, its states, and the first start (`connect.wizard`). | `DSH_SMOKE_CONNECT=1 node tools/smoke-desktop.mjs` uses a temporary home folder with a Cursor config folder. The Cursor row shows Not connected. A click on Connect writes the entry, and the row shows Waiting for the first call. The check runs the fixed path with `--app cursor` and sends `tools/list`. The row then shows Connected. Disconnect removes the entry. | Show Connected right after the write. The step that waits for the first call then fails. | `connect.writers` |
| `connect.spikes` | The spikes `connect.spikes.vscode` and `connect.spikes.claude_desktop`, run on the Mac of the operator with the real apps. The results go into `connect.spikes`. | The spec records each answer with the app version and the date. | Not a code unit. | `connect.adapter` |

## Order `connect.plan.order`

`connect.adapter` comes first. `connect.writers` and `connect.spikes` can then run at the same time. `connect.wizard` comes last. A spike result can change only its own row of `connect.writers`.

## Brief rules `connect.plan.brief`

Each unit brief also lists the replay scripts of the MCP server, because the units change `@deepwidgets/mcp` or the main widget. These are `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`.
