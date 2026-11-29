# Task `connect.adapter`

This task implements the unit `connect.adapter` of `docs/plans/connect.md`: the spec sections `connect.adapter`,
`connect.path`, and `connect.host` of `docs/specs/connect.md`. Branch `rohan/connect-adapter` from `origin/main` 0204a4a2.
Read `docs/tasks/README.md`, `CLAUDE.md`, the spec, and `deepwidgets/mcp/README.md` first.

Out of scope: the writers, the wizard tab and its actions, the spikes, the consent, Windows, more chat apps.
Do not edit `CLAUDE.md`; write proposed changes under `Findings` in the PR body. No new dependencies.

## Facts checked on 2026-11-29 (CLI host, MCP SDK 2.2.0)
- A `tools/list` POST with a valid token, with no `initialize` and no `MCP-Protocol-Version`, gets 200
  `text/event-stream` with the result. A notification gets 202. The adapter sends no initialize of its own.
- A single request whose `params._meta["io.modelcontextprotocol/protocolVersion"]` is a string is routed by its body.
  For a modern revision (>= "2026-07-28") the server requires the headers `MCP-Protocol-Version` (that value),
  `Mcp-Method` (the method), and `Mcp-Name` for `tools/call`/`prompts/get` (`params.name`), `resources/read`
  (`params.uri`), `tasks/get|update|cancel` (`params.taskId`), encoded like `encodeMcpParamValue` of the SDK client
  (`=?base64?<b64 utf8>?=` when empty, sentinel-shaped, edge whitespace, or a char outside tab and 0x20-0x7e).
  A request with no claim but a modern `MCP-Protocol-Version` header gets 400. Batches may not hold modern elements.
- Desktop app: Electron main owns the port. With no host ready it answers 503 with `x-deepwidgets-answer` and
  `Retry-After: 1` (the request did not run). A POST whose host connection fails after connect gets 502 (it may have
  run). The header `x-deepwidgets-answer` is also on Electron main's 403 and 400. A CLI host owns its port.

## 1. Adapter module
- New `deepwidgets/mcp/src/adapter.ts`, Node built-ins only. It imports nothing from this package or the repo.
- Export `runAdapter({ argv, env, stdin, stdout, stderr }): Promise<number>` (exit code) and small pure helpers
  needed by tests. A main guard runs `runAdapter` with the process streams only when the file is the process entry.
- Build: add `src/adapter.ts` to the explicit `files` of `deepwidgets/mcp/tsconfig.host.json`, an entry for
  `lib/types/adapter.js` in `deepwidgets/mcp/tsdown.config.ts` (output `lib/adapter.js`, self-contained), and
  `lib/adapter.js` to `files` of `deepwidgets/mcp/package.json`. No `exports` entry and no `bin`.

## 2. Protocol
- stdin: lines (`readline`, any of LF/CRLF), skip blank lines, a line over 16 MiB is refused like bad JSON. Not JSON ->
  stdout `{"jsonrpc":"2.0","id":null,"error":{"code":-32700,...}}`. `null`, a non-object, or `[]` -> -32600 with id null,
  not POSTed. Else forward the line's JSON unchanged: one POST per line, started at once, no queue.
- POST `http://127.0.0.1:<port>/mcp`, `agent: false`, headers `content-type: application/json`,
  `accept: application/json, text/event-stream`, `authorization: Bearer <token>`, and the version headers (copy of the
  SDK client): for ONE request (has `method` and `id`) whose `params._meta["io.modelcontextprotocol/protocolVersion"]`
  is a string: `MCP-Protocol-Version` = that string, `Mcp-Method` = method, `Mcp-Name` only when the source field is a
  string, passed through the encoder. Otherwise `MCP-Protocol-Version` = the last relayed `initialize` result's
  `result.protocolVersion` only when it is `< "2026-07-28"`, else no version header. Notifications, client responses
  and batches get no `Mcp-Method`/`Mcp-Name`. No `Mcp-Param-*`. A header value Node refuses fails only that message.
  No session-id handling (the handler is stateless). No overall timeout on `/mcp` (long `subscriptions/listen`).
- Answers: classify by media type without parameters. 200 `application/json`: each message (flatten one level) as one
  line. 200 `text/event-stream`: incremental parser (UTF-8 split safe, LF/CRLF/CR, strip ONE space after `data:`, `data:`
  lines joined by `\n`, comments and `id:`/`retry:` ignored, an event with no `event:` field or `event: message` only,
  empty data ignored, a frame over 16 MiB is a cut answer), each message written as it arrives. 202: nothing. Other
  status: relay the JSON-RPC messages in a full body; an error with id null on a POST that carried request ids is copied
  to each pending id.
- Correlation and precedence: track the request ids of each POST (string and number ids kept as they are); a reply for
  a pending id settles it once; other messages (server requests, notifications, unrelated ids) are relayed as they are.
  When a FULL body (any status) ends with ids still pending -> -32003 for each. A socket error after `connect`, a 502,
  or a cut body -> -32002 for each pending id, no resend. A cancelled id gets no line.
- Cancellation: a `notifications/cancelled` whose `params.requestId` is pending settles that id with no line and is
  forwarded. If no other id of that POST is still pending, the HTTP request is aborted too. Closing the exchange does not
  undo work the host already did.
- stdout: one line writer, `JSON.stringify(message) + "\n"`; when `write` returns false, pause stdin and the HTTP
  response streams until `drain`. Nothing else on stdout. stderr: all logs; never the nonce or the token. EPIPE on
  stdout -> stop with exit 0.
- stdin end: stop, abort in-flight requests and recovery, write no synthetic errors, flush queued lines (at most 2 s),
  exit 0.

## 3. Handshake and replay
- Home: `DSH_HOME` (blank = unset; `~` and `~/` expanded; relative resolved) else `<homedir>/.deepwidgets`.
  Port file `<home>/deepwidgets/mcp.json`, read again at each handshake. Valid: integer port 1..65535, non-empty
  string nonce. The nonce stays in memory.
- Challenge `randomBytes(16).toString('base64url')`. POST `/mcp/token` `{ agent: <--app>, challenge }`, `agent: false`,
  5 s limit, body at most 4096 bytes. Valid answer: 200 JSON with a non-empty string `token` without spaces and `proof`
  matching `/^[0-9a-f]{64}$/`. Proof check: `timingSafeEqual` of two equal-length buffers of the lowercase hex proof and
  HMAC-SHA256(key = nonce text, challenge) hex, BEFORE any `/mcp` POST. A missing, malformed, or wrong proof -> -32001,
  except: if the port file changed during that handshake, read it again and try once more within the budget.
- One binding (port, token, generation) shared by all lines; one recovery at a time and every waiter uses its result.
  A failure drops the binding only when its generation is still current.
- Three outcomes for a failed send. Did not run (the socket never emitted `connect`, as `McpPortOwner` tells it; or
  status 503 with `x-deepwidgets-answer: electron-main`): handshake again if needed and resend, until a hard 10 000 ms
  budget per message; wait `Retry-After` delta-seconds capped by the time left (missing/invalid = 0). The token POST
  gets the same rule (503 or refused during a restart). 401 from the bound server: one handshake and one resend; a second
  401 -> -32000. May have run (error after `connect`, 502, cut body): no resend, -32002, drop the binding so the next
  message handshakes. A JSON-RPC error body does not drop the binding.

## 4. Errors and `--app`
- `--app <id>` or `--app=<id>`, required, `/^[\x20-\x7e]{1,64}$/`. Bad or missing: usage on stderr, exit 2, no I/O.
- Error lines (request ids only), each with `error.data.reason` as a stable key
  (`not-running`, `proof-failed`, `outcome-unknown`, `bad-answer`) because the SDK also uses this code range:
  - -32000 `deepWidgets is not running or is still starting. Start deepWidgets, then try again.` (no or bad port file,
    refused or 503 past the budget, a second 401)
  - -32001 `The server on port <port> failed the deepWidgets proof check. No MCP message was sent to it.`
  - -32002 `The connection to deepWidgets dropped after the request was sent. The request may have run.`
  - -32003 `deepWidgets gave no usable answer to this request.` plus a short reason (token step 403/500/bad body, a
    full answer with no reply for the id)

## 5. Fixed path (Electron main)
- New `apps/desktop/src/deepwidgets-mcp-adapter-path.ts`: `mcpAdapterScript(home, execPath, adapterPath)` and
  `writeMcpAdapterScript(...)`. Script, LF, single quotes with `'` -> `'\''`:
  `#!/bin/sh` / `DSH_HOME='<home>' ELECTRON_RUN_AS_NODE=1 exec '<execPath>' '<adapterPath>' "$@"`.
  Write: mkdir `<home>/bin`, exclusive temp file beside the target, chmod 0755, rename over `deepwidgets-mcp`, remove
  the temp on error.
- Adapter path: `createRequire(join(runtimeResources().dsh, 'package.json')).resolve('@deepwidgets/mcp/package.json')`, take `lib/adapter.js`, re-anchor
  `app.asar` -> `app.asar.unpacked` (rule of `physicalPath` in `creation.ts`), and require the file to exist.
- Call it once in primary-instance startup of `apps/desktop/src/main.ts`, with the home the port owner uses
  (`resolveDshHome`), `process.execPath`, after `app` is ready; not per backend start, not in the host. Skip on win32.
  The writer returns an error instead of throwing; `main` logs one line and the app starts anyway.

## 6. Host side
- `deepwidgets/mcp/src/index.ts` `apply`: a `Map<string, number>` of the last request time for each token-row `agent`
  (the --app value, not `agentId`). In `handle`, for a POST on `/mcp` after `agentOf` succeeds, delete then set
  `Date.now()`; cap 256 names (drop the least recent). Token issue, refused requests and GET do not count. In memory
  only: a host restart clears it. The name is the label the caller sent.
- `McpSettingsService.lastRequests(): Record<string, number>` (a copy). The constructor gets the map.

## 7. Checks
- New `tools/connect-adapter.mjs` (plan row): temp home; CLI host `apps/cli/lib/bin.js --profile web --host 127.0.0.1
  --port <free> --no-open` with `--inspect=127.0.0.1:<free>` (pattern of `tools/widgets-mcp.mjs`); adapter
  `node deepwidgets/mcp/lib/adapter.js --app test-app`. Process A: `tools/list` -> one stdout line, id 1, has
  `widget_list`; `mcpSettings.lastRequests()['test-app']` is absent before and a finite time after (inspector); a legacy
  `initialize` + `notifications/initialized` and a modern `server/discover` also answer; kill the host and wait for its
  exit, start a new host on the same home, wait for a port file with a new nonce -> `tools/list` id 2 works on the same
  adapter; close stdin -> exit 0; stdout held only the answer lines. Process B (fresh): fake server with an OS-chosen
  port in a fixture port file, valid-looking token and a wrong proof -> one -32001 line for id 3 and zero `/mcp` POSTs.
  No `--app` -> exit 2. Bounded waits; children and sockets reaped in `finally`. Print `connect-adapter: pass`.
- Mutant (by hand): remove the proof comparison, rebuild -> the check fails; restore.
- `tools/smoke-packaged-app.mjs`: after the packaged boot, `<home>/bin/deepwidgets-mcp` has mode 0755 and answers
  `tools/list` with `widget_list`; again after the relocation boot through the same path (macOS only; needs
  `corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned` first).
- Vitest in `apps/desktop/tests/`: `connect-adapter.spec.ts` (fake server + PassThrough streams: JSON, SSE split, 202,
  wrong proof, 401 replay once, drop after send -> -32002 no second POST, no port file -> -32000, held SSE does not block,
  modern headers, cancellation, stdin end, `--app`), and `deepwidgets-mcp-adapter-path.spec.ts` (script text, quoting
  run through `sh` with stubs, mode 0755, replace, asar re-anchor, write failure does not throw).
- Run also: `corepack pnpm run build:artifacts`, `node tools/widgets-mcp.mjs`, the three replays of
  `connect.plan.brief`, `corepack pnpm exec vitest run apps/desktop/tests`.

## 8. Docs
- `deepwidgets/mcp/README.md`: new section `mcp_readme.adapter` (fixed path, entry shape, `--app`, NDJSON, proof before
  data, replay rule and error codes, stderr logs, `lastRequests`), and in `mcp_readme.limits`: no `Mcp-Param-*` headers.

## Decisions
- No bootstrap initialize; minimal modern headers; no `exports`/`bin`; error codes -32000..-32003; no pid probe;
  `lastRequests()` gives all names; every authenticated `/mcp` POST counts (a chat app opens with `initialize`).
- Accepted as is: the proof checks the server only at the handshake (`mcp_readme.limits`). The adapter proves one
  connection and sends later POSTs on new connections, so a listener that takes the port after the host stops can get
  requests until the first error. Pinning a socket would not cover the hop from Electron main to the host and conflicts
  with parallel POSTs; no later unit should build it without a new decision.
