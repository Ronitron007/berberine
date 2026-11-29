# Task `connect.adapter`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `connect.adapter.goal`

Implement the unit `connect.adapter` of `docs/plans/connect.md`. Cover the spec sections `connect.adapter`, `connect.path`, and `connect.host` of `docs/specs/connect.md`.

## Setup `connect.adapter.setup`

| Item | Value |
|---|---|
| Base | `origin/main` at `0204a4a2` |
| Branch | `rohan/connect-adapter` |
| Worktree | `.worktrees/rohan-connect-adapter` |
| Temporary files | `$TMPDIR/deepwidgets-connect-adapter/` |

Read `CLAUDE.md`, `docs/specs/connect.md`, `docs/plans/connect.md`, and `deepwidgets/mcp/README.md` before you edit code.

## Scope `connect.adapter.scope`

- Out of scope: the writers, the wizard tab and its actions, the spikes, the consent, Windows, and more chat apps.
- Do not edit `CLAUDE.md`. Write proposed changes under `Findings` in the PR body.
- Do not add a package that is not already in the repository.

## Facts `connect.adapter.facts`

Checked on 2026-11-29 against the CLI host and MCP SDK 2.2.0.

- A `tools/list` POST with a valid token, with no `initialize` and no `MCP-Protocol-Version`, gets 200 `text/event-stream` with the result.
- A notification gets 202.
- The adapter sends no `initialize` of its own.
- A single request whose `params._meta["io.modelcontextprotocol/protocolVersion"]` is a string is routed by its body.
- For a modern revision (`>= "2026-07-28"`) the server requires `MCP-Protocol-Version` (that value) and `Mcp-Method` (the method).
- It also requires `Mcp-Name` for `tools/call` and `prompts/get` (`params.name`), `resources/read` (`params.uri`), and `tasks/get`, `tasks/update`, and `tasks/cancel` (`params.taskId`).
- The SDK client encodes that name with `encodeMcpParamValue`: `=?base64?<b64 utf8>?=` when the value is empty, sentinel-shaped, has edge whitespace, or has a char outside tab and `0x20-0x7e`.
- A request with no claim but a modern `MCP-Protocol-Version` header gets 400.
- Batches may not hold modern elements.
- In the desktop app, Electron main owns the port. With no host ready it answers 503 with `x-deepwidgets-answer` and `Retry-After: 1`. That request did not run.
- A POST whose host connection fails after connect gets 502. It may have run.
- The header `x-deepwidgets-answer` is also on Electron main's 403 and 400.
- A CLI host owns its port.

## Adapter module `connect.adapter.module`

- Add `deepwidgets/mcp/src/adapter.ts`.
- The adapter may import `@modelcontextprotocol/client` 2.2.0. That package is already a dev dependency of `@deepwidgets/mcp`.
- Use its Streamable HTTP transport (`StreamableHTTPClientTransport`) for each `/mcp` POST. The transport sets the protocol headers and parses a JSON or SSE answer.
- Do not write an SSE parser.
- Do not write the MCP header rules or `encodeMcpParamValue` by hand.
- The handshake at `/mcp/token` is not part of that transport. Write it with Node APIs.
- Stdin is newline-delimited JSON-RPC. Do not use the SDK stdio client for this process.
- Parallel POSTs must still work. A long `subscriptions/listen` must not block other requests. If one shared transport cannot do that, use one send per POST.
- Do not enable session-id handling. The MCP handler is stateless.
- If the adapter imports the client at runtime, promote that existing dev dependency to a dependency, or bundle it into `lib/adapter.js` with tsdown.
- Export `runAdapter({ argv, env, stdin, stdout, stderr }): Promise<number>` (exit code) and the small pure helpers that tests need.
- A main guard runs `runAdapter` with the process streams only when the file is the process entry.
- Add `src/adapter.ts` to the explicit `files` of `deepwidgets/mcp/tsconfig.host.json`.
- Add an entry for `lib/types/adapter.js` in `deepwidgets/mcp/tsdown.config.ts`. The output is `lib/adapter.js`, self-contained.
- Add `lib/adapter.js` to `files` of `deepwidgets/mcp/package.json`.
- Add no `exports` entry and no `bin`.

## Stdin `connect.adapter.stdin`

- Read lines with `readline`. Accept LF or CRLF.
- Skip blank lines.
- Treat a line over 16 MiB like bad JSON.
- A line that is not JSON writes one stdout error: `{"jsonrpc":"2.0","id":null,"error":{"code":-32700,...}}`.
- `null`, a non-object, or `[]` gets `-32600` with id `null`. Do not POST it.
- Otherwise forward the line's JSON unchanged. Start one POST per line at once. Do not queue.

## POST to `/mcp` `connect.adapter.post`

- POST `http://127.0.0.1:<port>/mcp` with `agent: false`.
- Send `content-type: application/json`, `accept: application/json, text/event-stream`, and `authorization: Bearer <token>`.
- Let the SDK transport add the version headers. The required behavior is:
  - For one request (it has `method` and `id`) whose `params._meta["io.modelcontextprotocol/protocolVersion"]` is a string: `MCP-Protocol-Version` is that string, `Mcp-Method` is the method, and `Mcp-Name` is present only when the source field is a string, encoded by the SDK.
  - Otherwise `MCP-Protocol-Version` is the last relayed `initialize` result's `result.protocolVersion`, and only when that value is `< "2026-07-28"`. Else send no version header.
  - Notifications, client responses, and batches get no `Mcp-Method` or `Mcp-Name`.
  - Send no `Mcp-Param-*` headers.
  - A header value that Node refuses fails only that message.
- Do not set an overall timeout on `/mcp`. A long `subscriptions/listen` must be able to stay open.

## Answers `connect.adapter.answers`

- The transport delivers each JSON-RPC message as it arrives. Classify the body by media type without parameters.
- 200 `application/json`: write each message as one line. Flatten one level of arrays.
- 200 `text/event-stream`: write each message as it arrives.
- 202: write nothing.
- Any other status: relay the JSON-RPC messages in the full body. If that body is an error with id `null` and the POST carried request ids, copy the error to each pending id.
- Track the request ids of each POST. Keep string and number ids as they are. A reply for a pending id settles it once.
- Relay other messages (server requests, notifications, unrelated ids) as they arrive.
- When a full body of any status ends with ids still pending, write `-32003` for each.
- A socket error after `connect`, a 502, or a cut body writes `-32002` for each pending id. Do not resend.
- A cancelled id gets no line.

## Cancellation `connect.adapter.cancel`

- A `notifications/cancelled` whose `params.requestId` is pending settles that id with no line, and is forwarded.
- If no other id of that POST is still pending, abort the HTTP request too.
- Closing the exchange does not undo work the host already did.

## Stdout and stderr `connect.adapter.stdio`

- Write stdout with one line writer: `JSON.stringify(message) + "\n"`.
- When `write` returns false, pause stdin and the HTTP response streams until `drain`.
- Write nothing else to stdout.
- Write all logs to stderr. Never log the nonce or the token.
- EPIPE on stdout stops the adapter with exit 0.
- When stdin ends: stop, abort in-flight requests and recovery, write no synthetic errors, flush queued lines for at most 2 s, then exit 0.

## Handshake `connect.adapter.handshake`

- Home is `DSH_HOME` when it is set and not blank. Expand `~` and `~/`. Resolve a relative path. Otherwise use `<homedir>/.deepwidgets`.
- The port file is `<home>/deepwidgets/mcp.json`. Read it again at each handshake.
- A valid file has an integer port `1..65535` and a non-empty string nonce. Keep the nonce in memory.
- The challenge is `randomBytes(16).toString("base64url")`.
- POST `/mcp/token` with `{ agent: <--app>, challenge }`, `agent: false`, a 5 s limit, and a body of at most 4096 bytes.
- A valid answer is 200 JSON with a non-empty string `token` that has no spaces, and a `proof` that matches `/^[0-9a-f]{64}$/`.
- Before any `/mcp` POST, check the proof with `timingSafeEqual` of two equal-length buffers: the lowercase hex proof, and the hex of HMAC-SHA256(key = nonce text, challenge).
- A missing, malformed, or wrong proof yields `-32001`, except: if the port file changed during that handshake, read it again and try once more within the budget.
- One binding `(port, token, generation)` is shared by all lines. Run one recovery at a time. Every waiter uses its result.
- A failure drops the binding only when its generation is still current.

## Replay `connect.adapter.replay`

There are three outcomes for a failed send.

- Did not run: the socket never emitted `connect`, as `McpPortOwner` tells it, or the status is 503 with `x-deepwidgets-answer: electron-main`. Handshake again if needed and resend, until a hard 10 000 ms budget per message. Wait `Retry-After` delta-seconds, capped by the time left. A missing or invalid value means 0. The token POST gets the same rule for 503 or a refuse during a restart.
- 401 from the bound server: one handshake and one resend. A second 401 yields `-32000`.
- May have run: an error after `connect`, a 502, or a cut body. Do not resend. Write `-32002` and drop the binding so the next message handshakes.
- A JSON-RPC error body does not drop the binding.

## Errors and `--app` `connect.adapter.errors`

- `--app <id>` or `--app=<id>` is required. It must match `/^[\x20-\x7e]{1,64}$/`.
- A bad or missing value prints usage on stderr, exits 2, and does no I/O.
- Error lines are for request ids only. Each has `error.data.reason` as a stable key (`not-running`, `proof-failed`, `outcome-unknown`, `bad-answer`), because the SDK also uses this code range.

| Code | Message | When |
|---|---|---|
| `-32000` | `deepWidgets is not running or is still starting. Start deepWidgets, then try again.` | No or bad port file, refused or 503 past the budget, or a second 401 |
| `-32001` | `The server on port <port> failed the deepWidgets proof check. No MCP message was sent to it.` | Proof failed |
| `-32002` | `The connection to deepWidgets dropped after the request was sent. The request may have run.` | Error after send, 502, or a cut body |
| `-32003` | `deepWidgets gave no usable answer to this request.` plus a short reason | Token step 403, 500, or a bad body, or a full answer with no reply for the id |

## Fixed path `connect.adapter.path`

- Add `apps/desktop/src/deepwidgets-mcp-adapter-path.ts` with `mcpAdapterScript(home, execPath, adapterPath)` and `writeMcpAdapterScript(...)`.
- The script uses LF. Quote with single quotes, and encode `'` as `'\''`.
- Script text: `#!/bin/sh` then `DSH_HOME='<home>' ELECTRON_RUN_AS_NODE=1 exec '<execPath>' '<adapterPath>' "$@"`.
- Write: mkdir `<home>/bin`, create an exclusive temp file beside the target, `chmod 0755`, rename over `deepwidgets-mcp`, and remove the temp on error.
- Resolve the adapter path with `createRequire(join(runtimeResources().dsh, "package.json")).resolve("@deepwidgets/mcp/package.json")`, then take `lib/adapter.js`.
- Re-anchor `app.asar` to `app.asar.unpacked`, using the rule of `physicalPath` in `creation.ts`. The file must exist.
- Call the writer once in primary-instance startup of `apps/desktop/src/main.ts`, after `app` is ready, with the home the port owner uses (`resolveDshHome`) and `process.execPath`.
- Do not call it per backend start, and do not call it in the host.
- Skip on win32.
- The writer returns an error instead of throwing. `main` logs one line and the app starts anyway.

## Host side `connect.adapter.host`

- In `deepwidgets/mcp/src/index.ts` `apply`, keep a `Map<string, number>` of the last request time for each token-row `agent`. That value is the `--app` value, not `agentId`.
- In `handle`, for a POST on `/mcp` after `agentOf` succeeds, delete then set `Date.now()`.
- Cap the map at 256 names. Drop the least recent.
- Token issue, refused requests, and GET do not count.
- The map is in memory only. A host restart clears it. The name is the label the caller sent.
- `McpSettingsService.lastRequests(): Record<string, number>` returns a copy. The constructor gets the map.

## Checks `connect.adapter.checks`

- Add `tools/connect-adapter.mjs`, the check in the plan row.
- Use a temp home. Start a CLI host: `apps/cli/lib/bin.js --profile web --host 127.0.0.1 --port <free> --no-open` with `--inspect=127.0.0.1:<free>`, in the pattern of `tools/widgets-mcp.mjs`.
- Start the adapter with `node deepwidgets/mcp/lib/adapter.js --app test-app`.
- Process A:
  - `tools/list` yields one stdout line, id 1, with `widget_list`.
  - `mcpSettings.lastRequests()["test-app"]` is absent before that call and a finite time after, read through the inspector.
  - A legacy `initialize` plus `notifications/initialized`, and a modern `server/discover`, also answer.
  - Kill the host and wait for its exit. Start a new host on the same home. Wait for a port file with a new nonce. Then `tools/list` id 2 works on the same adapter.
  - Close stdin. The adapter exits 0. Stdout held only the answer lines.
- Process B, on a fresh adapter:
  - Serve a fake server on an OS-chosen port from a fixture port file.
  - Give a valid-looking token and a wrong proof.
  - The adapter writes one `-32001` line for id 3 and makes zero `/mcp` POSTs.
- No `--app` exits 2.
- Use bounded waits. Reap children and sockets in `finally`. Print `connect-adapter: pass`.
- Mutant, by hand: remove the proof comparison, rebuild, confirm the check fails, then restore.
- In `tools/smoke-packaged-app.mjs`, after the packaged boot, `<home>/bin/deepwidgets-mcp` has mode 0755 and answers `tools/list` with `widget_list`. Check again after the relocation boot through the same path. macOS only. This needs `corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned` first.
- Add vitest specs in `apps/desktop/tests/`:
  - `connect-adapter.spec.ts` drives a fake server and `PassThrough` streams. Cover JSON, SSE arriving in split chunks, 202, a wrong proof, 401 replayed once, a drop after send (`-32002` and no second POST), no port file (`-32000`), a held SSE that does not block, modern headers, cancellation, stdin end, and `--app`. Do not reimplement the SDK parser in the test.
  - `deepwidgets-mcp-adapter-path.spec.ts` covers script text, quoting run through `sh` with stubs, mode 0755, replace, asar re-anchor, and a write failure that does not throw.
- Also run `corepack pnpm run build:artifacts`, `node tools/widgets-mcp.mjs`, the three replays of `connect.plan.brief`, and `corepack pnpm exec vitest run apps/desktop/tests`.

## Docs `connect.adapter.docs`

- Add section `mcp_readme.adapter` to `deepwidgets/mcp/README.md`. Cover the fixed path, the entry shape, `--app`, NDJSON, proof before data, the replay rule and error codes, stderr logs, and `lastRequests`.
- In `mcp_readme.limits`, record that the adapter sends no `Mcp-Param-*` headers.

## Decisions `connect.adapter.decisions`

- No bootstrap `initialize`.
- Minimal modern headers, produced by the SDK transport.
- No `exports` or `bin`.
- Error codes `-32000` through `-32003`.
- No pid probe.
- `lastRequests()` gives all names.
- Every authenticated `/mcp` POST counts, because a chat app opens with `initialize`.
- The proof checks the server only at the handshake (`mcp_readme.limits`). The adapter proves one connection and sends later POSTs on new connections, so a listener that takes the port after the host stops can get requests until the first error. Pinning a socket would not cover the hop from Electron main to the host, and it conflicts with parallel POSTs. No later unit should build that without a new decision.

## Files you may change `connect.adapter.files`

- `deepwidgets/mcp/src/adapter.ts` (new)
- `deepwidgets/mcp/src/index.ts`
- `deepwidgets/mcp/tsconfig.host.json`
- `deepwidgets/mcp/tsdown.config.ts`
- `deepwidgets/mcp/package.json`
- `deepwidgets/mcp/README.md`
- `apps/desktop/src/deepwidgets-mcp-adapter-path.ts` (new)
- `apps/desktop/src/main.ts`
- `apps/desktop/tests/connect-adapter.spec.ts` (new)
- `apps/desktop/tests/deepwidgets-mcp-adapter-path.spec.ts` (new)
- `tools/connect-adapter.mjs` (new)
- `tools/smoke-packaged-app.mjs`

## Done when `connect.adapter.done`

- Every check in `connect.adapter.checks` has its expected result.
- The PR is open against `main`.
