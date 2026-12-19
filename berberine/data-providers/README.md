# `@berberine/data-providers`

Spike Cordis host plugin that exposes `ctx.dataProviders`: curated, **read-only** named operations backed by a private BYOK Composio adapter.

See [`docs/explore/composio-data-provider/spike-findings.md`](../../docs/explore/composio-data-provider/spike-findings.md).

## Known Limitations and Deferred Work

- The Composio key and the live calls live in Electron main (`apps/desktop/src/berberine-data-broker.ts`); the Host adapter asks it over IPC. A CLI Host has no broker.
- Live Electron consent is injectable; desktop main wiring of the consent dialog is deferred.
- `@composio/core` must become a dependency of the desktop app (not done: it needs an install). Unit tests use the fake adapter.
- Hosted proxy, writes, other toolkits, account picker, background sync, and process-level sandboxing are out of spike scope.
