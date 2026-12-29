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

- **Closure discovery (`scripts/deepwidgets-packages.mjs`)**: Starting from `@deepwidgets/mcp` (excluding Host-VM-only dependencies `@modelcontextprotocol/*`, `validate-npm-package-name`, and `@deepseek-ai/*`) plus the 8 `CORE` packages (`react`, `react-dom`, `@types/react`, `@types/react-dom`, `@openuidev/react-lang`, `zod`, `@deepwidgets/widget-kit`, `@deepwidgets/shell`), `collectDeepwidgetsClosure(staging, target)` walks `dependencies`, `peerDependencies`, and target-matching `optionalDependencies` (166 package folders on `darwin-arm64`, measured on the built app on 2026-11-29).
  - `typescript` is in `app.asar.unpacked` with its `.d.ts` files, about 24 MB in all (since the unit `contract.returns`). The install gate `output` runs `berberine/mcp/lib/output-child.js` from there, and TypeScript reads its library type files from the disk. `tsgolint` does not need them, because it embeds the TypeScript `es2024` and `dom` standard library declarations in its Go binary.

- **Selective `.d.ts` retention and `builder-util` parity (`packaged_app.types`)**: `desktopRuntimeFileExclusion` (`apps/desktop/scripts/runtime-file-policy.ts`) accepts `retainedDeclarationPackages?: ReadonlySet<string>` from `deepwidgetsTypePackageNames(BUILD_ROOT, target)` in `prepare-dsh.ts`. `.d.[cm]?ts` files are retained only for packages in that closure (about 30 MB of `.d.ts` files in `app.asar.unpacked`, measured on 2026-11-29) and stripped everywhere else. It also omits `.DS_Store` and `.gitkeep` (such as `pnpm/dist/node_modules/undici/lib/llhttp/.gitkeep`) to match `builder-util`'s unconditional `walk()` exclusions so `verifyRuntimeArchive` matches `desktop-runtime.json` byte-for-byte.

- **ASAR unpacking (`beforePack`)**: `apps/desktop/scripts/electron-builder-config.mjs` appends `deepwidgetsPackageDirectories(buildPaths.dsh, target)` patterns to `context.packager.config.asarUnpack` alongside `officePackageDirectories`. On signed macOS builds, `signMacOSRuntime` (`apps/desktop/scripts/macos-runtime.ts`) automatically signs every Mach-O binary in `dsh/` (`bin/esbuild`, `bin/tsgolint`, and native `.node` addons) before `electron-builder` packages the bundle.

## Parts that the app does not ship `packaged_app.omit`

On 2026-12-26 the operator decided that the app ships no part that berberine does not use. The installed app `0.3.16` has a size of about 1.4 GB. The trim turns off the row of a plugin and keeps its package. Thus the packager still copied these parts into the app.

| Part | Size | Why the app had it | Why berberine does not need it |
|---|---|---|---|
| Python with `numpy`, `pandas`, and `lxml` | 182 MB | DSH gives it to its agents for scripts | The row `workspace-dependencies` is off |
| LibreOffice | 174 MB | DSH shows and converts Office files with it | The rows `office-kit` and `skill-office` are off |
| A second Node binary | 122 MB | DSH starts its command manager with it | Electron runs as Node, and each other process of berberine uses that |
| The local speech engine | 34 MB | An optional DSH bundle writes speech as text | No profile of berberine has this bundle |
| The folder `docs/` | 25 MB | The npm package of the DSH command line has it | No code reads it, and it has internal notes and brand files |

- **The omit list**: `scripts/berberine-omitted-parts.mjs` names each part that `node_modules` must not have in the app. `prepare-dsh.ts` reads the list when it copies the packages, before it seals `desktop-runtime.json`. `tools/smoke-packaged-app.mjs` reads the same list and fails when the built app has one of the parts.

- **The folder `primary-runtime`**: the build puts only pnpm in `runtime/primary-runtime/dependencies/pnpm`. The path of pnpm does not change, because the widget kit uses it. The build downloads no Python and no Node.

- **The command manager**: the menu item that installs the command `dsh` runs its worker with the executable of the app and `ELECTRON_RUN_AS_NODE=1`.

- **The packages stay in the repository**: this part changes only the packaged app. To bring back a part, remove its line from the omit list and turn on its row.

## Packages that no kept row imports `packaged_app.unused`

On 2026-12-26 the operator decided on a second cut. After `packaged_app.omit`, the app had a size of 798 MB. This part takes out three things.

| Part | Size | Why berberine does not need it |
|---|---|---|
| 453 npm packages | about 235 MB | No kept row and no widget gate imports them |
| The language files of Electron, except English | 49 MB | They hold only the built-in texts of Chromium |
| The command `dsh` with its installer | less than 1 MB | The operator does not see it as a part of the product, and it needs the packages above |

- **The package list**: `scripts/berberine-omitted-packages.txt` names each package that the app leaves out. The omit list of `packaged_app.omit` reads it. The app keeps a package that is not in the list. Thus a new package of an upstream sync stays in the app until a person adds it to the list.

- **The trace**: `tools/app-packages.mjs` makes the list from an installed runtime. It starts at the rows of `berberine/trim/rows.host.txt` and `rows.client.txt`, at the entries of the host, and at each script of the `@berberine/*` packages. It follows each `import`, `require`, and `import()` with `esbuild`.

- **Packages that load by name**: a trace does not see a package name in a variable. The trace script names these packages and keeps their dependencies too. They are `open`, `@deepseek-ai/dsh-web-frontend`, `node-addon-require-builtin`, and `@sentry/node-native-stacktrace`. The trace also keeps the native package of each kept package.

- **The check of each build**: `prepare-dsh.ts` runs the trace on the full install, before it leaves out a package. The full install is in the temp folder of the system. Thus the trace cannot find a package in the repository. A package is needed when a shipped file imports it. The build stops when a needed package is in the list.

- **The payload smoke**: it no longer checks `sharp`, the HTML converter, the terminal, and the text search, because the app does not have these packages. The other checks stay.

- **The command `dsh`**: the menu has no item for it, and the folder `runtime/cli` is not in the app. The file `cli.js` of the host stays, because the build smoke installs a plugin with it.

- **The languages**: `electronLanguages` of the macOS build is `en`. The texts of DSH and of berberine do not come from these files.

- **The packages stay in the repository**: to bring back a package, remove its line from the list.

## Physical path re-anchoring and app relocation `packaged_app.paths`

Inside the Host (`ELECTRON_RUN_AS_NODE=1`), `require.resolve(...)` returns virtual paths under `.../Contents/Resources/app.asar/dsh/node_modules/...`.

- **Physical path helper**: `physicalPath` (`deepwidgets/mcp/src/creation.ts`) and `physicalFolder` (`deepwidgets/kit/src/folder.ts`) rewrite `([\\/])app\.asar(?=[\\/])` to `$1app.asar.unpacked` and verify `existsSync(unpacked)` (failing loud if an asset was omitted from `asarUnpack`). In unpackaged dev/CLI runs, the path contains no `app.asar` segment and is returned unchanged.

- **Process and asset routing**:
  - `deepwidgets/kit/src/folder.ts` (`appCoreFolders()`): resolves all 8 `CORE` packages to physical folders in `app.asar.unpacked`. On every Host boot, `KitService.startLocked()` (`deepwidgets/kit/src/index.ts`) calls `this.linkCore(dir)`, atomically refreshing `<kit>/versions/<current>/core/<name>` symlinks if the user moved `deepWidgets.app` (for example from Downloads to `/Applications`).
  - `deepwidgets/mcp/src/creation.ts` (`tools()`): loads `esbuild` from its physical `app.asar.unpacked` entry (`require(physicalPath(require.resolve('esbuild')))`) without setting `ESBUILD_BINARY_PATH` (because `@deepwidgets/mcp` uses `esbuild@0.28.x` while `vite@6.4.x` nests `esbuild@0.25.x`, so each `esbuild` JS wrapper must spawn its own sibling binary in `app.asar.unpacked`); re-anchors `oxlint`, `tsgolint`, `zod`, `widgetTypes`, `template`, and `pageTemplate` to `app.asar.unpacked`; and intentionally keeps `child` (`lib/testrun-child.js`) on its virtual `app.asar` path so `testrun-child.js` resolves `@deepseek-ai/cordis` and `@deepwidgets/widgets` inside `app.asar`.
  - `deepwidgets/mcp/src/page-gate.ts`: `packageRoot()` returns the physical `app.asar.unpacked` folder of `@deepwidgets/mcp`, so `page-build-child.js` runs directly from `app.asar.unpacked`. Because `page-build-child.js`, `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tailwindcss`, and `CORE` all reside in `app.asar.unpacked`, Vite's `vite/modulepreload-polyfill` and nested `esbuild` binary resolve natively inside `app.asar.unpacked` and produce zero false `outputFence` warnings.

## Checks and CI `packaged_app.ci`

On 2026-12-02 the operator decided that GitHub Actions runs no test and no pull request check. The checks of the app are the local scripts that `CLAUDE.md` lists in `head.checks`. The operator and the agents run them on the Mac.

GitHub Actions builds only a release candidate, and only when the operator starts a run. The build runs on the Mac of the operator through a self-hosted runner (`packaged_app.release_build`).

## Desktop release identity `packaged_app.release`

[The release file](../../berberine/release.json) gives the product version and the native build number of a standalone package. The DSH runtime keeps its workspace version. The packaging step checks the runtime descriptor and the installed CLI and host packages separately.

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

The unit `ci.release_build` adds the workflow `.github/workflows/desktop-release.yml`. It is the only workflow of deepWidgets. No workflow runs on a pull request, on a push, or on a tag. Run the checks of `head.checks` on a Mac before a merge.

### Where the build runs `packaged_app.release_build.runner`

On 2026-12-04 the operator decided that the build runs on his own Mac. A self-hosted GitHub Actions runner on that Mac runs the job. The job has `runs-on: [self-hosted, macOS, ARM64]`. This has these effects:

- A self-hosted runner uses no paid Actions minutes.

- The job uses the Xcode tools and the pnpm store of the Mac.

The operator uses this Mac each day. Thus a run must leave the Mac as it found it (`packaged_app.release_build.clean`).

### Start a run `packaged_app.release_build.start`

The workflow has one trigger, a manual run (`workflow_dispatch`). A tag push starts no run. Thus a tag push cannot start code on the Mac.

To start a run, use this command:

```bash
gh workflow run desktop-release.yml --ref <tag or branch>
```

A run on a tag ref is a release run. A run on a branch is a candidate run.

### Release run `packaged_app.release_build.release_run`

A release run does these steps:

- It stops when the tag is not `berberine-v<version>`, with the version of `berberine/release.json`, or when `berberine/changelog.json` has no valid entry for that version.

- It stops when the certificate secret `MACOS_CERTIFICATE_P12_BASE64` or one of the four R2 secrets does not exist.

- It builds a signed and notarized DMG, ZIP, and blockmap with `DSH_DESKTOP_AUTO_UPDATE_ENV=berberine` (embedding `Contents/Resources/app-update.yml` pointing at `https://dl.berberine.app/updates/` on channel `stable`, with no DSH mandatory-update policy server).

- It runs `tools/check-desktop-release.mjs` with `--zip` and `--release`.

- It puts the DMG, ZIP, blockmap, and `receipt.json` in R2 under the create-only key prefix `releases/<version>/b<build>/`.

- It runs `tools/promote-release-r2.mjs` to archive `stable-mac.yml` and `latest.json` under `releases/<version>/b<build>/`, update `updates/stable-mac.yml`, `updates/latest-mac.yml`, `updates/latest.json`, and `updates/releases.json`, and append an immutable audit event under `updates/events/`. When `stage=true`, `updates/latest.json` carries `"live": false`.

- It publishes or updates a lightweight GitHub Release on `berberine-v<version>` with the changelog, hashes, audit event key, and `dl.berberine.app` links (no binary uploaded to GitHub).

The version and the build come from `berberine/release.json`. The release notes come from `berberine/changelog.json`. The receipt is the output of the check, a JSON line with the DMG and ZIP sizes, SHA-256, SHA-512, commit, and embedded update feed. See [`docs/RELEASING.md`](../RELEASING.md) for the operator setup, release, and rollback procedures.

### Candidate run `packaged_app.release_build.candidate_run`

A candidate run does these steps:

- It builds a signed image when the signing secrets exist.

- It builds an unsigned image when the signing secrets do not exist.

- It runs the check without `--release`, so an unsigned image passes.

- When the four R2 secrets exist, it puts the image and the receipt in R2 under the key prefix `candidates/<version>/b<build>/<run number>.<run attempt>/`.

- When the R2 secrets do not exist, it uploads nothing. The image stays in the work folder of the runner, and the job summary shows its path.

The next run deletes the work folder of the build. Thus copy an image that you need before the next run starts.

### Secrets `packaged_app.release_build.secrets`

The workflow uses eleven secrets. `tools/write-macos-signing-env.mjs` writes `apps/desktop/.env.macos` from the signing secrets. The tag check of a release run tests only the certificate secret `MACOS_CERTIFICATE_P12_BASE64`. When another signing setting does not exist, the script names that setting. The cleanup tool removes `.env.macos` and the key files (`packaged_app.release_build.clean`). The workflow and the scripts write no secret value into a log.

| Secret | Content |
|---|---|
| `MACOS_CERTIFICATE_P12_BASE64` | The Developer ID Application certificate and its private key, as a `.p12` file in base64. |
| `MACOS_CERTIFICATE_PASSWORD` | The password of the `.p12` file. |
| `MACOS_SIGNING_IDENTITY` | The name of the signing identity in the certificate. |
| `MACOS_TEAM_ID` | The Apple developer team ID. |
| `APPLE_API_KEY_P8_BASE64` | The App Store Connect API key for notarization, as a `.p8` file in base64. |
| `APPLE_API_KEY_ID` | The ID of the API key. |
| `APPLE_API_ISSUER` | The issuer ID of the API key. |
| `R2_ACCOUNT_ID` | The Cloudflare account ID. The upload uses the endpoint `https://<account ID>.r2.cloudflarestorage.com`. |
| `R2_ACCESS_KEY_ID` | The access key ID of the R2 API token. |
| `R2_SECRET_ACCESS_KEY` | The secret access key of the R2 API token. |
| `R2_BUCKET` | The name of the R2 bucket. |

### The time server of Apple `packaged_app.release_build.timestamp`

Each signature needs a timestamp from the time server of Apple. Sometimes the server gives no answer. On 2026-12-28 this stopped a build after some minutes. Now the build signs the same file again:

| What the build signs | Waits before each new try | Code |
|---|---|---|
| The test signature, and each file of the app | 5, 15, 30, and 60 seconds | `apps/desktop/scripts/berberine-timestamp.mjs` |
| The disk image | 5, 10, and 15 seconds | `patches/dmg-builder@26.17.0.patch` |

Each other error of `codesign` stops the signing at once. The message of a failed signing gives the error of each file, because the build log has nothing else.

### R2 keys and the create-only rule `packaged_app.release_build.r2`

`tools/upload-release-r2.mjs` puts the files in R2. It puts the image first and the receipt last. The key of a file is the key prefix and the file name.

The workflow never replaces an object in R2. Each put sends `If-None-Match: *`. R2 refuses a put on a key that exists, with status 412. Then the script reads the hash that R2 stores for that object:

- When the stored hash is equal to the hash of the file, the file is already in R2. The run continues.

- When the stored hash is different, the run stops.

Each put stores the SHA-256 of the file in the metadata `x-amz-meta-sha256`. Each put also sends `Content-MD5`, so R2 refuses a changed body. After each put, the script reads the object with `HeadObject`. The size must be equal to the size of the file. The script also compares the stored hash. After a put with status 200, R2 gives back the hash that the put sent. Thus this comparison cannot find a changed body. `Content-MD5` protects the bytes. When a request has no data for 120 seconds, the script stops with an error that names the key.

The script does not send a put two times. It sends no ACL. An error message gives the key and the status, and no secret value.

A second build of the same commit can give an image with a different hash. When a release run stops after the upload of the image, increase the build in `berberine/release.json`. Then start a new run.

### Clean the Mac `packaged_app.release_build.clean`

The package scripts make app bundles with the bundle ID `com.rohanmalik.deepwidgets`. This is the bundle ID of the app that the operator uses. LaunchServices of macOS registers an app bundle that it finds on the disk. On 2026-12-03 macOS started a test build as the login item of the operator. The newest registered build replaced his own app.

A run can also end abruptly. A cancel, the time limit, or a dead runner stops the processes of the job. Then the cleanup code of these processes does not run. Thus the tool `tools/release-run-cleanup.mjs` repairs the Mac. The tool has two modes.

The tool needs two options, `--work-folder <path>` and `--temp-folder <path>`. The job gives `$GITHUB_WORKSPACE` and `$RUNNER_TEMP`. The tool never guesses a folder. When an option does not exist or is empty, the tool changes nothing. It exits with a usage error.

The job runs `--preflight` after the checkout and before the tag check. This mode repairs what an earlier run left. It does these steps:

- It removes the machine lock when the owner process is dead (`packaged_app.release_build.lock`).

- It removes the temporary signing keychains (`packaged_app.release_build.keychain`).

- It removes the signing files.

- It removes the app bundles.

- It counts the LaunchServices records.

The job runs `--after` in an `always()` step after the image check. This mode does the same steps for this run. It removes the machine lock last, and only when the lock belongs to this run (`packaged_app.release_build.lock`).

The upload to R2 runs when the image check passed and the run is not cancelled. It also runs when the cleanup step failed. Then the job ends as failed.

The signing files are `apps/desktop/.env.macos` in the work folder, and `developer-id.p12` and each `AuthKey_*.p8` file in the temp folder. The tool removes no file outside these two folders.

The tool removes the app bundles in these steps:

1. Find each `.app` bundle in `apps/desktop/.desktop-build` of the work folder.

2. Run `lsregister -u` on each bundle. A failure of this command does not fail the job.

3. Remove each bundle.

4. Count each LaunchServices record of the bundle ID with a bundle in the work folder that exists on the disk.

5. If the count is more than 0, fail the job.

A record of a bundle that is not on the disk does not count. Such a record cannot start an app (inferred). Thus it does not fail the job.

Each part of the tool runs also when another part fails. When a part fails, the exit code is 1. A second run of the tool gives the same result as the first run.

When the runner dies, run this command. Replace the two placeholders with the work folder and the temp folder of the runner, for example `~/actions-runner/_work/deepWidgets/deepWidgets` and `~/actions-runner/_work/_temp`.

```bash
node tools/release-run-cleanup.mjs --preflight --work-folder <work folder of the runner> --temp-folder <temp folder of the runner>
```

### Signing keychain `packaged_app.release_build.keychain`

A signed build makes a temporary keychain for the Developer ID key. The packaging code `apps/desktop/scripts/macos-signing-keychain.mjs` makes the keychain `<temporary folder>/dsh-macos-signing-<random>/signing.keychain-db`. The code unlocks the keychain and puts it first in the keychain search list of the user. `codesign` finds the identity only in a keychain on that list. When the packaging ends, the code puts back the old list and deletes the keychain.

An abrupt end skips that cleanup. Then the keychain stays on the disk with the private key. It stays unlocked until the user logs out. It also stays first in the search list.

The cleanup tool repairs this in these steps:

1. Read the search list with `security list-keychains -d user`.

2. Set the list again without each temporary signing keychain.

3. Delete each temporary signing keychain with `security delete-keychain`.

4. Remove the folder of each temporary signing keychain.

The tool never removes the login keychain or the System keychain from the list. It never deletes them.

The tool never sets an empty search list. When the list has only temporary signing keychains, and their files are not on the disk, the list stays as it is.

A process that holds the machine lock can be in a signed build. Thus the tool does not touch the keychains while another process holds the lock. The next cleanup removes them.

When no process holds the lock, the tool removes each temporary signing keychain. Thus a signed build by hand must hold the machine lock. Else a release run can delete the keychain of that build.

### Machine lock `packaged_app.release_build.lock`

The package scripts start a host with a temporary `DSH_HOME` for their runtime checks. Only one app or smoke run can occur on the Mac at a time (`head.commands` in `CLAUDE.md`). Thus the build step waits for the lock `/tmp/deepwidgets-smoke.lock` before it starts. The lock is an empty folder.

After the build step takes the lock, it writes the owner file `/tmp/deepwidgets-smoke.lock.owner`. The file has these lines:

- `run_id=<run ID>`

- `run_attempt=<run attempt>`

- `pid=<process ID>`, the process ID of the runner worker of the job

- `lock_inode=<inode>` and `lock_birth=<birth time>`, the identity of the lock folder from `stat -f %i` and `stat -f %B`

The lock folder stays empty, so the other agents use the lock as before.

An owner file can stay after its lock goes. Then an agent can take a new lock. The new lock folder has a different identity. Thus the identity binds the owner file to one lock folder.

The cleanup tool uses the owner file in these ways:

- When no lock exists, the tool removes only the owner file.

- When the lock folder on the disk has a different identity, the tool removes only the owner file.

- `--after` removes the lock and then the owner file only when the identity is equal. The run ID and the run attempt must also be those of this run.

- `--preflight` removes the lock and the owner file only when the identity is equal and the owner process is not alive.

- `--preflight` never removes a lock with no owner file, because an agent holds that lock.

A second attempt of a run has the same run ID and a different run attempt. Thus it keeps a lock that it did not take.

All runs share one concurrency group, so only one run occurs at a time. A new run does not cancel a run in progress. GitHub keeps one waiting run for each group. When a third run starts while one run runs and one run waits, the third run replaces the run that waits. The wait for the lock counts toward the time limit of the job. Thus a run stops after 120 minutes.

### Failure artifact `packaged_app.release_build.failure_artifact`

When the build fails, the workflow keeps `apps/desktop/.desktop-build/packaging-runs` as the artifact `deepwidgets-packaging-runs` for 1 day. No artifact holds the disk image.

### Limits `packaged_app.release_build.limits`

The repository is private and uses GitHub Free. On 2026-12-04, the GitHub documentation and the Cloudflare documentation gave these limits:

- A self-hosted runner uses no paid Actions minutes.

- Artifact storage is at most 500 MB. Only the failure logs use that storage. One disk image is about 310 MB, and it goes to R2.

- One R2 put holds at most 5 GiB.

### Trust `packaged_app.release_build.trust`

Each person or agent that can write to the repository can start code on the Mac through the runner. That person or agent can start a run on any branch. That branch can change the workflow and the build scripts. A workflow file on a pushed branch can also name the runner and start with no manual run. The code runs as the user of the runner, with access to the secrets of the job and the files of that user. Give write access only to people and agents that the operator trusts.

### Set up the Mac and R2 `packaged_app.release_build.setup`

Only the operator can do these steps. Each value in angle brackets is a placeholder. Use the value that the GitHub page or the Cloudflare page shows.

Add the runner:

1. On GitHub, open the settings of the repository.

2. Go to **Actions**, then **Runners**, then **New self-hosted runner**.

3. Select **macOS** and **ARM64**.

4. On the Mac, make a new folder for the runner, for example `~/actions-runner`.

5. In that folder, run the download commands that the page shows.

6. Run `./config.sh --url https://github.com/<owner>/<repository> --token <registration token>`. The token expires after one hour.

7. Keep the default labels `self-hosted`, `macOS`, and `ARM64`.

8. Run `./svc.sh install` in the runner folder.

9. Run `./svc.sh start` in the runner folder.

10. Make sure that the **Runners** page shows the runner as idle.

The GitHub documentation does not say whether the service runs after the operator logs out.

Make the R2 bucket:

1. In the Cloudflare dashboard, open **R2 Object Storage**.

2. Create the bucket `<bucket name>`. Keep public access off.

3. Open **Manage API tokens**.

4. Create an API token with the permission **Object Read & Write**.

5. Apply the token to the bucket `<bucket name>` only.

6. Copy the access key ID and the secret access key. The page shows the secret access key only one time.

7. Copy the account ID from the R2 overview page.

Add the secrets:

1. For each secret with a text value, run `gh secret set <secret name> --repo <owner>/<repository>`. Paste the value when `gh` asks for it.

2. For each secret with a file value, run `base64 -i <file> | gh secret set <secret name> --repo <owner>/<repository>`.

3. Run `gh secret list --repo <owner>/<repository>`.

4. Make sure that the list shows the eleven names.

## Open points `packaged_app.open`

- `packaged_app.open.update_feeds`: the upload and publication tools still name the artifacts `deepseek-harness-*`. These tools are `desktop-upload-plan.ts`, `retain-desktop-ci.ts`, and `installed-update-distribution.ts` in `apps/desktop/scripts/`. Thus a `test` or `production` release of the fork does not work. The fork has no update server, so no unit changes these tools. A unit that adds an update server must rename them.

- `packaged_app.open.r2_update_feed`: **resolved** by `DSH_DESKTOP_AUTO_UPDATE_ENV=berberine` and `tools/promote-release-r2.mjs`, which publish `updates/stable-mac.yml`, `updates/latest-mac.yml`, `updates/latest.json`, `updates/releases.json`, and immutable `updates/events/` audit records.

- `packaged_app.open.r2_bucket_lock`: the bucket has no bucket lock yet. A bucket lock can keep each object under `releases/` for a fixed time. A put on a locked key can give status 409.

- `packaged_app.open.r2_custom_domain`: operator one-time setup — enable R2 in the `berberine.app` Cloudflare account, create `berberine-releases`, and attach custom domain `dl.berberine.app` (`docs/RELEASING.md`).

- `packaged_app.open.download_worker`: implemented in `Ronitron007/berberine-site` (`src/worker.ts`); enable its `RELEASES` R2 binding in `wrangler.jsonc` once the bucket exists.

[`docs/distribution/plan.md`](../distribution/plan.md), from [Ronitron007/deepWidgets#244](https://github.com/Ronitron007/deepWidgets/pull/244), is a source of parts for these four open points. It is not the authority.
