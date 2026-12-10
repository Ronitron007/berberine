# Route widgets domain to SQLite `perf_storage.route`

Read `docs/tasks/README.md` and `docs/specs/perf-storage.md` first. Do not start implementation until the operator approves `perf_storage.open` #1.

## Goal

Move the `widgets` storage domain from `storage-json` (`single` layout) to `@deepseek-ai/dsh-storage-sqlite` (`wal` mode) without modifying upstream `packages/storage/storage-sqlite` or changing any non-widget domain.

## Look Before You Build

`@deepseek-ai/dsh-storage-sqlite` already exists in `packages/storage/storage-sqlite`, and `@deepseek-ai/dsh-storage-domain` already supports per-domain `routes` and automatically injects routed backends (`packages/storage/storage-domain/src/index.ts:218-224`). Reuse both as-is.

## Files in scope

- `berberine/widgets/package.json` — add `@deepseek-ai/dsh-storage-sqlite: workspace:*` to `dependencies`.
- `berberine/widgets/cordis.patch.yml` — insert row `storage-sqlite` (`path: !!js dshHomePath('storages/widgets.db')`, `journalMode: 'wal'`) and patch `storage-domain` with `routes: { widgets: 'sqlite' }`.
- `berberine/trim/rows.host.txt` — add `storage-sqlite` to the kept host row list.
- `berberine/widgets/src/index.ts` — only if a minimal test hook is needed for `tools/widgets-action-replay.mjs` slow-write simulation.
- `tools/widgets-action-replay.mjs` — replace the `fs/promises.rename` slow-disk monkey-patch (lines 240-255) with a slow-write hook on the `widgets` storage write path.
- `tools/widgets-storage-bench.mjs` (new) — assert `storages/widgets.db` exists, `storages/widgets.json` does not exist, and 1,000 small writes alongside a 5 MB sibling state complete with median < 1 ms and 0 dropped writes.

## Skills

Use `cordis` and `widget-state-models` before editing `berberine/widgets/`.

## Checks

Take the machine lock (`head.commands` in `CLAUDE.md`) before running any host or desktop check.

1. `corepack pnpm run build:artifacts`
2. `corepack pnpm run verify-cordis-config`
3. `node tools/widgets-runtime.mjs`
4. `node tools/widgets-action-replay.mjs`
5. `node tools/widgets-install-replay.mjs`
6. `node tools/widgets-crash-replay.mjs`
7. `node tools/widgets-windows.mjs`
8. `node tools/widgets-main.mjs`
9. `node tools/widgets-storage-bench.mjs`
10. `DSH_SMOKE_PROBE=1 DSH_SMOKE_ROWS=berberine/trim node tools/smoke-desktop.mjs`
11. `corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned && node tools/smoke-packaged-app.mjs`

## Mutant

Remove `routes: { widgets: 'sqlite' }` from `berberine/widgets/cordis.patch.yml`. `node tools/widgets-storage-bench.mjs` must fail (detecting `widgets.json` and write latency > 5 ms).
