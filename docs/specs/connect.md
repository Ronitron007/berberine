# Connect the chat apps `connect`

This spec adds the Connect step of the setup wizard. The step connects the desktop chat apps of the operator to deepWidgets.

The decisions are `widget.connect_stdio` and `widget.mcp_consent` in `docs/explore/widget-system/where-we-stand.md`. Each desktop chat app connects through one stdio adapter that comes with the app. The Connect step ships before the consent. Until the consent ships, `gap.token` stays open.

The spec `first_run` (`docs/specs/first-run.md`) extends this spec. It replaces the open of the tab Connect at a first start with the setup window (`first_run.wizard.first_start`).

## Words `connect.words`

- **Chat app**: a desktop app that is an MCP client, such as Claude Desktop or Cursor.

- **Adapter**: the program `deepwidgets-mcp`. A chat app starts it as a stdio MCP server. The adapter sends each message to the MCP server of deepWidgets.

- **Entry**: the MCP server entry that the Connect step writes into the config of a chat app.

- **Writer**: the code that adds or removes the entry for one chat app.

## The research `connect.research`

The research ran on 2026-11-29. It read the MCP specification, version 2026-07-28, and the documents of each vendor.

- Each desktop chat app in the first set can start a stdio MCP server. Only some of them can connect to an HTTP server on `127.0.0.1`. Claude Desktop can not.

- The specification tells a stdio server to get its credentials from its environment, not from the MCP authorization flow.

- The security guide of the specification has this rule for a one-click install. The client must show the exact command and get explicit approval.

- A chat app that the Finder starts does not get the `PATH` of the login shell. Thus an entry that names `node` fails when Node comes from nvm.

- Claude Code rewrites `~/.claude.json` often, and a direct edit of that file can lose a server. The vendor CLI is safer.

## The adapter `connect.adapter`

- The adapter is a JavaScript entry of `@deepwidgets/mcp`. On macOS, the packaged app starts the native adapter first (`connect.native`).

- The adapter runs on the binary of the app with `ELECTRON_RUN_AS_NODE=1`. Thus the operator needs no Node. The CLI launcher `apps/desktop/cli/dsh` uses the same method.

- The adapter reads newline-delimited JSON-RPC messages from its standard input. It sends each message as one POST to `/mcp` of the MCP server of deepWidgets.

- The adapter writes each JSON-RPC message of the answer to its standard output, one message on each line. An answer can be one JSON object or a stream of server-sent events.

- The adapter sends a request before the answer to an earlier request arrives. A long request, such as `subscriptions/listen`, does not stop the other requests.

- The adapter writes logs only to its standard error. It writes nothing other than MCP messages to its standard output.

- The adapter gets its token with the handshake of `mcp_readme.handshake`. Before it uses the token, it checks the proof with the nonce of `mcp.json`. When the proof is wrong, it sends no data to that port.

- The handshake names the agent with the value of the option `--app`. Thus each chat app has its own agent name.

- After a connection error or a 401, the adapter does the handshake again. A restart of the host thus needs no change in a chat app.

- When deepWidgets does not run, the adapter answers each request with a JSON-RPC error. The error tells the operator to start deepWidgets.

- The adapter stops when its standard input closes.

## The fixed path `connect.path`

- Electron main writes the file `$DSH_HOME/bin/deepwidgets-mcp` at each start. The file is a shell script with mode 0755.

- The script starts the adapter on the current app binary. It gives the adapter the `DSH_HOME` of the app.

- The script runs only the app that wrote it. It compares the inode of the app file. When a new app replaced that file, the script waits up to 60 seconds for the first start of the new app. Without this rule, a chat app starts a berberine that Finder still copies, and macOS then says that the app is damaged.

- Each entry names this fixed path, not a path in the app bundle. Thus a move of the app breaks no entry after the next start of the app.

## The native adapter `connect.native`

Each open chat starts one adapter. The adapter on the app binary used 32 MB in the measurement of this section. Most of it is Node and the MCP client library. The adapter only passes messages on, so it does not need Node.

- The native adapter is a Swift program in `berberine/mcp/native/`. It uses only the libraries of macOS.

- Swift was the choice because its compiler comes with Xcode, which the release build needs already. A test in C used about 1 MB less. C has no memory safety, and this program reads data from other programs.

- It does the same work as the adapter in `connect.adapter`. The two adapters pass the same tests (`apps/desktop/tests/connect-adapter.spec.ts`).

- It passes the text of each message on as it came. It reads only the fields that it needs.

- `prepare-runtime.ts` compiles it for the chip type of the build. The app holds it at `Contents/Resources/runtime/mcp/berberine-mcp`. The app signature covers it.

- The script of `connect.path` starts the native adapter first. Thus no entry of a chat app changes.

- The old adapter stays as the fallback. The script runs `berberine-mcp --check` first. When this fails, the script starts the old adapter.

- `BERBERINE_ADAPTER=node` in the environment of a chat app selects the old adapter.

- A dev run has no native adapter in the app, so it starts the old one.

| Measurement with a stand-in server on 2027-01-02 | Native | On the app binary |
|---|---|---|
| Memory after the first answer | 2.4 MB | 32 MB |
| Memory after 300 requests | 3.0 MB | 43 MB |
| Memory after five answers of 2 MB each | 11 to 17 MB | 50 to 75 MB |

## The entry `connect.entry`

Each entry has the same shape. Its name is `deepwidgets`. Its command is the fixed path. Its arguments are `--app` and the ID of the chat app. The entry holds no token and no secret.

## The writers `connect.writers`

| Chat app | ID | How the writer adds the entry | After the add |
|---|---|---|---|
| Claude Desktop | `claude-desktop` | It edits `~/Library/Application Support/Claude/claude_desktop_config.json`, key `mcpServers`. | The operator quits and starts Claude again. |
| Claude Code | `claude-code` | It runs `claude mcp add --scope user deepwidgets -- <path> --app claude-code`. | A new session sees the server. |
| Cursor | `cursor` | It edits `~/.cursor/mcp.json`, key `mcpServers`. Grok Build is Cursor with a new bundle name, and it reads the same file. | Cursor can need a restart. |
| VS Code with Copilot | `vscode` | It edits `~/.copilot/mcp-config.json`, key `mcpServers`. | Not known. The spike `connect.spikes.vscode` is blocked (`connect.spikes.results`). |
| Codex and ChatGPT desktop | `codex` | It runs `codex mcp add deepwidgets -- <path> --app codex`. ChatGPT desktop reads the same file, `~/.codex/config.toml`. | A new session sees the server. |

Each writer follows these rules:

- A writer that edits a file adds or replaces only the key `deepwidgets`. It keeps all other entries.

- A writer keeps the comments and the format of a file that has them.

- Before the first change, a writer copies the file to a backup file beside it.

- A writer writes a new file and renames it over the old one in one step.

- When a file does not parse, the writer changes nothing. It gives an error that names the file.

- A writer that runs a vendor CLI finds the CLI on the `PATH` of the host. The host gets the `PATH` of the login shell from Electron main.

- When a vendor CLI is not found, the writer changes nothing. The wizard shows the exact command, so that the operator can run it.

- The removal of an entry removes only the key `deepwidgets`, with the same rules.

## The wizard step `connect.wizard`

- The main widget gets the tab Connect.

- The tab shows one row for each chat app of the first set. A row shows the name, the state, and the exact entry or command that Connect writes.

- The tab finds a chat app by its app bundle in `/Applications` or `~/Applications`. It also finds a chat app by its CLI on the `PATH`. A chat app that the tab does not find shows the state Not found.

- A click on Connect is the approval of the operator for the exact entry that the row shows.

- The states of a row are Not found, Not connected, Waiting for the first call, and Connected.

- After Connect, a row shows Waiting for the first call. It shows Connected only after a request with the agent name of that chat app reaches the MCP server.

- A row shows the step that the chat app needs after the add, such as a restart.

- Disconnect removes the entry. The row then shows Not connected.

- On the first start of the app, the panel opens on the tab Connect.

## The host side `connect.host`

- The MCP server records the time of the last request for each agent name. The service `mcpSettings` gives these times to the main widget.

- The main widget gets the actions `connectApps`, `connectApp`, and `disconnectApp`. The writers run in the host.

## Provisional choices `connect.provisional`

The operator has not decided these items. A later decision can change each one.

| Item | Choice |
|---|---|
| The first set of chat apps | Claude Desktop, Claude Code, Cursor, VS Code with Copilot, and Codex with ChatGPT desktop |
| The fixed path | `$DSH_HOME/bin/deepwidgets-mcp` |
| The place of the step | The tab Connect of the main widget, open on the first start |
| The entry name | `deepwidgets` |

## Spikes `connect.spikes`

| Name | Question | Blocks |
|---|---|---|
| `connect.spikes.vscode` | Does VS Code with Copilot read `~/.copilot/mcp-config.json` for a stdio server? Does it need a restart? | the VS Code row |
| `connect.spikes.claude_desktop` | Does Claude Desktop start the fixed path, a shell script, from its config? | the Claude Desktop row |

### Results `connect.spikes.results`

The spikes ran on the Mac of the operator on 2026-12-01. The adapter came from the app build of [Ronitron007/deepWidgets#192](https://github.com/Ronitron007/deepWidgets/pull/192).

| Spike | App and version | Answer |
|---|---|---|
| `connect.spikes.claude_desktop` | Claude Desktop 7.37095.0 | Yes. After the operator quits and starts Claude again, Claude starts the fixed path with `--app claude-desktop`. Without a restart, Claude does not start the entry. |
| `connect.spikes.vscode` | VS Code 1.143.1 | Not answered. On the Mac of the operator, the setting `chat.disableAIFeatures` is `true`. This setting turns off chat and MCP in VS Code. |

The same run showed these facts:

- Claude Desktop gives the adapter the `PATH` of the login shell.

- Claude Desktop writes its own preferences to `claude_desktop_config.json` while it runs. Two of these writes kept the entry `deepwidgets`.

- Claude Desktop also tries to start the entry for its Cowork and Code sessions. Its log `mcp-server-deepwidgets.log` shows these attempts.

- When deepWidgets does not run, the adapter answers `initialize` with the error `-32000` after about 10 s. The message tells the operator to start deepWidgets.

- Grok Build 3.32.24 is Cursor with a new bundle name, `Grok Build.app`. It has the bundle ID, the version, and the data folder `.cursor` of Cursor.

- Grok Build reads `~/.cursor/mcp.json` at its start. It connected to the adapter and listed the tools of deepWidgets.

- The writer `cursor` looked only for the bundle `Cursor.app` and the CLI `cursor`. Since [Ronitron007/deepWidgets#202](https://github.com/Ronitron007/deepWidgets/pull/202), it also finds the bundle `Grok Build.app`.

## Open points `connect.open`

- `connect.open.consent`: where the consent shows, and where the credentials stay. The consent changes only the adapter. No entry changes.

- `connect.open.windows`: the fixed path and the adapter on Windows.

- `connect.open.more_apps`: Gemini CLI, Zed, LM Studio, Devin, and the other chat apps.
