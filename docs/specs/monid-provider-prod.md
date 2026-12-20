# Monid data provider for production (draft spec)

Status: **ready for your review (Dec 20).** No code is written for this yet. Section 8 lists what Monid's docs leave open.
Written by Claude for Rohan to review. Claims from code name the file on branch `spike/key-broker-main` (PR 496, stacked on PR 494 and PR 487). Claims about Monid name the doc page on monid.ai. Guesses say "guess".

## The one decision this needs from you

What a widget's grant allows on Monid:

- **A. A named list of Monid endpoints per widget** (like Gmail today: one operation, `gmail.messages.list`, in `berberine/data-providers/src/catalog.ts`). The consent dialog names each endpoint and its price.
- **B. Any read-only Monid endpoint, under a dollar cap per run and per day.**

Recommendation: A. It is the same shape as the Composio path, the consent dialog stays readable, and Monid endpoints can have side effects (`effects: creates | updates | deletes`, `readonly` filter on `POST /v1/discover/endpoints`, page `api-reference/discover/semantic-endpoint-search-ranked-cards`), so "any endpoint" is not safe to grant blind.

## 1. What to remove, merge or keep out (first)

1. **One broker, not one per provider.** `apps/desktop/src/berberine-data-broker.ts` hard-codes Composio: `KEY_ENV_NAMES`, `keyFile()` -> `composio.bin`, `CONNECT_PREFIX`, method `gmail.fetch`. Merge into one broker with a provider table: key file `keys/<provider>.bin`, and one IPC method `read {provider, operation, args}` in place of one method per tool. Monid adds a row to the table, not a file.
2. **Drop key intake from the environment.** `takeKey()` reads `BERBERINE_COMPOSIO_KEY` / `COMPOSIO_API_KEY` from the login shell (`berberine-data-broker.ts`, `main.ts`). Its own comment says the user must then delete it from the shell profile. For production: one way only, a key field in Settings that sends the key to main once. Remove `takeKey`, `KEY_ENV_NAMES` and the env stripping in `main.ts` once the field exists.
3. **Keep Monid's MCP server, CLI, x402 and OAuth out.**
   - No SDK exists (apis.io profile lists none); the API is plain HTTPS JSON (`docs/api/overview`). Main calls it with `fetch`. No new dependency, unlike Composio's `@composio/core`.
   - OAuth needs a client secret from Monid support and the doc says tokens must "never [be exposed] to end-user browsers or mobile clients" (`docs/integrations/oauth.md`). A desktop app with no server can't meet that. Keep out.
   - MCP (`mcp.monid.ai/v1`) gives an agent open discover/run. That skips the grant. Keep out of widgets.
   - x402 (pay per run in USDC, `docs/guide/pay-with-x402.md`) is a second payment path. Keep out.
4. **Discover and inspect stay out of the widget runtime.** They are authoring steps: the agent that writes a widget picks endpoints when it writes the catalog entry. Widgets only run.
5. **Split the grant flow: consent for every provider, Connect for Composio only.** `DataProvidersRuntime.requestGrant` (`berberine/data-providers/src/runtime.ts`) runs consent, then `listConnections`, then the Composio Connect flow, then pins a Gmail account. Monid has no per-user account to connect: the key is the account. So the Connect part moves behind the Composio adapter and a Monid grant is consent only. This also fixes a bug PR 496 brings in: `createMainComposioAdapter().listConnections()` always returns `[]` (`adapter.ts`), so `requestGrant` opens a new Connect tab on every grant even when Gmail is already connected. Either the broker lists Composio connected accounts, or the runtime stops asking (guess: list them; it is one SDK call).
6. **One copy of the IPC message name.** `DATA_MESSAGE = 'berberine-data'` is written twice, in `adapter.ts` and in the broker. Keep one (guess: a tiny shared constants module both packages can import; check the desktop build allows it).

## 2. What PR 487 / 494 / 496 still need for production

- **Rebase.** The stack is 487 -> 494 -> 496, all open. `spike/key-broker-main` is 3 commits ahead and 54 behind `main` (GitHub compare, Dec 20). Merge order: 487, then 494, then 496, each rebased on `main`.
- **Build, typecheck, tests.** None has been run on any of the three (notes of the Dec 19 thread). `@composio/core` must become a dependency of `apps/desktop` (it is loaded by name in `loadSession`). Needs your yes to install and run.
- **No regex in the slug check.** PR 494 makes `slugOfRow` public and gates `w.data` on it (`berberine/widgets/src/index.ts` execute, `berberine/widgets/src/isolation.ts`). `slugOfRow` is a regex. Replace with plain string parsing of the row id (prefix `berberine-agent-` / `berberine-widget-`, optional `.b` suffix).
- **safeStorage off.** `takeKey()` silently drops the key when `safeStorage.isEncryptionAvailable()` is false. Production: refuse in Settings with a clear message; never fall back to plain text.
- **Key read per call.** `readKey()` decrypts the file on every request (`current()` in the broker). Cache in memory; drop the cache on key change.
- **Pending Connect requests never expire** if the Host never calls `wait` (`pending` map in the broker). Add a time limit. (Composio only; Monid has no Connect step.)
- **Errors.** Today unknown errors become `adapter-failed`. Section 4 gives the full Monid mapping; Composio needs the same table.
- **Logging.** `answerOf()` cuts the key out of error text. Keep that, and also: never log request bodies or results, log only provider, operation, status, cost, Monid `x-request-id` (`docs/api/overview`: every response carries it).

## 3. How a user gets and enters a Monid key

1. Sign up at app.monid.ai, top up the prepaid wallet (`docs/guide/how-it-works.md`: "Pay-as-you-go from a prepaid wallet").
2. Create a key at app.monid.ai/access/api-keys. It is shown once (`docs/guide/quickstart-api.md`; `api-reference/api-keys/create-an-api-key.md`). Settings tells the user to give it only the `runs:create` scope (`api-reference/runs/start-an-endpoint-run.md`) and an expiry. Scopes have the form `resource:action` (`api-reference/api-keys/list-the-scope-catalog.md`).
3. Paste it once into Settings. Main checks it with `GET /v1/auth/whoami` (`docs/api/overview`), stores it with safeStorage in `keys/monid.bin`, and shows the workspace name. The key never reaches the Host.
4. **Rotation:** paste a new key; main overwrites the file and drops the cached key. **Revocation:** a "Remove key" button deletes the file; the user revokes it at Monid (revoke is `POST /v1/api-keys/{label}/revoke` and "stops working at once", `api-reference/api-keys/revoke-an-api-key.md`; Berberine's key will not have that scope, so the user does it in the dashboard).
5. Spend: Settings links the user to Monid's workspace budget control (period HOUR/DAY/WEEK/MONTH, `api-reference/controls/update-a-workspace-budget-control.md`). Monid has no per-key spend limit (create-an-api-key page has no such field).

## 4. The Monid call in main

- `POST https://api.monid.ai/v1/run`, `Authorization: Bearer <key>`, body `{provider, endpoint, input, maxCost, tag}` (`api-reference/runs/start-an-endpoint-run.md`).
  - `maxCost` from the grant: Monid refuses with 400 `MAX_COST_EXCEEDED` when the estimate is higher, and charges nothing. Per-result endpoints can still end above it (same page).
  - `tag` = widget slug, so runs can be listed per widget (`GET /v1/runs?tag=`).
  - `idempotency-key` header = one id per Host call, so a retry never charges twice (keys last 7 days per workspace, same page).
- 200 = finished (`COMPLETED` or `BLOCKED`). 202 = async: poll `GET /v1/runs/:runId` until a terminal status (`docs/api/run`, `docs/api/runs/get`). Poll interval is not documented (guess: start 1 s, back off to 5 s, stop at the Host call's time limit, then `POST /v1/runs/:runId/stop`, which bills zero for `STOPPED`).
- `COMPLETED` only means the provider answered: check `providerResponse.httpStatus` (`docs/api/runs/get`).
- Error mapping (Monid codes from `api-reference/runs/start-an-endpoint-run.md`). Existing codes are in `DataProviderErrorCode` (`berberine/data-providers/src/types.ts`); reuse them, add only four, one per thing the user can act on:

| Monid | Berberine code | What the user does |
|---|---|---|
| 401, 403 | `key-rejected` (new) | Paste a new key |
| 402 | `wallet-empty` (new) | Top up at Monid |
| 400 `MAX_COST_EXCEEDED`, 200 `BLOCKED` | `spend-limit` (new) | Raise the cap or wait for the budget window |
| `COMPLETED` with provider non-2xx, 502, 410 `ENDPOINT_RETIRED` | `provider-error` (new) | Nothing; the widget shows it failed |
| 429 (honour `Retry-After`) | `rate-limited` (exists) | Wait |
| 408 / `TIMED_OUT`, 500 / `FAILED`, network | `unavailable` (exists) | Try again |
| no key stored | `key-missing` (exists) | Paste a key |

`adapter-failed` stays for Composio only until its own errors get the same table.

Not charged: 408, 502, provider errors, `STOPPED`, 400, 410, 429 (same pages).

## 5. How the slug check gates Monid calls

- Same path as Gmail: a handler gets `w.data`, bound by the widget runtime to the slug and Loader row of the call (`berberine/widgets/src/index.ts`, PR 494). `forWidget(slug, row)` reads the grant (`berberine/data-providers/src/index.ts`).
- The grant record gains, per Monid operation: `{provider, endpoint, maxCostPerRun}`. The consent dialog shows endpoint name and price from the catalog entry.
- Main checks that the operation is in the catalog and that `maxCost` is not above the catalog's cap. Main can't tell which widget asks (broker comment); the Host grant decides that.
- Known limit, unchanged: host code shares the Host process with Cordis plugins (Dec 19), so code that sets out to break the runtime can call the IPC channel itself. The key still never leaves main, and the Monid workspace budget caps the damage.

## 6. What to test

- Broker with a fake `fetch`: each row of the error table; 202 then poll then `COMPLETED`; stop on time limit; idempotency key reused on retry; key never in any answer or log line.
- Key store: safeStorage off refuses; rotate drops cache; remove deletes file.
- Host: widget without grant gets `not-granted`; a row whose id names another slug gets no `w.data`; a new install asks again; a Monid grant never opens a Connect tab; a Composio grant with Gmail already connected does not open one either.
- IPC: a malformed message is ignored by `parseRequest` (broker); a Host that exits mid-call gets no answer and main does not crash.
- One live run against a free Monid endpoint (`tags: free` filter on discover) with a real key, after your yes.

## 7. Out of scope

Agent-side open discover/run, Monid MCP, OAuth, x402, tenants (`X-Monid-Tenant`), Berberine billing its own users, webhooks.

## 8. Open questions (Monid's docs don't answer these)

- Which scope `POST /v1/discover/endpoints` needs (page names none). Only matters for authoring.
- Rate limits: no numbers documented; 429 carries `Retry-After` and `RateLimit-*` headers.
- How long run results are kept: not documented.
- Which Monid endpoints the first widget uses (needed for decision A).
