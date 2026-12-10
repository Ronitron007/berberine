# Plan for SQLite storage `perf_storage.plan`

This plan implements `docs/specs/perf-storage.md`. Each unit is one PR with a check that can fail. Each unit names a mutant. The check must fail on the mutant.

## Units `perf_storage.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `perf_storage.route` | Wire `@deepseek-ai/dsh-storage-sqlite` in `berberine/widgets/package.json` and `berberine/widgets/cordis.patch.yml` (`widgets` -> `sqlite`, `journalMode: 'wal'`), add `storage-sqlite` to `berberine/trim/rows.host.txt`, and adapt `tools/widgets-action-replay.mjs` slow-write hook from `fsp.rename` to the storage write seam (`perf_storage.route`, `perf_storage.tests`). | `pnpm run verify-cordis-config`, `node tools/widgets-runtime.mjs`, `node tools/widgets-action-replay.mjs`, `node tools/widgets-install-replay.mjs`, `node tools/widgets-crash-replay.mjs`, `node tools/widgets-windows.mjs`, `node tools/widgets-main.mjs`, `DSH_SMOKE_ROWS=berberine/trim node tools/smoke-desktop.mjs`, and a new `tools/widgets-storage-bench.mjs` asserting median write < 1 ms next to a 5 MB sibling widget and that `storages/widgets.db` is created with no `widgets.json`. `tools/smoke-packaged-app.mjs` passes on a fresh `package:mac:arm64:unsigned` build. | Revert `routes: { widgets: 'sqlite' }` back to default `json`. Then `tools/widgets-storage-bench.mjs` sees `widgets.json` created and median write > 5 ms, and fails. | Operator approval of `perf_storage.open` #1 |
| `perf_storage.migrate` | Implement one-time crash-safe migration from `$BERBERINE_HOME/storages/widgets.json` into `widgets.db` before `widgetsDomain` serves routes, renaming to `widgets.json.migrated` only after `COMMIT` (`perf_storage.migrate`). | A new check `tools/widgets-storage-migrate.mjs` tests: (1) full 4-table import (`state`, `program`, `requests`, `windows`) and rename to `widgets.json.migrated`, (2) idempotent second start, (3) corrupt `widgets.json` fails loud without creating `widgets.db` or renaming, and (4) simulated crash after `COMMIT` before rename preserves SQLite state on restart. | Rename `widgets.json` before `COMMIT` or skip importing the `windows` table. Then the migration check fails on the crash-before-commit or missing-window assertion. | `perf_storage.route` |
| `perf_storage.docs` | Update `docs/specs/widget-fv.md`, `docs/specs/widget-mvp.md`, and `CLAUDE.md` (`head.status` and `head.checks`) to record the SQLite WAL durability contract and new storage checks (`perf_storage.durability`). | `pnpm run test:docs` and link checks pass; `docs/specs/widget-fv.md` states the host-crash vs power-cut durability guarantee of `perf_storage.durability`. | Leave the old two-`fsync` durability claim in `widget-fv.md` while referencing `widgets.db`. Review and doc check fail. | `perf_storage.migrate` |

## Order `perf_storage.plan.order`

1. Operator approves `perf_storage.open` (#1 durability tier and #2 `.migrated` backup file).
2. `perf_storage.route` lands first and proves Electron 44.7.0 packaging + replay hooks.
3. `perf_storage.migrate` lands second, guarding upgrades of existing user profiles.
4. `perf_storage.docs` closes the spec and updates `CLAUDE.md`.
