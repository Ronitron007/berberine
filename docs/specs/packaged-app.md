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

## Checks and CI `packaged_app.ci`

On 2026-12-02 the operator decided that GitHub Actions runs no test and no pull request check. The checks of the app are the local scripts that `CLAUDE.md` lists in `head.checks`. The operator and the agents run them on the Mac.

GitHub Actions builds only a release candidate (`packaged_app.release_build`).

## Desktop release identity `packaged_app.release`

[The release file](../../deepwidgets/release.json) gives the product version and the native build number of a standalone package. The DSH runtime keeps its workspace version. The packaging step checks the runtime descriptor and the installed CLI and host packages separately.

- During 0.x, increase the patch for a compatible fix.

- During 0.x, increase the minor for a feature or a compatibility change.

- Increase the build, a positive integer, for each candidate that you distribute.

To see the identity, right-click the menu bar icon and choose **About deepWidgets**. The panel shows the product version, the build, and the short Git commit. A development build or a modified build has a label. A dash shows a field that an old build does not have. A local crash report at startup has the full commit and the runtime version, also before the host is ready.

### Verify a candidate `packaged_app.release.verify`

1. Set the version and the build in the release file.

2. Write the release notes.

3. Commit the changes.

4. Build the image one time from that clean commit with `pnpm --dir apps/desktop run package:mac:arm64:unsigned`. A public release uses the signed and notarized packaging path.

5. On macOS, run `node tools/check-desktop-release.mjs --dmg "$DMG" --commit "$(git rev-parse HEAD)"`. The check mounts the image read-only. It checks the file name, the native and Electron data, and the bundled DSH manifests. It prints one JSON line with the SHA-256 of the image.

6. For a stable candidate, use a clean checkout at the release commit.

7. Tag that commit `deepwidgets-v<version>`.

8. Run the same command with `--release`. This mode also checks that Gatekeeper accepts the app. The file name must have no `-unsigned` or `-unnotarized` suffix. The release file at the commit must give the same version and build. The tag must point at the commit.

9. Distribute the image that the check accepted.

To test three checks of `--release`, run `node --test tools/check-desktop-release.test.mjs`. The test covers the clean flag, the release file at the commit, and the tag.

## Release build `packaged_app.release_build`

The unit `ci.release_build` adds the workflow `.github/workflows/desktop-release.yml`. It is the only workflow of deepWidgets. No workflow runs on a pull request or on a push to a branch. Run the checks of `head.checks` on a Mac before a merge.

The workflow has two triggers:

- A push of a tag `deepwidgets-v*`.

- A manual run (`workflow_dispatch`).

The workflow builds the Apple Silicon disk image on a macOS runner from a clean checkout with the frozen lockfile. Then it runs `tools/check-desktop-release.mjs` on the image. The check writes a receipt, a JSON line with the SHA-256 of the image.

A run on a tag ref is a release run, also when the operator starts it by hand. A rebuild of a tagged release must meet the same checks. A release run does these steps:

- It stops when the tag is not `deepwidgets-v<version>`, with the version of `deepwidgets/release.json`.

- It stops when the signing secrets do not exist.

- It stops when a release for the tag exists. This check occurs before the install, so it costs no build.

- It builds a signed and notarized image.

- It runs the check with `--release`.

A manual run on a branch is not a release run. It does these steps:

- It builds a signed image when the signing secrets exist.

- It builds an unsigned image when the signing secrets do not exist.

- It runs the check without `--release`, so an unsigned image passes.

The workflow uses seven secrets. When the secret `MACOS_CERTIFICATE_P12_BASE64` exists, `tools/write-macos-signing-env.mjs` writes `apps/desktop/.env.macos`. The workflow writes no secret value into a log.

| Secret | Content |
|---|---|
| `MACOS_CERTIFICATE_P12_BASE64` | The Developer ID Application certificate and its private key, as a `.p12` file in base64. |
| `MACOS_CERTIFICATE_PASSWORD` | The password of the `.p12` file. |
| `MACOS_SIGNING_IDENTITY` | The name of the signing identity in the certificate, with or without the prefix `Developer ID Application:`. The script removes the prefix. |
| `MACOS_TEAM_ID` | The Apple developer team ID. |
| `APPLE_API_KEY_P8_BASE64` | The App Store Connect API key for notarization, as a `.p8` file in base64. |
| `APPLE_API_KEY_ID` | The ID of the API key. |
| `APPLE_API_ISSUER` | The issuer ID of the API key. |

The workflow publishes nothing. After the check passes, it makes a draft GitHub Release and attaches the disk image and the receipt. The tag of the draft release has one of these names:

- A release run uses its tag `deepwidgets-v<version>`.

- A run on a branch uses `deepwidgets-candidate-<version>-<run number>.<run attempt>`. No other run can have this name. A draft release makes no git tag until someone publishes it.

The title of the draft release gives the version and the build. The title of an unsigned image also has the word "unsigned". The workflow never replaces a file of a release. Delete each draft release that you do not need.

When the build fails, the workflow keeps the folder `apps/desktop/.desktop-build/packaging-runs` as the artifact `deepwidgets-packaging-runs` for 1 day. This artifact can hold the signing identity and the team ID. Both are public in each signed app. A run stops after 60 minutes.

The repository is private and uses GitHub Free. On 2026-12-03, the GitHub documentation gave these limits:

- GitHub Free includes 12 US dollars of Actions use each month. This is about 193 minutes on a macOS runner.

- Artifact storage is at most 500 MB. Only the failure logs use it. One disk image is about 310 MB, so the image goes to a draft release.

On 2026-12-04, the GitHub documentation gave these limits for a release:

- Each file of a release must be smaller than 2 GiB.

- A release has no limit on its total size.

- The billing page for Actions does not count release files as storage.

The signed path is not verified. The operator must add the seven secrets before a tag run can pass.

## Open points `packaged_app.open`

- `packaged_app.open.update_feeds`: the upload and publication tools still name the artifacts `deepseek-harness-*`. These tools are `desktop-upload-plan.ts`, `retain-desktop-ci.ts`, and `installed-update-distribution.ts` in `apps/desktop/scripts/`. Thus a `test` or `production` release of the fork does not work. The fork has no update server, so no unit changes these tools. A unit that adds an update server must rename them.
