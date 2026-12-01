# connect.adapter: merged implementation plan (r1)

Sources: independent plans from OpenAI Codex gpt-6.2-sol (`plan-codex.md`), Moonshot Kimi K3 via mr (`plan-kimi.md`),
xAI Grok 4.7 xhigh via mr (`plan-grok.md`, folded in when it lands). Anthropic Opus critiques this merge (round 2).
Base: origin/main 0204a4a2. Branch: rohan/connect-adapter. Scope: spec `connect.adapter`, `connect.path`, `connect.host`
only (plan unit `connect.adapter`). Out of scope: writers, wizard, spikes, consent, Windows, more apps.

## Facts verified on this box (CLI host, built main)
- A bare `tools/list` POST with a valid token and no `initialize` and no `MCP-Protocol-Version` gets 200 `text/event-stream`
  with the result (stateless legacy handler). A notification gets 202. So NO bootstrap initialize is needed.
- The SDK (server 2.2.0) routes a message whose `params._meta["io.modelcontextprotocol/protocolVersion"]` names a modern
  revision (2026-07-28) to the modern path, which REQUIRES `MCP-Protocol-Version`, `Mcp-Method`, and `Mcp-Name` (for
  tools/call, prompts/get: name; resources/read: uri; tasks/get|update|cancel: taskId) headers derived from the body, with
  the `=?base64?…?=` encoding rule of the SDK client (`encodeMcpParamValue`/`needsBase64`). Batches may not contain modern
  elements (server refuses; the adapter just forwards and relays the error).
- In the desktop app Electron main owns the port: while no host is ready it answers 503 + `x-deepwidgets-answer:
  electron-main` + `Retry-After: 1` (request did not run). A POST whose host connection fails after connect gets 502 (may
  have run). A CLI host owns its port directly (connection refused when down).

## 1. Adapter module
- New `deepwidgets/mcp/src/adapter.ts`, Node built-ins only (no import of index.ts, creation.ts, dsh-home-paths).
  Exports pure helpers (`parseAdapterArgs`, `resolveAdapterHome`, `proofMatches`, `bodyHeaders`, `SseParser`) and
  `runAdapter({ argv, env, stdin, stdout, stderr }): Promise<number>`. A main guard runs it only when the file is the
  process entry (`import.meta.url === pathToFileURL(realpath(process.argv[1])).href`), exit code = result.
- Build: tsdown entry `lib/types/adapter.js` (like the existing entries) -> `lib/adapter.js`; add `src/adapter.ts` to
  `tsconfig.host.json` files if that list is explicit. `package.json`: `files` += `lib/adapter.js`; `exports` += `./adapter`.
  No `bin` (decision: the fixed path is the only entry; a bin implies an npm install that does not exist).

## 2. Protocol behaviour
- stdin: `readline` lines, skip blank. Unparseable JSON -> stdout `{"jsonrpc":"2.0","id":null,"error":{"code":-32700,...}}`
  (JSON-RPC requires a reply) + stderr line. Otherwise forward as-is (object or array), one POST per line, no queue.
- Headers: `content-type: application/json`, `accept: application/json, text/event-stream`, `authorization: Bearer`,
  `mcp-protocol-version`: body-derived for a modern envelope (+ `mcp-method`, `mcp-name`); else the version from the last
  `initialize` result relayed (if any); else none. `mcp-session-id` echoed if the server ever sends one (cleared on
  re-handshake). `node:http` request to 127.0.0.1:<port>, `agent: false`.
- Answers: 200 JSON -> each message (array flattened) one compact line. 200 SSE -> incremental parser (LF/CRLF/CR, multi
  `data:` joined by `\n`, ignore comments/id/event/retry, empty data ignored), each event one line, written as it arrives.
  202 -> nothing. Other status with a JSON-RPC error body that has an id -> relay it. Otherwise local error for each
  request id of that POST that got no answer.
- Concurrency: each line starts its own POST at once; one shared in-flight handshake promise.
- stdout: only `JSON.stringify(msg)+"\n"` writes, whole lines. Logs: stderr only, never the nonce or token.
- stdin end: stop reading, abort in-flight requests, let stdout drain, exit 0.

## 3. Handshake and retry
- Home: `DSH_HOME` (trimmed non-empty; `~`, `~/` expanded) else `~/.deepwidgets`. Port file
  `<home>/deepwidgets/mcp.json`, re-read at each handshake; nonce kept in memory only.
- Challenge `randomBytes(16).toString('base64url')`; POST `/mcp/token` `{agent: <--app>, challenge}`; 5 s timeout.
  Proof check: `timingSafeEqual` of HMAC-SHA256(nonce, challenge) hex vs `proof` (length checked first). BEFORE any `/mcp`
  POST. Wrong proof -> binding refused, NO data to that port, request gets the proof error. (Mutant target.)
- Re-handshake after a connection error or a 401 (new file read, new challenge). Retry the failed message ONCE, and only
  when it provably did not run: (a) connect failed before the request was written (ECONNREFUSED / connect error / timeout
  before `connect`), (b) HTTP 401 (host refused before dispatch), (c) 503 with `x-deepwidgets-answer` (Electron main, no
  host; wait Retry-After, bounded ~10 s total). A drop after the body was sent, or a 502, is never retried -> outcome-unknown
  error.

## 4. Errors and --app
- `--app <id>` or `--app=<id>`, required, must match `/^[\x20-\x7e]{1,64}$/` (server AGENT_NAME). Bad/missing -> usage on
  stderr, exit 2, no network.
- Error replies (request ids only; notifications/responses get stderr only), JSON-RPC server-error range:
  - -32000 `deepWidgets is not running. Start deepWidgets, then try again.` (no/invalid port file, refused, 503 past budget)
  - -32001 proof failure: `the server on port N failed the deepWidgets proof check; no data was sent to it`
  - -32002 outcome unknown: `the connection to deepWidgets dropped after the request was sent; it may have run`
  - -32003 other upstream failure (bad status, malformed answer, request ended with no answer)

## 5. Fixed path (Electron main)
- New `apps/desktop/src/deepwidgets-mcp-adapter-path.ts`: `adapterScript(home, execPath, adapterPath)` (pure) and
  `writeAdapterScript({ home, execPath, adapterPath })`. Script:
  `#!/bin/sh\nDSH_HOME='<home>' ELECTRON_RUN_AS_NODE=1 exec '<execPath>' '<adapterPath>' "$@"\n`, single-quote escaping
  `'` -> `'\''`. Write temp in `<home>/bin/`, chmod 0755 before rename, rename over `deepwidgets-mcp`; remove temp on error.
- Adapter path: resolve `@deepwidgets/mcp/package.json` from the runtime resources root, `lib/adapter.js`, re-anchor
  `app.asar` -> `app.asar.unpacked` (rule of creation.ts `physicalPath`).
- Call once per app start in `apps/desktop/src/main.ts` near the MCP port owner start (same home); skip on win32; a failure
  logs one line and the app starts anyway. Not in the host, not on host restart.

## 6. Host side
- `index.ts` `apply`: `lastRequests = new Map<string, number>()` keyed by the token row `agent` (the --app name); set
  `Date.now()` in `handle` after a successful `agentOf` on `/mcp`, before `mcpNode`. Token issue does not count.
  Cap 256 names (drop oldest). In memory only (decision: spec does not ask to persist; tokens die with the host anyway).
- `McpSettingsService.lastRequests(): Record<string, number>` (copy). Constructor gets the map.

## 7. Checks
- `tools/connect-adapter.mjs` (plan row): temp home; CLI host (`apps/cli/lib/bin.js --profile web --port 0`, with
  `--inspect` like tools/widgets-mcp.mjs); adapter `node deepwidgets/mcp/lib/adapter.js --app test-app`; tools/list ->
  exactly one stdout line with id 1 and `widget_list`; restart host (same home) -> next request works; kill host, fake
  server on a port with a fixture port file and wrong proof -> zero `/mcp` POSTs and a -32001 error; `mcpSettings.lastRequests()`
  has a finite time for `test-app` (inspector eval); stdout has no other bytes; stdin close -> exit 0; bad --app -> exit 2.
  Prints `connect-adapter: pass`.
- Mutant: remove the proof check -> the fake gets `/mcp` -> check fails. Run by hand, then restore.
- `tools/smoke-packaged-app.mjs`: after packaged boot, `<home>/bin/deepwidgets-mcp` exists, mode 0755, answers tools/list
  (and after relocation). Cannot run on Linux; marked for the operator's Mac.
- Also run: `node tools/widgets-mcp.mjs`, the three replays, `corepack pnpm exec vitest run apps/desktop/tests`.

## 8. Unit tests (vitest, apps/desktop/tests)
- `connect-adapter.mr.spec.ts`: fake http server + PassThrough streams: JSON, SSE (split chunks, CRLF), 202, wrong proof
  (no /mcp), 401 -> re-handshake + one retry, drop after send -> -32002 and no second POST, no port file -> -32000,
  concurrency (held SSE does not block a later answer), modern envelope headers, stdin end -> resolves 0, --app parsing.
- `deepwidgets-mcp-adapter-path.mr.spec.ts`: script text, quoting with spaces/quotes (runs with `sh` against stub node
  script), mode 0755, atomic replace, asar re-anchor, write failure does not throw.
- (Rename to `*.spec.ts` before the PR to match repo naming; mr needs `.mr.spec.ts` while it runs.)

## 9. Docs
- `deepwidgets/mcp/README.md`: new section `mcp_readme.adapter`; one limits line. CLAUDE.md not edited (no task file);
  proposed changes go under PR Findings (status row, checks list, commands, map row for connect.md).

## 10. Decisions on disagreements
- Bootstrap initialize (Kimi: yes) vs none (Codex): NONE, verified bare tools/list works.
- Modern header derivation (Codex: yes; Kimi: no): YES, minimal (version/method/name only), else modern chat apps break.
- bin entry (Codex: yes; Kimi: no): NO.
- Error codes: Codex -32070.., Kimi -32000 only: -32000..-32003 (distinct, in the JSON-RPC server range).
- pid liveness probe (Codex: yes; Kimi: no): NO, the proof is the identity check; refused/503 covers liveness.
- Service API: `lastRequests()` map copy (Kimi) over `lastRequestAt(agent)` (Codex): the wizard needs all rows.
- Parse error on stdin: reply -32700 id null (Codex) over drop (Kimi): JSON-RPC requires a reply.

## r2 changes (after round-1 critique: Codex gpt-6.2-sol + Kimi K3 via mr)
Accepted:
- C2/K3 Handshake validation and mapping: port integer 1..65535, nonce non-empty string; token answer must be 200 JSON
  with string `token` and `proof` matching /^[0-9a-f]{64}$/, compared with timingSafeEqual on bytes. No answer / non-200
  / bad body -> -32000 ("not running or still starting"); 200 with wrong proof -> -32001 "no MCP message was sent".
- C3 One replay budget per message: replay at most once, only for (a) connect error before the request was written,
  (b) 401 from the verified binding, (c) 503 AND `x-deepwidgets-answer` (never the header alone, K8). Recovery window
  ~10 s for handshake + Retry-After waits. 502, reset after connect, truncated answer -> -32002, no replay.
- C4 Binding generation: each POST records the binding generation it used; a 401/conn error invalidates only if that
  generation is still current; recovery coalesced in one promise; cancelled on stdin EOF.
- C5/K2 Reply correlation: track request ids per POST; settle each id once; after every response ends (JSON, SSE end,
  202, error status) emit -32003 for each id with no reply. An error answer with id null on a POST with request ids ->
  that error copied to each pending id. Messages for other ids / notifications in the stream are forwarded as-is.
- C6/K1/K10 Headers: body-derived (version, method, name with SDK encoding) only for a single request with a string
  envelope claim; legacy version relayed from the client's `initialize` result ONLY when it is a legacy revision
  (< "2026-07-28"); batches get no method/name. No session-id handling (K6/C13).
- C7 Adapter path from `runtimeResources().dsh` (app.asar/dsh packaged; dev project), re-anchored to app.asar.unpacked;
  check the file exists before writing the script. Add `src/adapter.ts` to the host tsconfig `files`; package `files`
  += `lib/adapter.js`; NO `exports` entry (tests import the source by relative path) (C13/K7).
- C8 Script written once in primary-instance `main()` startup (not per backend start), with the same resolved home as
  the port owner (`resolveDshHome`), exclusive temp + chmod 0755 + rename, failure logged and swallowed; host restart
  does not rewrite it. Also `unset NODE_OPTIONS` is NOT added (keep the script to the spec's shape; decision: an
  inherited NODE_OPTIONS preload is the operator's own config) - documented.
- C9/K13 One stdout line writer honoring backpressure (await 'drain'); EPIPE on stdout -> exit; SSE: split UTF-8 via
  TextDecoder stream, only default or `message` events.
- C10 Cancellation: a `notifications/cancelled` whose `params.requestId` matches an in-flight POST aborts that HTTP
  request (no synthetic error for it) and is also forwarded.
- C11/K9 lastRequests: keyed by token-row `agent`, delete-then-set (LRU), cap 256, records each authenticated POST to
  /mcp (decision: notification-only POSTs also count; simpler than peeking the body; the first message of a chat app is
  `initialize`, a request, so the wizard semantics hold). Token issue does not count.
- K4 No overall timeout on /mcp POSTs (long `subscriptions/listen`). K11 non-object/array JSON line -> -32600 id null.
- C12 check: isolated home, `--port 0` hosts, inspector port 0, wait for a fresh port file (new nonce) after restart,
  fake server answers a valid-looking token + wrong proof so only the proof comparison stops it.
Rejected / deferred (with reason):
- C1 "bind the proof to the TCP connection (keep-alive verified sockets)": REJECTED for this unit. The README
  (`mcp_readme.limits`) explicitly accepts that the proof checks the server only at the handshake and limits exposure to
  the requests before the first error; the spec says "before it uses the token, it checks the proof". Socket binding
  adds a connection pool and changes the token count per host (64 cap). Recorded as an open point for Rohan / consent.
- Codex pid-liveness probe: rejected (proof is the identity check).
- Kimi "cut ~ expansion" vs Codex "match the resolver": adapter mirrors the app resolver (blank -> default, `~`, `~/`),
  3 lines, so manual runs and the app agree.
