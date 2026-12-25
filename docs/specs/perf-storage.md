# SQLite storage for widgets `perf_storage`

Route the `widgets` storage domain from whole-file JSON (`storage-json`) to per-row SQLite (`@deepseek-ai/dsh-storage-sqlite`) with a pre-startup crash-safe migration from `widgets.json` and single-writer ownership.

**Revised v2 · 10 December 2026.** Backed by the spike [storage-sqlite-spike.md](../explore/perf/storage-sqlite-spike.md), the roadmap [roadmap.md](../explore/perf/roadmap.md), and Codex's second-opinion review on board `#2` (migration cutover order, single-writer ownership, durability trade-offs, and `KvUnit.putRecord` replay seam). The plan is in [perf-storage.md](../plans/perf-storage.md).

## Built `perf_storage.built`

The units `perf_storage.migrate` and `perf_storage.route` are on `main` ([Ronitron007/berberine#387](https://github.com/Ronitron007/berberine/pull/387), 15 December 2026). The section `perf_storage.today` describes the storage before them. This section records what the code does where the text below is not exact (read, `berberine/widgets/src/storage-*.ts`).

- **The row.** `storage-sqlite` loads `@berberine/widgets/storage-sqlite`, not the stock package. This plugin takes the writer lock, migrates `widgets.json`, opens the stock SQLite backend, and then registers it as `sqlite`. A failed start closes the backend and releases the lock.

- **The lock.** `storages/widgets.writer` is a SQLite file with an exclusive lock of the operating system. A host that crashes loses the lock at once, so no step reclaims it. `storages/widgets.writer.owner` holds only the process ID for the error text.

- **A second host.** A second host on the same data home does not exit. Its log has `writer-held`, its widget service does not start, and its widget routes give 404. The first host continues to write. This also refuses a CLI host next to the desktop app on one data home.

- **The backup.** After the commit, `widgets.json` moves to a stage file `widgets.json.migrating-*`. The migrator compares its hash with the imported bytes and then publishes `widgets.json.migrated`. It never writes over a backup that exists. The stage file goes away last, so the next start can finish a stopped cutover.

- **A conflict.** When an older host wrote `widgets.json` during the cutover, the start gives `legacy-conflict` and keeps both versions. It can keep one in `widgets.json.conflict-*`. Each start refuses until a person compares the files and moves the extra one aside. No recovery step writes over a row in `widgets.db`.

- **A record that cannot be read.** Before the backend opens, the row moves each such record to the table `aside`. Only its own widget stops. The [spec `one_bad_record`](one-bad-record.md) tells the rest.

- **A leftover file.** When the database already has the marker or rows, a `widgets.json` that appears later stays in place. The host logs a warning and uses the database.

- **A downgrade.** An older version does not read `widgets.db`. It finds no `widgets.json`, starts with no widget data, and writes a new `widgets.json`. A later start of the new version ignores that file.

These limits are accepted:

- Two hosts that start in the same millisecond can both get `writer-held`.

- On a disk without hard links, a kill during the backup copy makes the next start fail with the raw error `ENOTSUP`. Move the partial backup aside and start again.

- A person who deletes `widgets.db` starts with no widget data and gets no warning. `widgets.json.migrated` stays.

On `f77bc27e9c`, 1,000 writes next to a 5 MB widget had these times: median 0.0525 ms, p99 0.1593 ms, maximum 18.1 ms (ran, `tools/widgets-storage-bench.mjs`).

## Goal `perf_storage.goal`

Remove the whole-file JSON write bottleneck (`storage.one_chain_one_file`, `storage.saturation`, `storage.writes_dropped`, `storage.big_state_taxes_all`, `storage.request_records`, `storage.pretty_print`, `loop.serialize_whole_domain`, and `refresh.frame_after_fsync` in `docs/explore/perf/problems.md`) without changing the `ctx.widgets` action contract, `commit_at_end` atomicity, or `widget_fv` crash recovery.

## Why today's storage is slow `perf_storage.today`

- `packages/bundle/base/cordis.patch.yml:182-190` mounts `@deepseek-ai/dsh-storage-json` and sets `storage-domain` default `backend: json` (`read`).
- `berberine/widgets/src/index.ts:513-522` defines `widgetsDomain` without `layout`, so it uses `single` layout (`read`).
- Every write to any table (`state`, `program`, `requests`, `windows`) serializes all four tables for every widget on the host event loop and calls `FileHandle.sync()` twice (`packages/storage/storage-json/src/atomic.ts:30,52`), which invokes `F_FULLFSYNC` on macOS (`read`).
- On Electron `44.7.0` (`node 24.21.0`), one small write takes **9.89 ms median / 26.37 ms p99** (~94 writes/s across all widgets) and **16.95 ms median** next to a 5 MB widget (`ran`, `perf_storage_spike.latency`).

## Pre-startup migration from `widgets.json` `perf_storage.migrate`

Existing profiles store widget state, programs, request receipts, and window placement in `$BERBERINE_HOME/storages/widgets.json`. **Migration MUST land before and run before the SQLite backend opens `widgets.db`.**

Why route-first fails (reproduced in review `#2`): `@deepseek-ai/dsh-storage-sqlite` creates and stamps `widgets.db` during backend startup, before `storageDomain.open(widgetsDomain)` runs. If routing lands before migration, or if the migrator runs after backend startup, the importer sees a populated/stamped DB and strands legacy `widgets.json` widgets.

1. **When migration runs:** Before `@deepseek-ai/dsh-storage-sqlite` opens or stamps `widgets.db` and before any widget plugin can write.
2. **Preconditions and validation (before touching SQLite):**
   - Legacy file path: `join(dshHomePath('storages'), 'widgets.json')`.
   - Target DB path: `join(dshHomePath('storages'), 'widgets.db')`.
   - If `widgets.json` does not exist, skip migration and start SQLite normally.
   - If `widgets.db` already exists and carries the migration marker (or an already-populated `widgets` unit with no pending migration), do **not** overwrite SQLite data; log a warning if a leftover `widgets.json` still exists and leave both files untouched.
   - Parse and validate `widgets.json` **before** opening or creating `widgets.db` (`unit.name === 'widgets'`, `unit.version === 1`, tables `state`, `program`, `requests`, `windows`). If `widgets.json` is malformed or fails schema validation, fail loud with a clear diagnostic, do **not** create or stamp `widgets.db`, and do **not** rename `widgets.json`.
3. **Single-transaction atomic import:**
   - Open/initialize `widgets.db` and import **all four tables** (`state`, `program`, `requests`, `windows`) **plus a migration marker** (recording legacy source hash/timestamp) inside **one** SQLite transaction (`BEGIN IMMEDIATE ... COMMIT`) before widgets can write.
   - Only **after** `COMMIT` succeeds, rename `widgets.json` → `widgets.json.migrated` so the original bytes remain as an inspectable backup and subsequent starts skip migration.
4. **Crash mid-migration (both interruption points must be tested):**
   - Interruption **before `COMMIT`**: SQLite rolls back cleanly; no migration marker exists; `widgets.json` is still in place; next start retries cleanly.
   - Interruption **after `COMMIT` and before `rename`**: `widgets.db` already holds all four tables and the migration marker; next start detects the marker, does not double-import, preserves committed SQLite data, and handles the leftover `widgets.json` safely without clobbering `widgets.db`.

## Single-writer ownership `perf_storage.concurrency`

Stock `storage-sqlite` uses `busy_timeout = 0`, which rejects simultaneous writes with `SQLITE_BUSY`, **but does not stop two separate host processes sharing one `$BERBERINE_HOME` from silently overwriting each other's widget state from stale in-memory snapshots** (reproduced in review `#2`: two non-overlapping writes from two hosts both succeeded and the second silently overwrote the first).

- **Rule:** Enforce single-writer host ownership for the widgets storage directory (an exclusive host lock/ownership file tied to live process identity, acquired before migration and before opening `widgets.db`, released on clean shutdown, and safely reclaimed only when the recorded owner process is dead).
- If a second live host process attempts to start against the same `$BERBERINE_HOME` widgets storage, fail loud at startup with an actionable diagnostic instead of opening a second writer against `widgets.db`.
- Keep `busy_timeout = 0` on stock `@deepseek-ai/dsh-storage-sqlite`; do not add silent cross-process retries.

## Composition and routing `perf_storage.route`

Depends on `perf_storage.migrate` landing first.

- Add `@deepseek-ai/dsh-storage-sqlite` (`workspace:*`) to `berberine/widgets/package.json` `dependencies`.
- Invoke the pre-startup migrator and single-writer ownership guard **before** `storage-sqlite` opens/stamps `widgets.db`.
- In `berberine/widgets/cordis.patch.yml`:
  - Insert row `storage-sqlite` (`@deepseek-ai/dsh-storage-sqlite`) with:
    - `path: !!js dshHomePath('storages/widgets.db')`
    - `journalMode: 'wal'`
  - Patch row `storage-domain` to add `routes: { widgets: 'sqlite' }`.
- Keep `backend: json` as the default for all non-widget domains (`settings`, etc.), so unrelated DSH domains do not change.
- Update `berberine/trim/rows.host.txt` to include `storage-sqlite` so `DSH_SMOKE_ROWS=berberine/trim` matches the live host row set.
- Because `packages/storage/storage-domain/src/index.ts:218-224` injects every backend named in `config.routes` before providing `storageDomain`, `storage-sqlite` is guaranteed ready before `berberine-widgets` calls `ctx.storageDomain.open(widgetsDomain)` (`read`).

## Durability contract and cross-platform behavior `perf_storage.durability`

Stock `@deepseek-ai/dsh-storage-sqlite` with `journalMode: 'wal'` runs with `PRAGMA synchronous = FULL` (`2`) and `PRAGMA fullfsync = OFF` (`0`), calling POSIX `fsync()` / Windows `FlushFileBuffers()` on WAL commit (`ran`, `perf_storage_spike.defaults`).

| Property | Today (`storage-json`) | Stock `storage-sqlite` (`wal`, `synchronous=FULL`) |
|---|---|---|
| Host process crash (`SIGKILL`, watchdog, OOM) | Durable | **Durable** |
| Abrupt OS power loss / kernel panic (macOS) | Durable (`F_FULLFSYNC` x 2) | **Recent acknowledged commits in disk write cache may roll back** (`fsync` without `F_FULLFSYNC`); DB stays uncorrupted |
| Linux / Windows commits | Whole-file JSON + 2x flush | Bundled `node:sqlite` (zero native addons); real `fsync()`/`FlushFileBuffers()` per commit (slower than macOS APFS, still avoids whole-file JSON rewrite) |
| Median small write (Electron `44.7.0`, macOS) | 9.89 ms | **0.048 ms** (~200x faster) |
| p99 / max over 2,500 writes (macOS) | 26.37 ms | **0.185 ms / 0.696 ms** (0 spikes > 5 ms) |
| Small write next to 5 MB widget (macOS) | 16.95 ms | **< 0.1 ms** |
| Upstream DSH package edits required | — | **Zero** |

- **Adopted durability tier:** Stock `@deepseek-ai/dsh-storage-sqlite` (`wal`, `synchronous=FULL`, `fullfsync=OFF`) for **host-crash survival**. Every acknowledged commit survives host crash and restart (`widget_fv`, `commit_at_end`, `requestId` replay). On macOS, abrupt OS power loss can roll back recent acknowledged commits that have not been flushed past the drive write cache without corrupting the database.
- **Why `synchronous=NORMAL` + `checkpoint_fullfsync=ON` is rejected:** `checkpoint_fullfsync` only strengthens WAL checkpoints (every ~1,000 pages), still leaves a rollback window between checkpoints, introduces 11–24 ms checkpoint spikes (`perf_storage_spike.variants`), and requires editing upstream `packages/storage/storage-sqlite`.
- **Cross-platform note:** `node:sqlite` ships inside Electron `44.7.0` / Node 24 on macOS, Linux, and Windows. If Linux or Windows benchmarks later show per-commit `fsync()`/`FlushFileBuffers()` stalls under `synchronous=FULL`, adding an optional `synchronous: 'normal'` config field on `dsh-storage-sqlite` is a clean follow-up.
- Document this exact host-crash vs power-cut contract in `docs/specs/widget-fv.md` and `docs/specs/widget-mvp.md`.

## Replay seam and packaging checks `perf_storage.tests`

- **`tools/widgets-action-replay.mjs` (async barrier on `KvUnit.putRecord`):**
  - Replace the JSON-only `fs/promises.rename` monkey-patch (`lines 240-255`) with a **test-only async barrier around `KvUnit.putRecord`, placed after the widget commit point**:
    - Target table `state` to simulate commit timeout (`timeout-after-write`, `late`, `overlap`, `lateCall`) and commit storage failure (`handler-error`, `failCall`).
    - Target table `requests` to simulate a host crash **after** the `state` write lands and **before** the `requestId` receipt is stored (`crash` replay).
- **Real synchronous SQLite overruns (separate check):**
  - Review `#2` reproduced on packaged Electron that a real synchronous SQLite statement crossing an action's `timeoutMs` finishes before the JavaScript timeout timer fires.
  - Test real synchronous SQLite overruns in a dedicated case so both the async barrier seam and synchronous SQLite blocking semantics are verified explicitly.
- **Packaged app (`berberine.app`):**
  - `package:mac:arm64:unsigned` and `tools/smoke-packaged-app.mjs` must verify `@deepseek-ai/dsh-storage-sqlite` is bundled in the runtime closure and `widgets.db` opens cleanly under `ELECTRON_RUN_AS_NODE=1`.

## Acceptance `perf_storage.acceptance`

- A host starting on a profile with a legacy `widgets.json` validates before touching SQLite, imports all four tables (`state`, `program`, `requests`, `windows`) plus a migration marker in one transaction before widgets can write, renames `widgets.json` → `widgets.json.migrated`, and preserves every widget's state revision, program, requests, and window placement across restarts.
- A host starting with a corrupt `widgets.json` fails loud without creating/stamping `widgets.db` or renaming `widgets.json`.
- Interruption before `COMMIT` retries cleanly on next start; interruption after `COMMIT` and before rename detects the migration marker and preserves SQLite data without double-importing.
- A second live host process targeting the same `$BERBERINE_HOME` widgets storage is rejected loudly by the single-writer ownership guard instead of silently overwriting state from a stale snapshot.
- A fresh host creates `$BERBERINE_HOME/storages/widgets.db` (WAL) and creates no `widgets.json`.
- 1,000 sequential small widget writes under Electron `44.7.0` complete with median write latency < 1 ms and 0 dropped writes (even alongside a 5 MB sibling widget state).
- `tools/widgets-storage-migrate.mjs`, `tools/widgets-storage-bench.mjs`, `tools/widgets-runtime.mjs`, `tools/widgets-action-replay.mjs` (both `KvUnit.putRecord` barrier cases and real synchronous SQLite overrun check), `tools/widgets-install-replay.mjs`, `tools/widgets-crash-replay.mjs`, `tools/widgets-windows.mjs`, `tools/widgets-main.mjs`, `DSH_SMOKE_ROWS=berberine/trim`, `DSH_SMOKE_MAIN=1`, and `tools/smoke-packaged-app.mjs` all pass.
