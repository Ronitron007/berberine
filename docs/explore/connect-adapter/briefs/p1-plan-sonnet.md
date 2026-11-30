DOCS TASK, NOT A CODE TASK. The whole output of this task is ONE new Markdown file: `.mr-plans/plan-sonnet.md`.
scope.create = [".mr-plans/plan-sonnet.md"], scope.modify = [] (nothing else). Do not create or edit any source, test, config, or doc file of the repository; no tests are needed for this task.
The file holds an implementation PLAN for a later code task. This task does not implement anything.

# Task: independent implementation plan for the unit `connect.adapter` (deepWidgets)

You are one of three independent planners (Anthropic, xAI, OpenAI). Do NOT change any code. Your only output is ONE new
Markdown file: `.mr-plans/plan-sonnet.md` (create the folder). No other file may change.

## Read first (all in this repository)
- `CLAUDE.md` (head node: rules, checks, map). Note `head.rules`, `head.checks`, `head.skills` (cordis, dsh-error-handling).
- `docs/specs/connect.md`, sections `connect.adapter`, `connect.path`, `connect.entry`, `connect.host` (the unit's scope).
- `docs/plans/connect.md`, row `connect.adapter` (its check and its mutant) and `connect.plan.brief`.
- `deepwidgets/mcp/README.md`, especially `mcp_readme.handshake`, `mcp_readme.port_file`, `mcp_readme.limits`.
- `deepwidgets/mcp/src/index.ts` (token handshake `issueToken`, `handle`, `fence`, `McpSettingsService`, `apply`,
  `createMcpHandler(..., { legacy: 'stateless' })`), `deepwidgets/mcp/package.json`, `deepwidgets/mcp/tsdown.config.ts`.
- `apps/desktop/src/deepwidgets-mcp-port.ts`, `apps/desktop/src/main.ts` (where Electron main starts; DSH_HOME),
  `apps/desktop/cli/dsh` (the ELECTRON_RUN_AS_NODE launcher), `apps/desktop/package.json` (build / packaging of lib files,
  asar unpack rules).
- `tools/widgets-mcp.mjs` (how a check boots a CLI host with `apps/cli/lib/bin.js --profile web --port`), `tools/in-host.mjs`,
  `tools/smoke-packaged-app.mjs`, and the replay scripts named in `connect.plan.brief`.
- `packages/*/dsh-home-paths` or wherever `dshHomePath` lives (the default DSH_HOME), because the adapter may not import it.

## What the plan must decide and specify (be concrete: file paths, function names, exact behaviour)
1. Adapter module: where it lives in `@deepwidgets/mcp` (source file, tsdown entry, `package.json` `files`/`exports`/`bin`),
   built to a JS file that runs on plain Node and on the Electron binary with `ELECTRON_RUN_AS_NODE=1`. Node built-ins only.
2. Adapter protocol behaviour: newline-delimited JSON-RPC on stdin; one POST per message to `/mcp` with the right headers
   (`Accept: application/json, text/event-stream`, `Content-Type`, `Authorization`, MCP protocol-version header handling,
   `Mcp-Session-Id` if the server ever sends one); how a JSON body vs an SSE stream is turned into stdout lines; notifications
   and responses from the client (no id -> 202, no stdout); batches; concurrency (no head-of-line blocking, e.g. a long
   `subscriptions/listen`); stdout carries only MCP messages; logs only to stderr; exit when stdin closes (what happens to
   in-flight requests).
3. Handshake: read `port` + `nonce` from `$DSH_HOME/deepwidgets/mcp.json` (nonce stays in memory), challenge, `POST /mcp/token`
   with `agent` = the `--app` value, HMAC proof check with timing-safe compare BEFORE any POST to `/mcp`; wrong proof -> no
   data to that port. Re-handshake after a connection error or a 401 (new challenge, re-read the port file). Whether and how
   the failed request is retried once (and only when it is safe: never re-send a request whose outcome is unknown, e.g. the
   connection dropped after the body was sent; say exactly which failures are retryable).
4. deepWidgets not running (no port file, dead pid, connection refused): each request gets a JSON-RPC error (pick the code,
   message telling the operator to start deepWidgets); notifications get nothing. `--app` validation (missing/invalid -> exit
   non-zero with a stderr message; the name must satisfy the server's AGENT_NAME rule).
5. Fixed path (`connect.path`): which Electron main module writes `$DSH_HOME/bin/deepwidgets-mcp` at each start, mode 0755,
   atomic write; the exact script text (quoting of paths with spaces, `ELECTRON_RUN_AS_NODE=1`, `exec`, the current app
   binary `process.execPath`, the adapter path inside the packaged app incl. asar / asar.unpacked, and in a dev run), and that
   it passes `DSH_HOME`. A write failure must not stop the app (log it). Must not run in the host process.
6. Host side (`connect.host`): record the time of the last request for each agent name (the `agent` of the token row, not the
   random agentId) in the MCP route; expose it through `McpSettingsService` (method name, return type). Whether to persist
   it (spec does not require) - keep it in memory unless you argue otherwise.
7. The check `tools/connect-adapter.mjs` exactly as the plan row says (CLI host + adapter with `--app test-app`; tools/list on
   stdin -> exactly one result line on stdout and nothing else; host restart -> next request works; fake server on the port
   with a wrong proof -> no POST to /mcp and a JSON-RPC error; `mcpSettings` gives a time for `test-app`), and the mutant
   (remove the proof check -> check fails). Plus the `smoke-packaged-app.mjs` step (fixed path in a packaged app answers
   tools/list). Note: this box is Linux; packaged macOS smoke cannot run here - say what can be verified on Linux.
8. Unit tests that the repo's vitest config picks up (`apps/*/tests/**/*.spec.ts` or `packages/*/*/tests/**/*.spec.ts`;
   `deepwidgets/*` has no vitest include). mr acceptance tests must be named `*.mr.spec.ts` under such a folder. Propose the
   specific tests (e.g. adapter against an in-process fake server: SSE parsing, proof refusal, 401 re-handshake, host-down
   error, concurrency, stdin close; the fixed-path script writer in `apps/desktop/tests`).
9. Docs: what changes in `deepwidgets/mcp/README.md`; CLAUDE.md is NOT edited (no task file allows it) - list the proposed
   CLAUDE.md changes as PR "Findings".
10. Risks, ambiguities in the spec and your decision for each, and what is deliberately out of scope (writers, wizard, spikes,
    consent, Windows). Keep complexity low; no new dependencies.

Format: headings matching the 10 points, then a short "Files to change" table and an ordered "Implementation steps" list.
Keep it under ~400 lines. Cite file paths and line numbers you relied on.
