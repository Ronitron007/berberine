# Implementation plan: `connect.adapter` (Kimi)

Unit `connect.adapter` of `docs/plans/connect.md` (row at `docs/plans/connect.md:7`), implementing
`connect.adapter`, `connect.path`, and `connect.host` of `docs/specs/connect.md:32-62,117-119`.
Check: `node tools/connect-adapter.mjs`; mutant: removing the proof check must fail the check.
This plan changes no code yet; it is the input of a later code task.

## 1. Adapter module

- New source file `deepwidgets/mcp/src/adapter.ts`. It imports **only Node built-ins**
  (`node:crypto`, `node:fs`, `node:http`, `node:os`, `node:path`, `node:stream`, `node:process`).
  The spec requires "no dependency outside Node" (`docs/specs/connect.md:33`), so it must **not**
  import `./index.ts`, `./creation.ts`, or `@deepseek-ai/dsh-home-paths`. The proof helper
  (`mcpProof` at `deepwidgets/mcp/src/index.ts:490-492`) and the default home
  (`~/.deepwidgets`, `packages/util/home-paths/src/index.ts:13,72-74`) are re-implemented inline
  (~10 lines each).
- Build: add the entry `lib/types/adapter.js` to `deepwidgets/mcp/tsdown.config.ts` (line 4),
  which emits `lib/adapter.js` through the existing `clientLibrary` preset
  (`packages/client/tsdown.client.ts:218-221`). Because the adapter imports only builtins, the
  preset's production-dependency externalization (`tsdown.client.ts:274-283`) leaves a fully
  self-contained ESM file. `tsc` already emits `lib/types/adapter.js|d.ts` from the new source.
- `deepwidgets/mcp/package.json`:
  - `files` (lines 15-22): add `lib/adapter.js`.
  - `exports` (lines 8-14): add `"./adapter": { "types": "./lib/types/adapter.d.ts", "default": "./lib/adapter.js" }`.
  - No `bin` entry. Nothing installs `@deepwidgets/mcp` from npm; the only user-facing entry is the
    fixed path `$DSH_HOME/bin/deepwidgets-mcp` (`connect.entry`, `docs/specs/connect.md:65-67`),
    which invokes the app binary with `ELECTRON_RUN_AS_NODE=1` (same method as
    `apps/desktop/cli/dsh:15`). A `bin` would suggest an npm-global install path that does not exist.
  - No shebang and no new scripts: the file is always exec'd through a Node/Electron binary.
- The module is structured for tests: pure helpers exported (`parseArgs`, `resolveHome`,
  `readPortFile`, `proofOf`, `proofMatches`, `classifyFailure`, `parseSseEvents`), and
  `runAdapter({ argv, env, stdin, stdout, stderr, homedir }): Promise<number>` with every side
  effect injectable. A top-level `main()` runs only when the file is the entry
  (`import.meta.url === pathToFileURL(process.argv[1]).href`), so importing it in vitest is inert.

## 2. Adapter protocol behaviour

- **stdin**: line-buffered read; each non-empty line must be one JSON-RPC message or one batch
  array. A line that does not parse is logged to stderr and dropped (no stdout).
- **One POST per message** to `http://127.0.0.1:<port>/mcp` with headers:
  - `content-type: application/json`,
  - `accept: application/json, text/event-stream` (required by the streamable handler;
    `tools/widgets-mcp.mjs:362` and `tools/smoke-packaged-app.mjs:148` send the same),
  - `authorization: Bearer <token>` from the handshake (§3),
  - `mcp-protocol-version: <version>` once known: after the silent bootstrap `initialize` (below)
    the adapter uses `result.protocolVersion`; before that, no header. If the chat app's own
    `initialize` arrives first, its `params.protocolVersion` is the fallback.
  - `mcp-session-id: <id>` only if a response ever carries that header (the server runs
    `legacy: 'stateless'`, `deepwidgets/mcp/src/index.ts:1058-1060`, so none is expected; capture
    and echo defensively, keep the newest value).
- **Answer → stdout**:
  - `200 application/json`: the body is one message or an array; write each message as one line.
  - `200 text/event-stream`: parse SSE incrementally (accumulate `data:` lines per event, dispatch
    on blank line, ignore `id:`/`event:`/`retry:` and comments); each event payload is one JSON-RPC
    message → one stdout line. The stream stays open until the server ends it (long requests such
    as `subscriptions/listen`); events are written as they arrive, not buffered.
  - `202` (notifications and client→server responses, i.e. messages without an `id` expecting no
    result): write nothing.
- **Batches**: a stdin line holding a JSON array is POSTed as-is in one request; each message of
  the JSON (array) body or each SSE event becomes its own stdout line.
- **Concurrency**: each stdin line starts its own `node:http` request at once; there is no queue,
  so a long SSE response never blocks later lines (spec `docs/specs/connect.md:41-42`). One
  `http.Agent({ keepAlive: false })` per process; in-flight requests are tracked in a `Set` for
  shutdown.
- **stdout discipline**: stdout carries only `JSON.stringify(message) + '\n'`. All diagnostics
  (handshake retries, parse drops, proof refusals) go to stderr
  (`docs/specs/connect.md:43-44`). stdout never gets partial lines (single `write` per message).
- **Bootstrap initialize**: after each successful handshake the adapter silently sends
  `initialize` (with a reserved string id `deepwidgets-bootstrap`, params
  `{ protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'deepwidgets-mcp', version } }`)
  followed by `notifications/initialized`, and swallows the responses (never written to stdout).
  This makes a bare `tools/list` work whether or not the stateless server demands a prior
  initialize (see §10, ambiguity A). A chat app's own `initialize` is forwarded normally and its
  answer goes to stdout.
- **stdin close**: on `end`, destroy each in-flight HTTP request and exit 0 at once. The chat app
  is gone; pending results have no reader (spec `docs/specs/connect.md:52`). No grace period.

## 3. Handshake

- Read `{ port, nonce }` from `<home>/deepwidgets/mcp.json`
  (`deepwidgets/mcp/README.md:20-35`; shape at `deepwidgets/mcp/src/index.ts:477-485`).
  `<home>` = `$DSH_HOME` (non-empty after trim) else `join(homedir(), '.deepwidgets')`
  (`packages/util/home-paths/src/index.ts:13,72-74,131-139`, re-implemented inline). The nonce
  stays in process memory; it is never logged, never passed to a child process
  (`README.md:41-43`).
- Challenge: `randomBytes(16).toString('base64url')` (22 chars, satisfies `CHALLENGE` at
  `deepwidgets/mcp/src/index.ts:78-79`).
- `POST /mcp/token` with body `{ agent: <the --app value>, challenge }`
  (server side: `issueToken`, `deepwidgets/mcp/src/index.ts:1093-1144`).
- On a 200 with `{ token, agentId, proof }`: compute
  `createHmac('sha256', nonce).update(challenge).digest('hex')` and compare against `proof` with
  `timingSafeEqual` after a length check. **The check runs before any POST to `/mcp`.** A wrong
  proof means the port is not the host (`standing.hard.port_squat`, README `mcp_readme.handshake`
  at `deepwidgets/mcp/README.md:38-56`): drop the token, never send data to that port, and answer
  each pending request with the error of §4. This is the line the plan-row mutant removes.
- Token and `agentId` live only in memory; a token is valid for one host start
  (`deepwidgets/mcp/src/index.ts:808-809`).
- **Re-handshake**: after a connection error, a 401, or a bounded 503 (below), the adapter
  re-reads the port file (a restarted host may have a new port and always has a new nonce), makes
  a new challenge, and handshakes again (spec `docs/specs/connect.md:49-50`,
  README `deepwidgets/mcp/README.md:67-72`).
- **Retry rules** (exactly which failures are retryable — one retry at most, then the error of §4):
  - Retryable: TCP connect refused/reset **before the request body was fully written**
    (`ECONNREFUSED`, `ECONNRESET`, `EPIPE` on the request stream before `end` flushed) — the
    request never reached a server.
  - Retryable: a complete HTTP **401** — the server refused before running anything.
  - Retryable once after `Retry-After` (default 1 s): **503 with `x-deepwidgets-answer:
    electron-main`** — Electron main answered itself because no host is ready
    (`apps/desktop/src/deepwidgets-mcp-port.ts:34-38,150-152,295-299`); the request never ran.
    Cap the whole re-handshake+retry sequence at ~10 s.
  - **Never retried**: a connection drop **after the body was fully sent** (outcome unknown — the
    mutation may have run; this mirrors the 502 rule of Electron main at
    `deepwidgets-mcp-port.ts:296-299`), and any other status (400/403/404/413/5xx).
- After a successful re-handshake the bootstrap `initialize` of §2 runs again before the retried
  request.

## 4. deepWidgets not running; `--app` validation

- Not-running cases: no port file, port file that is not JSON, connection refused on
  `/mcp/token`, dead pid (the adapter does not need a pid check — connection refused covers it),
  or a failed proof.
- Each pending **request** (message with an `id`) gets one stdout line:
  `{"jsonrpc":"2.0","id":<id>,"error":{"code":-32000,"message":"deepWidgets is not running; start the deepWidgets app and try again"}}`.
  Code `-32000` (implementation-defined server-error range of JSON-RPC). A proof failure uses the
  same code with message `"the server on port <port> failed the deepWidgets proof check; not sending data to it"`.
  A drop-after-send uses `"the connection to deepWidgets dropped; the request may have run"`.
- **Notifications get nothing** (no id → no stdout), only a stderr line.
- `--app`: required. The value must match the server's rule `AGENT_NAME = /^[\x20-\x7e]{1,64}$/`
  (`deepwidgets/mcp/src/index.ts:77`), i.e. 1–64 printable ASCII characters. Missing or invalid
  → one stderr line naming the rule and `process.exit(2)`; no network traffic
  (`docs/specs/connect.md:47`).

## 5. Fixed path (`connect.path`)

- New Electron-main module `apps/desktop/src/deepwidgets-connect-path.ts`, importing only Node
  built-ins and `@deepseek-ai/dsh-home-paths` (already used by
  `apps/desktop/src/deepwidgets-port-file.ts:11`). It must not run in the host process.
- `writeMcpAdapterCommand(environment: NodeJS.ProcessEnv, adapterPath: string, execPath: string, log): string`
  writes `<resolveDshHome(undefined, environment)>/bin/deepwidgets-mcp`:
  `mkdirSync(..., { recursive: true })`, write `<file>.<rand>.tmp`, `chmodSync(temp, 0o755)`,
  `renameSync(temp, file)` — the atomic pattern of
  `apps/desktop/src/deepwidgets-mcp-port.ts:326-333`, but mode **0755** (spec
  `docs/specs/connect.md:57-58`).
- Exact script text (LF, no CRLF):

  ```sh
  #!/bin/sh
  DSH_HOME='<home>' ELECTRON_RUN_AS_NODE=1 exec '<execPath>' '<adapterPath>' "$@"
  ```

  - Each `<...>` is single-quoted with the POSIX escape `'` → `'"'"'`, so paths with spaces or
    quotes are safe (the relocation smoke uses a folder with a space,
    `tools/smoke-packaged-app.mjs:664`).
  - `execPath` is `process.execPath` — the current app binary (`deepWidgets` packaged, the dev
    Electron binary in a dev run; both work with `ELECTRON_RUN_AS_NODE=1`, as
    `apps/desktop/cli/dsh:15` does).
  - `DSH_HOME` is passed inline so the adapter reads the same home even when the chat app
    sanitizes the environment (spec `docs/specs/connect.md:59-60`).
  - `exec` replaces the shell, so signals from the chat app reach the adapter.
- `adapterPath` resolution in `main.ts`:
  `join(dirname(require.resolve('@deepwidgets/mcp/package.json', { paths: [resources.dsh] })), 'lib', 'adapter.js')`,
  then the asar re-anchor `path.replace(/([\\/])app\.asar(?=[\\/])/, '$1app.asar.unpacked')`
  (same rule as `physicalPath`, `deepwidgets/mcp/src/creation.ts:217-223`):
  - dev run: `resources.dsh` is `.desktop-build/development/project`
    (`apps/desktop/src/main.ts:250-251`) → `<project>/node_modules/@deepwidgets/mcp/lib/adapter.js`;
  - packaged: resolution lands in `app.asar`, the rewrite gives
    `Contents/Resources/app.asar.unpacked/dsh/node_modules/@deepwidgets/mcp/lib/adapter.js`
    (that package is unpacked, `tools/smoke-packaged-app.mjs:490-491`,
    `scripts/deepwidgets-packages.mjs:20-21`).
- Call site in `apps/desktop/src/main.ts`: once per app start, next to the port owner start
  (`apps/desktop/src/main.ts:597-600`), using the same `hostEnvironment`. The whole call is
  wrapped: a failure is logged with `console.warn` and never rethrown — the app starts anyway
  (`docs/specs/connect.md` has no fail-loud rule for this file; a chat-app entry is repairable by
  the next start, `docs/specs/connect.md:61-62`).

## 6. Host side (`connect.host`)

- In `apply` of `deepwidgets/mcp/src/index.ts`: add
  `const lastCalls = new Map<string, number>()`, insertion-ordered, capped at 256 entries
  (delete-then-set on write; drop the oldest beyond the cap — tokens are capped at 64,
  `index.ts:74,1125-1130`, so 256 is generous headroom).
- In `handle` (`index.ts:1147-1165`), after `agentOf(...)` succeeds and before `mcpNode`:
  `lastCalls.set(row.agent, Date.now())` — the **`agent` of the token row** (the `--app` value),
  not the random `agentId`. Only `/mcp` requests count; `POST /mcp/token` does **not** (decision,
  see §10 ambiguity B).
- Expose through `McpSettingsService` (`index.ts:685-795`): pass the map as a new constructor
  argument (`new McpSettingsService(ctx, settingsFile, portFile, lastCalls)` at `index.ts:1024`)
  and add:
  `lastCalls(): Record<string, number>` — a fresh `{ [agentName]: msSinceEpoch }` copy.
  Synchronous; the map is in-process.
- **Persistence: no.** The spec does not require it (`docs/specs/connect.md:117-119`), and the
  wizard state "Waiting for the first call → Connected" (`docs/specs/connect.md:104-105`) is
  meaningful per app run; tokens themselves are void after a restart
  (`index.ts:808-809`). In-memory keeps the token file format untouched.

## 7. The check `tools/connect-adapter.mjs` and the mutant

New script, modeled on `tools/widgets-mcp.mjs` (host boot at lines 156-175, inspector at 96-117):

1. Temp home; free port; boot the CLI host: `node apps/cli/lib/bin.js --profile web --host
   127.0.0.1 --port <port> --no-open` with `DSH_HOME=<home>`; wait for `<home>/deepwidgets/mcp.json`.
2. Spawn the adapter: `node deepwidgets/mcp/lib/adapter.js --app test-app` with `DSH_HOME`.
   Send `{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}\n` on stdin.
   Assert: within a timeout, stdout has **exactly one line**, it parses, `id === 1`, and
   `result.tools` includes `widget_list`. After a settle delay, assert stdout still has no other
   text (the bootstrap initialize must not leak).
3. **Host restart**: SIGKILL the host, boot a fresh one (new port file, new nonce). Send
   `tools/list` id 2 → one result line. (The stale token gets 401, or the connect fails;
   the adapter re-handshakes and retries once.)
4. **Fake server (mutant target)**: kill the host (SIGKILL leaves the port file). Start a fake
   `node:http` server on the port the file names; on `POST /mcp/token` it answers 200 with
   `{ token, agentId, proof }` where `proof` is HMAC with a **wrong key**; it counts requests by
   path. Send request id 3 → the adapter's stale token gets 401 from the fake, the adapter
   re-handshakes, the proof fails. Assert: the fake saw **no `POST /mcp`** (≥1 `/mcp/token` is
   fine), and stdout line for id 3 is the proof-failure JSON-RPC error.
   *Mutant*: with the proof check removed, the adapter POSTs `/mcp` to the fake → step 4 fails.
5. **`mcpSettings` time**: boot a real host again, send one `tools/list` through the adapter,
   then evaluate in the host (inspector pattern of `tools/widgets-mcp.mjs:96-117`,
   wrapped per the `hmr.executing.exit` rule of `CLAUDE.md` — not needed here since no install
   runs) `ctx.mcpSettings.lastCalls()` and assert a finite number for `test-app`.
6. Also assert: adapter exits 0 after stdin closes; `--app` missing → exit 2 and no connections.
   Print `connect-adapter: pass` only when every check passes.
- **Packaged step** in `tools/smoke-packaged-app.mjs` (after line 533): assert
  `<home>/bin/deepwidgets-mcp` exists with mode 0755, run it with `--app packaged-smoke`, send
  `tools/list`, expect one result line. **Linux note**: this box is Linux, so the packaged macOS
  smoke cannot run here (it needs `plutil`/`codesign` and a built `deepWidgets.app`). Verifiable
  on Linux: `node tools/connect-adapter.mjs` (system Node runs the adapter — the same JS the
  Electron binary runs), the vitest specs of §8, `node tools/widgets-mcp.mjs`, and the replay
  scripts. The `ELECTRON_RUN_AS_NODE=1` exec path and the packaged `app.asar.unpacked` path stay
  macOS-verified (operator's Mac or CI).

## 8. Unit tests (vitest)

Vitest includes only `packages/*/*/tests/**/*.spec.{ts,tsx}` and `apps/*/tests/**`
(`vitest.config.ts:137-142`); `deepwidgets/*` has no include. So both specs live in
`apps/desktop/tests/` and import the sources relatively (the established style,
`apps/desktop/tests/profile-mcp.spec.ts:10`). mr names them `*.mr.spec.ts`:

- `apps/desktop/tests/connect-adapter.mr.spec.ts` — imports
  `../../deepwidgets/mcp/src/adapter.ts`; an in-process `node:http` fake server plus
  `PassThrough` streams for stdin/stdout:
  1. SSE answer → each event becomes exactly one stdout line, in arrival order.
  2. JSON answer → one line; notification → 202 → no stdout line.
  3. Wrong proof → no POST to `/mcp`, request gets the proof-failure error.
  4. 401 → new handshake (server sees 2 token POSTs) → retried request succeeds.
  5. Connection drop **after** body sent → no second POST of the body, error says "may have run".
  6. No port file → `-32000` error naming "start the deepWidgets app"; notification → no stdout.
  7. Concurrency: a held-open SSE request and a fast request → the fast answer arrives first.
  8. stdin `end` → `runAdapter` resolves 0 and in-flight requests are destroyed.
  9. `parseArgs`: missing/invalid `--app` (empty, 65 chars, non-ASCII) → exit 2, no network.
  10. Batch line → one POST; array answer → one line per message.
- `apps/desktop/tests/deepwidgets-connect-path.mr.spec.ts` — temp home:
  1. Writes `<home>/bin/deepwidgets-mcp` with mode 0755 and the exact script text.
  2. Paths with spaces and a quote are escaped (`'"'"'`); the script passes `sh -n` and runs
     against a stub "binary" (system `node`) and a stub adapter JS — proves quoting end-to-end.
  3. An asar path is re-anchored to `app.asar.unpacked` (`creation.ts:217-223` rule).
  4. A read-only home → the log gets one line, no throw (app start continues).
- Host-side `lastCalls` has no vitest home (deepwidgets is not included); it is covered by
  `tools/connect-adapter.mjs` step 5.

## 9. Docs

- `deepwidgets/mcp/README.md`: new section **"The stdio adapter `mcp_readme.adapter`"** —
  what `deepwidgets-mcp` is (stdio MCP server that forwards to `/mcp`), the fixed path
  `$DSH_HOME/bin/deepwidgets-mcp` that Electron main rewrites at each start, the `--app` option
  and its rule, the NDJSON framing on stdin/stdout, the handshake+proof flow (linking
  `mcp_readme.handshake`), the not-running error, and that logs go to stderr. Add one line to
  `mcp_readme.limits` (`README.md:159-165`): the adapter holds the nonce only in memory and
  refuses a server that fails the proof, so its requests stop at the first error after the host
  stops.
- `CLAUDE.md` is **not edited** (no task file allows it). Proposed PR "Findings":
  1. `head.status` MCP port row: add that Electron main writes `$DSH_HOME/bin/deepwidgets-mcp`
     (0755) at each start, and the MCP server records the last request time of each agent name,
     exposed as `mcpSettings.lastCalls()`.
  2. `head.checks`: add `tools/connect-adapter.mjs` (CLI host + adapter `--app test-app`;
     tools/list → exactly one stdout line; host restart; fake server with wrong proof gets no
     `/mcp` POST; `mcpSettings` time) and the packaged fixed-path step of `smoke-packaged-app.mjs`.
  3. `head.commands`: add `node tools/connect-adapter.mjs`.

## 10. Risks, ambiguities, decisions, out of scope

- **A. Does stateless `/mcp` need `initialize` first?** The handler is
  `createMcpHandler(..., { legacy: 'stateless' })` (`index.ts:1058-1060`); every known caller
  initializes first (`tools/smoke-packaged-app.mjs:160-165`). Decision: the silent bootstrap
  initialize (§2) makes `tools/list` work either way, and keeps stdout clean for the check's
  "exactly one line". Risk: a future server change makes bootstrap fail → adapter logs to stderr
  and still forwards client messages (best effort).
- **B. Does the token POST count as a "request" for `connect.host`?** Spec: "Connected only
  after a request with the agent name ... reaches the MCP server" (`docs/specs/connect.md:105`).
  Decision: only `/mcp` requests count (§6), so an adapter that merely started does not flip the
  row to Connected. Risk: the wizard unit (`connect.wizard`) may read this differently; flag in
  its task file.
- **C. Retry safety**: only never-reached-the-server failures retry (§3). A drop after the body
  left is reported, not retried — same guarantee Electron main documents
  (`deepwidgets-mcp-port.ts:8-10`).
- **D. 503 semantics**: the adapter honors `Retry-After: 1` of Electron main
  (`deepwidgets-mcp-port.ts:150-152`) once per request, bounded; a CLI host never sends 503.
- **E. Port-squat window**: the proof is checked only at the handshake (`README.md:163-165`);
  after a host stops, requests can reach a squatter until the first error. Accepted — the spec's
  own limit; the adapter never sends before a fresh proof.
- **F. `bin/` in a 0700 home**: `resolveDshHome` may return a fresh path; the writer creates
  `bin/` with default mode (the home itself is created 0700 by the port-file writer,
  `deepwidgets-mcp-port.ts:327`). Mode of `bin/` left to defaults; only the file mode is fixed.
- **G. Windows**: the fixed path is a POSIX shell script; Windows is open point
  `connect.open.windows` (`docs/specs/connect.md:142`). Out of scope.
- **Out of scope** (later units of `docs/plans/connect.md`): writers, wizard tab, spikes,
  consent (`gap.token`), more chat apps, Windows. No new dependencies; no lockfile changes; the
  Electron version is untouched (`head.rules`).
- **Run after the change** (unit brief, `docs/plans/connect.md:20`):
  `node tools/widgets-install-replay.mjs`, `node tools/widgets-action-replay.mjs`,
  `node tools/widgets-crash-replay.mjs`, plus `node tools/widgets-mcp.mjs`,
  `corepack pnpm exec vitest run apps/desktop/tests`, `node tools/connect-adapter.mjs`, and
  `node tools/smoke-packaged-app.mjs` on the Mac. One run at a time under
  `/tmp/deepwidgets-smoke.lock`; a failed check runs once more (watchdog open point).

## Files to change

| File | Change |
|---|---|
| `deepwidgets/mcp/src/adapter.ts` | New: the stdio adapter (§1–§4) |
| `deepwidgets/mcp/tsdown.config.ts` | Add entry `lib/types/adapter.js` (§1) |
| `deepwidgets/mcp/package.json` | `files` += `lib/adapter.js`; `exports` += `./adapter` (§1) |
| `deepwidgets/mcp/src/index.ts` | `lastCalls` map, record in `handle`, `McpSettingsService.lastCalls()` (§6) |
| `deepwidgets/mcp/README.md` | New `mcp_readme.adapter` section + one limits line (§9) |
| `apps/desktop/src/deepwidgets-connect-path.ts` | New: fixed-path script writer (§5) |
| `apps/desktop/src/main.ts` | One wrapped call at start (§5) |
| `apps/desktop/tests/connect-adapter.mr.spec.ts` | New: adapter unit tests (§8) |
| `apps/desktop/tests/deepwidgets-connect-path.mr.spec.ts` | New: writer unit tests (§8) |
| `tools/connect-adapter.mjs` | New: the unit check (§7) |
| `tools/smoke-packaged-app.mjs` | Fixed-path step after line 533 (§7) |

## Implementation steps

1. Write `deepwidgets/mcp/src/adapter.ts` (helpers first, then `runAdapter`, then the `main`
   guard); wire the tsdown entry and `package.json`; `corepack pnpm run build:artifacts` and
   smoke `node deepwidgets/mcp/lib/adapter.js --app x` against a CLI host by hand.
2. Add `lastCalls` + `McpSettingsService.lastCalls()` in `deepwidgets/mcp/src/index.ts`;
   rebuild.
3. Write `apps/desktop/src/deepwidgets-connect-path.ts` and the one wrapped call in
   `apps/desktop/src/main.ts`; build the desktop app (`corepack pnpm --filter
   @deepseek-ai/dsh-desktop run build`).
4. Write the two `*.mr.spec.ts` files; `corepack pnpm exec vitest run apps/desktop/tests` green.
5. Write `tools/connect-adapter.mjs`; run it under the smoke lock until green; then apply the
   mutant locally (delete the proof check) and confirm the check fails; revert the mutant.
6. Add the packaged fixed-path step to `tools/smoke-packaged-app.mjs`.
7. Update `deepwidgets/mcp/README.md`; put the CLAUDE.md proposals in the PR body as Findings.
8. Run the replay trio, `node tools/widgets-mcp.mjs`, and the desktop vitest suite; on the Mac,
   `node tools/smoke-packaged-app.mjs`.
