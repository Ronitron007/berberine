# Faster TypeScript toolchain and host boot `perf_toolchain`

Speed up builds, aggregate typechecks, widget page rebuilds, and host startup while staying on TypeScript, Node, Electron, and pnpm 11.

**Proposed · 10 December 2026.** Backed by the measured spikes in [docs/explore/perf-toolchain.md](../explore/perf-toolchain.md) and [docs/explore/perf/roadmap.md](../explore/perf/roadmap.md). The plan is in [perf-toolchain.md](../plans/perf-toolchain.md).

## Goal `perf_toolchain.goal`

Cut cold build/typecheck time by ~4–5x, shave 0.2–0.8 s and 70–100 MB off every host start, and eliminate redundant 1.1 s Vite builds on unchanged widget pages without leaving TypeScript or breaking upstream DSH tooling.

## Verified baseline `perf_toolchain.baseline`

All numbers below come from `docs/explore/perf-toolchain.md` (`ran` on Apple M1 Pro, `origin/main` `c5452dba7e`) and `docs/explore/perf/roadmap.md`:

- `tsc -b` (TypeScript `6.0.3`): 59.7 s host (375 projects) + 53.4 s client (125 projects), ~7 GB peak RAM.
- `tsc -p tsconfig.host.json` + `tsconfig.client.json` (`build:check`): 77.5 s in parallel.
- `berberine/mcp/src/loop-check.ts` imports `typescript` eagerly at host boot (+0.2–0.8 s and +70–100 MB RAM even when no install runs).
- `berberine/mcp/src/page-gate.ts` (`runPageGates`) runs Vite (`1.10–1.17 s`) even when `page-<hash>` already exists on disk, then discards `tmp`.
- CLI host start to ready URL: 0.84–0.86 s without `NODE_COMPILE_CACHE`.

## Changes `perf_toolchain.changes`

1. **TypeScript 7 (`typescript@7.0.2`, Go) beside TypeScript 6 (`perf_toolchain.ts7`):**
   - Keep `typescript@6.0.3` for tools that import the TypeScript JS API (`generate-typert.ts`, `tsdown`, `scripts/compile-referenced-projects.ts`).
   - Install `typescript@7.0.2` under an alias (`typescript-go`) and route `referencedProjectsCompilerArgs` (`tsc -b`) to its `tsc` binary (measured: 59.7 s -> **13.3 s** host, 53.4 s -> **11.6 s** client, RAM 7 GB -> **1.6 GB**).
   - Route `aggregateCheckArgs` and `aggregateBuildArgs` (`build:check` / `typecheck`) to TypeScript 7 with `--declaration false` (measured: 67.6 s -> **18.1 s** host, 50.0 s -> **14.2 s** client; avoids the `typescript-go` 15.6 GB RAM regression on `noEmit` declaration diagnostics over 378 `paths`).
2. **Lazy `typescript` import in `loop-check.ts` (`perf_toolchain.lazy_ts`):**
   - Load `typescript` dynamically inside `endlessLoops()` only when `widget_install` / `widget_reload` runs, saving 0.2–0.8 s and 70–100 MB on every normal host boot.
3. **Short-circuit `page-build` on existing `page-<hash>` (`perf_toolchain.page_reuse`):**
   - Check `existsSync(final)` in `berberine/mcp/src/page-gate.ts` before spawning `page-build-child.js` (Vite), while still running `page-files`, `page-types`, and `page-render` (note: keep `page-render` when program/query answers change; skip only the Vite bundle step when exact source + kit version hash already built).
4. **Host `NODE_COMPILE_CACHE` (`perf_toolchain.compile_cache`):**
   - Set `NODE_COMPILE_CACHE` to a profile-owned cache folder when Electron main spawns the host process (`apps/desktop/src/host-process.ts`), saving ~14% on warm host starts.

## Non-goals `perf_toolchain.non_goals`

- Do not replace Node/Electron or `pnpm 11` with Bun.
- Do not replace `oxlint` / `tsgolint` / `tsdown` / `vite 8` (already Rust/Go).
- Do not swap `tsc -b` emit for SWC/esbuild (TypeScript 7 preserves full `.d.ts` emit).
