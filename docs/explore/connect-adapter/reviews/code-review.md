# Code review `connect.adapter`

Review of branch `rohan/connect-adapter` against `origin/main`, for draft [PR #188](https://github.com/Ronitron007/deepWidgets/pull/188).

Authority: `docs/tasks/connect-adapter.md`.

## Scope

- Codex gpt-6.2-sol, direct `codex exec` (not mr), high reasoning, read-only, reviewed the tree at `5131b39a` (host check included; README commit was not in that tree).
- Grok 4.7, direct (not mr), reviewed through `1559114f`.
- Commits since the first code landing: `2521d655`, `5051fda2`, `680f9cd2`, `5131b39a`, `47ab1b17`, `1559114f`.
- No code was changed by this review.

`47ab1b17` added `mcp_readme.adapter` and the `Mcp-Param-*` limit. Codex still listed those as missing. They are in the tree now.

`1559114f` adds a 1 s backstop so an SSE body that the SDK would resume does not hang forever. It does not close the other must-fix items.

## Verdict

Not ready.

The adapter now uses `StreamableHTTPClientTransport` from `@modelcontextprotocol/client` 2.2.0. The hand-written SSE parser and header encoder are gone. Vitest, the host check, the fixed path, and the README section have landed. The remaining packaged smoke and the items below still block a final.

## Must-fix

Both reviewers agree on these, or Grok confirmed the Codex finding.

1. **Do not enable session or GET.** The shared transport can open a GET after `notifications/initialized` and can adopt `Mcp-Session-Id`. The task forbids session-id handling, and the host is stateless. Return a local 405 for SDK-generated GETs, and strip incoming session headers before the SDK sees them. Assert that neither a GET nor a session header reaches the server. `deepwidgets/mcp/src/adapter.ts`. (Codex, confirmed by Grok.)

2. **Forward the original stdin line.** The task says to POST the line's JSON unchanged. `transport.send(parsed)` reserializes the value, which can change large numbers and key order. Keep the original line as the POST body. Also cover a nonempty batch with an invalid element: the SDK can throw after the body has already reached the host. `deepwidgets/mcp/src/adapter.ts`. (Codex, confirmed by Grok.)

3. **Never log the token.** `transport.onerror` logs `error.message`. SDK 2.2.0 can embed the HTTP body in that message, so a server that echoes `Authorization` would print the bearer token. Log only safe fields, such as status and port. Test that an echoed token stays out of stderr. `deepwidgets/mcp/src/adapter.ts`. (Codex, confirmed by Grok.)

4. **Drop the binding on a marked 503, then proof-check again.** After Electron main's 503, the adapter keeps the old token and can resend it to a listener that later has that port. Invalidate that generation and handshake again before replay. Test a 503 followed by a port or nonce change. `deepwidgets/mcp/src/adapter.ts`. (Codex, confirmed by Grok.)

5. **Settle replies only on their own POST.** `transport.onmessage` is global. A reply on POST A can settle the same id pending on POST B, and a second reply for a settled id is still relayed as if it were the first. Bind the callback to the originating exchange. Relay unrelated ids without changing another exchange. `deepwidgets/mcp/src/adapter.ts`. (Codex, confirmed by Grok.)

6. **Clear a stale legacy protocol version.** `setProtocolVersion` runs only when an `initialize` result is older than `2026-07-28`. A later modern `initialize` leaves the old header in place and can poison later unclaimed requests. Clear the fallback when the latest initialize result is not legacy. `deepwidgets/mcp/src/adapter.ts`. (Codex, confirmed by Grok.)

7. **Classify handshake and header failures correctly.**
   - A 200 token body with a missing or malformed proof must be `-32001`, with the one reread when the port file changed, not `-32003`.
   - A token POST that fails after `connect` must not be retried as "did not run".
   - If Node refuses a header value, `rawRequest` currently reports `connected: true` and the adapter answers `-32002` and drops the binding. The request never left. Fail only that message, and do not drop the binding.
   `deepwidgets/mcp/src/adapter.ts`. (Codex on the token path; Grok on the header path.)

8. **Prove the packaged fixed path can load the SDK.** `clientLibrary` externalizes `@modelcontextprotocol/client`, so `lib/adapter.js` is not self-contained. The CLI host check can resolve the package from the repo. The fixed-path script runs under `ELECTRON_RUN_AS_NODE`. Bundle the pinned client into `lib/adapter.js`, or prove the packaged app can resolve it, in `tools/smoke-packaged-app.mjs`: the script at `<home>/bin/deepwidgets-mcp` has mode 0755 and answers `tools/list` with `widget_list`, again after relocation. `deepwidgets/mcp/tsdown.config.ts`, `tools/smoke-packaged-app.mjs`. (Both.)

## Should-fix

- The 10 s replay budget is checked before `await bind()` and can expire while a waiter shares another recovery, then still POST. Recheck the deadline immediately before send. (Codex.)
- Cancelling the last id of a held SSE can still leave the exchange waiting: the SDK may omit `onRequestStreamEnd` on abort. `1559114f` added a 1 s body-end backstop for resume, but abort should settle at once and should not drop a still-valid binding. Also handle `notifications/cancelled` inside a batch. (Codex; partly addressed.)
- Stdout backpressure is incomplete: `readline.pause()` can still emit the current chunk, and shutdown can call `process.exit` before pending writes finish. Bound the 16 MiB line check while buffering. (Codex, also Grok.)
- The fixed-path write in `apps/desktop/src/main.ts` is fire-and-forget, so the first start can race with the first chat-app launch. Await the write during primary startup; keep it non-fatal. (Grok.)
- The host check's "stdout held only answer lines" test accepts any JSON-RPC lines and ignores a partial tail. Bound CDP and child-exit waits, and reap children in `finally`. (Both.)
- The cancellation test can pass if the held HTTP request stays open. The path test's `$*` check does not prove argument splitting for a spaced `--app`. (Codex.)

## Nits

- `deepwidgets/mcp/tsdown.config.ts` still says the adapter imports only Node built-ins.
- `tools/connect-adapter.mjs` still uses `freePort()` in a way that releases the port before the child binds.
- The hand mutant (remove the proof check, confirm the host check fails, restore) is not recorded.

## Remaining work

- `tools/smoke-packaged-app.mjs` still has no adapter check.
- The proof-removal mutant is still to be run by hand.
- The replay scripts and a full `vitest run apps/desktop/tests` were not re-run in this review.

The unit is otherwise present: adapter, host `lastRequests()`, fixed path, vitest, host check, and README.
