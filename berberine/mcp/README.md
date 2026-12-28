# `@berberine/mcp` `mcp_readme`

This package is the MCP server for widgets. An agent uses it to read and change the widgets of the desktop app. The server is a route on the web server of the host. The host is the Node process that runs the plugins.

## Widget subscriptions

A widget can follow a shared query without an agent or an open page. Use `widget_describe` to see which queries have `shared: true` and which `subscriptions` a widget declares. See [Widget subscriptions](../../docs/specs/widget-subscriptions.md) for a pair of examples, delivery timing and failure handling.

## Port setting `mcp_readme.port`

The desktop app binds a fixed port. The default port is 47615.

To use a different port, set `BERBERINE_MCP_PORT`:

- Put the line `BERBERINE_MCP_PORT=<port>` in `$DSH_HOME/.env`.

- Or set `BERBERINE_MCP_PORT` in the environment that starts the app.

The value is an integer from 0 to 65535. The value `0` lets the operating system select a free port. A value that is not a port stops the app with an error.

If a different process uses the port, the app does not start. The app shows an error with `listen EADDRINUSE`. To run a second app at the same time, set `BERBERINE_MCP_PORT=0` for that app.

## Port file `mcp_readme.port_file`

The host writes the file `$DSH_HOME/berberine/mcp.json`. The file has mode 0600, so only your user can read it. The content is:

```json
{ "port": 47615, "nonce": "<random text>", "pid": 12345, "started": 1793462400000 }
```

- `port` is the port of the server.

- `nonce` is a random secret. The host makes a new nonce each time that it starts. The nonce never leaves the file.

- `pid` is the process ID of the host.

- `started` is the start time of the host process, in milliseconds since 1970. A different process can get the same process ID later. A process with a different start time is not the owner.

The host does not replace a file whose host process is alive. The host removes its file when it stops. The desktop app removes the file when its host stops unexpectedly or fails to start.

## Token handshake `mcp_readme.handshake`

Before you send a token to a server, make sure that the server is the host. Another process can use the port after the host stops.

1. Read `port` and `nonce` from `$DSH_HOME/berberine/mcp.json`. Keep the nonce in the memory of your process. Do not put the nonce in a command line or in the environment of a different process. Other users can see command lines with `ps`.

2. Make a challenge: at least 16 random bytes, as base64url or hex text.

3. Send `POST http://127.0.0.1:<port>/mcp/token` with the JSON body `{ "agent": "<your name>", "challenge": "<challenge>" }`.

4. The answer is `{ "token", "agentId", "proof" }`.

5. Calculate HMAC-SHA256 of the challenge text. Use the nonce text as the key. Write the result as lowercase hex.

6. If your result is not equal to `proof`, stop. Do not use the token. Do not send any data to the server.

7. If your result is equal to `proof`, use the token. Send it in the header `Authorization: Bearer <token>` on each request to `http://127.0.0.1:<port>/mcp`.

A shell example of the proof calculation. The `node` process reads the nonce from the file itself. Only the challenge, which is not secret, is in the environment:

```bash
challenge=$(node -e 'process.stdout.write(require("crypto").randomBytes(16).toString("base64url"))')
# Send the challenge to POST /mcp/token. Then calculate the proof:
CHALLENGE="$challenge" node -e '
const { readFileSync } = require("fs"), { join } = require("path"), { homedir } = require("os")
const file = join(process.env.BERBERINE_HOME || process.env.DSH_HOME || join(homedir(), ".berberine"), "berberine", "mcp.json")
const { nonce } = JSON.parse(readFileSync(file, "utf8"))
process.stdout.write(require("crypto").createHmac("sha256", nonce).update(process.env.CHALLENGE).digest("hex"))'
```

A token is valid only for the host start that issued it. When the host starts again, it has a new nonce, and all earlier tokens get 401. Thus:

- Do not keep a token for a later session.

- After a connection error or a 401, do a new handshake with a new challenge before you send data. A different process can use the port after the host stops.

The host keeps the 64 newest tokens.

## Tools `mcp_readme.tools`

On desktop, held `widget_await` calls drive the [listening indicator](../../docs/specs/header-presence.md) in floating window headers.

The server sends [listening instructions](src/interact-guide.ts) when the client connects. Delegate the wait only if a background sub-agent can wake the main agent with the change and cursor. Otherwise keep the main turn open and wait directly. The main agent reads and answers new messages in the widget, then resumes from the returned cursor. See the [listening loop](../../docs/specs/widget-listen-loop.md). See [when to offer a desktop tool](../../docs/specs/agent-answers.md) for examples.

| Tool | Mode | Use |
|---|---|---|
| `berberine_modes` | all | Gives each mode, with its goal, `on`, its setting, its tools, and its guide. It also gives the path of the settings file, and the parse error of that file. |
| `widget_list` | shared | Gives each widget with its `status`, and a cursor for `widget_changes` (`widget_reach.list`). `on`: the widget runs. `off`: it is installed and turned off. `failed`: it does not run, and `failed` gives the reason. `safe-mode`: safe mode keeps it off, and `off` gives the message. The rows that are on come first. `about` says what the widget is for. A row that is on has `mark`, the code of its memories (`agent_memory.sync`). It has `minimised: true` when its window is in the dock. A row has `slot: true` for a widget with a Slot, `shared` with the names of its shared queries, and `links` with its subscriptions (`agent_answers.discover`). Each field is present only when it has a value. |
| `widget_guide` | shared | Gives the guide of one mode. Send `mode` with the value `interact`, `create`, `window`, or `memory`. The mode `create` gives one guide for the host half and the page of a widget. It has no OpenUI guide. The field `design` gives the design rules of a widget (spec `agent_library.guide.design`). With `parts`, it gives only the props of those parts of the widget kit. For `image-upload`, the field `recipes` also has the files of `widget/recipes/image-upload/`, which keep the images as files on this Mac. |
| `widget_describe` | `interact` | Gives the contract of one widget: `about`, what the widget is for, and for each action its `description` and argument schema. A widget from before these lines gives `null` for each missing line, and `gaps` names it (`contract.existing`). It also gives the `notes` of the widget: `id`, `text`, `by`, and `at` for each note (`contract.notes`). `memories` is what an agent saves in its own memory (`agent_memory.describe`). With `part: "memories"`, the answer has only `slug`, `title`, and `memories`. It gives no state (`contract.describe`). The schema is the input side: a field with a default is not in `required`. An action whose description starts with `Only for the page` has no argument schema and no `returns` (`agent_fixes.describe`). For a widget that `widget_install` installed, it also gives `source`, the absolute path of the install folder. `stalePage: true` means that the page is from an older build (`agent_fixes.stale_page`). |
| `widget_call` | `interact` | Runs one action. For a change, send a new `requestId`. When the user does not see a drawing in a Slot, the result has `shown: false`, `why`, and `nextStep` (`agent_fixes.shown`). |
| `widget_changes` | `interact` | With `slug` and no `since`, gives the state of that widget, its rev, and a cursor. With `since`, gives the changes after that cursor, only of `slug` when it is sent. With neither, gives a cursor (`contract.changes_tool`). |
| `widget_await` | `interact` | Holds the call until a change after a cursor matches the filters `slugs`, `kinds`, and `actions`, or until `timeoutMs` (default 25000, at most 45000). With `excludeSelf` set to `true`, the changes of the caller do not match. It gives `status` `changed` with each match and a cursor, `timeout` with a cursor and `nextStep` (chain `since` to keep watching), or `reset` with a cursor and `nextStep`. To wait for one action, set `kinds` to `["call"]` and `actions` to its name. Each slug of `slugs` must name a live widget at the start of the call, else the call gives `unknown-widget`, `widget-off` for a widget that is turned off, or `widget-failed` for a widget that does not run. With `slugs`, and with only `call` and `state` in `kinds`, one of the widgets must have a mutation with a name in `actions`. Else the call gives `unknown-action` at once, when no change after `since` matches (`agent_fixes.await`). To wait for a widget that registers later, give no `slugs` and set `kinds` to `["added"]`. When the MCP plugin stops or reloads, each held wait ends with the error `server-stopped`. The spec is `docs/specs/widget-turn-delivery.md`. |
| `widget_template` | `create` | Gives the six files of a widget: `src/index.ts` first, then the five files of `page/`. The widget sets `catalog` to the id `<slug>@1` of the example child. With Ask first on, it needs a `brief`, and the answer has the matching parts, with the `recipes` of a part that has one. |
| `widget_install` | `create` | Runs the gates on a widget folder and installs the widget. A second install of one slug replaces the bundle. The state stays. |
| `widget_reload` | `create` | Runs the gates on the source folder of a widget again and replaces the bundle. When that folder is gone, it uses the kept copy (`mcp_readme.source_copy`). |
| `widget_remove` | `create` | Removes the bundle of a widget. The state stays. |
| `window_get` | `window` | Gives the window data of one widget: `layer`, `locked`, `x` and `y`, `width` and `height`, `resizable`, `minimised`, and `chosen`. |
| `window_set` | `window` | Changes `layer`, `locked`, `x` and `y`, `width` and `height`, or `minimised` of one widget window. `minimised` false on a window that is on screen brings it above the other windows, with no focus (spec `agent_fixes.app`). A value that an agent sets is not an operator choice. |
| `widget_turn_on` | `window` | Turns on a widget that is off, and gives its row of `widget_list` when it is live (`widget_reach.turn_on`). It is for a request of the user that needs the widget. |
| `widget_turn_off` | `window` | Turns off a widget, and gives its row of `widget_list` with the status `off`. Use it only when the user asks to turn that widget off, never to tidy up. To put a window out of the way, use `window_set` with `minimised` true. |
| `widget_memory` | `memory` | Changes the notes of one widget, or with `kind: "when"` its personal memories (`agent_memory.write`). `op` is `add` with `text`, `edit` with `id` and `text`, or `remove` with `id`. |

Each tool error gives `code`, `message`, and `nextStep`. A creation error also gives `gate` and `diagnostics`. The errors tell the agent how to go on (`agent_fixes.errors`):

- `unknown-widget` names the widgets that exist, without `main`.

- `unknown-action` names the actions of the widget.

- `invalid-args` of an action gives the JSON Schema of its arguments in `args`. A schema over 4,000 characters is left out, and the next step names `widget_describe`.

- `widget-failed` gives `source`, the folder of the widget, or the kept copy when that folder is gone. The next step names `widget_reload`, or `widget_install` for the kept copy, only when the mode `create` is on.

- `timeout` from a tool that takes a slug means that the widget is installed and that its start did not end yet. The next step names `widget_list`. A widget whose start ended and that did not register gives `widget-failed`.

An answer has `ignored` when the tool or the action does not know a field that the agent sent (`agent_fixes.ignored`). It names each field of the action arguments by its path, for example `point.z` or `items[].naem`, and each top-level field of the tool input. The items of an array share one path. The list has at most 20 names, and then a last entry with the number of the others. The call runs without them. An answer has no `ignored` when nothing was dropped, or when it can not be known.

A tool that takes the slug of a live widget gives `widget-off` when the widget is installed and turned off (`widget_reach.errors`). The next step names `widget_turn_on`. When the mode `window` is off, it says that the panel can turn the widget on.

`widget_turn_on` uses the path of Turn on in the panel, so the widget stays on after a restart. The window comes back as it was. The tool refuses a quarantined widget with `widget-failed`, and it gives `safe-mode` in safe mode. A refusal changes nothing.

When the code of the widget throws at its start, `widget_turn_on` gives `widget-failed` with the reason. The Turn on stays, so a fixed version comes up on. When the Turn on does not end in 20 s, the tool gives `timeout`, and the Turn on goes on in the host. `widget_list` then gives the status. A second call during such a start gives `timeout` too.

`widget_turn_off` uses the path of Turn off in the panel. The window, the page, and the routes go. The state and the window data stay, and the widget stays off after a restart. It also turns off a failed widget and a widget in safe mode, as the panel does. `widget_list` keeps the status `failed` or `safe-mode` of such a widget while its reason holds. A widget that is off already gives its row, and nothing changes. `main` and an unknown slug give `unknown-widget`. When the Turn off does not end in 20 s, the tool gives `timeout`, and the Turn off goes on in the host.

A `widget_turn_on` and a `widget_turn_off` of one slug run in the order of the calls, so the state fits the last call.

A mutation that runs during a Turn off ends with its own answer. A `widget_await` with no `kinds`, or with `removed`, ends with the record `removed`. With other `kinds`, it ends at its time limit, and the next wait gives `widget-off`.

While the host starts, stops, or ends after a crash, it can not read the plugin rows. Then `widget_list`, `widget_turn_on`, `widget_turn_off`, and each tool that does not find its slug give `server-stopped`, never `unknown-widget`.

A change has the kind `added`, `removed`, `state`, `program`, or `call`. The runtime records a `call` change when a mutation call ends. A call that stored state logs it right after its `state` change. Its `outcome` is `ok` or the error code of the call, and its `rev` is the state revision at the end of the call. A query, a timer write, and a call that never runs give no `call` change.

The main widget, with the slug `main`, is for the operator only (`main_widget.widget`). `widget_list` does not list it, and `widget_changes` and `widget_await` do not give its changes. `widget_await` gives `unknown-widget` for the slug `main`, as for each slug with no live widget. `widget_describe`, `widget_call`, `window_get`, `window_set`, and `widget_memory` give `unknown-widget` for it, as for a slug that does not exist. `widget_install` gives `slug-taken` for it, because it is a built-in widget.

The row also provides the service `widgetInstaller` to the main widget. It gives the remove path of `widget_remove` and the source folder of an agent widget. The mode `create` does not gate it, because the operator calls it, not an agent.

## Modes `mcp_readme.modes`

A mode is one type of job that an agent does through this server. The spec is `docs/specs/modes.md`.

| Mode | Goal | Setting |
|---|---|---|
| `interact` | Use widgets that exist: read them, call their actions, draw in their Slot, and listen for input. | None. This mode is always on. |
| `create` | Make a widget, or change its code, for example to add a Slot, a shared query, or a subscription. | `modes.create` |
| `window` | Read and change the window of a widget: its layer, lock, position, size, and minimised state. Turn a widget on or off. | `modes.window` |
| `memory` | Save in a widget how to use it, or when the user wants it used, for each next agent: add, edit, and remove these texts. | `modes.memory` |

The settings file is `$DSH_HOME/berberine/settings.json`. This is the content:

```json
{ "modes": { "create": true, "window": true, "memory": true } }
```

- The value `false` turns that mode off.

- The server reads the file at each call of a tool. Thus a change to the file has an effect at the next call. You do not restart the app.

- If the file or the key is missing, each mode is on.

- If the file does not parse, each mode is on. `berberine_modes` gives the error in `settingsError`.

- An old file can still have `modes.library`. The key does nothing.

- The file also holds the key `kit` of the widget kit (spec `kit.settings`). A switch of a mode keeps this key.

When a mode is off, its tools stay in the tool list. A call of `widget_install`, `widget_reload`, or `widget_remove` then does nothing. It gives the error code `mode-off`, with the fields `mode`, `setting`, and `settingsFile`. `widget_template` and `widget_guide` still answer, because they only read.

When the mode `window` is off, `window_get`, `window_set`, `widget_turn_on`, and `widget_turn_off` give `mode-off` (spec `window_manager.tools`).

`chosen` names each field of the window data that the operator set, on the window or in the panel. `window_set` can change such a field, and the field then leaves `chosen`. A lock stops each move. `window_set` of `x` and `y` for a locked window gives `window-locked`, and it then changes no field. An agent unlocks the window with `locked` false, and then sends `x` and `y` in a second call. A lock does not stop a change of the size or of `minimised`. `minimised` true puts the window in the dock, and the widget still runs. `minimised` false opens the window with no focus. A call with `shown` gives `invalid-args`, because a window has one state off the screen (spec `window_manager.one_state`). `window_get` and `window_set` give `widget-off` for a widget that is turned off, and `no-window` for a widget that is removed or off in safe mode. A size for a window with `resizable` false gives `not-resizable`. A width or a height is a whole number of points from 80 to 4096.

When the mode `memory` is off, `widget_memory` gives `mode-off`, and `widget_describe` still gives the notes and the memories.

A note tells the next agent how to use a widget (spec `contract.notes`). It has 1 to 300 characters, and `by` is the ID of the agent that wrote it last. A widget has at most 20 notes. At the limit, an `add` gives `notes-full`. An `id` with no note gives `unknown-note`. The notes stay through a reinstall, a Turn off, and `widget_remove`. Only the Remove of the main widget deletes them.

A personal memory says when, or for what, the user wants a widget used (spec `agent_memory`). An agent writes it with `kind: "when"`, and only from the words of the user. It has 1 to 200 characters, and a widget has at most 5. At the limit, an `add` gives `memories-full`. An `id` with no personal memory gives `unknown-memory`. The answer gives the new `memories`. The personal memories stay and go like the notes, in a table of their own.

`memories` has three fields:

- `save` is the text that an agent copies into its own memory. It has the slug with the title, `about`, each personal memory, and the mark, and no text can start a new line. The host takes control characters and hidden characters out of each text.

- `mark` is the first 6 hex characters of the SHA-256 hash of `save` without its last line. `widget_list`, `widget_describe`, `widget_install`, `widget_reload`, and `widget_memory` give the same mark.

- `items` has `id`, `text`, `by`, and `at` for each personal memory.

`widget_install` and `widget_reload` give `memories` for a widget that is on.

When a stored record of personal memories is damaged, the host start keeps it in the table `aside`. Until a new list starts, `widget_list` gives no `mark`. `widget_describe`, `widget_install`, and `widget_reload` give `memoriesSkipped` in place of `memories`. The part `memories`, an `edit`, and a `remove` give `memories-unreadable`. An `add` starts a new list, and the mark is valid again. The damaged record stays in `aside`. In safe mode, the host does not load an agent widget, so the runtime does not have its title and `about`. `widget_describe` then gives no `memories`, and `part: "memories"` gives `safe-mode`.

## Kept source `mcp_readme.source_copy`

An installed bundle keeps the source that it was built from in its hidden folder `.source` (spec `source_copy`, `src/source-copy.ts`). It holds `src/` and `page/`, without `node_modules`. The folder is hidden because the quarantine hash of a bundle skips hidden files. Thus a change of the copy never lifts a quarantine.

`widget_reload` uses the source folder while it has `src/index.ts`. Otherwise it uses the kept copy. Then `widget_describe` gives the kept copy in `source`, and `sourceNote` tells the agent to work in a new folder. The next install deletes the copy.

At each start, the installer copies the source of each bundle that has no copy yet, when its source folder still exists. The source can be newer than the code that runs. Then `sourceNote` says so. A copy that fails gives a warning in the host log, and the next start tries again.

The bundle record `berberine-widget.json` names the page build of its install in `page`, or has `null` for a widget with no page. At each start, the installer compares it with the page link of the version that runs, and repairs the link. A record from before this field keeps its link.

## Gates `mcp_readme.gates`

`widget_install` and `widget_reload` first copy `src/` and `page/` of the widget folder into a work folder of the profile. Each gate reads that copy. Then they run these gates in order:

1. Compile: esbuild bundles `src/index.ts` and zod into one file.

2. Lint: oxlint, type-aware, with a type check against `widget/widget.d.ts`. The rules refuse a raw `setTimeout`, `setInterval`, `setImmediate`, or `queueMicrotask`, a floating promise, and a loop with no exit.

3. Test run: a new process with a 256 MB heap runs `apply`, calls each action once, and lets timers run for 1.5 s.

Code that fails a gate does not go into the host. The plugin manager installs a bundle that passes from the folder `<profile>/berberine-widgets/<slug>`.

A widget folder with `page/` also runs the page gates (`src/page-gate.ts`). The build gate `page-build` has two fences:

- The import fence finds each import of a page file that is not on the allowed list.

- The output fence finds each file that went into the page from outside `page/` and outside the allowed packages.

The page gates use the widget kit (spec `kit`, package `@berberine/kit`):

- The staging `node_modules` folder has links to the core and to each extra of the current kit version. The installer gets their folders from `folders()` of the service `kit`. A page build uses no network.

- Each extra is an allowed import, with its subpaths, such as `date-fns` and `date-fns/addDays`.

- When the kit is unavailable, or while another process holds the lock of the kit, `widget_install` and `widget_reload` of a folder with `page/` give the error code `kit-unavailable` at once. They do not wait for the kit. Its next step tells the agent to try again. A folder with no `page/` installs as before.

The render check gets the catalog of the widget definition. When the `CATALOG_ID` of `page/child.tsx` is another id, the gate `page-render` refuses the page with the diagnostic code `wrong-catalog` (spec `agent_library.guide.catalog`).

The fences do not refuse the page (spec `agent_library.fence_warn`). Each finding is a warning of the gate `page-build`, and the install answer lists it. The host writes one warning line to its logger for each install that has such a warning. A PostCSS or Tailwind config file, `@plugin`, and `@config` still refuse the page.

## Stdio adapter `mcp_readme.adapter`

- A desktop chat app starts the adapter as a stdio MCP server. Its fixed path is `$DSH_HOME/bin/berberine-mcp`. Electron main writes that script at each start (`connect.path`).

- The entry of a chat app: command `$DSH_HOME/bin/berberine-mcp`, arguments `--app <id>`. The entry holds no token.

- `--app` is required: 1 to 64 printable ASCII characters. It is the `agent` of the handshake. Without it the adapter prints the usage and exits 2.

- The adapter reads one JSON-RPC message (or batch) on each stdin line and sends it as one POST to `/mcp`. It writes each answer message on one stdout line. Requests run in parallel, so a long `subscriptions/listen` blocks nothing.

- The HTTP side is the Streamable HTTP transport of `@modelcontextprotocol/client`. It sends the version headers and reads JSON and SSE answers.

- Before the first POST, the adapter does the handshake and checks the proof with the nonce of `mcp.json`. A wrong proof sends no MCP message to that port.

- Replay: a send that did not run (no connection, or Electron main's 503) is sent again for up to 10 s. A 401 gets one new handshake and one resend. A send that may have run is never sent again.

- When the adapter binds to a new host, as after an app update, it writes `notifications/tools/list_changed` before the answer (spec `agent_fixes.app`). Thus an open chat lists the tools again. The first host of a connection and a new handshake with the same host give no notice.

- Errors, each with `error.data.reason`:

  | Code | Reason | When |
  |---|---|---|
  | -32000 | `not-running` | No port file, refused or 503 for 10 s, or a second 401 |
  | -32001 | `proof-failed` | The server on the port failed the proof check |
  | -32002 | `outcome-unknown` | The connection dropped after the send; the request may have run |
  | -32003 | `bad-answer` | The token step failed, or the answer had no reply for the id |

- Logs go only to stderr. They never hold the nonce or the token.

- Stdin end stops the adapter with exit 0.

- `mcpSettings.lastRequests()` gives the time of the last `/mcp` POST of each agent name (`first_run.connect.seen`).

- The server keeps these times in `$DSH_HOME/berberine/agents-seen.json`, so they stay after a host restart. It writes the file at most one time in 60 s, and at the stop of the host. A file that does not parse counts as empty, and the server logs one warning.

- The agent name `berberine-check` gets no time.

## Limits `mcp_readme.limits`

- The server accepts only requests from this computer (loopback addresses). It refuses browser requests.

- The handshake does not protect against a process of your own user. That process can read `mcp.json`.

- The proof checks the server only at the handshake. If the host stops during a session, a different process can get the requests that follow. The steps above limit this to the requests before the first error.

- The adapter sends no `Mcp-Param-*` headers.
