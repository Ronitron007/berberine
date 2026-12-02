# Packaged desktop app `packaged_app`

This spec closes `build.packaged_deepwidgets` (`docs/blockers/problems.md`) and `kit.packaged` (`docs/specs/kit.md`). It turns the upstream DSH desktop packager into a working `deepWidgets` desktop build on macOS and Windows, with full support for the widget kit (`kit`), MCP widget creation (`compile`, `lint`, `test`), and custom widget pages (`page-files`, `page-types`, `page-build`, `page-render`).

The empirical spikes, counsel evaluations (`[Muse Wonder](dd999d82-c338-47d0-8ddc-8b20d969bb1c)`, `[Kimi](bf5bcfd3-afcc-4045-add8-d1523f39fbb6)`), and exact failure inventory live in `docs/explore/widget-system/packaged-app-decisions.md`.

## Product identity and home `packaged_app.rebrand`

- **Product name and bundle**: `productName` is `deepWidgets`. On macOS, `electron-builder` builds `deepWidgets.app` (`Contents/MacOS/deepWidgets`) and disk images named `deepwidgets-${version}-mac-${arch}[-unsigned].dmg`. On Windows, it builds `deepWidgets.exe` and `deepwidgets-${version}-win-${arch}[-unsigned].exe`.

- **Bundle identifier**: `com.rohanmalik.deepwidgets` (`localMacOSPackageEnvironment` and `.env.*.example`). The macOS development bundle (`apps/desktop/scripts/development-app.ts`) uses `com.rohanmalik.deepwidgets.dev.<hash>`.

- **URL schemes**: External deep links register and open `deepwidgets://` (`deepwidgets://open` opens the menu-bar panel on macOS or focuses the primary window elsewhere). The internal Chromium custom protocol stays `dsh-app://` (`dsh-app://w-<slug>.widget`), which never leaves Electron.

- **Default data home**: When `DSH_HOME` is unset, `DSH_HOME_DIR_NAME` (`packages/util/home-paths/src/index.ts`) resolves to `~/.deepwidgets` instead of `~/.dsh`. Thus a packaged `deepWidgets.app` never collides with an upstream DSH installation, while every smoke test and CLI flag that sets `DSH_HOME` explicitly continues to work unchanged.

- **Icons**: `apps/desktop/resources/icon-macos.svg`, `icon-windows.svg`, and `icon.svg` carry the `deepWidgets` floating Bento widget mosaic on a dark slate squircle, with a flat `<g id="tray-glyph">` group from which `apps/desktop/scripts/render-tray-icon.ts` renders `tray-windows.ico`, `trayTemplate.png` (16 px), and `trayTemplate@2x.png` (32 px).

- **Signing modes (`DSH_DESKTOP_AUTO_UPDATE_ENV=none`)**:
  - Local unsigned builds (`--unsigned` / `DSH_DESKTOP_UNSIGNED=1`) ad-hoc sign `deepWidgets.app` (`identity: '-'`) with no Apple credentials and no update or policy server.
  - Standalone Developer ID signed and notarized builds set `DSH_DESKTOP_AUTO_UPDATE_ENV=none` (the default in `apps/desktop/.env.macos.example` and `.env.windows.example`). This enforces full Developer ID code signing, Mach-O runtime signing, Hardened Runtime, notarization, and Gatekeeper checks while omitting upstream DSH's mandatory-update policy (`policy = undefined`) and generic update feeds (`update = undefined`, `publish: null`, no `app-update.yml`). The function `desktopAutoUpdateDisabled()` (`apps/desktop/scripts/desktop-auto-update-environment.mjs`) is the one test of this mode for each caller. A `none` build writes no release record for the upload tools. The values `test` and `production` keep the upstream feed and policy checks, but the fork does not support a release with them (`packaged_app.open.update_feeds`).

## Workspace tarballs and runtime smoke `packaged_app.pack`

- **Workspace tarballs**: All `@deepwidgets/*` packages are `"private": true` and outside the `@deepseek-ai/*` release family (`scripts/release/families.ts`), while `apps/cli/package.json` (`@deepseek-ai/dsh`) depends on them. `apps/desktop/scripts/package-target.ts` packs `./deepwidgets/*` into `buildPaths.packedDsh` right after `apps/desktop-host`, so `prepare-package-set.ts` (`selectDesktopPackageClosure`) includes all 10 `@deepwidgets/*` tarballs in `desktop-packages.json`.

- **Manifest file lists and dependencies**:
  - `deepwidgets/trim/package.json` declares `"files": ["cordis.patch.yml"]` so test fixtures stay out of the shipped tarball.
  - `deepwidgets/widget-kit/package.json` declares `"files": ["src"]` and lists `@types/react` and `@types/react-dom` under `dependencies` (not `devDependencies`), so `prepare:dsh`'s `pnpm install --prod` installs them into `dsh/node_modules`.
  - `deepwidgets/shell/scripts/guide.ts` copies `base.css` and `design-platform.css` from `@deepseek-ai/dsh-client-ui-theme/src/styles/` into `deepwidgets/shell/dist/tokens/`, and `deepwidgets/shell/page.css` imports `./dist/tokens/base.css` and `./dist/tokens/design-platform.css` instead of reaching into `@deepseek-ai/dsh-client-ui-theme/src/` (which DSH tarballs strip and page staging `node_modules` omits).

- **Lifecycle script policy (`allowBuilds`)**: `workspaceFile()` in `apps/desktop/src/project-manager.ts` denies lifecycle scripts for `esbuild`, `msgpackr-extract`, `@openuidev/lang-core`, and `@sentry/node-native-stacktrace` (matching root `pnpm-workspace.yaml`), so `prepare:dsh`'s `pnpm install --prod --frozen-lockfile` succeeds under `strictDepBuilds`.

- **Trim-aware build-time runtime smoke (`packaged_app.runtime_smoke`)**: `apps/desktop/scripts/smoke-runtime.ts` (run during `prepare:dsh` and `smoke-packaged-runtime.ts`) replaces the trimmed `officeToPdf` and `skills` checks with active `deepWidgets` checks (`webServer`, `pluginManager`, `widgets`, `kit`, `mcpSettings`, verifying `main` and `sample` register and offline CLI/Host plugin installation works).

## Unpacked toolchain and `.d.ts` retention `packaged_app.unpack`

External OS binaries (`esbuild`, `tsgolint`) and external `pnpm` symlinks in `$DSH_HOME/deepwidgets/kit/` cannot traverse Electron's `app.asar` virtual filesystem, whereas `@electron/asar` writes unpacked files ONLY to `app.asar.unpacked` (zero byte duplication inside `app.asar`).

- **Closure discovery (`scripts/deepwidgets-packages.mjs`)**: Starting from `@deepwidgets/mcp` (excluding Host-VM-only dependencies `typescript`, `@modelcontextprotocol/*`, `validate-npm-package-name`, and `@deepseek-ai/*`) plus the 8 `CORE` packages (`react`, `react-dom`, `@types/react`, `@types/react-dom`, `@openuidev/react-lang`, `zod`, `@deepwidgets/widget-kit`, `@deepwidgets/shell`), `collectDeepwidgetsClosure(staging, target)` walks `dependencies`, `peerDependencies`, and target-matching `optionalDependencies` (166 package folders on `darwin-arm64`, measured on the built app on 2026-11-29).
  - `typescript` stays inside `app.asar` with its 24 MB of `.d.ts` files stripped: `deepwidgets/mcp/src/loop-check.ts` loads `typescript/lib/typescript.js` in the Host Node VM, while `tsgolint` embeds the TypeScript `es2024` and `dom` standard library declarations in its Go binary.

- **Selective `.d.ts` retention and `builder-util` parity (`packaged_app.types`)**: `desktopRuntimeFileExclusion` (`apps/desktop/scripts/runtime-file-policy.ts`) accepts `retainedDeclarationPackages?: ReadonlySet<string>` from `deepwidgetsTypePackageNames(BUILD_ROOT, target)` in `prepare-dsh.ts`. `.d.[cm]?ts` files are retained only for packages in that closure (about 30 MB of `.d.ts` files in `app.asar.unpacked`, measured on 2026-11-29) and stripped everywhere else. It also omits `.DS_Store` and `.gitkeep` (such as `pnpm/dist/node_modules/undici/lib/llhttp/.gitkeep`) to match `builder-util`'s unconditional `walk()` exclusions so `verifyRuntimeArchive` matches `desktop-runtime.json` byte-for-byte.

- **ASAR unpacking (`beforePack`)**: `apps/desktop/scripts/electron-builder-config.mjs` appends `deepwidgetsPackageDirectories(buildPaths.dsh, target)` patterns to `context.packager.config.asarUnpack` alongside `officePackageDirectories`. On signed macOS builds, `signMacOSRuntime` (`apps/desktop/scripts/macos-runtime.ts`) automatically signs every Mach-O binary in `dsh/` (`bin/esbuild`, `bin/tsgolint`, and native `.node` addons) before `electron-builder` packages the bundle.

## Physical path re-anchoring and app relocation `packaged_app.paths`

Inside the Host (`ELECTRON_RUN_AS_NODE=1`), `require.resolve(...)` returns virtual paths under `.../Contents/Resources/app.asar/dsh/node_modules/...`.

- **Physical path helper**: `physicalPath` (`deepwidgets/mcp/src/creation.ts`) and `physicalFolder` (`deepwidgets/kit/src/folder.ts`) rewrite `([\\/])app\.asar(?=[\\/])` to `$1app.asar.unpacked` and verify `existsSync(unpacked)` (failing loud if an asset was omitted from `asarUnpack`). In unpackaged dev/CLI runs, the path contains no `app.asar` segment and is returned unchanged.

- **Process and asset routing**:
  - `deepwidgets/kit/src/folder.ts` (`appCoreFolders()`): resolves all 8 `CORE` packages to physical folders in `app.asar.unpacked`. On every Host boot, `KitService.startLocked()` (`deepwidgets/kit/src/index.ts`) calls `this.linkCore(dir)`, atomically refreshing `<kit>/versions/<current>/core/<name>` symlinks if the user moved `deepWidgets.app` (for example from Downloads to `/Applications`).
  - `deepwidgets/mcp/src/creation.ts` (`tools()`): loads `esbuild` from its physical `app.asar.unpacked` entry (`require(physicalPath(require.resolve('esbuild')))`) without setting `ESBUILD_BINARY_PATH` (because `@deepwidgets/mcp` uses `esbuild@0.28.x` while `vite@6.4.x` nests `esbuild@0.25.x`, so each `esbuild` JS wrapper must spawn its own sibling binary in `app.asar.unpacked`); re-anchors `oxlint`, `tsgolint`, `zod`, `widgetTypes`, `template`, and `pageTemplate` to `app.asar.unpacked`; and intentionally keeps `child` (`lib/testrun-child.js`) on its virtual `app.asar` path so `testrun-child.js` resolves `@deepseek-ai/cordis` and `@deepwidgets/widgets` inside `app.asar`.
  - `deepwidgets/mcp/src/page-gate.ts`: `packageRoot()` returns the physical `app.asar.unpacked` folder of `@deepwidgets/mcp`, so `page-build-child.js` runs directly from `app.asar.unpacked`. Because `page-build-child.js`, `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tailwindcss`, and `CORE` all reside in `app.asar.unpacked`, Vite's `vite/modulepreload-polyfill` and nested `esbuild` binary resolve natively inside `app.asar.unpacked` and produce zero false `outputFence` warnings.

## Desktop release identity

[The release file](../../deepwidgets/release.json) owns the deepWidgets product version and native build number for standalone packages. During 0.x, increment the patch for a compatible fix or the minor for a feature or compatibility change. Increment the positive integer build for each distributable candidate. The DSH runtime retains its workspace version. Packaging verifies its descriptor and installed CLI and host packages independently.

Right-click the macOS menu bar icon and choose **About deepWidgets** to see the product version, build and abbreviated Git commit. Development and modified builds carry a label. A dash marks missing legacy fields. Local startup crash reports include the full commit and runtime version even before the host is ready.

### Verify a candidate

1. Edit both values in the release file, write the user-facing release notes and commit. Build once from that clean commit. The standard local command is `pnpm --dir apps/desktop run package:mac:arm64:unsigned`. Public distribution uses the signed and notarized standalone packaging path.
2. Run `node tools/check-desktop-release.mjs --dmg "$DMG" --commit "$(git rev-parse HEAD)"` on macOS. It mounts the image read-only, checks its filename, native and Electron metadata and bundled DSH manifests, then prints a JSON receipt with the SHA-256 of the DMG.
3. For a release, use a clean checkout at the release commit with its `deepwidgets-v<version>` tag. Run the same command with `--release`. It also requires Gatekeeper acceptance, the signed filename, and the committed version and build of that tag.

## Release build `packaged_app.release_build`

The [release workflow](../../.github/workflows/desktop-release.yml) is the only workflow of deepWidgets. No workflow runs on a pull request or on a push to `main`. Run the checks of `head.checks` on a Mac before a merge.

The workflow runs for a pushed tag `deepwidgets-v<version>` and for a manual run. It builds the Apple Silicon disk image on a macOS runner from a clean checkout with the frozen lockfile. Then it runs `tools/check-desktop-release.mjs` on the image and keeps the image and its receipt as the artifact `deepwidgets-mac-arm64` for 30 days. The workflow publishes nothing.

- **Signing**: when the secret `MACOS_CERTIFICATE_P12_BASE64` exists, `tools/write-macos-signing-env.mjs` writes `apps/desktop/.env.macos`, and the build is signed and notarized. The other secrets are `MACOS_CERTIFICATE_PASSWORD`, `MACOS_SIGNING_IDENTITY`, `MACOS_TEAM_ID`, `APPLE_API_KEY_P8_BASE64`, `APPLE_API_KEY_ID`, and `APPLE_API_ISSUER`. Without the first secret, a manual run builds the unsigned image.
- **Tag run**: the tag must name the version of the release file, and the signing secrets must exist. The check runs with `--release`.
- **Manual run**: the check runs without `--release`, so an unsigned image passes.

## Open points `packaged_app.open`

- `packaged_app.open.update_feeds`: the upload and publication tools still name the artifacts `deepseek-harness-*`. These tools are `desktop-upload-plan.ts`, `retain-desktop-ci.ts`, and `installed-update-distribution.ts` in `apps/desktop/scripts/`. Thus a `test` or `production` release of the fork does not work. The fork has no update server, so no unit changes these tools. A unit that adds an update server must rename them.
