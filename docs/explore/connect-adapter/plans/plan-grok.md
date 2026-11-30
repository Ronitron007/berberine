# `connect.adapter` implementation plan

> Later code task. This file is the only output of the docs task. Do not implement it here.

**Goal:** A Node-builtins stdio adapter in `@deepwidgets/mcp` that speaks the existing MCP route, plus the Electron-main launcher `$DSH_HOME/bin/deepwidgets-mcp` and an in-memory last-request time on `mcpSettings`.

**Architecture:** Chat apps spawn the shell script. The script runs `lib/adapter.js` on the app binary with `ELECTRON_RUN_AS_NODE=1`. The adapter reads newline-delimited JSON-RPC on stdin and POSTs each line to `http://127.0.0.1:<port>/mcp` after the `mcp.json` proof check. The host records `row.agent` when that POST is accepted. No new dependencies.

**Tech:** Node built-ins, existing `@modelcontextprotocol/server` 2.2.0 (`legacy: 'stateless'`), POSIX `sh`. Windows, writers, the wizard, spikes, and consent stay out.

## 1. Adapter module

New source `deepwidgets/mcp/src/adapter.ts`. Imports only `node:` modules (`http`, `crypto`, `fs`, `os`, `path`, `readline`, `stream`, `child_process` for the `ps` owner check). It must not import `./index.ts`, `@deepseek-ai/dsh-home-paths`, or any npm package. `dshHomePath` (`packages/util/home-paths/src/index.ts:162`) pulls that package in; duplicate the home rule locally (section 3).

`deepwidgets/mcp/tsconfig.host.json` `files` (lines 7–16) gains `"src/adapter.ts"`. No new project references.

`deepwidgets/mcp/tsdown.config.ts` today is one `clientLibrary` call (line 4) whose entries share a build. A second entry in that same call can emit a shared chunk (`packages/client/tsdown.client.ts:181–183`). Export a function that concatenates two `clientLibrary` results:

- Server, unchanged: `lib/types/index.js`, `lib/types/testrun-child.js`, `lib/types/page-build-child.js`.
- Adapter, its own build: `lib/types/adapter.js`, with `banner: { js: '#!/usr/bin/env node\n' }`.

That emits `lib/adapter.js` (ESM, because the package is `"type": "module"`). It runs under plain `node` and under the Electron binary with `ELECTRON_RUN_AS_NODE=1` (`apps/desktop/cli/dsh:16`, fuse `runAsNode: true` at `apps/desktop/scripts/electron-builder-config.mjs:140`). Do not pass `--expose-internals`.

`deepwidgets/mcp/package.json`:

- `files`: add `"lib/adapter.js"` beside the existing list (lines 15–22). `lib/types/**/*.d.ts` already covers `adapter.d.ts`. The packaged runtime copies `files`, and `@deepwidgets/mcp` is unpacked (`scripts/deepwidgets-packages.mjs:20–21`, `electron-builder-config.mjs:218–221`), so the JS must be listed or the `.app` will not contain it.
- `exports`: add `"./adapter"` → `types` `./lib/types/adapter.d.ts`, `default` `./lib/adapter.js`. Leave `"."` as the server.
- `bin`: `{ "deepwidgets-mcp": "./lib/adapter.js" }`. Chat apps do not use this bin. They use the fixed path in section 5.

CLI guard: call `main()` only when `import.meta.url` equals `pathToFileURL(process.argv[1]).href`, so vitest can import the module. Exports used by tests: `parseAppArg`, `proofMatches`, `homeDir`, `readPortFile`, `ownerAlive`, `runAdapter`.

## 2. Adapter protocol

`runAdapter({ app, input, output, error, env })` reads stdin by lines (`readline`, `crlfDelay: Infinity`). A non-empty final chunk with no newline is one message. A blank line is ignored. Dispatch each line without awaiting it. Do not `for await` the lines and `await` the POST inside the loop. A held `subscriptions/listen` (SDK `createListenRouter`, modern long SSE) must not delay another line. The legacy path (`createMcpHandler(..., { legacy: 'stateless' })`, `deepwidgets/mcp/src/index.ts:1058–1059`) still answers one POST with an SSE body and then closes it (`sessionIdGenerator: undefined` in the SDK fallback).

One stdin line is one POST body, object or array, to `http://127.0.0.1:<port>/mcp` (never `localhost`, so `Host` stays loopback). Headers on that POST:

- `accept: application/json, text/event-stream` (the SDK returns 406 unless both are present).
- `content-type: application/json`.
- `authorization: Bearer <token>` after a passing proof check.
- `mcp-protocol-version` only when known. On an `initialize` line whose `params.protocolVersion` is a string, send that string. After a result whose `result.protocolVersion` is a string, store it and send it on later `/mcp` POSTs. Otherwise omit the header. Supported legacy values in this SDK are `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`, `2024-10-07`. A missing header is what the legacy leg accepts; `2026-07-28` would leave the legacy leg. Do not wrap the body in a 2026 `_meta` envelope. Forward the client's JSON unchanged.
- `mcp-session-id` only after a response header of that name (Node lowercases it). The stateless leg does not send one. If a later response does, store the string and send it on later `/mcp` POSTs. Clear it on every new handshake. Do not open a GET SSE stream and do not `DELETE /mcp`.

Do not send `origin`, `sec-fetch-site`, or `x-deepwidgets-forward`.

Response mapping, written with a stdout queue so lines do not interleave (`output.write(JSON.stringify(message) + '\n')`):

- HTTP 202, or an empty body: nothing on stdout. That is the SDK path when the body has no JSON-RPC request (`Response` status 202). Client notifications and client responses (an `id` with `result` or `error`, and no `method`) take this path.
- `content-type` containing `application/json`: parse the body. One object → one line. An array → one line per element.
- `content-type` containing `text/event-stream`: split events on a blank line. Ignore lines whose first character is `:`. Join `data:` fields with `\n`. Skip an event whose `event:` is present and is not `message`, and skip empty `data`. `JSON.parse` the data. An object → one line. An array → one line per element. SSE `id:` and `retry:` are not MCP messages.
- Any other HTTP status that is not a retry (section 3): if the body is a JSON-RPC object or array, write it the same way. If it is the route's `{ error: string }` (`index.ts` `send` at line 361) and the stdin line is a request or a batch, write one JSON-RPC error per request id (section 4). A notification or a client response writes nothing.

A stdin line that is not JSON yields one line `{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}`. Logs go only to `error` (stderr), prefixed `deepwidgets-mcp: `. Stdout is only those JSON lines.

When stdin closes, abort every in-flight `AbortController`, stop writing stdout, and resolve `runAdapter` with `0`. Do not wait for a held SSE. `main` then `process.exit(0)`.

## 3. Handshake

Home, copied from `resolveRoot` (`packages/util/home-paths/src/index.ts:103–111`) and `defaultDshHome` (lines 72–74), not imported: if `DSH_HOME` is missing or whitespace, `join(homedir(), '.deepwidgets')` (`DSH_HOME_DIR_NAME` at line 14); if the value is `~`, `~/...`, or `~\...`, expand with `homedir()`; then `resolve`. Port file: `join(home, 'deepwidgets', 'mcp.json')` (`README` `mcp_readme.port_file`, lines 21–24).

`readPortFile` returns `{ port, nonce, pid, started }` or a failure. Keep `nonce` in a local variable. Never put it on `process.env`, `argv`, stdout, or stderr. Never log the token, the proof, or `authorization`.

Before any `/mcp` POST, and again after a retryable failure:

1. Re-read the port file.
2. If the owner is dead or the start time does not match, stop (section 4). No socket.
3. `challenge = randomBytes(16).toString('base64url')` (22 characters; server `CHALLENGE` at `index.ts:79`).
4. `POST /mcp/token` with `content-type: application/json` and body `{ agent: app, challenge }`. No bearer header.
5. `proofMatches(nonce, challenge, proof)` **before** any `/mcp` POST. Compute `createHmac('sha256', nonce).update(challenge).digest()` and compare with `timingSafeEqual` to `Buffer.from(proof, 'hex')` only when `proof` matches `/^[0-9a-f]{64}$/`. This is `mcpProof` (`index.ts:489–491`). A mismatch discards the token and does not POST `/mcp`. The token POST itself is the handshake and is allowed.

One handshake promise at a time. Parallel stdin lines await the same promise. A forced refresh drops the token and the session id first; waiters share the new promise.

**Retry the stdin line once, and only once, after a new handshake**, and only when the outcome is known not to have run:

| Failure | Retry |
|---|---|
| TCP error before the socket `connect` event (`ECONNREFUSED`, `ENOTFOUND`, `EHOSTUNREACH`, and any `error` with `connected === false`) | Yes |
| HTTP 401 from `/mcp` (the route returns 401 before `mcpNode`, `index.ts:1157–1160`) | Yes |
| HTTP 503 (Electron main sends this only when the host was not reached, `apps/desktop/src/deepwidgets-mcp-port.ts:293–298`) | Yes |
| `error` after `connect`, including a reset after `req.end` | No. The body may have been processed |
| HTTP 502 (`deepwidgets-mcp-port.ts:297–299`, "may have run") | No |
| HTTP 400, 403, 404, 406, 413, 415, 500, or a 200 body that does not parse | No |
| Proof mismatch, missing port file, dead owner | No `/mcp` at all |

Track `connected` the same way as `deepwidgets-mcp-port.ts:282–286`: `socket` `connect`, or already connected. The second failure of a retryable class becomes the JSON-RPC error. Do not special-case `tools/list` as safe to resend.

## 4. deepWidgets down, and `--app`

`parseAppArg(argv)` accepts `--app <name>` or `--app=<name>` and nothing else. `name` must match `AGENT_NAME` (`index.ts:77`): `/^[\x20-\x7e]{1,64}$/`. Missing or invalid → `main` writes `deepwidgets-mcp: pass --app <id> (1 to 64 printable ASCII characters)\n` to stderr and `process.exit(1)` before reading stdin or the port file.

`ownerAlive(pid, started)` copies `mcpPortFileOwnerAlive` (`apps/desktop/src/deepwidgets-port-file.ts:49–54`): `process.kill(pid, 0)` with `EPERM` meaning alive; when `started` is a number, `ps -o etime= -p <pid>` (`LC_ALL=C`) must fall within 3000 ms, and a missing `ps` leaves the pid check in force. No numeric `pid`, a dead pid, or a start mismatch is "not running".

Not running (no file, unreadable file, bad JSON, no port, dead owner, or both attempts `ECONNREFUSED` / 503): for each JSON-RPC request id in the line, one stdout line

`{"jsonrpc":"2.0","id":<id>,"error":{"code":-32000,"message":"deepWidgets is not running. Start deepWidgets, then try again."}}`

A notification or a client response writes nothing. A wrong proof uses the same code and this message: `The server on the deepWidgets port failed the proof check. No request was sent. Start deepWidgets, then try again.` An unknown outcome (connected, then dropped, or 502) uses `-32000` and `The request may have run. It was not sent again.` Code `-32000` is the SDK's server-error code (`-32e3`).

## 5. Fixed path

New `apps/desktop/src/deepwidgets-mcp-launch.ts`. No Electron import, so the vitest file does not need a mock. `main.ts` calls it.

```ts
export function shQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`
}
export function mcpAdapterScript(home: string, nodeBinary: string, adapterPath: string): string
export function writeMcpAdapterLauncher(home: string, nodeBinary: string, adapterPath: string): void
```

`mcpAdapterScript` returns exactly this text, with `shQuote` around each path (same quote as `apps/desktop/scripts/development-app.ts:20`). Paths with spaces stay one word:

```sh
#!/bin/sh
export DSH_HOME=<quoted home>
export ELECTRON_RUN_AS_NODE=1
exec <quoted nodeBinary> <quoted adapterPath> "$@"
```

`writeMcpAdapterLauncher` writes `$DSH_HOME/bin/deepwidgets-mcp` (`join(home, 'bin', 'deepwidgets-mcp')`), `mkdir` of `bin` if needed, temp file in that directory, `writeFile` mode `0o755`, `chmod` `0o755`, `rename` over the target. On any throw, `console.warn('deepwidgets: the MCP adapter launcher was not written', error)` and return. It must not throw into host start.

`home` is `resolveDshHome(undefined, hostEnvironment)`. Login-shell merge does not override `DSH_*` (`apps/desktop/src/login-shell-environment.ts:16–17` and `96–100`), so this is the home of the port file.

`nodeBinary`:

- `app.isPackaged`: `process.execPath` (packaged macOS executable is `deepWidgets`, the Electron binary).
- Unpackaged and `basename(process.execPath) === 'HarnessDev'`: the sibling `Electron` (`apps/desktop/scripts/development-app.ts:30` and `83–95`). `HarnessDev` is a shell script; `ELECTRON_RUN_AS_NODE` on it would still launch the GUI.
- Otherwise: `process.execPath` (Linux and Windows dev, `apps/desktop/src/main.ts:245`).

`adapterPath`:

- Packaged: `join(process.resourcesPath, 'app.asar.unpacked', 'dsh', 'node_modules', '@deepwidgets', 'mcp', 'lib', 'adapter.js')`. The package is in the unpack closure, so it is not only inside `app.asar`. Do not point the script at `app.asar`.
- Dev: `join(app.getAppPath(), '..', '..', 'deepwidgets', 'mcp', 'lib', 'adapter.js')`. `start:desktop` launches `apps/desktop` (`apps/desktop/scripts/dev.ts:85–90`).

Call `writeMcpAdapterLauncher` from the host `start` in `main.ts` immediately before `startMcpPortOwner` (line 598), in Electron main, after `prepareHostEnvironment` has run (`backend-controller.ts:74` then `host.start`). Do not spawn the script. A missing `adapter.js` is a warning, not a failed start. Rewrite on each host start; the bytes stay the same for a given binary.

## 6. Host side

In `apply` (`index.ts:796`), `const requests = new AgentRequestLog()`. Pass it as a fourth constructor argument of `McpSettingsService` (class at line 684, constructed at line 1024).

New `deepwidgets/mcp/src/agent-requests.ts` (node built-ins only, no Cordis):

```ts
export class AgentRequestLog {
  note(agent: string, at = Date.now()): void
  snapshot(): Readonly<Record<string, number>>
}
```

`McpSettingsService.lastRequests(): Readonly<Record<string, number>>` returns `snapshot()`. Keys are the token row's `agent` string (`index.ts:1123`), not `agentId`. Values are epoch milliseconds. In `handle`, after `row` is known and before `mcpNode` (line 1164), `requests.note(row.agent)`. Do not note `POST /mcp/token`. The map is process memory. A host start begins empty. The spec does not require a file, and the wizard's "Waiting" state is the empty map.

## 7. Check `tools/connect-adapter.mjs` and the mutant

New `tools/connect-adapter.mjs`, same shape as `tools/widgets-mcp.mjs`: temp `DSH_HOME`, free port, spawn `process.execPath` on `apps/cli/lib/bin.js` (`widgets-mcp.mjs:28` and `159`) with `--inspect`, `--profile web`, `--host 127.0.0.1`, `--port`, `--no-open`, and `DSH_HOME`. Wait until `$DSH_HOME/deepwidgets/mcp.json` exists. Spawn `process.execPath` on `deepwidgets/mcp/lib/adapter.js` with `--app test-app`, piped stdin and stdout, that `DSH_HOME`. Build `lib/adapter.js` first (`corepack pnpm --filter @deepwidgets/mcp run bundle`).

Assertions, each `check(...)` throws on failure:

1. Write one stdin line `{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}\n`. Read stdout until one newline. That line's `result.tools` is an array. Stdout has no second line and no other bytes. Stderr may have logs.
2. Inspector, as in `tools/widgets-mcp.mjs:94–116` and `tools/in-host.mjs` `pinnedExpression`: `loader.ctx.get('mcpSettings').lastRequests()`. `test-app` is a finite number within a few seconds of `Date.now()`.
3. Kill the host. Start another on the same port and home. Wait for the new `mcp.json`. Write a second `tools/list` with `"id":2` on the **same** adapter. One new stdout line, `id` 2, `result.tools` an array. Then `lastRequests()['test-app']` on the new host is a number.
4. Spawn the built adapter with no arguments. Exit code is 1, stderr contains `--app`, stdout is empty.
5. Stop that pair. Listen with `node:http` on a free port. Write `mcp.json` (`mode 0600`) with that port, `nonce` `'not-the-server'`, `pid` `process.pid`, `started` `Math.round(performance.timeOrigin)`. `POST /mcp/token` answers `{ token: 't', agentId: 'x', proof: '0'.repeat(64) }` and records the URL. Any `POST /mcp` records the URL and must not happen. A new adapter `--app test-app` given `tools/list` writes one JSON-RPC error (`error.code === -32000`) and the recorded URLs are only `/mcp/token`.

Mutant: delete the `proofMatches` guard so a bad proof still POSTs `/mcp`. Step 5 then sees `/mcp` and the check throws. Do not weaken step 5.

`tools/smoke-packaged-app.mjs`: after `createMcpClient` (line 129) has proved the port file, spawn `join(DSH_HOME, 'bin', 'deepwidgets-mcp')` with `--app packaged-smoke` and the same one-line `tools/list`. Expect one stdout line whose `result.tools` includes `widget_list`. This runs only where `deepWidgets.app` exists (`smoke-packaged-app.mjs:50–54`, mac-arm64). **On this Linux box** run the vitest file and `node tools/connect-adapter.mjs`. Do not treat a missing `.app` as a failure of this unit. Also run `node tools/widgets-mcp.mjs`, `node tools/widgets-install-replay.mjs`, `node tools/widgets-action-replay.mjs`, and `node tools/widgets-crash-replay.mjs` (`docs/plans/connect.md:18–20`). Their results stay as they are; the new `note` must not change tool answers.

Take `/tmp/deepwidgets-smoke.lock` around any smoke, per `CLAUDE.md`.

## 8. Unit tests

Vitest include is `apps/*/tests/**/*.spec.ts` and `packages/*/*/tests/**/*.spec.ts` (`vitest.config.ts:137–139`). `deepwidgets/*` is not included. One file: `apps/desktop/tests/connect-adapter.mr.spec.ts`. Import `../../../deepwidgets/mcp/src/adapter.ts` and `../src/deepwidgets-mcp-launch.ts`. No Electron mock.

Adapter cases, each an in-process `createServer` on `127.0.0.1` plus `runAdapter` on a `PassThrough` pair:

- SSE body `event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{}}\n\n: keepalive\n\n` → one stdout line; the comment is absent.
- Two `event: message` events → two lines, in order.
- `application/json` object → one line. JSON array → one line per element.
- Client line with no `id` → server sees the POST, returns 202, stdout stays empty.
- A batch line is one POST. The JSON array answer becomes one line per element.
- First `/mcp` returns 401, second returns SSE success → two `/mcp/token` calls, two `/mcp` calls, one result line.
- Server accepts the socket, reads the body, then destroys it → one `/mcp`, one `-32000` line, no second POST.
- `proof` is 64 zeros → zero `/mcp` and one error line.
- No port file, and a port file whose pid is dead → zero connections, one error line whose message includes `Start deepWidgets`.
- Two lines at once: the first POST is held open, the second returns immediately → the second result line is written before the first POST ends.
- Close stdin while a POST is held → `runAdapter` resolves `0` and the server request aborts.
- `parseAppArg([])` and `parseAppArg(['--app', 'x'.repeat(65)])` are failures. A spawned `main` is unnecessary if `parseAppArg` is what `main` exits on; spawn once with `node --experimental-strip-types` is optional. The node check covers the built file's exit.

Launcher cases in the same file: `mcpAdapterScript('/tmp/my home', '/tmp/Electron', '/tmp/a b/adapter.js')` equals the section 5 script with quotes. `writeMcpAdapterLauncher` in a temp home creates `bin/deepwidgets-mcp` mode `0o755`. A `home` whose parent is a file makes the function return without throwing.

`AgentRequestLog`: `note('test-app', 10)` then `note('test-app', 11)` → `snapshot()` is `{ 'test-app': 11 }`.

## 9. Docs

Edit `deepwidgets/mcp/README.md`. Add `## Adapter mcp_readme.adapter` after the handshake section. State: the program is `lib/adapter.js`; chat apps run `$DSH_HOME/bin/deepwidgets-mcp --app <id>`; Electron main rewrites that script each start; the adapter uses the handshake above and checks the proof before `/mcp`; stdout is NDJSON only; logs are stderr; a closed stdin stops the process; when deepWidgets is down each request is a JSON-RPC error that tells the operator to start it. Keep one fact here and link `docs/specs/connect.md` for the wizard. Do not restate the tool table.

Do not edit `CLAUDE.md`. Proposed PR Findings, for a later edit when a task file allows it:

- `head.checks` and `head.commands`: add `node tools/connect-adapter.mjs`.
- `head.status`: Electron main writes `$DSH_HOME/bin/deepwidgets-mcp`, and `@deepwidgets/mcp` ships `lib/adapter.js`.
- `head.map`: `tools/connect-adapter.mjs` is the adapter check.

Do not edit `docs/specs/connect.md` or `docs/plans/connect.md`.

## 10. Risks, decisions, out of scope

| Ambiguity | Decision |
|---|---|
| Error code for "not running" | `-32000`, message tells the operator to start deepWidgets |
| Persist last-request times | No. Memory only |
| Does `/mcp/token` update the time | No. Only an authenticated `POST /mcp`, using `row.agent` |
| 503 vs 502 | 503 retries once. 502 does not |
| Resend after the body was written | Never, including `tools/list` |
| Protocol header on a bare `tools/list` | Omit it so the legacy leg serves the line |
| Session GET | Not opened. Stateless serving has no session id |
| macOS dev `process.execPath` | Use sibling `Electron`, not `HarnessDev` |
| `started` mismatch | Same as a dead pid: do not connect |
| stdin closed with in-flight work | Abort, exit 0, drop late bytes |

Risks: a chat app that speaks only the 2026 HTTP envelope still sends classic stdio JSON-RPC; the adapter forwards that JSON, which is what `legacy: 'stateless'` serves. A proof check that throws on unequal `timingSafeEqual` lengths must return false first. The launcher must export `DSH_HOME` so the chat app's own environment cannot point at another home. Rewriting the script must stay off the host-start failure path.

Out of scope: `connect.writers`, `connect.wizard`, `connect.spikes`, `connect.open.consent`, `connect.open.windows` (no `.cmd`), `connect.open.more_apps`, token storage, a GET event stream, and any dependency change.

## Files to change

| Path | Action |
|---|---|
| `deepwidgets/mcp/src/adapter.ts` | Create the stdio adapter |
| `deepwidgets/mcp/src/agent-requests.ts` | Create the in-memory log |
| `deepwidgets/mcp/src/index.ts` | `note(row.agent)` and `lastRequests()` |
| `deepwidgets/mcp/tsconfig.host.json` | Add both source files |
| `deepwidgets/mcp/tsdown.config.ts` | Second `clientLibrary` build |
| `deepwidgets/mcp/package.json` | `files`, `exports`, `bin` |
| `deepwidgets/mcp/README.md` | `mcp_readme.adapter` |
| `apps/desktop/src/deepwidgets-mcp-launch.ts` | Script text and atomic 0755 write |
| `apps/desktop/src/main.ts` | Call the writer before `startMcpPortOwner` |
| `apps/desktop/tests/connect-adapter.mr.spec.ts` | Vitest cases in section 8 |
| `tools/connect-adapter.mjs` | Section 7 check |
| `tools/smoke-packaged-app.mjs` | Fixed-path `tools/list` on macOS |

## Implementation steps

1. Add `agent-requests.ts` and `lastRequests` / `note(row.agent)` in `handle`. Run `node tools/widgets-mcp.mjs` and confirm tool answers are unchanged.
2. Add `adapter.ts` with `parseAppArg`, `proofMatches`, `homeDir`, `ownerAlive`, and `runAdapter`. No imports outside `node:`.
3. Register the tsconfig file, the second tsdown build, and `package.json` `files` / `exports` / `bin`. Run `corepack pnpm --filter @deepwidgets/mcp run bundle`. Confirm `lib/adapter.js` has no `from` specifier other than `node:`.
4. Add `deepwidgets-mcp-launch.ts` and the `main.ts` call. A write error is a warning.
5. Add `apps/desktop/tests/connect-adapter.mr.spec.ts` for the cases in section 8, and run `corepack pnpm exec vitest run apps/desktop/tests/connect-adapter.mr.spec.ts`.
6. Add `tools/connect-adapter.mjs` and run it. Confirm the wrong-proof server sees no `POST /mcp`.
7. Add the packaged-app spawn. Skip it when `deepWidgets.app` is absent.
8. Add the README section. Leave `CLAUDE.md` for Findings.
9. Run the three replay scripts from section 7.
