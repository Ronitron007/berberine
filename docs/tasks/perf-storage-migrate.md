# Pre-startup SQLite migration and single-writer ownership `perf_storage.migrate`

Read `docs/tasks/README.md` and `docs/specs/perf-storage.md` (v2) first. This unit lands **before** `perf_storage.route` so no host can ever enable SQLite routing before crash-safe migration and single-writer protection are in place.

## Goal

Build and test the standalone pre-startup `widgets.json` → `widgets.db` migrator and single-writer host ownership lock for the `widgets` storage directory, without changing the active storage route yet (`widgets` remains on `storage-json` until `perf_storage.route`).

## Look Before You Build

- Read `packages/storage/storage-json/src/single-unit.ts` and `packages/storage/storage-sqlite/src/schema.ts` + `packages/storage/storage-sqlite/src/unit.ts` so the migrator writes the exact `units` / `kv_records` schema expected by `@deepseek-ai/dsh-storage-sqlite` (zero upstream package edits).
- Read `apps/desktop/src/profile-lock.ts` for existing live-owner lock patterns in this repo.
- Why pre-startup matters (review `#2`): `@deepseek-ai/dsh-storage-sqlite` creates and stamps `widgets.db` before `storageDomain.open(widgetsDomain)` runs. Validating `widgets.json` before creating/stamping `widgets.db` and importing all four tables + a migration marker in one transaction guarantees legacy widgets are never stranded.

## Requirements

1. **Validate before touching SQLite:**
   - Parse and validate `$BERBERINE_HOME/storages/widgets.json` (`unit.name === 'widgets'`, `unit.version === 1`, tables `state`, `program`, `requests`, `windows`).
   - On malformed JSON or schema failure, throw a clear error, create/stamp **no** `widgets.db`, and do **not** rename `widgets.json`.
2. **Single-transaction atomic import:**
   - If `widgets.db` already holds the migration marker (or an already-populated `widgets` unit), skip import and log a warning if a leftover `widgets.json` exists.
   - Otherwise, open/initialize `widgets.db` and insert all records from `state`, `program`, `requests`, and `windows` **plus a migration marker** inside **one** SQLite transaction (`BEGIN IMMEDIATE ... COMMIT`).
   - Only **after** `COMMIT` succeeds, rename `widgets.json` → `widgets.json.migrated`.
3. **Single-writer host ownership guard:**
   - Acquire an exclusive ownership lock for the widgets storage directory tied to live process identity (PID + start time or OS file lock), failing loud if another live host process holds it, reclaiming cleanly if the owner process is dead, and releasing on clean disposal.

## Files in scope

- `berberine/widgets/src/storage-migrate.ts` (new) — pre-startup `widgets.json` → `widgets.db` migrator (validation, single-transaction 4-table + marker import, post-commit `.migrated` rename) and single-writer host ownership guard.
- `berberine/widgets/tsconfig.host.json` — add `src/storage-migrate.ts` to `files`.
- `berberine/widgets/src/index.ts` — export the migrator / ownership guard helper (not yet switching the route).
- `tools/widgets-storage-migrate.mjs` (new) — standalone verification script covering all 6 cases below.

## Skills

Use `cordis` and `widget-state-models` before editing `berberine/widgets/`.

## Checks

1. `corepack pnpm run build:artifacts`
2. `corepack pnpm run build:check`
3. `node tools/widgets-storage-migrate.mjs` verifying:
   - full 4-table import (`state`, `program`, `requests`, `windows`) + migration marker + rename to `widgets.json.migrated`, readable via `SqliteStorageBackend`,
   - idempotent second run (no-op, preserves data),
   - corrupt `widgets.json` fails loud without creating/stamping `widgets.db` or renaming `widgets.json`,
   - simulated interruption before `COMMIT` rolls back cleanly and succeeds on retry,
   - simulated interruption after `COMMIT` before rename sees the marker on restart and does not double-import or clobber new SQLite writes,
   - second concurrent live writer against the same `$BERBERINE_HOME` is rejected loudly instead of silently overwriting from a stale snapshot.
4. `node tools/name-check.mjs`

## Mutant

Skip validating before creating `widgets.db`, omit the migration marker, rename `widgets.json` before `COMMIT`, skip importing `windows`, or disable the single-writer ownership lock. `node tools/widgets-storage-migrate.mjs` must fail.
