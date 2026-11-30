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
- stdin: lines (`readline`, any of LF/CRLF), skip blank lines. Not JSON -> stdout
  `{"jsonrpc":"2.0","id":null,"error":{"code":-32700,...}}`. JSON that is not an object or a non-empty array ->
  -32600 with id null. Else forward the line's JSON unchanged: one POST per line, started at once, no queue.
- POST `http://127.0.0.1:<port>/mcp`, `agent: false`, headers `content-type: application/json`,
  `accept: application/json, text/event-stream`, `authorization: Bearer <token>`, and the version headers: body-derived
  for a single request with a claim (above); else the `protocolVersion` of the last `initialize` result relayed to
  stdout if it is a legacy revision (< "2026-07-28"); else none. Batches get no `Mcp-Method`/`Mcp-Name`.
  No session-id handling (the handler is stateless). No overall timeout on `/mcp` (long `subscriptions/listen`).
- Answers: 200 JSON: each message (arrays flattened) as one line. 200 SSE: incremental parser (UTF-8 split safe,
  LF/CRLF/CR, `data:` lines joined by `\n`, comments and `id:`/`retry:` ignored, only default or `message` events, empty
  data ignored), each message written as it arrives. 202: nothing. Other status: relay JSON-RPC messages in the body;
  an error with id null on a POST that carried request ids is copied to each pending id.
- Correlation: track the request ids of each POST; settle each id once; when the response ends (any kind) give -32003 to
  each id that got no reply. Notifications and client responses never get a stdout line.
- Cancellation: a `notifications/cancelled` whose `params.requestId` matches an in-flight POST aborts that HTTP request
  (no error line for that id) and is also forwarded.
- stdout: one line writer, `JSON.stringify(message) + "\n"`, honors backpressure (`drain`); nothing else on stdout.
  stderr: all logs; never the nonce or the token. EPIPE on stdout -> stop.
- stdin end: stop, abort in-flight requests and recovery, flush queued lines, exit 0.

## 3. Handshake and replay
- Home: `DSH_HOME` (blank = unset; `~` and `~/` expanded; relative resolved) else `<homedir>/.deepwidgets`.
  Port file `<home>/deepwidgets/mcp.json`, read again at each handshake. Valid: integer port 1..65535, non-empty
  string nonce. The nonce stays in memory.
- Challenge `randomBytes(16).toString('base64url')`. POST `/mcp/token` `{ agent: <--app>, challenge }`, 5 s limit,
  bounded body. Valid answer: 200 JSON with string `token` and `proof` matching `/^[0-9a-f]{64}$/`. Proof check:
  `timingSafeEqual` of the proof bytes and HMAC-SHA256(key = nonce text, challenge) BEFORE any `/mcp` POST.
- One binding (port, token, generation) shared by all lines; one recovery promise at a time. A failure invalidates
  the binding only when its generation is still current.
- Replay each message at most once, only when it provably did not run: (a) connection failed before the request was
  written, (b) 401 from the bound server, (c) status 503 AND header `x-deepwidgets-answer` (wait `Retry-After`).
  Recovery (handshake plus waits) is bounded to about 10 s per message. A 502, a reset after connect, or a cut answer
  is never replayed.

## 4. Errors and `--app`
- `--app <id>` or `--app=<id>`, required, `/^[\x20-\x7e]{1,64}$/`. Bad or missing: usage on stderr, exit 2, no I/O.
- Error lines (request ids only):
  - -32000 `deepWidgets is not running or is still starting. Start deepWidgets, then try again.` (no or bad port file,
    refused, token step failed with no answer, a non-200, or a bad body, 503 past the budget)
  - -32001 `The server on port <port> failed the deepWidgets proof check. No MCP message was sent to it.`
  - -32002 `The connection to deepWidgets dropped after the request was sent. The request may have run.`
  - -32003 `deepWidgets gave no usable answer to this request.` (with a short reason)

## 5. Fixed path (Electron main)
- New `apps/desktop/src/deepwidgets-mcp-adapter-path.ts`: `mcpAdapterScript(home, execPath, adapterPath)` and
  `writeMcpAdapterScript(...)`. Script, LF, single quotes with `'` -> `'\''`:
  `#!/bin/sh` / `DSH_HOME='<home>' ELECTRON_RUN_AS_NODE=1 exec '<execPath>' '<adapterPath>' "$@"`.
  Write: mkdir `<home>/bin`, exclusive temp file beside the target, chmod 0755, rename over `deepwidgets-mcp`, remove
  the temp on error.
- Adapter path: resolve `@deepwidgets/mcp/package.json` from `runtimeResources().dsh`, take `lib/adapter.js`, re-anchor
  `app.asar` -> `app.asar.unpacked` (rule of `physicalPath` in `creation.ts`), and require the file to exist.
- Call it once in primary-instance startup of `apps/desktop/src/main.ts`, with the home the port owner uses
  (`resolveDshHome`), `process.execPath`; not per backend start, not in the host. Skip on win32. A failure logs one line
  and the app starts anyway.

## 6. Host side
- `deepwidgets/mcp/src/index.ts` `apply`: a `Map<string, number>` of the last request time for each token-row `agent`
  (the --app value, not `agentId`). In `handle`, after `agentOf` succeeds on `/mcp`, delete then set `Date.now()`;
  cap 256 names (drop the least recent). Token issue does not count. In memory only.
- `McpSettingsService.lastRequests(): Record<string, number>` (a copy). The constructor gets the map.

## 7. Checks
- New `tools/connect-adapter.mjs` (plan row): temp home; CLI host `apps/cli/lib/bin.js --profile web --host 127.0.0.1
  --port <free> --no-open` with `--inspect=127.0.0.1:<free>` (pattern of `tools/widgets-mcp.mjs`); adapter
  `node deepwidgets/mcp/lib/adapter.js --app test-app`. Steps: `tools/list` -> one stdout line, id 1, has `widget_list`;
  `mcpSettings.lastRequests()['test-app']` is a finite time (inspector); kill the host, start a new host on the same
  home, wait for a new nonce -> `tools/list` id 2 works on the same adapter; kill it, fake server on the port of a
  fixture port file, valid-looking token and a wrong proof -> -32001 for id 3 and zero `/mcp` POSTs; stdout holds exactly
  three lines and no other bytes; stdin close -> exit 0; no `--app` -> exit 2. Print `connect-adapter: pass`.
- Mutant (by hand): remove the proof comparison, rebuild -> the check fails; restore.
- `tools/smoke-packaged-app.mjs`: after the packaged boot, `<home>/bin/deepwidgets-mcp` has mode 0755 and answers
  `tools/list` with one line (macOS only).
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
- Not done in this unit: binding the proof to the TCP connection (the README accepts the handshake-only proof; open
  point for the consent).
