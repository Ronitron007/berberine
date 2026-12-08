# Faster TypeScript toolchain `perf_toolchain`

8 December 2026

This file answers one question from the operator. How can berberine build, check, and run faster, and stay on TypeScript? The scope is the toolchain: the install, the build, the type check, the tests, the widget install gates, and the host start. The runtime problems of the widgets are in [perf/problems.md](perf/problems.md) and [perf/roadmap.md](perf/roadmap.md).

Each claim has a label. "Verified (ran)" means that a command on this Mac gave the number. "Verified (read)" means that the code or the package states it. "Inferred" means that no run proved it.

## How the runs were done `perf_toolchain.method`

- The runs used a scratch worktree at `origin/main` `c5452dba7e`. No change went into git from that worktree.

- The Mac is an Apple M1 Pro with 8 cores and 16 GB of memory. Node is `v24.8.0`. pnpm is `11.28.5`.

- Other processes used the Mac during the runs. The load average went from 3 to 14. Thus each number has noise of about 20%. A head-to-head pair ran back to back.

- No run started the app, took the smoke lock, or used a `DSH_SMOKE_*` flag.

- TypeScript 7 ran from a separate scratch folder. The repository `package.json` did not change.

## Where the time goes today `perf_toolchain.baseline`

| Command | Time | Label |
|---|---|---|
| `corepack pnpm install --frozen-lockfile` (warm pnpm store) | 14.9 s | verified (ran) |
| `build:artifacts`, first build | 144.6 s and 158.5 s (two runs) | verified (ran) |
| `build:artifacts`, no source change | 33.5 s | verified (ran) |
| `build:check` (host and client aggregate, in parallel) | 77.5 s | verified (ran) |
| `vitest run apps/desktop/tests` (190 files) | 24.6 s | verified (ran) |
| `tools/widgets-create.mjs` with `WIDGETS_CREATE_DESKTOP=0` | 237 s | verified (ran) |
| CLI host start, time to the login URL | 0.84 s to 0.86 s | verified (ran) |

The first `build:artifacts` has these gates. The gates run one after the other, because the client compile waits for the host bundle (`scripts/compile-referenced-projects.ts`, verified (read)).

| Gate | First build | No source change |
|---|---|---|
| Host Typert | 7.6 s | 7.1 s |
| host compiler (`tsc -b`, 375 projects) | 55.5 s | 0.8 s |
| Host bundle (tsdown) | 9.0 s | 6.5 s |
| Desktop bundle | 2.0 s | 1.7 s |
| client compiler (`tsc -b`, 125 projects) | 49.3 s | 0.7 s |
| Client bundle (tsdown) | 9.2 s | 7.5 s |
| Web build (Vite) | 8.0 s | 6.5 s |

Thus the TypeScript compiler takes about 105 s of the first build. In a build with no change, Typert and the bundles take 30 s of the 33.5 s, and the compiler takes 1.5 s.

The widget install gates are already fast. The host gates of `widget_install` take these mean times over 5 installs: compile 56 ms, lint 269 ms, and test 1589 ms (verified (ran)). The page gates take these times (verified (ran), a copy of `tools/page-rebuild.mjs` that prints each gate):

| Page gate | Time |
|---|---|
| `page-files` | 1 ms to 4 ms |
| `page-types` (oxlint with tsgolint) | 87 ms to 93 ms |
| `page-build` (Vite in a child process) | 1.10 s to 1.17 s |
| `page-render` | not measured, because a CLI host has no Electron main |

`page-build` takes 1.1 s also when the build of the same sources already exists. `runPageGates` checks the old build only after Vite runs (`berberine/mcp/src/page-gate.ts`, verified (read)).

## What the toolchain already uses `perf_toolchain.current`

Most of the Rust and Go tools are already in the repository. Verified (read) from `package.json`, the lockfile, and the package manifests:

- Vite `8.2.2` uses Rolldown as its bundler. A switch to `rolldown-vite` gives nothing.

- tsdown `0.22.2` uses Rolldown and oxc.

- The lint is oxlint `1.81.0` with `oxlint-tsgolint`. tsgolint runs the TypeScript 7 checker in Go.

- The page gate `page-types` and the host gate `lint` use oxlint with tsgolint. The host gate `compile` uses esbuild.

- The only slow tool is `tsc` of TypeScript `6.0.3`, in Node.

## Spike results `perf_toolchain.spikes`

### TypeScript 7 `perf_toolchain.spikes.ts7`

TypeScript `7.0.2` is the `latest` tag on npm. It is the Go compiler (`typescript-go`). Its package has only the `tsc` binary and no JavaScript API (verified (read)). Typert, tsdown, and `scripts/compile-referenced-projects.ts` import the API of `typescript`. Thus TypeScript 6 must stay, and TypeScript 7 can only come in beside it, under an alias name.

| Command | TypeScript 6.0.3 | TypeScript 7.0.2 | Speedup | Label |
|---|---|---|---|---|
| `tsc -b` of the 375 host projects, no build info | 59.7 s | 13.3 s | 4.5x | verified (ran) |
| `tsc -b` of the 125 client projects, no build info | 53.4 s | 11.6 s | 4.6x | verified (ran) |
| `tsc -b` of both, no change | 1.8 s | 0.8 s | 2.3x | verified (ran) |
| `tsc -b` of both faces in one run, `--builders 4` | about 113 s (sum) | 22.3 s | 5x | verified (ran) |
| `tsc -p tsconfig.client.json` (aggregate check) | 50.0 s | 14.2 s | 3.5x | verified (ran) |
| `tsc -p tsconfig.host.json`, with `declaration` on | 64.6 s | 74 s to 149 s | slower | verified (ran) |
| `tsc -p tsconfig.host.json`, `--declaration false` | 67.6 s | 18.1 s | 3.7x | verified (ran) |

Peak memory of the host `tsc -b` went from about 7 GB to 1.6 GB (verified (ran), `/usr/bin/time -l`).

The host aggregate check is slow with TypeScript 7 when `declaration` is on. A CPU profile shows the cause (verified (ran), `--pprofDir`). The declaration diagnostics call `modulespecifiers.tryGetModuleNameFromPaths` for each type name, and this function walks the 378 entries of `paths` in `tsconfig.base.json`. The work allocates so much memory that garbage collection takes most of the time, and the peak memory footprint reached 15.6 GB. The aggregate programs are `noEmit`, so their declaration diagnostics have no output to protect. The package projects still check declarations in `tsc -b`. Thus `--declaration false` on the aggregate check removes no real check (inferred).

The output of TypeScript 7 is the same code with a different quote style. The rewritten import paths and the literal types in `.d.ts` files use single quotes in place of double quotes. The check compared 4 files by hand and counted the files that differ (verified (ran)). The host bundle, the desktop bundle, the client bundle, and the Web build all passed on the TypeScript 7 output, at their usual times. An added type error in `berberine/mcp/src/page-gate.ts` made `tsc -b` of TypeScript 7 report `TS2322` (verified (ran)).

### Node compile cache `perf_toolchain.spikes.compile_cache`

The CLI host started with `NODE_COMPILE_CACHE` set to a scratch folder. The first start took 0.93 s and wrote the cache. Each later start took 0.71 s to 0.75 s, against 0.84 s to 0.86 s with no cache. This is a gain of about 14% (verified (ran)). The same gain in the host process of Electron is inferred.

### Node type stripping `perf_toolchain.spikes.strip`

`node scripts/gen-tsconfig-paths.ts --check` ran in 0.12 s. The same script with `tsx` ran in 0.23 s (verified (ran)). The gain is 0.1 s for each script start. The repository starts scripts with `tsx` in many `package.json` scripts, which are DSH files.

### Vitest pools `perf_toolchain.spikes.vitest`

| Option | Time of `apps/desktop/tests` | Result |
|---|---|---|
| default (`forks`) | 24.6 s | 2315 tests pass |
| `--pool=threads` | 21.6 s | 2315 tests pass |
| `--no-isolate` | 21.6 s | 22 tests fail |

`vitest.config.ts` says that worker threads cannot isolate reliably under gate contention (verified (read)). Thus the 12% gain of `threads` does not justify the risk.

## Candidates `perf_toolchain.candidates`

Each row has the speedup, the risk, the effort, the cost at each upstream sync, and the maintenance state.

| Candidate | Speedup | Risk | Effort | Upstream sync cost | Maintained | Verdict |
|---|---|---|---|---|---|---|
| TypeScript 7 for `tsc -b` (`host-src`, `client-src`) | first build about 145 s to about 65 s (verified (ran) for the compile, inferred for the total) | low: quote style only. TypeScript 6 stays for the API users | S | one hunk in `scripts/compile-referenced-projects.ts`, and the root `package.json` and lockfile | yes, Microsoft | adopt |
| TypeScript 7 for `build:check`, with `--declaration false` | 77.5 s to about 20 s (inferred from the single runs) | low | S | one hunk in `scripts/compile-referenced-projects.ts` | yes | adopt |
| Skip `page-build` when `page-<hash>` exists | 1.1 s to near 0 s for an install of the same sources (inferred) | low | S | none, fork-owned code | not applicable | adopt |
| Node compile cache in the host process | about 14% of the host start (verified (ran) on the CLI host) | low | S | none when Electron main sets it, fork-owned | built into Node | adopt |
| Skip Host Typert when its inputs did not change | up to 7 s of each build with no change (inferred) | medium: a stale cache gives wrong declarations | M | a change in a DSH script | not applicable | later |
| Cache of the tsdown bundles (turbo, nx, or wireit) | up to 21 s of a build with no change (inferred) | medium: wrong cache keys give stale bundles | L | new root config, and a change in the build scripts | yes | later |
| Node type stripping in place of `tsx` | 0.1 s for each script start (verified (ran)) | low | M: many DSH `package.json` lines | high | built into Node | reject |
| Vitest `threads` pool | 12% (verified (ran)) | high: upstream chose `forks` for isolation | S | one DSH config | yes | reject |
| Vitest `--no-isolate` | 12% (verified (ran)) | 22 tests fail | S | one DSH config | yes | reject |
| Bun as package manager | not measured | the operator fixed pnpm 11.28.5, and the kit needs pnpm 11 | L | high | yes | reject |
| Bun as runtime or test runner | not measured | Electron runs the host on its Node. The tests use vitest features | L | high | yes | reject |
| swc or esbuild in place of `tsc` emit | not measured | `tsc -b` makes the `.d.ts` files that the bundles need | L | high | yes | reject, TypeScript 7 gives the gain with no change of output |
| `rolldown-vite` | none | Vite 8 already uses Rolldown | none | none | merged into Vite | not needed |
| oxlint, oxc-transform, oxc-resolver | none | already in use | none | none | yes | not needed |
| Biome | none | oxlint already does the lint | M | high | yes | reject |
| Project references and incremental build | none | already in use. A build with no change compiles in 1.5 s | none | none | yes | not needed |
| Lazy load of the 230 host plugin rows | small: the CLI host gives its URL in 0.85 s | medium | L | high: the Loader is DSH code | not applicable | reject for now |
| TypeScript 7 for the page gate `page-types` | none | tsgolint already runs the Go checker | none | none | yes | not needed |

## Other findings `perf_toolchain.findings`

- The engine field of the root `package.json` needs Node `>=24.9.0`. This Mac has Node `v24.8.0`, and pnpm prints a warning at each run. This report did not fix it.

- The slow host check of TypeScript 7 with `declaration` on is a bug in `typescript-go`. A report to the TypeScript team needs a small repro with a large `paths` map. This report did not send one.

## Proposed steps `perf_toolchain.steps`

Each step is one possible plan unit. The order is by gain over effort.

1. `build.ts7_compile`: Add `typescript@7.0.2` under an alias name, such as `typescript-go`. Make `referencedProjectsCompilerArgs` run its `tsc` for `tsc -b`. Keep TypeScript 6 for Typert, tsdown, and the API calls. Mark the changed lines with `berberine-trim`. The check: a first `build:artifacts` passes, and its two compiler gates take less than 30 s together. Then `vitest run apps/desktop/tests`, `node tools/page-rebuild.mjs`, and `WIDGETS_CREATE_DESKTOP=0 node tools/widgets-create.mjs` pass. A type error in a `berberine/` file must fail the build.

2. `check.ts7_aggregate`: Make `aggregateCheckArgs` and `aggregateBuildArgs` run TypeScript 7 with `--declaration false`. The check: `build:check` passes in less than 30 s, and a type error in a host test file and in a client test file each fails it.

3. `gate.page_build_reuse`: In `runPageGates`, compute the name `page-<hash>` before the Vite build. When that folder exists, skip `page-build`. The check: the case "same sources" of `tools/page-rebuild.mjs` reports `page-build` under 50 ms and keeps the same build. The other cases still pass.

4. `host.compile_cache`: Make Electron main start the host process with `NODE_COMPILE_CACHE` in the profile folder. The check: a timing script starts the CLI host 3 times, and the second and third starts are at least 10% faster than a start with no cache. A smoke run of the app confirms the gain in Electron, when the operator allows an app run.

5. `build.no_change_cache`: Study a cache for Host Typert and the tsdown bundles. The check: a `build:artifacts` with no source change takes less than 10 s, and a change in one `berberine/` source still changes its bundle.

## What this report did not measure `perf_toolchain.gaps`

- The page gate `page-render` and the boot of the app, because these need Electron and the app.

- Bun, swc, and Biome, because the constraints rule them out before a spike.

- A full `build:artifacts` and `build:check` with TypeScript 7 wired in. The totals in the candidates table add the single runs.

- Repeat runs on a quiet Mac. Each number has the noise of a shared machine.
