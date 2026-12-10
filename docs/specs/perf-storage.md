# SQLite storage for widgets `perf_storage`

Route the `widgets` storage domain from whole-file JSON (`storage-json`) to per-row SQLite (`@deepseek-ai/dsh-storage-sqlite`) with a one-time crash-safe migration from `widgets.json`.

**Proposed · 10 December 2026.** Backed by the spike [storage-sqlite-spike.md](../explore/perf/storage-sqlite-spike.md) and the roadmap [roadmap.md](../explore/perf/roadmap.md). The plan is in [perf-storage.md](../plans/perf-storage.md).

## Goal `perf_storage.goal`

Remove the whole-file JSON write bottleneck (`storage.one_chain_one_file`, `storage.saturation`, `storage.writes_dropped`, `storage.big_state_taxes_all`, `storage.request_records`, `storage.pretty_print`, `loop.serialize_whole_domain`, and `refresh.frame_after_fsync` in `docs/explore/perf/problems.md`) without changing the `ctx.widgets` action contract, `commit_at_end` atomicity, or `widget_fv` crash recovery.

## Why today's storage is slow `perf_storage.today`

- `packages/bundle/base/cordis.patch.yml:182-190` mounts `@deepseek-ai/dsh-storage-json` and sets `storage-domain` default `backend: json` (`read`).
- `berberine/widgets/src/index.ts:513-522` defines `widgetsDomain` without `layout`, so it uses `single` layout (`read`).
- Every write to any table (`state`, `program`, `requests`, `windows`) serializes all four tables for every widget on the host event loop and calls `FileHandle.sync()` twice (`packages/storage/storage-json/src/atomic.ts:30,52`), which invokes `F_FULLFSYNC` on macOS (`read`).
- On Electron `44.7.0` (`node 24.21.0`), one small write takes **9.89 ms median / 26.37 ms p99** (~94 writes/s across all widgets) and **16.95 ms median** next to a 5 MB widget (`ran`, `perf_storage_spike.latency`).

## Composition and routing `perf_storage.route`

- Add `@deepseek-ai/dsh-storage-sqlite` (`workspace:*`) to `berberine/widgets/package.json` `dependencies`.
- In `berberine/widgets/cordis.patch.yml`:
  - Insert row `storage-sqlite` (`@deepseek-ai/dsh-storage-sqlite`) with:
    - `path: !!js dshHomePath('storages/widgets.db')`
    - `journalMode: 'wal'`
  - Patch row `storage-domain` to add `routes: { widgets: 'sqlite' }`.
- Keep `backend: json` as the default for all non-widget domains (`settings`, etc.), so unrelated DSH domains do not change.
- Update `berberine/trim/rows.host.txt` to include `storage-sqlite` so `DSH_SMOKE_ROWS=berberine/trim` matches the live host row set.
- Because `packages/storage/storage-domain/src/index.ts:218-224` injects every backend named in `config.routes` before providing `storageDomain`, `storage-sqlite` is guaranteed ready before `berberine-widgets` calls `ctx.storageDomain.open(widgetsDomain)` (`read`).

## Durability contract `perf_storage.durability`

Stock `@deepseek-ai/dsh-storage-sqlite` with `journalMode: 'wal'` runs with `PRAGMA synchronous = FULL` (`2`) and `PRAGMA fullfsync = OFF` (`0`), calling POSIX `fsync()` on WAL commit (`ran`, `perf_storage_spike.defaults`).

| Property | Today (`storage-json`) | Stock `storage-sqlite` (`wal`) |
|---|---|---|
| Host process crash (`SIGKILL`, watchdog, OOM) | Durable | Durable |
| Sudden OS power loss / kernel panic | Durable (`F_FULLFSYNC` x 2) | Last WAL frames in disk write cache may be lost on macOS (`fsync` without `F_FULLFSYNC`) |
| Median small write (Electron `44.7.0`) | 9.89 ms | **0.048 ms** (~200x faster) |
| p99 / max over 2,500 writes | 26.37 ms | **0.185 ms / 0.696 ms** (0 spikes > 5 ms) |
| Small write next to 5 MB widget | 16.95 ms | **< 0.1 ms** |
| Upstream DSH package edits required | — | **Zero** |

**Proposed rule:** Accept stock `@deepseek-ai/dsh-storage-sqlite` (`wal`, default pragmas) as the durability contract for widgets: every acknowledged commit survives host crash and restart (`widget_fv`, `commit_at_end`, `requestId` replay), while sudden OS power cut may roll back the most recent uncommitted disk-cache frames without corrupting the database. Document this exact guarantee in `docs/specs/widget-fv.md` and `docs/specs/widget-mvp.md`.

## One-time migration from `widgets.json` `perf_storage.migrate`

Existing profiles store widget state, programs, request receipts, and window placement in `$BERBERINE_HOME/storages/widgets.json`. Migration must preserve every record without silent loss.

1. **When migration runs:** Before `berberine-widgets` opens `widgetsDomain` (or in a small helper called inside `berberine-widgets` before `ctx.storageDomain.open(widgetsDomain)`).
2. **Preconditions:**
   - Legacy file path: `join(dshHomePath('storages'), 'widgets.json')`.
   - Target DB path: `join(dshHomePath('storages'), 'widgets.db')`.
   - If `widgets.json` does not exist, skip migration and open `widgetsDomain` normally.
   - If `widgets.db` already has the `widgets` row in `units` with any records (or a migration marker), do **not** overwrite SQLite data; log a warning if a leftover `widgets.json` still exists and leave both files untouched.
3. **Atomic import:**
   - Parse and validate `widgets.json` using the `storage-json` format (`unit.name === 'widgets'`, `unit.version === 1`, tables `state`, `program`, `requests`, `windows`).
   - If `widgets.json` is malformed or fails schema validation, fail loud with a clear diagnostic and do **not** create or stamp `widgets.db` and do **not** rename `widgets.json`.
   - Open `widgets.db` (or write through the opened domain before serving routes) and insert all records from all four tables in **one** SQLite transaction (`BEGIN IMMEDIATE ... COMMIT`).
   - Only **after** `COMMIT` succeeds, rename `widgets.json` → `widgets.json.migrated` so the original bytes remain as a backup and the next start skips migration.
4. **Crash mid-migration:**
   - Crash before `COMMIT`: SQLite rolls back; `widgets.json` is still in place; next start retries cleanly.
   - Crash after `COMMIT` and before `rename`: `widgets.db` already holds the committed data; next start detects the populated `widgets` unit, does not double-import, and preserves data.

## Concurrent writers `perf_storage.concurrency`

Stock `storage-sqlite` sets `busy_timeout = 0`: a second host process attempting a concurrent write against the same `BERBERINE_HOME` fails immediately with `SQLITE_BUSY` (`errcode: 5`) instead of silently overwriting the other host's state (`ran`, `perf_storage_spike.findings`). Single-writer ownership across multiple hosts stays in the separate ownership design (`docs/explore/reviews/design-workarounds.md` #1); this spec does not add silent cross-process retries.

## Test and packaging adjustments `perf_storage.tests`

- **`tools/widgets-action-replay.mjs`:** Today lines `240-255` simulate a slow disk by wrapping `fs/promises.rename` (`read`). Under SQLite, replace that hook with an async delay wrapper around the `widgets` storage domain write seam (or test-only write delay hook in `berberine/widgets`) so the `late`, `overlap`, `lateCall`, and `failCall` replay cases still exercise in-flight commit timeouts identically.
- **Packaged app (`Berberine.app`):** `package:mac:arm64:unsigned` and `tools/smoke-packaged-app.mjs` must verify `@deepseek-ai/dsh-storage-sqlite` is bundled in the runtime closure and `widgets.db` opens cleanly under `ELECTRON_RUN_AS_NODE=1`.

## Acceptance `perf_storage.acceptance`

- A fresh host creates `$BERBERINE_HOME/storages/widgets.db` (WAL) and creates no `widgets.json`.
- A host starting on a profile with a legacy `widgets.json` imports all four tables (`state`, `program`, `requests`, `windows`), renames `widgets.json` → `widgets.json.migrated`, and preserves every widget's state revision, program, and window placement across restarts.
- A host starting with a corrupt `widgets.json` fails loud without creating a partial `widgets.db` or renaming `widgets.json`.
- 1,000 sequential small widget writes under Electron `44.7.0` complete with median write latency < 1 ms and 0 dropped writes (even alongside a 5 MB sibling widget state).
- `tools/widgets-runtime.mjs`, `tools/widgets-action-replay.mjs`, `tools/widgets-install-replay.mjs`, `tools/widgets-crash-replay.mjs`, `tools/widgets-windows.mjs`, `tools/widgets-main.mjs`, `DSH_SMOKE_ROWS=berberine/trim`, `DSH_SMOKE_MAIN=1`, and `tools/smoke-packaged-app.mjs` all pass.

## Open decisions for the operator `perf_storage.open`

1. **Durability tier:** Confirm stock `dsh-storage-sqlite` (`wal`, `synchronous=FULL`, `fullfsync=0` — 0.048 ms p50, zero upstream package edits, host-crash durable, power-cut may lose last disk-cache frames) vs adding a `checkpointFullfsync` option (`synchronous=NORMAL` + `checkpoint_fullfsync=ON` — 0.010 ms p50 with 11–24 ms checkpoint spikes every 1,000 pages, requires touching upstream `packages/storage/storage-sqlite`). **Recommendation:** stock `dsh-storage-sqlite` (zero upstream edits, zero > 1 ms spikes over 2,500 writes).
2. **Legacy backup file:** Confirm renaming `widgets.json` → `widgets.json.migrated` after verified SQLite commit (keeps an inspectable backup on disk).
