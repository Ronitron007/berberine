# Composio data-provider spike findings `composio_dp_spike`

This file records the spike that adds `@berberine/data-providers` (`ctx.dataProviders`) and an opt-in Gmail demo widget. It is not a product spec. Operator overrides on 2026-12-19: agents and agent-written widgets may request grants (with the same host guardrails), and the demo app is read-only Gmail (`gmail.messages.list`), not Linear.

## Pre-spike checks `composio_dp_spike.pre`

### Widget call and SSE auth `composio_dp_spike.pre.call`

| Claim | Result | Evidence |
|---|---|---|
| `POST /api/widgets/<slug>/call` and `GET /api/widgets/<slug>/stream` are registered in `@berberine/widgets` | Verified | `berberine/widgets/src/index.ts` `addRoutes` |
| Host exact `/api/*` routes require an **owner** peer | Verified | `packages/client/connection/src/rpc-host.ts` returns 403 when `peer.principal.kind !== 'owner'` |
| Desktop owner peer is the `dsh-desktop-session` cookie | Verified | `packages/host/authentication-desktop/src/index.ts`; Electron main injects the cookie in `apps/desktop/src/web-document.ts` |
| Widget pages are origin-isolated as `dsh-app://w-<slug>.widget` | Verified | `apps/desktop/src/berberine-origin.ts` `widgetRoute` only forwards `/api/widgets/<this-slug>/…`; other slug paths → 403 |
| Origin header must match the allowed widget origin on forward | Verified | `apps/desktop/src/web-document.ts` |
| CSP includes `connect-src 'self'` and `frame-ancestors 'none'` | Verified | `WIDGET_CSP` in `berberine-origin.ts` |
| **Gap:** Host handlers do not re-check Origin or slug ownership; any cookie holder can call any slug | Verified | Page routes always set `caller: 'page'`; CLI/smoke hosts use the cookie directly |
| **Gap:** Call attribution is not cryptographic proof that the page belongs to the slug | Verified | Attribution is Electron-forwarder + path slug |

Implication for data providers: do **not** put Composio or secrets on the page call/SSE routes. Keep provider work in the **host half** behind `ctx.dataProviders`, and treat page actions as UI triggers only.

### Caller identity `composio_dp_spike.pre.identity`

| Caller | How it identifies | Notes |
|---|---|---|
| Widget page | URL slug + `/api/widgets/<slug>/call`; host records `caller: 'page'` | Bound only by Electron origin forwarder |
| MCP agent | Bearer token → `agentId`; `widget_call` passes `{ caller: agentId }` | Self-named until `mcp_consent` ships |
| Host-half (agent widget) | Explicit `slug` in `ctx.widgets.register`; Cordis row `berberine-agent-<slug>` | Today injects `widgets` (+ `timer`); this spike adds `dataProviders` for first-party / opted-in rows |
| `PluginBridge` | Not implemented | Deferred; design `bind()` as a normal Cordis service |

`bind()` takes an explicit `RequesterId` (`kind`, `id`, `pluginId`, `sourcePackage`). Consent shows all four. Grants bind to `{requester, pluginId, declared operations, pinned accountId}`.

### Credentials / BYOK `composio_dp_spike.pre.credentials`

| Claim | Result |
|---|---|
| Config must hold a **CredentialRef** (POSIX name), not the secret | Verified — `packages/credentials/credentials` |
| Local store is `$DSH_HOME/.credentials.yaml` mode 0600 | Verified — `credentials-local` |
| Env resolution exists but env is inherited by agent child processes | Verified — precedence file > process env > `.env`; spike resolves only through `ctx.credentials.resolve(credentialRef('COMPOSIO_API_KEY'))` and documents **not** relying on env for agents |
| Record keys use `credentialKey(scope, id)` | Available for later opaque records; spike uses the ref space for the project API key |

### Composio SDK notes `composio_dp_spike.pre.composio`

| Topic | Finding |
|---|---|
| Connect flow | `session.authorize('gmail')` → `redirectUrl` on `connect.composio.dev` → open system browser → `waitForConnection(timeout)` |
| Execute | Session `execute('GMAIL_FETCH_EMAILS', …)` mapped from Berberine op `gmail.messages.list` (GMAIL_LIST_MESSAGES is deprecated upstream) |
| Telemetry | SDK default `allowTracking: true`; live adapter sets `allowTracking: false` |
| Key scopes | Project keys can authorize and execute; do not assume execute-only. Scope empirics deferred |
| Isolation | Superseded by `composio_dp_spike.calls.credentials`: the key lives in Electron main |

## Calls on credentials and identity `composio_dp_spike.calls`

Written by Claude on 2026-12-19 after a read of the code, for the operator to accept or reject.

### The Credentials plugin keeps keys out of config, not away from widget code `composio_dp_spike.calls.credentials`

`ctx.credentials` (`packages/credentials/*`) stores a value under a name in `$DSH_HOME/.credentials.yaml`, mode 0600, with the process environment as a fallback. That keeps keys out of settings files, logs, and UI views. It does not keep a key from code in the Host: `resolve(ref)` has no caller check, the file is readable by the same OS user, and the Host is a plain child Node process (`apps/desktop/src/host-process.ts`, no permission flags, the environment of Electron main). Each widget row and each agent row runs in that process (`berberine/widgets/src/isolation.ts` only names the row for crash blame). An agent with the mode `create` ships host code through `widget_install`. So an agent can read the Composio key with one install: guarding the agents without guarding the code they write does not hold for keys.

Call: the key leaves the Host. Built on the branch `spike/key-broker-main`:

- `apps/desktop/src/berberine-data-broker.ts`: Electron main takes the key from the login shell environment (`BERBERINE_COMPOSIO_KEY`, else `COMPOSIO_API_KEY`), stores it in `$DSH_HOME/berberine/keys/composio.bin` encrypted by `safeStorage`, and removes both names from the environment of main and of the Host. It answers the IPC message `berberine-data` (`authorize`, `open`, `wait`, `gmail.fetch`) and makes each Composio call itself. The Connect Link stays in main too: the Host gets a request id.
- `@berberine/data-providers`: the default adapter asks main (`createMainComposioAdapter`). The package drops `ctx.credentials`, `apiKeyRef`, `resolveApiKey`, the live adapter, the browser opener, and the Connect Link check, which moved to main.

Code in the Host can still ask main for data, since main can not tell which widget in the Host asks; the grants in the Host decide that. A file read gets only the encrypted key: on macOS its Keychain item answers only the app, and another program gets a prompt. The operator should remove the key from the shell profile after the first start, since host code can start a login shell. A key field in the Settings tab of `main` is the later path. `@composio/core` must become a dependency of the desktop app, which needs an install.

### Identity comes from the runtime, not from the caller `composio_dp_spike.calls.identity`

`bind(requester)` let each caller name itself. The spike branch removes it from `ctx.dataProviders`. A handler gets `w.data`, which the widget runtime binds to the slug and the Loader row of the call it runs (`berberine/widgets/src/index.ts` `execute`). The page route and `widget_call` both end there, so one path serves the page and the agents. A row whose id names another slug gets no `w.data`. A grant names the row that the operator allowed, so a new install of the slug asks again (`runtime.ts` `requestGrant`).

This stops honest code from using another widget's grant. It does not stop host code that sets out to break the runtime, because it shares the process.

## What shipped in this spike `composio_dp_spike.ship`

1. **`@berberine/data-providers`** — Cordis service `ctx.dataProviders` with typed catalog (`gmail.messages.list`), `grants.json`, injectable consent + browser, fake/live Composio adapters, `bind()` for first-party widgets, agent widgets, and agents.
2. **`@berberine/widget-composio-gmail-demo`** — disabled by default; Connect / Refresh / Revoke via `ctx.dataProviders`.
3. **Unit tests** with a fake adapter covering allow and denial paths (see package tests).
4. **This findings doc.**

Guardrails enforced in the runtime: read-only named ops only; consent shows caller identity; grant binding to declared ops + pinned `accountId`; Connect Link host allowlist; rate limit + cache; single in-flight grant per requester; revoke stops further reads; no API key / Connect Link / OAuth token in responses, logs (redacted), or `grants.json`.

## Live BYOK test `composio_dp_spike.live`

1. Store the Composio project key as credential ref `COMPOSIO_API_KEY` via `ctx.credentials` / credentials-local (not process env for agent children).
2. Install optional peer: `corepack pnpm add @composio/core --filter @berberine/data-providers` (or workspace equivalent).
3. Enable the demo row: set `disabled: false` on `berberine-widget-composio-gmail-demo` in its patch (or a local overlay).
4. Wire Electron consent with `createElectronConsentPrompt(dialog.showMessageBox)` and `shell.openExternal` as the browser opener (inject into the service config / desktop bridge — not yet wired in this spike).
5. Run the desktop app, open **Gmail (Composio)**, click Connect, complete OAuth in the system browser, then Refresh.
6. Confirm `$DSH_HOME/berberine/data-providers/grants.json` has status `ready` and an `accountId`, and contains no key or Connect Link.

## Deferred `composio_dp_spike.later`

- Hosted Worker / broker that speaks Berberine operations (not a generic Composio proxy)
- Write operations and other providers
- Account picker when multiple Gmail accounts exist (today: hard fail `multiple-accounts`)
- Background sync / triggers
- Process-level sandboxing and PluginBridge
- Closing the cookie-holder gap on Host widget routes (ownership binding gate)
- MCP consent so agent ids are operator-bound
- Desktop main wiring for consent dialog + browser opener + adapter key load on boot

## Checks run `composio_dp_spike.checks`

Recorded in the PR `Check` section: package vitest for `@berberine/data-providers`, and host typecheck for the new packages when `build:artifacts` / project references are available.
