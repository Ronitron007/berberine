# Route widgets domain to SQLite `perf_storage.route`

Read `docs/tasks/README.md` and `docs/specs/perf-storage.md` (v2) first. Depends on `perf_storage.migrate` merging first.

## Goal

Wire the pre-startup migrator and single-writer ownership lock ahead of SQLite backend startup, route the `widgets` storage domain from `storage-json` (`single` layout) to stock `@deepseek-ai/dsh-storage-sqlite` (`wal`, `synchronous=FULL`) without editing upstream `packages/storage/storage-sqlite`, and adapt replay tests to SQLite.

## Look Before You Build

- `@deepseek-ai/dsh-storage-sqlite` already exists in `packages/storage/storage-sqlite`, and `@deepseek-ai/dsh-storage-domain` already supports per-domain `routes` and automatically injects routed backends (`packages/storage/storage-domain/src/index.ts:218-224`). Reuse both as-is.
- Reuse the pre-startup migrator and single-writer ownership guard shipped in `perf_storage.migrate` (`berberine/widgets/src/storage-migrate.ts`) so migration runs **before** `storage-sqlite` opens/stamps `widgets.db`.

## Files in scope

- `berberine/widgets/package.json` — add `@deepseek-ai/dsh-storage-sqlite: workspace:*` to `dependencies`.
- `berberine/widgets/cordis.patch.yml` — run the pre-startup migrator/ownership guard before SQLite opens, insert row `storage-sqlite` (`path: !!js dshHomePath('storages/widgets.db')`, `journalMode: 'wal'`), and patch `storage-domain` with `routes: { widgets: 'sqlite' }`.
- `berberine/trim/rows.host.txt` — add `storage-sqlite` (and pre-startup migrator row if modeled as a row) to the kept host row list.
- `tools/widgets-action-replay.mjs` — replace the `fs/promises.rename` slow-disk monkey-patch (lines 240-255) with a **test-only async barrier around `KvUnit.putRecord`, after the widget commit point**: target table `state` for timeout/failure (`late`, `overlap`, `lateCall`, `failCall`) and table `requests` for crash-after-state-write (`crash`). Also add a **separate check for real synchronous SQLite statement overruns** crossing the action deadline.
- `tools/widgets-storage-bench.mjs` (new) — assert `storages/widgets.db` exists, `storages/widgets.json` does not exist, a legacy `widgets.json` profile upgrades cleanly on real host boot, and 1,000 small writes alongside a 5 MB sibling state complete with median < 1 ms and 0 dropped writes.

## Skills

Use `cordis` and `widget-state-models` before editing `berberine/widgets/`.

## Checks

Take the machine lock (`head.commands` in `CLAUDE.md`) and check `smoke-queue` before running any desktop app smoke check.

1. `corepack pnpm run build:artifacts`
2. `corepack pnpm run build:check`
3. `corepack pnpm run verify-cordis-config`
4. `node tools/widgets-storage-migrate.mjs`
5. `node tools/widgets-runtime.mjs`
6. `node tools/widgets-action-replay.mjs`
7. `node tools/widgets-install-replay.mjs`
8. `node tools/widgets-crash-replay.mjs`
9. `node tools/widgets-windows.mjs`
10. `node tools/widgets-main.mjs`
11. `node tools/widgets-storage-bench.mjs`
12. `DSH_SMOKE_PROBE=1 DSH_SMOKE_ROWS=berberine/trim node tools/smoke-desktop.mjs`
13. `corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned && node tools/smoke-packaged-app.mjs`

## Mutant

Remove `routes: { widgets: 'sqlite' }` from `berberine/widgets/cordis.patch.yml`, or run the migrator after `storage-sqlite` stamps `widgets.db`. `node tools/widgets-storage-bench.mjs` must fail (detecting `widgets.json`, write latency > 5 ms, or stranded legacy widgets).
