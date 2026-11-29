# Packaged app decisions and spikes `packaged_app_decisions`

Date: 2026-11-28 / 2026-11-29
Branch: `rohan/packaged-app` (isolated worktree `.worktrees/rohan-packaged-app`)

This document records every diagnostic finding, counsel consultation, empirical spike, architectural decision, and implementation boundary for packaging `deepWidgets` into a standalone macOS `.app` bundle (`deepWidgets.app`) where the Host, menu-bar shell, floating widget windows, widget kit (`kit`), and all 7 MCP widget creation & custom-page gates work end-to-end.

---

## 1. Operator decisions locked in before autonomous execution `packaged_app_decisions.operator`

| Area | Operator decision | Rationale |
|---|---|---|
| Product name | `deepWidgets` (`deepWidgets.app` on macOS, `deepWidgets.exe` on Windows, artifact prefix `deepwidgets-...`, external URL scheme `deepwidgets://`, internal renderer scheme `dsh-app://` unchanged) | Distinct identity from upstream DeepSeek Harness while preserving internal `dsh-app://w-<slug>.widget` origin rules (`agent_library.serving`). |
| Bundle identifier (`appId`) | `com.rohanmalik.deepwidgets` (dev app prefix `com.rohanmalik.deepwidgets.dev.<hash>`) | Prevents LaunchServices, TCC, login-item, and single-instance lock collisions with upstream `com.deepseek.harness`. |
| Default data home | `~/.deepwidgets` when `DSH_HOME` is unset (`DSH_HOME_DIR_NAME = '.deepwidgets'` in `packages/util/home-paths/src/index.ts` under `// deepwidgets-trim:`) | Isolates `deepWidgets` profiles, SQLite databases, `mcp.json`, `settings.json`, and `kit/` from any `~/.dsh` installation while keeping `DSH_HOME` overrides in tests intact. |
| Icons | Dedicated `deepWidgets` app icons (`icon-macos.svg`/`.png`, `icon-windows.svg`/`.png`, `icon.svg`/`.png` with `<g id="tray-glyph">`, `tray-windows.ico`, `trayTemplate.png`, `trayTemplate@2x.png`) | Matches the floating widget motif across Finder, DMG, Windows taskbar, and macOS menu bar. |
| Signing & update endpoints | Support both local ad-hoc builds (`DSH_DESKTOP_UNSIGNED=1` / `--unsigned`) and Developer ID signed builds without requiring upstream mandatory-update or auto-update server URLs | `DSH_DESKTOP_AUTO_UPDATE_ENV` and `DSH_DESKTOP_MANDATORY_UPDATE_*` become optional when unset; signed builds still sign, verify, and optionally notarize cleanly. |

---

## 2. Diagnosis: all 12 failure points in an unmodified packaged build `packaged_app_decisions.diagnosis`

Tracing the packaging pipeline (`apps/desktop/scripts/package-target.ts`, `prepare-package-set.ts`, `runtime-file-policy.ts`, `electron-builder-config.mjs`, `smoke-runtime.ts`) and the runtime consumers (`@deepwidgets/kit`, `@deepwidgets/mcp`, `@deepwidgets/shell`) uncovered 12 distinct failure points across two layers:

### Layer A — `build.packaged_deepwidgets` (the app cannot even finish packaging)

1. **`@deepwidgets/*` workspace packages are never packed into `buildPaths.packedDsh`**:
   - `pack-local-packages.ts` scans only `packages/*/*` and `vendor/*`.
   - `package-target.ts` (`pack()`) explicitly packs `apps/cli` and `apps/desktop-host`, plus `native/system`, leaving all 10 `deepwidgets/*` packages absent from `.desktop-build/packed-dsh/`.
   - `apps/cli/package.json` depends on 9 `@deepwidgets/*` packages (`workspace:*`), and `@deepwidgets/mcp`/`@deepwidgets/kit` depend on `@deepwidgets/widget-kit`, so `rewriteManifestForTarballs` in `prepare-package-set.ts` immediately throws `Missing packed tarball for @deepwidgets/...`.
2. **`deepwidgets/*` tarball `files` & `dependencies` gaps under `pnpm install --prod`**:
   - `deepwidgets/trim/package.json` had no `"files"` array (`cordis.patch.yml` must be guaranteed while `fixtures/` stays out).
   - `deepwidgets/widget-kit/package.json` had `@types/react` and `@types/react-dom` in `devDependencies`, not `dependencies`. Under `prepare-package-set.ts`'s `pnpm install --prod`, `@types/react` and `@types/react-dom` are omitted from `dsh/node_modules`, causing `appCoreFolders()` in `deepwidgets/kit/src/folder.ts:55-56` to throw at Host boot (`the core package @types/react does not resolve from the app`).
   - `deepwidgets/shell/page.css` imported `@deepseek-ai/dsh-client-ui-theme/src/styles/base.css` and `design-platform.css`. Upstream `dsh-client-ui-theme` only ships `"files": ["locale/*.json", "lib/index.js", "lib/client.js", "lib/styles", "lib/types/**/*.d.ts"]` (and `scripts/publication-payload.ts` forbids `src/` in `@deepseek-ai/*` tarballs), nor is `dsh-client-ui-theme` a production dependency of `shell`.
3. **`allowBuilds` in `apps/desktop/src/project-manager.ts` (`workspaceFile()`) rejects new packages with install scripts**:
   - `pnpm 11` fails `pnpm install --prod --frozen-lockfile` during `prepare-package-set.ts` unless every package with lifecycle scripts in the deployed graph is listed in `allowBuilds` in the generated `pnpm-workspace.yaml` (`esbuild`, `@openuidev/lang-core`, `@sentry/node-native-stacktrace`, `msgpackr-extract`).
4. **Build-time `smokePackagedRuntime` (`apps/desktop/scripts/smoke-runtime.ts`) injects trimmed-off DSH services**:
   - `package-target.ts:535-545` boots the packaged `.app`'s Host with `desktop-runtime-smoke-plugin`, which declares `inject = ['webServer', 'officeToPdf', 'skills', 'pluginManager']`.
   - `deepwidgets/trim/cordis.patch.yml` sets `disabled: true` on `office-to-pdf` and `skill`, so the smoke plugin stays pending forever, `/desktop-smoke` returns `404`, and `package-target.ts` aborts packaging with a timeout.
5. **Hardcoded `'DeepSeek Harness.app'` and `'deepseek-harness-'` strings in `apps/desktop/scripts/`**:
   - `package-target.ts` (`macAppBundlePath` line 405, `packageTarget` lines 548, 554), `package-macos.ts` (lines 81, 113), and `smoke-packaged-runtime.ts` (lines 16, 18) hardcode `'DeepSeek Harness.app'` instead of deriving `${productName}.app`.

### Layer B — `kit.packaged` (gates and widget kit break inside `app.asar` + stripped `.d.ts`)

6. **`runtime-file-policy.ts` strips ALL `.d.[cm]?ts` files (`line 21`)**:
   - Strips `@deepwidgets/mcp/widget/widget.d.ts` (`writeConfigs` / `widget_guide`), `zod/**/*.d.ts` (`lintGate` + `typesGate`), `@types/react/**`, `@types/react-dom/**`, `@openuidev/react-lang/**/*.d.ts`, `@openuidev/lang-core/**/*.d.ts`, `@radix-ui/*/dist/*.d.ts`, `lucide-react/**/*.d.ts`, `recharts/**/*.d.ts`, `csstype`, `@types/prop-types`, etc.
7. **`esbuild` native binary (`@esbuild/<platform>-<arch>/bin/esbuild`) fails with `ENOTDIR`**:
   - Both Host `compileGate` (`creation.ts:336`) and Vite in `page-build-child.ts:312` spawn the native `esbuild` Go binary. Even when `@esbuild/<platform>-<arch>` is unpacked into `app.asar.unpacked`, `esbuild`'s JS wrapper inside `app.asar` computes the binary path relative to `__dirname` (`.../app.asar/dsh/node_modules/...`) unless `ESBUILD_BINARY_PATH` is set or `esbuild` itself resolves from `app.asar.unpacked`. OS `execve` rejects `app.asar` as a path component with `ENOTDIR`.
8. **`tsgolint` native Go binary (`@oxlint-tsgolint/<platform>-<arch>/tsgolint`) fails with `ENOTDIR` and cannot read virtual `app.asar` paths**:
   - Spawned by `oxlint` via `OXLINT_TSGOLINT_PATH` in `creation.ts:370` (`lintGate`) and `page-gate.ts:297` (`typesGate`).
   - As a Go binary without Electron's JS `fs` shim, `tsgolint` can neither be spawned from `app.asar` nor read `t.widgetTypes` or `t.zod` if those paths contain `/app.asar/`.
9. **`appCoreFolders()` in `deepwidgets/kit/src/folder.ts` returns virtual `app.asar` paths**:
   - Electron's patched `fs.realpathSync('.../app.asar/dsh/node_modules/react')` returns `'.../app.asar/dsh/node_modules/react'` — **even when `react` is unpacked in `app.asar.unpacked`**.
   - `<kit>/versions/<n>/core/<name>` symlinks would therefore point into `app.asar/...`. External `pnpm` (or any non-Electron reader, and `tsgolint` following `<staging>/node_modules/<name>`) sees `app.asar` as a regular file on APFS/NTFS and fails with `ENOTDIR`.
10. **`@tailwindcss/oxide` native Rust scanner cannot walk `app.asar` `@source` globs**:
    - `deepwidgets/shell/page.css` declares `@source "./src/ui"`, `@source "./src/components"`, `@source "./src/library.tsx"`, `@source "./src/charts-impl.tsx"`, and `@source "../widget-kit/src"`.
    - `@tailwindcss/oxide` walks directories in Rust via raw OS syscalls; if `@deepwidgets/shell` or `@deepwidgets/widget-kit` is inside `app.asar`, zero utility classes from shell UI components or `widget-kit` are scanned, silently producing unstyled widget pages.
11. **`outputFence` + `allowedFolders` false-warning mismatch if Vite/Tailwind live in `app.asar` while `CORE` lives in `app.asar.unpacked`**:
    - `page-build-child.ts` wraps `node:fs` (`recordReads()`) and checks in `outputFence` (`lines 250-283`) that every read/module/watch file's `realpath` lies inside `staging` or `allowedFolders(job.modules)`.
    - `allowedFolders(job.modules)` starts from `<staging>/node_modules/*` (`app.asar.unpacked/dsh/node_modules/*`) and follows `DEV_FOLLOWED` (`@deepwidgets/shell`'s `devDependencies`: `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tailwindcss`, etc.) via `existsSync(join(base, name, 'package.json'))`.
    - If `CORE` were in `app.asar.unpacked` while `vite` / `@vitejs/plugin-react` / `@tailwindcss/vite` / `tailwindcss` stayed only in `app.asar`, `allowedFolders` would not find `vite` under `app.asar.unpacked`, while `recordReads()` would record `.../app.asar/dsh/node_modules/vite/...` reads — causing `outputFence` to emit spurious fence warnings on every custom-page install.
12. **`testrun-child.js` imports `@deepseek-ai/cordis` and `@deepseek-ai/cordis-plugin-timer`**:
    - `testrun-child.js` runs under `ELECTRON_RUN_AS_NODE=1` and imports only `@deepseek-ai/cordis` and `@deepseek-ai/cordis-plugin-timer` (pure JS in `app.asar/dsh/node_modules`). If `testrun-child.js` were invoked via its `app.asar.unpacked` path without unpacking `@deepseek-ai/cordis`, Node module resolution walking upward from `app.asar.unpacked/dsh/node_modules/@deepwidgets/mcp/lib/` would miss `app.asar/dsh/node_modules/@deepseek-ai/cordis`. Keeping `t.child` on its virtual `app.asar` path lets Electron's Node loader resolve `@deepseek-ai/cordis` directly from `app.asar` without unpacking Cordis.

---

## 3. Counsel comparison & empirical spikes `packaged_app_decisions.counsel`

Two independent models — **[Muse Wonder](dd999d82-c338-47d0-8ddc-8b20d969bb1c)** and **[Kimi](bf5bcfd3-afcc-4045-add8-d1523f39fbb6)** — were consulted in parallel on the three candidate architectures:

- **Option A**: Generalize DSH's existing `scripts/libreoffice-packages.mjs` pattern (`asarUnpack` of the exact `kit` + `mcp` toolchain closure inside `dsh/node_modules`, selective `.d.[cm]?ts` retention in `runtime-file-policy.ts`, and a `physicalPath()` `app.asar -> app.asar.unpacked` resolver at the native/symlink boundary).
- **Option B**: Separate `Contents/Resources/deepwidgets-toolchain/` sidecar via `extraResources`.
- **Option C**: Disable `asar` (`asar: false`) for the entire desktop app.

### Consensus

Both **[Muse Wonder](dd999d82-c338-47d0-8ddc-8b20d969bb1c)** and **[Kimi](bf5bcfd3-afcc-4045-add8-d1523f39fbb6)** independently selected **Option A** and rejected Options B and C, matching the original foresight note in `docs/specs/kit.md:231` (`kit.packaged`: *"unpack the core next to `app.asar` and keep its type files"*):

1. **Zero byte duplication (1.00x storage)**: `@electron/asar` writes metadata-only entries (`unpacked: true`) in `app.asar` and stores the file bytes once in `app.asar.unpacked`. Option B duplicates the package closure (166 folders and about 134 MB, measured 2026-11-29) across both `app.asar` and `extraResources`, adding about 134 MB of pure duplicate disk footprint (measured 2026-11-29) and risking version skew between Host and page builds.
2. **Automatic SHA-256 integrity sealing and code signing**: Everything inside `app.asar` + `app.asar.unpacked` is already covered by `desktop-runtime.json` (`verifyRuntimeArchive` in `apps/desktop/src/runtime-archive.ts`), `signMacOSRuntime` (`apps/desktop/scripts/macos-sign-runtime.ts`, which discovers Mach-O binaries and `.node` addons inside `app.asar.unpacked` via `collectMacOSRuntimeSignTargets`), `signIgnore`, and Windows `preserveWindowsRuntimeSignature`. Option B would sit outside all four security & signing invariants unless each was separately extended.
3. **Preserves `asar: true` invariant**: Option C (`asar: false`) breaks `verifyRuntimeArchive` (`app.asar` required), explodes small-file count in `Contents/Resources/app/dsh/node_modules`, degrades macOS `codesign --deep --strict` and Gatekeeper scan time, and risks Windows `MAX_PATH` limits.

### Empirical spikes executed on Electron 44.7.0 (`darwin-arm64`)

| Spike | What we ran | Observed result | Architectural consequence |
|---|---|---|---|
| **S1 — Electron 44 `ELECTRON_RUN_AS_NODE=1` ASAR vs `.unpacked` semantics** | Created a real `.asar` + `.asar.unpacked` with `@electron/asar` and ran probes under Electron 44.7.0 (`ELECTRON_RUN_AS_NODE=1`). | `readFileSync`/`existsSync` on virtual `app.asar/...` paths succeed; `realpathSync` on a virtual `app.asar/...` path returns the **virtual `app.asar/...` path even when unpacked**; `spawn`/`execFile` on any `app.asar/...` path fails at OS `execve` with `ENOTDIR`. | `realpathSync` alone never bridges `app.asar -> app.asar.unpacked`. Explicit `physicalPath()` re-anchoring (`replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2')` + `existsSync` verification) is mandatory for `kit` symlinks, native binaries, and Go/Rust file inputs. |
| **S2 — `esbuild` inside `app.asar` + dual `esbuild` versions (`0.28.x` vs Vite `0.25.x`)** | Packed `esbuild` JS in `app.asar` and `@esbuild/darwin-arm64` in `app.asar.unpacked`; ran `esbuild.build()` under `ELECTRON_RUN_AS_NODE=1`, then tested full `page-build` with Vite `6.4.3`. | Calling `esbuild` from inside `app.asar` fails with `Error: spawn ENOTDIR`. Setting `ESBUILD_BINARY_PATH` globally to `@deepwidgets/mcp`'s `esbuild@0.28.2` binary breaks Vite `6.4.3`'s nested `esbuild@0.25.12` (`[vite:build-html] The service was stopped`). Loading `esbuild` directly from its unpacked JS entry (`require(physicalPath(require.resolve('esbuild')))`) with **no `ESBUILD_BINARY_PATH` override** lets both `esbuild@0.28.2` (Host `compile` gate) and `vite/node_modules/esbuild@0.25.12` (`page-build` gate) spawn their own sibling unpacked binaries cleanly. | Load `esbuild` via `require(physicalPath(require.resolve('esbuild')))` in `creation.ts` and unpack both top-level `esbuild` and `vite`'s nested `esbuild` closure without mutating `ESBUILD_BINARY_PATH`. |
| **S3 — `tsgolint` embedded TypeScript standard libs** | Ran `oxlint --type-aware --type-check` with `OXLINT_TSGOLINT_PATH` in an isolated `$TMPDIR` staging directory (`lib: ["es2024", "dom", "dom.iterable"]`, `HTMLElement`, `Promise`) with **zero `typescript` package on disk**. | Exited `0`: `Found 0 warnings and 0 errors. Finished in 679ms on 1 file with 1 rules using 8 threads.` (`tsgolint` embeds `bundled:///libs/lib.*.d.ts` inside its Go binary.) | We do **not** unpack `typescript` or retain `typescript`'s 24 MB of `lib/*.d.ts` files! Note: `deepwidgets/mcp/src/loop-check.ts` imports `typescript` at JS runtime for AST endless-loop checks, which loads `typescript/lib/typescript.js` directly from `app.asar` inside the Host process. |
| **S4 — Unpacked closure + `.d.ts` footprint measurement** | Computed the transitive closure of `@deepwidgets/mcp` (excluding `typescript` and `@deepseek-ai/*` Host-only deps) unioned with the 8 `CORE` packages on `darwin-arm64`. | **44 workspace/npm packages** (correction 2026-11-29: the walk on the built app finds 166 package folders, about 134 MB, with about 21.5 MiB of retained `.d.ts` files; the spike numbers were ~55–80 MB and 16.19 MB). | Compact, deterministic closure computed at build time by `scripts/deepwidgets-packages.mjs` (mirroring `scripts/libreoffice-packages.mjs`), feeding both `runtime-file-policy.ts` and `electron-builder-config.mjs` (`beforePack` `asarUnpack`). |

---

## 4. Exact boundary design for Option A `packaged_app_decisions.design`

### 4.1 `scripts/deepwidgets-packages.mjs`

Walks `staging/node_modules` (installed by `prepare-package-set.ts`) starting from:

- `@deepwidgets/mcp` (following its toolchain & page-build dependencies: `@deepwidgets/shell`, `@deepwidgets/widget-kit`, `@tailwindcss/vite`, `@vitejs/plugin-react`, `esbuild`, `oxlint`, `oxlint-tsgolint`, `tailwindcss`, `vite`, `zod`)
- `@deepwidgets/kit`'s 8 `CORE` packages: `react`, `react-dom`, `@types/react`, `@types/react-dom`, `@openuidev/react-lang`, `zod`, `@deepwidgets/widget-kit`, `@deepwidgets/shell`

Following `dependencies`, `peerDependencies`, and target-matching `optionalDependencies` (`os`/`cpu` matching `{ platform, arch }`, identical `supports()` predicate as `scripts/libreoffice-packages.mjs`), while skipping Host-only JS packages that remain inside `app.asar` (`typescript`, `@deepseek-ai/cordis`, `@deepseek-ai/cordis-plugin-timer`, `@deepseek-ai/dsh-home-paths`, `@modelcontextprotocol/node`, `@modelcontextprotocol/server`, `validate-npm-package-name`).

Exports:
- `deepwidgetsPackageDirectories(staging, target): Promise<string[]>` — used by `electron-builder-config.mjs` (`beforePack`) to emit `asarUnpack` globs `**/${relative(buildPaths.dsh, dir)}/**/*`.
- `deepwidgetsPackageNames(staging, target): Promise<Set<string>>` — passed into `desktopRuntimeFileExclusion` in `runtime-file-policy.ts` so `.d.[cm]?ts` files are retained **if and only if** `deepwidgetsTypePackages.has(name)`.

### 4.2 Process & path matrix at packaged runtime

| Entry / Path | Runs in / Read by | Location used | Why |
|---|---|---|---|
| `@deepwidgets/mcp/lib/index.js` | Host (`ELECTRON_RUN_AS_NODE=1`) | `app.asar` | Resolves `typescript` (`loop-check.ts`), `@deepseek-ai/*`, `@modelcontextprotocol/*` from `app.asar`. |
| `@deepwidgets/mcp/lib/testrun-child.js` | `testGate` child (`ELECTRON_RUN_AS_NODE=1`) | `app.asar` (virtual) | Resolves `@deepseek-ai/cordis` and `@deepseek-ai/cordis-plugin-timer` from `app.asar`. |
| `@deepwidgets/mcp/lib/page-build-child.js` | `buildGate` child (`ELECTRON_RUN_AS_NODE=1`) | `app.asar.unpacked` (physical) | Resolves `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tailwindcss`, `esbuild@0.25.12`, `rollup` entirely inside `app.asar.unpacked/dsh/node_modules`, matching `allowedFolders()` 1:1 with **0 false fence warnings**. |
| `esbuild` (`0.28.2` & Vite's nested `0.25.12`) | Host `compileGate` & `page-build` child | `app.asar.unpacked` (physical JS entry -> sibling `@esbuild/<platform>-<arch>/bin/esbuild`) | Prevents `spawn ENOTDIR` while keeping `esbuild@0.28.2` and `vite/node_modules/esbuild@0.25.12` isolated with zero `ESBUILD_BINARY_PATH` version clash. |
| `@oxlint-tsgolint/<platform>-<arch>/tsgolint` | Native Go child spawned by `oxlint` | `app.asar.unpacked` (physical via `OXLINT_TSGOLINT_PATH`) | Prevents `spawn ENOTDIR` in both `lintGate` and `typesGate`. |
| `oxlint/bin/oxlint` | `ELECTRON_RUN_AS_NODE=1` child | `app.asar.unpacked` (physical) | Resolves `@oxlint/binding-<platform>-<arch>` `.node` addon directly inside `app.asar.unpacked`. |
| `@deepwidgets/mcp/widget/**` & `zod` | Read by `esbuild` & `tsgolint` (Go) | `app.asar.unpacked` (physical) | Go binaries read `.d.ts` and `.js` directly from OS filesystem. |
| 8 `CORE` packages (`appCoreFolders()`) | Symlinked in `<kit>/versions/<n>/core/<name>` and `<staging>/node_modules/<name>`; read by `pnpm`, `tsgolint`, `vite`, `@tailwindcss/oxide` | `app.asar.unpacked` (physical) | External `pnpm`, Go `tsgolint`, and Rust `@tailwindcss/oxide` all require real OS directories; `KitService.linkCore()` automatically updates `core/<name>` symlinks on every boot if `deepWidgets.app` is moved. |

---

## 5. Nine additional real build & runtime bugs caught and resolved during live packaging `packaged_app_decisions.findings`

Executing the full real build (`package:mac:arm64:unsigned`), `smoke-packaged-runtime.ts`, `vitest`, and `tools/smoke-packaged-app.mjs` surfaced 9 concrete bugs that static inspection alone would not have caught:

1. **Top-level `import { BrowserWindow } from 'electron'` in `apps/desktop/src/deepwidgets-render-check.ts`**:
   - `prepare-dsh.ts` imports `smoke-runtime.ts` -> `host-process.ts` -> `deepwidgets-render-check.ts` under plain Node (outside Electron). Top-level value import of `'electron'` resolves to the npm stub string path (CommonJS) and throws `SyntaxError: Named export 'BrowserWindow' not found`.
   - **Fix**: Changed top-level import to `import type { BrowserWindow } from 'electron'` and lazily `const { BrowserWindow } = await import('electron')` inside `DesktopRenderCheck.check()`.
2. **Ambient `NODE_PATH` leakage + macOS `/var -> /private/var` symlink handling in `scripts/deepwidgets-packages.mjs`**:
   - When invoked under `pnpm run`, `NODE_PATH` contains monorepo `.pnpm` virtual store paths. Uninstalled optional peer dependencies (such as `@modelcontextprotocol/sdk` inside `@openuidev/lang-core`) resolved out of `staging` into the workspace root and failed the staging boundary check. Furthermore, `realpath` on macOS `$TMPDIR` resolves `/var/...` to `/private/var/...` whereas `staging` uses `/var/...`.
   - **Fix**: Bounded `require.resolve.paths(name)` strictly to directories inside `staging` and re-anchored resolved package directories back onto `staging` via `join(staging, relative(canonicalStaging, packageDirectory))`.
3. **Missing non-optional peer dependency `react-is` in `@deepwidgets/shell`**:
   - Our closure resolver immediately flagged `recharts@3.10.1` -> non-optional peer `react-is`, which was missing from `deepwidgets/shell/package.json` under `autoInstallPeers: false` (`pnpm install --prod`).
   - **Fix**: Added `"react-is": "18.3.1"` to `deepwidgets/shell/package.json` and updated `pnpm-lock.yaml`.
4. **Sidecar declaration `scripts/deepwidgets-packages.d.mts` required for `tsconfig.host.json` (`host aggregate check`)**:
   - `prepare-dsh.ts` is typechecked under `tsconfig.host.json` (`noImplicitAny: true`). Importing `.mjs` without a `.d.mts` sidecar fails `TS7016` (just as `scripts/libreoffice-packages.mjs` pairs with `scripts/libreoffice-packages.d.mts`).
   - **Fix**: Added `scripts/deepwidgets-packages.d.mts`.
5. **Dual `esbuild` version mismatch (`0.28.2` vs Vite's nested `0.25.12`)**:
   - `@deepwidgets/mcp` depends on `esbuild@^0.28.2`, whereas `vite@6.4.3` bundles its own nested `esbuild@0.25.12`. Setting `ESBUILD_BINARY_PATH` to `0.28.2` forced Vite `6.4.3`'s `0.25.12` JS client to talk to a `0.28.2` Go binary, crashing `page-build` with `[vite:build-html] The service was stopped`.
   - **Fix**: Removed `ESBUILD_BINARY_PATH` completely and loaded `esbuild` in `creation.ts` from `physicalPath(require.resolve('esbuild'))` so both `0.28.2` and `0.25.12` execute from `app.asar.unpacked` and spawn their own matching `@esbuild/<platform>-<arch>` binaries.
6. **`builder-util` `.gitkeep` / `.DS_Store` exclusion vs `verifyRuntimeArchive` (`ASAR integrity verification failed`)**:
   - `@deepwidgets/kit` brings `pnpm@11.28.5` into `dsh/node_modules`, which contains `pnpm/dist/node_modules/undici/lib/llhttp/.gitkeep` (0 bytes). `electron-builder`'s `builder-util/out/fs.js` (`walk()`) unconditionally drops `.DS_Store` and `.gitkeep` when building `app.asar`, causing `verifyRuntimeArchive` (`smoke-packaged-runtime.ts`) to detect 34,805 archived files vs 34,806 sealed files in `desktop-runtime.json`.
   - **Fix**: Excluded `.DS_Store` and `.gitkeep` in `desktopRuntimeFileExclusion` (`apps/desktop/scripts/runtime-file-policy.ts`) with unit test coverage in `runtime-file-policy.spec.ts`.
7. **Packaged `SIGTERM` shutdown when `@electron/fuses` disables `--inspect`**:
   - Packaged builds disable Node CLI inspect arguments on the main Electron process (`EnableNodeCliInspectArguments: false`), so `quitApp()` cannot use Node inspector `app.quit()`. On macOS (`LSUIElement: true`, `window-all-closed` does not quit), Electron ignores `SIGTERM` by default. Furthermore, `apps/desktop/tests/main-startup.spec.ts` stubs global `process` via `{ ...process }` (omitting `EventEmitter.prototype.once`/`off`).
   - **Fix**: Imported `nodeProcess` from `'node:process'` in `apps/desktop/src/main.ts`, registered `nodeProcess.once('SIGTERM', onSigterm)` (`quitWithoutConfirmation()`), and removed the listener in `finishQuit()` and `shellInstallerOwnsQuit`. All 157 `main-startup.spec.ts` tests and packaged `SIGTERM` shutdowns exit cleanly with code `0` and `0` survivor processes.
8. **`McpSettingsService` method name in `apps/desktop/scripts/smoke-runtime.ts`**:
   - Verified `typeof ctx.mcpSettings.modes === 'function'` (matching `McpSettingsService.modes()`).
9. **Transient frame-navigation race on relocated `.app` boot in `tools/smoke-packaged-app.mjs`**:
   - Caught transient `TypeError: Failed to fetch` while `w-main.widget` finishes its initial document navigation on the relocated `.app` launch.

---

## 6. Final measured artifacts & end-to-end verification (`mac-arm64`) `packaged_app_decisions.results`

| Artifact / Metric | Measured value (`darwin-arm64`) |
|---|---|
| Disk image (`deepwidgets-0.2.2-alpha.2-mac-arm64-unsigned.dmg`) | **295 MB** (`ULMO` LZMA compressed) |
| App bundle (`deepWidgets.app`) | **1.3 GB** (includes Electron 44.7.0 framework, `primary-runtime` Node/Python/pnpm, DSH `libreoffice-kit-darwin-arm64`, `app.asar`, and `app.asar.unpacked`) |
| `Contents/Resources/app.asar` | **209 MB** (0 byte duplication with `app.asar.unpacked`; `typescript` `.d.ts` stripped) |
| `Contents/Resources/app.asar.unpacked` | **462 MB** total. Measured on 2026-11-29: the 166 package folders of the `deepWidgets` gate & kit closure take about 134 MB, with about 21.5 MiB of `.d.ts` declarations. `app.asar.unpacked` holds about 28 MiB of `.d.ts` files in all, with nested `zod` copies. The rest is upstream `libreoffice-kit` and native addons. |
| Sealed runtime file count (`desktop-runtime.json` === `verifyRuntimeArchive`) | **34,805 files** verified byte-for-byte via SHA-256 |
| Desktop & `home-paths` unit suites (`vitest`) | **179 test files passed, 2,088 tests passed** |
| Repo-wide `build:check` (`host` + `client` aggregate typecheck) | **PASS** (0 errors) |
| Dev/host `tools/kit-service.mjs` & `tools/widget-kit-imports.mjs` | **PASS** |
| Live packaged smoke (`node tools/smoke-packaged-app.mjs`) | **PASS — 69/69 checks**: bundle structure, `Info.plist`, `LSUIElement`, `codesign --verify --deep --strict`, `~/.deepwidgets` default home, `mcp.json` (`0600`) + HMAC token + MCP tools, `w-main.widget` panel & `w-sample.widget` floating window screenshots, `loginItem.settable === true`, `kit` `ready` with all 8 `core/*` symlinks inside `app.asar.unpacked`, `kitAdd('date-fns@^4')`, host-only `widget_install` (3/3 gates, 0 warnings) + `widget_call` + `widget_remove`, custom-page `widget_install` importing `date-fns` (all 7/7 gates: `compile` 19 ms, `lint` 207 ms, `test` 1645 ms, `page-files` 2 ms, `page-types` 145 ms, `page-build` 946 ms, `page-render` 625 ms; 0 warnings) + live `w-pkg-page.widget` window render (`ready from the test run [2026-11-28]`), `kitRemove('date-fns')`, graceful `SIGTERM` exit (`0` survivors), `.app` relocation to `Moved Location/deepWidgets.app` with automatic `core/*` symlink re-anchoring and 7/7 custom-page install pass! |
