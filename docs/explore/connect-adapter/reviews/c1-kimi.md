# Critique of `plans/plan-merged.md` (connect.adapter) — Kimi

Evidence base: spec `docs/specs/connect.md`, plan row `docs/plans/connect.md`, host `deepwidgets/mcp/src/index.ts`,
README handshake, `apps/desktop/src/deepwidgets-mcp-port.ts`, `apps/desktop/src/main.ts` (port owner start ~line 598),
`tools/widgets-mcp.mjs`, `tools/smoke-packaged-app.mjs`, `scripts/deepwidgets-packages.mjs`. This tree has no
`node_modules`; SDK behavior was spot-checked against `@modelcontextprotocol/server` 2.4.0 dist in a sibling checkout
(repo pins 2.2.0). The plan's routing claims match 2.4.0; re-verify the two 2.4.0-cited cells against 2.2.0.

## Findings

1. MUST-FIX — Modern-header relay can break legacy clients. Plan §2 relays "the version from the last `initialize`
   result" on claim-less bodies. In the SDK classifier (`classifyRequestBody`), a request with no envelope claim but a
   modern `MCP-Protocol-Version` header is rejected 400 `modern-header-without-claim`, and a second `initialize` with
   that header is rejected `initialize-with-modern-header`. A legacy client that negotiates `2026-07-28` and then sends
   plain `tools/list` works today (verified bare fact) but breaks once the adapter adds the relayed header.
   Correction: relay the initialize version only when it is a legacy revision (`< "2026-07-28"`); modern-enveloped
   bodies already derive the header from the body. State the comparison rule (string compare, as
   `isModernProtocolVersion`) and re-check this cell in 2.2.0.

2. MUST-FIX — Unanswered-id sweep is scoped too narrowly. Plan §2 emits the local error "for each request id of that
   POST that got no answer" only under "Other status". A 202 on a POST that carried request ids, or a 200 SSE stream
   that ends without covering every id, leaves those ids with no stdout line and the chat app waits forever.
   Correction: after every response completes (including end of an SSE stream and 202), emit `-32003` for each
   request id of that POST that received no message.

3. MUST-FIX — Handshake failure mapping is undefined. Plan §3 gives the token POST a 5 s timeout but never says which
   error a failed handshake produces: connect refused/timeout vs non-200 (a squatter answering 404) vs 200 with bad
   JSON vs 200 with wrong proof. Each maps to a different operator story. Correction: no answer / non-200 / bad body ->
   `-32000` (not running); 200 with a `proof` that fails the check -> `-32001` (and no `/mcp` POST, as planned).

4. SHOULD-FIX — State explicitly that `/mcp` POSTs have no overall timeout. The spec requires a long request such as
   `subscriptions/listen` to stay open while other requests proceed; only the token POST has the 5 s timeout. One
   sentence in §2/§3 prevents an implementer from adding a blanket request timeout.

5. SHOULD-FIX — Scope gap for build manifests. The plan requires edits to `deepwidgets/mcp/package.json` (`files` +=
   `lib/adapter.js`, `exports` += `./adapter`), `deepwidgets/mcp/tsdown.config.ts` (entry list, which is explicit:
   `['lib/types/index.js', ...]`), and `deepwidgets/mcp/tsconfig.host.json` (explicit `files` list — so drop the "if
   that list is explicit" hedge). None of these files appear in the unit's modify scope. Add them to the task scope or
   the PR stalls on a scope violation.

6. SHOULD-FIX — Cut the `mcp-session-id` echo. The stateless server never emits `Mcp-Session-Id` (no occurrence in the
   2.4.0 server dist; the host runs `legacy: 'stateless'`). The echo-plus-"cleared on re-handshake" logic is dead code
   and a test burden. Delete it, or reduce to one comment that a future sessionful handler would need it.

7. SHOULD-FIX — Say how the vitest spec imports the adapter. `apps/desktop` does not depend on `@deepwidgets/mcp`, so
   `connect-adapter.mr.spec.ts` must import `deepwidgets/mcp/lib/adapter.js` by file URL (the pattern
   `tools/widgets-mcp.mjs` uses for `lib/index.js`). Also confirm the `./adapter` export exists only for this test;
   if the file-URL import works, drop the `exports` addition and the `files` entry stays the only manifest change.

8. NIT — `x-deepwidgets-answer` marks 403s too. `answer()` in `deepwidgets-mcp-port.ts` sets the header on every
   Electron-main answer, including 403 fence refusals and the 400 upgrade refusal. Retry condition (c) must key on
   status 503 AND the header, never the header alone. The plan text is already correct; add the warning so the
   implementation does not "simplify" it.

9. NIT — `lastRequests` "drop oldest" is not LRU as sketched. Re-`set` of an existing key keeps its original
   insertion slot, so the first key is not the least recently used. Correction: `delete` then `set` on each update, or
   track order explicitly. Also note the cap (256 agent names) is independent of the token cap (64) — worth one line
   in the service JSDoc.

10. NIT — Batch header rule is unstated. A batch line has no single method/name. Rule: batches get no `Mcp-Method` /
    `Mcp-Name` (the server refuses modern elements in batches anyway) and at most the relayed legacy version from
    finding 1.

11. NIT — Non-object JSON lines. A line that parses to `42` or `"x"` is neither object nor array; forwarding it wastes
    a POST and yields no id to answer. Answer `-32600` with id `null` locally, beside the `-32700` case.

12. NIT — Cut `~` expansion in `resolveAdapterHome`. The fixed-path script always passes an absolute `DSH_HOME`, and
    shells do not expand a quoted `~` in env values, so the expansion serves nobody. Keep: trimmed non-empty
    `DSH_HOME`, else `os.homedir()/.deepwidgets`.

13. NIT — stdout backpressure. "Whole lines only" is right, but a stalled chat app plus a chatty SSE stream makes
    unbounded buffered writes. One line: honor `write()` backpressure (await drain) for stdout.

14. NIT — Retry budget message. A host restart that outlasts the ~10 s 503 budget produces `-32000` "deepWidgets is
    not running. Start deepWidgets, then try again." During a restart that text is wrong; consider "…is not running or
    is still starting…".

## Verified sound (no change)

- Proof check: HMAC-SHA256(nonce, challenge) hex matches `mcpProof` in `index.ts`; length-check-before-`timingSafeEqual`
  and proof-gate-before-any-`/mcp`-POST are correct; the 22-char base64url challenge fits the server regex.
- Retry split matches `deepwidgets-mcp-port.ts` exactly: 503+`x-deepwidgets-answer` = did not run; 502 = may have run;
  ECONNREFUSED = never sent. Retrying only (a)/(b)/(c) once is double-execution-safe.
- asar: `@deepwidgets/mcp` is in `CLOSURE_ROOTS` of `scripts/deepwidgets-packages.mjs`, so `lib/adapter.js` lands in
  `app.asar.unpacked`; re-anchoring per `physicalPath` works, and the script pattern matches `apps/desktop/cli/dsh`.
  `@deepwidgets/mcp` is in `HOST_ONLY_MCP_DEPS` for its SDK deps, but the adapter imports nothing — unaffected.
- Placement in `main.ts` beside `startMcpPortOwner` (same `hostEnvironment` home), once per app start, non-fatal on
  write failure, skipped on win32: consistent with `connect.path` and the module's built-ins-only rule.
- Linux feasibility: `tools/connect-adapter.mjs` is host-only (CLI host + `--inspect`, like `tools/widgets-mcp.mjs`);
  the shell-script logic is covered by vitest with `sh` and a stub; the packaged part stays Mac-only. Feasible.
- `Mcp-Param-*` headers are required only for tools whose schema declares `x-mcp-header`; deepWidgets tools declare
  none, so the minimal version/method/name derivation suffices. Record this assumption in the README limits line.

## Verdict

The plan is fundamentally sound: its SDK routing claims check out against the server dist, the proof/nonce handling
and the retry taxonomy faithfully mirror both the README handshake and Electron main's 503/502 semantics, the
Electron-main placement and asar re-anchoring are correct, and the test design is Linux-feasible with a genuine mutant.
It should not be implemented as-is, though: the initialize-version relay can turn working legacy clients into 400s
(finding 1), the unanswered-id sweep and handshake failure mapping are under-specified in ways that hang or misreport
(findings 2–3), and the build-manifest edits need to be in scope (finding 5). Fix the three MUST-FIX items, cut the
session-id echo and tilde expansion, and the rest is ready to build.
