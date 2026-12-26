# `@berberine/data-providers`

Spike Cordis host plugin that exposes `ctx.dataProviders`: curated, **read-only** named operations backed by a private BYOK Composio adapter.

See [`docs/explore/composio-data-provider/spike-findings.md`](../../docs/explore/composio-data-provider/spike-findings.md).

## Known Limitations and Deferred Work

- Live Electron consent and system-browser opener are injectable; desktop main wiring is deferred.
- `@composio/core` is an optional peer; unit tests use the fake adapter.
- Hosted proxy, writes, other toolkits, account picker, background sync, and process-level sandboxing are out of spike scope.
