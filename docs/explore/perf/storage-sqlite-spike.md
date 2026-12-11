# SQLite storage spike for widgets `perf_storage_spike`

10 December 2026

This note records the spike that tests `@deepseek-ai/dsh-storage-sqlite` for the `widgets` domain on the real Electron 44.7.0 runtime (`Node 24.21.0`, SQLite `3.53.4`) and on Node `24.8.0` (SQLite `3.50.4`). It supplies the measured facts for [docs/specs/perf-storage.md](../../specs/perf-storage.md).

Each claim has a label. "Ran" means a script on this Mac produced the number. "Read" means the source file states it.

## How the spike ran `perf_storage_spike.method`

- Base revision: `origin/main` `4c3d764f4e`.
- Machine: Apple M1 Pro, macOS APFS.
- Runtimes tested:
  - Electron `44.7.0` in Node mode (`ELECTRON_RUN_AS_NODE=1`, reporting `node 24.21.0`, SQLite `3.53.4`, zero `ExperimentalWarning`).
  - System Node `24.8.0` (SQLite `3.50.4`, prints `ExperimentalWarning: SQLite is an experimental feature`).
- Real workspace packages imported from built `lib/index.js`: `@deepseek-ai/dsh-storage-json` (`JsonStorageBackend`) and `@deepseek-ai/dsh-storage-sqlite` (`SqliteStorageBackend`).
- No desktop app instance or smoke lock was used.

## Stock pragma defaults in `@deepseek-ai/dsh-storage-sqlite` `perf_storage_spike.defaults`

Opening a database through `SqliteStorageBackend({ path, journalMode: 'wal' })` (`packages/storage/storage-sqlite/src/schema.ts:76-80`) leaves these effective SQLite pragmas (ran, Electron `44.7.0`):

| Pragma | Value | Meaning |
|---|---|---|
| `journal_mode` | `wal` | Write-ahead log active |
| `synchronous` | `2` (`FULL`) | SQLite default; calls POSIX `fsync()` on WAL commit |
| `fullfsync` | `0` (`OFF`) | Does not call macOS `fcntl(F_FULLFSYNC)` on each write |
| `checkpoint_fullfsync` | `0` (`OFF`) | Does not call `F_FULLFSYNC` on WAL checkpoint |
| `wal_autocheckpoint` | `1000` | Auto-checkpoints every 1,000 WAL pages (~4 MB) |
| `busy_timeout` | `0` | Second writer rejects immediately with `SQLITE_BUSY` (`errcode: 5`) |
| `foreign_keys` | `1` | Enforced |

## Measured write latency on Electron `44.7.0` `perf_storage_spike.latency`

### Storage backend comparison (ran, Electron `44.7.0`)

| Case | Writes | Median | p95 | p99 | Max | Writes/s |
|---|---:|---:|---:|---:|---:|---:|
| `storage-json` `single` (small write, today) | 60 | 9.89 ms | 16.68 ms | 26.37 ms | 26.37 ms | 94 |
| `storage-json` `single` (small write next to 5 MB widget) | 20 | 16.95 ms | 28.06 ms | 28.06 ms | 28.06 ms | 55 |
| `storage-json` `per-record` (small write next to 5 MB widget) | 40 | 23.88 ms | 32.41 ms | 55.56 ms | 55.56 ms | 48 |
| Stock `storage-sqlite` (`wal`, `synchronous=FULL`, `fullfsync=0`) | 80 | 0.078 ms | 0.227 ms | 0.595 ms | 0.595 ms | 10,181 |
| SQLite `wal`, `synchronous=NORMAL`, `checkpoint_fullfsync=ON` (small) | 2,500 | 0.017 ms | 0.035 ms | 0.127 ms | 24.54 ms | 19,700 |
| SQLite `wal`, `synchronous=NORMAL`, `checkpoint_fullfsync=ON` (next to 5 MB) | 500 | 0.011 ms | 0.017 ms | 0.040 ms | 21.30 ms | 18,074 |

### Durability tiers over sustained bursts (ran, Electron `44.7.0`)

| Tier (2,500 writes except `fullfsync=ON` at 60) | `synchronous` | `fullfsync` | `checkpoint_fullfsync` | Median | p99 | Max | Spikes > 5 ms | Writes/s |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Stock `dsh-storage-sqlite` (unmodified) | `2` (`FULL`) | `0` | `0` | 0.048 ms | 0.185 ms | 0.696 ms | 0 | 18,490 |
| `wal` + `synchronous=FULL` + `fullfsync=ON` | `2` (`FULL`) | `1` | `0` | 4.179 ms | 10.325 ms | 10.325 ms | 11 / 60 | 221 |
| `wal` + `synchronous=NORMAL` + `checkpoint_fullfsync=ON` | `1` (`NORMAL`) | `0` | `1` | 0.010 ms | 0.039 ms | 11.313 ms | 3 / 2,500 | 41,153 |
| `wal` + `synchronous=NORMAL` + `checkpoint_fullfsync=OFF` | `1` (`NORMAL`) | `0` | `0` | 0.010 ms | 0.044 ms | 2.148 ms | 0 | 73,385 |

## Key findings `perf_storage_spike.findings`

1. **Why `storage-json` is ~10 ms/write on macOS (read + ran):** `packages/storage/storage-json/src/atomic.ts:30,52` calls `handle.sync()` twice per write (temp file + parent directory). On macOS, libuv's `uv_fs_fsync` calls `fcntl(fd, F_FULLFSYNC)` (~4–5 ms each).
2. **Stock `@deepseek-ai/dsh-storage-sqlite` already achieves ~200x faster writes with zero package edits (ran):** On macOS APFS, stock `dsh-storage-sqlite` (`WAL`, `synchronous=FULL`, `fullfsync=0`) calls POSIX `fsync()` instead of `F_FULLFSYNC`. It hits **0.048 ms median / 0.185 ms p99 / 0.696 ms max across 2,500 writes** with **zero** spikes over 5 ms, survives every host process crash (`SIGKILL`, watchdog kill, OOM), and requires **zero edits to upstream `packages/storage/storage-sqlite`**.
3. **Why `fullfsync=ON` per write was rejected in `perf_roadmap` (ran):** Because `node:sqlite`'s `DatabaseSync` is synchronous on the JS thread, `fullfsync=ON` stalls the host event loop for **4.2–10.3 ms on every single write** (221 writes/s).
4. **WAL auto-checkpoint spike with `checkpoint_fullfsync=ON` (ran):** With `checkpoint_fullfsync=ON`, every 1,000 WAL pages (~4 MB) triggers a synchronous **11–24 ms** checkpoint pause on the host event loop (and a 21.3 ms pause right after a 5 MB write). Stock `dsh-storage-sqlite` (`checkpoint_fullfsync=0`) had a **0.696 ms max** over 2,500 writes.
5. **Cordis boot order is already solved by `storage-domain` (read):** `packages/storage/storage-domain/src/index.ts:218-224` automatically injects every backend named in `config.routes` (`storageBackendServiceKey`) before providing `storageDomain`. Routing `widgets: sqlite` in `storage-domain` config guarantees `storage-sqlite` mounts before `berberine-widgets` opens `widgetsDomain`.
6. **Concurrent writer safety (ran):** With `busy_timeout = 0`, a second process writing to `widgets.db` while a transaction is active fails loudly with `ERR_SQLITE_ERROR` (`errcode: 5`, `database is locked`) instead of silently clobbering `widgets.json` with a stale snapshot.
7. **Packaging gap to close in implementation (read):** `@deepseek-ai/dsh-storage-sqlite` is currently not listed in `berberine/widgets/package.json` or `berberine/trim/package.json`. Adding it to `@berberine/widgets`'s `dependencies` brings it into both dev/CLI hosts and the packaged `Berberine.app` runtime closure (and adds one row, `storage-sqlite`, to `berberine/trim/rows.host.txt`).
8. **Test seam affected (read):** `tools/widgets-action-replay.mjs:240-255` simulates a slow disk by monkey-patching `fs/promises.rename` on `storage-json`. Because `storage-sqlite` uses synchronous `DatabaseSync` and never calls `rename`, `widgets-action-replay.mjs` must delay the domain's write seam instead of `fsp.rename`.
