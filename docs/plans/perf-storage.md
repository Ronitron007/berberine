# Plan for SQLite storage `perf_storage.plan`

This plan implements `docs/specs/perf-storage.md` (v2). Each unit is one PR with a check that can fail. Each unit names a mutant. The check must fail on the mutant.

## State `perf_storage.plan.state`

| Unit | State on 16 December 2026 |
|---|---|
| `perf_storage.migrate` | Merged, [Ronitron007/berberine#324](https://github.com/Ronitron007/berberine/pull/324) |
| `perf_storage.route` | Merged, [Ronitron007/berberine#387](https://github.com/Ronitron007/berberine/pull/387) |
| `perf_storage.docs` | The specs changed in one docs PR. `CLAUDE.md` changes in a second PR. |

## Units `perf_storage.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `perf_storage.migrate` | Implement the pre-startup crash-safe migrator (`$BERBERINE_HOME/storages/widgets.json` -> `widgets.db`) and single-writer host ownership lock before SQLite backend startup: validate `widgets.json` before creating/stamping `widgets.db`, import all four tables (`state`, `program`, `requests`, `windows`) plus a migration marker in one SQLite transaction, rename to `widgets.json.migrated` only after `COMMIT`, and reject a second live writer host on the same `$BERBERINE_HOME` (`perf_storage.migrate`, `perf_storage.concurrency`). | A new check `tools/widgets-storage-migrate.mjs` tests: (1) full 4-table import + migration marker + rename to `widgets.json.migrated`, (2) idempotent second start, (3) corrupt `widgets.json` fails loud without creating/stamping `widgets.db` or renaming, (4) simulated interruption before `COMMIT` retries cleanly on restart, (5) simulated interruption after `COMMIT` before rename detects the marker and preserves SQLite data without double-import, and (6) a second live writer against the same `$BERBERINE_HOME` is refused loudly instead of silently overwriting from a stale snapshot. | Skip validating before creating `widgets.db`, omit the migration marker, rename before `COMMIT`, skip importing `windows`, or disable the single-writer lock. `tools/widgets-storage-migrate.mjs` fails on the corresponding case. | — |
| `perf_storage.route` | Wire the pre-startup migrator + single-writer ownership guard ahead of SQLite startup, add `@deepseek-ai/dsh-storage-sqlite` in `berberine/widgets/package.json` and `berberine/widgets/cordis.patch.yml` (`widgets` -> `sqlite`, `journalMode: 'wal'`, stock `synchronous=FULL`), add `storage-sqlite` to `berberine/trim/rows.host.txt`, replace the `fsp.rename` hook in `tools/widgets-action-replay.mjs` with a test-only async barrier around `KvUnit.putRecord` (`state` for timeout/failure, `requests` for crash-after-state-write) plus a separate real synchronous SQLite overrun check, and verify packaged Electron (`perf_storage.route`, `perf_storage.tests`). | `pnpm run verify-cordis-config`, `node tools/widgets-storage-migrate.mjs`, `node tools/widgets-runtime.mjs`, `node tools/widgets-action-replay.mjs`, `node tools/widgets-install-replay.mjs`, `node tools/widgets-crash-replay.mjs`, `node tools/widgets-windows.mjs`, `node tools/widgets-main.mjs`, `DSH_SMOKE_ROWS=berberine/trim node tools/smoke-desktop.mjs`, a new `tools/widgets-storage-bench.mjs` asserting median write < 1 ms next to a 5 MB sibling widget and `storages/widgets.db` with no `widgets.json`, and `tools/smoke-packaged-app.mjs` on a fresh `package:mac:arm64:unsigned` build. | Revert `routes: { widgets: 'sqlite' }` back to default `json`, or run the migrator after `storage-sqlite` stamps `widgets.db`. `tools/widgets-storage-bench.mjs` or the legacy-profile upgrade check fails. | `perf_storage.migrate` |
| `perf_storage.docs` | Update `docs/specs/widget-fv.md`, `docs/specs/widget-mvp.md`, and `CLAUDE.md` (`head.status` and `head.checks`) to record the SQLite WAL host-crash vs macOS power-cut durability contract, cross-platform note, single-writer lock, and new storage checks (`perf_storage.durability`). | `pnpm run test:docs` and link checks pass; `docs/specs/widget-fv.md` states the host-crash vs macOS abrupt-power-loss durability guarantee of `perf_storage.durability`. | Leave the old two-`fsync` durability claim in `widget-fv.md` while referencing `widgets.db`. Review and doc check fail. | `perf_storage.route` |

## Order `perf_storage.plan.order`

1. `perf_storage.migrate` lands **first** (safe while `widgets` still runs on JSON) so no host ever boots on SQLite without pre-startup migration and single-writer ownership protection.
2. `perf_storage.route` lands **second**, invoking the pre-startup migrator before SQLite opens, enabling `routes: { widgets: 'sqlite' }`, switching replay hooks to `KvUnit.putRecord` + sync overrun testing, and proving Electron `44.7.0` packaging.
3. `perf_storage.docs` closes the spec and updates `CLAUDE.md`.
