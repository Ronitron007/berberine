# berberine `head`

This file is the head node for every agent in this repository. Read it before any other agent file.

## What this repository is `head.what`

berberine is an unofficial fork of DeepSeek Harness (DSH). The fork started as one squashed copy of DSH commit `22ddee3`. On 2026-11-02, [Ronitron007/deepWidgets#73](https://github.com/Ronitron007/deepWidgets/pull/73) merged DSH `master` `ce7073d5` into the fork through the vendor branch `rohan/dsh-upstream`. That upstream commit has Cordis `4.0.0-rc.11`. On 2026-12-05, [Ronitron007/deepWidgets#253](https://github.com/Ronitron007/deepWidgets/pull/253) merged DSH `master` `841f76d3` in the same way. That upstream commit has Cordis `4.2.0-alpha.2`. `docs/plans/upstream-sync.md` tells how a sync works. `UPSTREAM.md` gives the upstream commits and the license.

berberine turns the PC desktop into a local-first, post-app UI runtime where any MCP-capable agent can spawn, inspect, operate, await, compose, and dispose live `.tsx` surfaces and bounded sub-agents under the PC owner's control — standardized on React 19, with OpenUI as the program layer and Vercel UI SDK (`@ui-sdk/core` + `@ui-sdk/react`) as the control primitives under it: `@berberine/shell/ui/*` wraps each UI SDK control, and the OpenUI catalog exposes the wrapper (`widget.ui_sdk_under_openui`, decided on 2026-12-01), agent widgets isolated in per-slug `node:worker_threads` isolates connected to Master Cordis Control-Plane plugins through `PluginBridge`, and optional remote connectors deferred until the local loop is proven. Read the [product direction](docs/specs/product-direction.md), the [unified UI architecture verdict](docs/explore/reviews/future-of-ui-verdict.md) (superseded on the removal of OpenUI), the [UI SDK spike](docs/explore/widget-system/ui-sdk-spike.md), and the [control-plane plugins and worker widgets brief](docs/explore/reviews/control-plane-plugins-and-worker-widgets.md) before planning, implementing, or reviewing work. Use the unit brief for assigned scope and raise conflicts with the operator.

The desktop widgets run on Cordis. DSH supplies the Cordis host, client, and Electron desktop app. berberine starts from DSH and turns off the parts it does not use.

## Why most code does not run `head.why`

Most code in this repository is DSH code that berberine does not need. The repository has 463 workspace packages, with the root. At boot, the desktop app composes 230 host plugin rows. The floating widget needs only a small part of them.

The operator keeps the unused code on purpose. It shows how DSH writes Cordis plugins, and the operator reads it. Do not delete it to make the repository smaller.

## How the trim turns code off `head.trim`

- To turn off a plugin, set `disabled: true` on its row in a berberine patch file. Put a `# berberine-trim: <reason>` comment above the row. Keep the row.

- Keep each package that no row loads. Do not delete its files, and do not comment them out.

- When a kept file must change, comment out the old lines. Put the marker `berberine-trim: <reason>` on the first commented line. `git grep berberine-trim` lists each block.

- Delete packages only when the operator asks.

Code without a comment can still be off. A plugin row is off when a patch layer sets `disabled: true`, or when its `!!js` condition is true. A row that waits for a missing service stays pending and does not run. Thus a comment search does not tell you which code runs.

## Status `head.status`

| Item | State on 2026-11-10 |
|---|---|
| Rows that berberine turns off | `berberine/trim/cordis.patch.yml` turns off 182 of the 230 host rows. Upstream turns off 2 more, `tool-registry-ptc` and `tool-session-control`. The rows `hmr` and `timer` are on again for the widget system (`widget_rows`). The patch also inserts the row `logger-console` (`safe_host.log`). Some kept rows stay pending, because the agent rows are off. |
| Our packages | `berberine/probe` and `berberine/trace` (TypeScript). `berberine/trim`: the trim patch, the row lists, and the test bundle `fixtures/widget-rows-install`. The widget MVP (spec `widget_mvp`) adds these packages: `berberine/widgets` (the runtime, service `widgets`), `berberine/widget-sample` (`sample`, a counter only for checks: `BERBERINE_SAMPLE=1`), `berberine/shell` (the widget page, built with Vite), `berberine/mcp` (the MCP server for agents, see its `README.md`). The agent library (spec `agent_library`) adds `berberine/widget-kit`: the core of the widget page and the contract `ChildProps`. The shell keeps only the default child. The shell and `widget-kit` use `react` and `react-dom` 19.3.1 (spec `react19`). Since the upstream sync of `841f76d3`, the DSH packages also use React 19, and `pnpm-workspace.yaml` has no React override (spec `react19.upstream_sync.react`). The shell depends on `react-is` 19.3.1. Thus `recharts`, which needs `react-is` as a peer, gets version 19 from the shell. The shell depends on `@ui-sdk/core` and `@ui-sdk/react` at exactly `0.1.0-beta.20` (spec `ui_sdk`). The files of `src/ui/` are the components for agent pages (see the row Page components). The catalog entries `Select`, `Combobox`, `Slider`, `Dialog`, and `Popover` of `shadcn-widgets@1` each load their part in a lazy chunk of their own. The unit `library.build_gate` adds the page gates: when a bundle has `page/`, `widget_install` checks its fixed files, type-checks it, builds it with Vite (`berberine/mcp/src/page-gate.ts`), and asks Electron main for the render check in a hidden window (`apps/desktop/src/berberine-render-check.ts`). The import fence and the output fence of the build do not refuse a page. Each finding is a warning in the install answer, and the host logs one line for the install (spec `agent_library.fence_warn`). Vite builds into `<profile>/berberine-widgets/<slug>/page-<hash>.tmp`, which becomes `page-<hash>` when the gates pass. After the install applies, the link `<slug>/page` swaps to that build. A slug keeps its last 3 builds. `apps/desktop/src/berberine-page-path.ts` resolves a page file and refuses a path outside the folder of the slug. The shell exports its shadcn pieces (`./ui/*`, `./components/*`), its library (`./library`), and the base sheet `page.css` of an agent page. The tool `widget_template` gives six files, `src/index.ts` and the five files of `page/`, with an example child and an example library (`berberine/mcp/widget/template/`, spec `agent_library.guide.one_way`). Its `src/index.ts` sets `catalog`. The mode `library` and the tool `library_template` are gone. The child of a page names its own catalog id, and the widget sets `catalog` to it. The render check compares the two ids and refuses a page with another id (`wrong-catalog`, spec `agent_library.guide.catalog`). The main widget (spec `main_widget`) adds `berberine/widget-main`: the built-in widget `main`, which lists, turns off, turns on, and removes the other widgets. Electron main opens one floating window for each widget (`apps/desktop/src/berberine-windows.ts`). Electron main shows or hides each floating window as the host says (`main_widget.window_state`). The table `windows` of the domain `widgets` keeps the window data of each slug, and the bar writes it through `POST /api/widget-windows/<slug>` (spec `window_manager.data`). Each floating window has a header of 28 points over its page, in a view of its own: the title at rest, and on hover the window button and the more button (spec `window_manager.header`, `apps/desktop/src/berberine-window-bar.ts`). The more menu has Show on All Desktops, Reset Position, and Minimise. A click of the window button minimises the window. A window is on screen or minimised, and there is no Close and no Hide (spec `window_manager.one_state`). Minimise puts the window in the dock at the right edge of the primary display (`apps/desktop/src/berberine-dock.ts`). The open dock shows the title and the `window.chip` value. A click opens the window with the focus. `w.attention()` jiggles the item and leaves a dot. The header sends `minimised` through the same route, as an operator choice in `chosen`. While a slug is minimised, a state write sends its chip value in a `window` frame. Each window loads from the widget origin of its slug, `dsh-app://w-<slug>.widget` (spec `agent_library.serving`, `apps/desktop/src/berberine-origin.ts`). A slug with a page link loads its page at `/widget/<slug>/`. Each other slug loads the shared shell at `/widget/`. A widget origin forwards only `/api/widgets/<slug>/` to the host. Another slug gets 403. Each response of a widget origin, and of the `/widget/` route of the origin `app`, has a `Content-Security-Policy` header with `frame-ancestors 'none'`. The host sends the page state with the IPC message `berberine-pages`. When the page link of a slug changes, its window loads again. When an agent page fails two times in 60 s, its window shows the shared shell with a notice. The origin `app` keeps its routes. The widget kit (spec `kit`) adds `berberine/kit`, the service `kit`. The canvas (spec `canvas`) adds the seed folder `berberine/mcp/widget/seed/canvas/`, a widget made the way an agent makes one. Its page shows a Quickdraw board. Its host half makes the records of each call, so a call completes while the window is hidden (`canvas.any_window`). At each start of the desktop app, `@berberine/mcp` installs each folder of `berberine/mcp/widget/seed/` that the record `<profile>/berberine-seed-widgets.json` does not name, through the path of `widget_install`, also with the mode `create` off (spec `canvas.ship`, `berberine/mcp/src/seed.ts`). A seed widget that the operator removed stays removed. A failed seed install is not recorded, so the next start tries again. A CLI host installs no seed widget. `BERBERINE_SEED=off` turns the seed install off, and each smoke run except `DSH_SMOKE_CANVAS=1` sets it. |
| Page components | `berberine/shell/src/ui/` is the set of components for agent pages (spec `kit_components`). A page imports one as `@berberine/shell/ui/<name>.tsx`. |
| Tool call trace | A log of each MCP tool call (spec `tool_trace`). |
| Component guide | `widget_guide` with the mode `create` lists each component, and with `parts` gives the props of those files. `berberine/shell/scripts/parts.ts` makes both at the build (spec `component_reuse.use.guide`). |
| Actions from a page | A component of a page runs an action with `useCall` of `@berberine/widget-kit` (spec `component_reuse.use.call`). |
| Storybook | `berberine/storybook` shows each component on port 6016 of this computer. The app does not load it (spec `kit_components.storybook`). |
| Widget storage | The widget data is in the SQLite file `$BERBERINE_HOME/storages/widgets.db`. The first start migrates an old `widgets.json`. One live host holds the writer lock, so a second host on the same data home gives 404 for each widget route. `perf_storage.built` in [the spec](docs/specs/perf-storage.md) tells the rest. |
| MCP port | In the desktop app, Electron main binds the fixed port `BERBERINE_MCP_PORT` (default 47615). It forwards each request to the loopback port of the host, which the OS picks. Electron main writes `$DSH_HOME/berberine/mcp.json` (spec `safe_host`, `apps/desktop/src/berberine-mcp-port.ts`). A CLI host (`apps/cli`) does not read `BERBERINE_MCP_PORT`. It binds the port of its own `--port` option and writes the file itself. Smoke runs use port 0. |
| MCP modes | The MCP tools are in modes (spec `modes`): `interact`, `create`, `window` (spec `window_manager.tools`), and `memory` (`contract.notes`). The settings file `$DSH_HOME/berberine/settings.json` can turn a mode off, except `interact`. With no file, each mode is on. The mode `interact` has `widget_await`, which holds a call until a change matches its filters, or its time limit (spec `turn_delivery`). `widget_describe` gives the contract of a widget and no state: `about` (its purpose) and a `description` for each action. The gates refuse a widget without them. Reload of `main` warns. An older widget runs, and `gaps` names each one (`contract.existing`). `returns` is the JSON Schema of the result, and `$defs` has its named types (`contract.returns`). The install gate `output` reads it from the return type of the handler (`output-schema.ts`), and refuses `unknown` and `any`. A mismatch only gives a `warning`. `widget_changes` with a slug and no cursor gives its state, its rev, and a cursor (spec `contract`). `widget_list` gives each widget with its status (spec `widget_reach`). `ignored` in an answer names the unknown fields (spec `agent_fixes`). The mode `window` has `window_get`, `window_set`, `widget_turn_on`, and `widget_turn_off`. `window_set` writes as the route `POST /api/widget-windows/<slug>` does, as an agent. It refuses a move of a locked window (`window-locked`). A field that an agent changes leaves `chosen`. The mode `memory` has `widget_memory`, which changes the notes and personal memories of a widget (spec `agent_memory`). `widget_describe` gives both. The domain `widgets` keeps them in two tables (`berberine/widgets/src/notes.ts`). Only the Remove of `main` deletes them. The Settings tab of `main` has one switch for each gated mode (`main_widget.settings`). Its first section, Appearance, hides the dock and picks the skin: System, Light, or Dark (`skins.switch`, `apps/desktop/src/berberine-skin-setting.ts`). A switch writes the file through the service `mcpSettings` of `@berberine/mcp`, in one rename, and keeps the other keys. It writes no file that does not parse. The tab also shows the port, the path of `mcp.json`, and the launch-at-login switch. Electron main sets the login item (`apps/desktop/src/berberine-login-item.ts`), but not in a dev run. |
| Main window | On macOS the app is a menu bar app (spec `main_widget`, `apps/desktop/src/berberine-menu-bar.ts`). `LSUIElement` in the `Info.plist` of the packaged app and of the dev app keeps the Dock icon away. One template icon shows in the menu bar. A click on it opens the panel, 420 by 600 pixels, with the page of the main widget, `dsh-app://w-main.widget/widget/main.html?slug=main`. A second click, or a loss of focus, closes the panel. After a click closes it, the app before it gets the keys back, and the widget windows stay. A right click shows "Open berberine", "Setup Guide…", "About berberine" and "Quit berberine". A second launch opens the panel. The panel has the tabs Widgets, Activity (spec `tool_trace`), Connect (spec `connect.wizard`), and Settings, and Quit at the end of the tab bar. The Widgets tab shows one list of rows in groups: Needs attention, On screen, Minimised, and Off (`main_widget.widgets.list`, `berberine/shell/src/main-widget/widget-board.tsx`). A click on a row opens the detail of the widget, and a click on the name there renames it. Quit in the tab bar and the last row of the Settings tab call the action `quit` of `main`. The host sends the IPC message `berberine-quit`, and Electron main calls `app.quit()`, the function of the menu item Quit (`main_widget.panel`, `apps/desktop/src/berberine-quit.ts`). A host with no Electron main refuses `quit`. With no `$DSH_HOME/berberine/first-run.json`, a start opens the setup window and a Dock icon (`first_run.wizard`, `berberine-setup-window.ts`). The app opens the DSH window at once, with no welcome window, but on macOS it stays hidden (`main_widget.provisional`). The DSH window shows only `hello` and the probe text. On Windows and Linux, the app shows the DSH window. Each boot adds each `web` template bundle that the desktop profile never had (`apps/desktop/src/berberine-profile-bundles.ts`). The file `berberine-template-bundles.json` in the profile records these bundles, so a bundle that the operator removed stays removed. |
| Widget kit | The service `kit` keeps one pnpm project at `$DSH_HOME/berberine/kit/` (spec `kit.folder`). The page gates get the core folders and the extras from `folders()` of the kit, and each extra is an allowed page import. When the kit is unavailable, or while another process holds the lock of the kit, a page install gives `kit-unavailable` at once. The page gates never wait for the kit. The setting `kit.refuseBuilds` of `settings.json` names the packages that the kit refuses. The kit runs only pnpm 11: the pnpm of `profileContext.packageManager`, else the pnpm 11.28.5 of the repository. With another major version, the kit is unavailable. Each start and each change holds the file lock `<kit>/current.lock` (`kit.service.lock`). In the packaged app (`packaged_app`), `appCoreFolders()` resolves the 10 core packages in `app.asar.unpacked`, and each host start refreshes `<kit>/versions/<current>/core/<name>` so moving `berberine.app` re-anchors its links. The core links of `react`, `react-dom`, `@types/react`, and `@types/react-dom` name the React 19 copies of the app (spec `react19`). The overrides also link `react-is` to the copy of the app, through `core/react-is` (`kit.folder`). `react-is` is not an allowed page import, so `add` and `remove` refuse it with `in-core`. In the packaged app, `react-is` is in `app.asar.unpacked` too. The name of a page build hashes the kit version and the versions of the core and of `react-is`, and the shell hash (`kit.gates`). Thus an app update that changes the core builds each page again at its next install. A page from a build before this change keeps its copy of React 18 until the agent installs it again (`kit.pins`). The Settings tab of `main` has the section "Widget kit" (spec `kit.pane`). The section reads `snapshot()` of the kit, which never waits for the kit start. `kitAdd` and `kitRemove` of `main` start one change and answer at once, and the kit keeps the result in `last`. `setRefuseBuilds` of `main` writes `kit.refuseBuilds` through `mcpSettings`, the only writer of `settings.json`. |
| Packaged app | `package:mac:arm64:unsigned` builds `berberine.app` (`com.rohanmalik.berberine`, external URL scheme `berberine://`, disk image `berberine-<version>-mac-arm64-unsigned.dmg`, spec `packaged_app`). The data home is `$BERBERINE_HOME`, else `$DSH_HOME`, else `~/.berberine` (`packages/util/home-paths/src/index.ts`, spec `rename.boundary`). DSH code keeps its DSH names, such as `DSH_HOME`, `dsh-app://`, and `@deepseek-ai/*` (`rename.keep`). `DSH_DESKTOP_AUTO_UPDATE_ENV=none` builds a Developer ID signed and notarized app with no update or mandatory-policy server; `DSH_DESKTOP_AUTO_UPDATE_ENV=berberine` embeds the generic R2 update feed `https://dl.berberine.app/updates/` on channel `stable` with no DSH mandatory-policy server and exposes "Check for Updates…" / "Restart to Update" in the macOS menu bar menu. `scripts/berberine-packages.mjs` unpacks the gate toolchain and the 10 widget-kit core packages into `app.asar.unpacked` and keeps their `.d.ts` files (`runtime-file-policy.ts`), while `creation.ts` and `page-gate.ts` re-anchor physical paths in `app.asar.unpacked`. |
| Host log | The row `logger-console` writes each `ctx.logger` line of the host to the stdout of the host (spec `safe_host`, part `safe_host.log`). The levels are `error`, `warn`, and `info`. Electron main copies the stdout of the host, so the terminal of `start:desktop` shows the lines. Electron main also writes one log file for each start, in the dev app and in the packaged app (spec `startup_telemetry`, part `startup_telemetry.log_file`, `apps/desktop/src/berberine-log-file.ts`). The file is `$DSH_HOME/berberine/logs/berberine-<UTC start time>-<pid>.log`. Each line has the time, the source (`main`, `host`, `host-err`, or `startup`), and the text. Electron main copies its `console` lines through the diagnostics channels `console.*`. It opens the file after the migration of the data home, and the lines before that wait in memory, up to 1 MiB. A file has at most 10 MiB, and then it moves to its `.1` name. At the open, Electron main deletes each log file older than 14 days, and then the oldest files until the folder has at most 100 MiB. A failed write turns the file off for the rest of the start. The crash reports stay in `app.getPath('logs')`. Electron main also keeps the startup timeline of each start (`startup_telemetry.timeline`, `apps/desktop/src/berberine-startup.ts`). Each mark has its wall time and its ms since the start of the process, and goes to the log file as a `startup` line. Electron main records `app-ready`, `host-spawn`, `host-ready`, the opens, failures, and retries of the events stream, `hello`, and for each window its creation, its page loads, its first show, and why it does not show (`window-held`: `minimised` or `not-loaded`). The host sends `widgets-ready`, `widget-start`, `widget-ready`, `kit-start`, `kit-end`, `seed-start`, and `seed-end` in the IPC message `berberine-startup`, through one `startupMark` line in each of `@berberine/widgets`, `@berberine/kit`, and `@berberine/mcp`. A `sample` mark gives the load average and the free memory at the start and each 10 s for 120 s. One record for each start goes to `$DSH_HOME/berberine/startup.jsonl`, with the time to the first shown window, the time to all shown windows, the slowest step, and the marks. Electron main writes it when each expected window showed and the host sent `kit-end` and `seed-end`, else at 10 minutes or at `will-quit`, with `complete` false. The samples go on after the record, to the log file only. Nothing leaves the machine. |
| Release build | `.github/workflows/desktop-release.yml` is the only workflow (spec `packaged_app.release_build`, guide `docs/RELEASING.md`). Only a manual run (`workflow_dispatch`, optional boolean input `stage`) starts it, on the self-hosted runner of the Mac of the operator (`runs-on: [self-hosted, macOS, ARM64]`). Start a run with `gh workflow run desktop-release.yml --ref <tag or branch>`. A run on a tag ref is a release run. It needs the tag `berberine-v<version of berberine/release.json>`, a matching entry in `berberine/changelog.json`, the signing secrets, and the four R2 secrets, and runs `tools/check-desktop-release.mjs` with `--zip` and `--release` (verifying `app-update.yml`, Gatekeeper, and DMG + ZIP hashes). A run on a branch is a candidate run. It builds a signed image when the signing secrets exist, else an unsigned image, and runs the check without `--release`. `tools/write-macos-signing-env.mjs` writes `apps/desktop/.env.macos` from the signing secrets with `DSH_DESKTOP_AUTO_UPDATE_ENV=berberine` by default. `tools/upload-release-r2.mjs` puts the DMG, optional ZIP and blockmap, and then `receipt.json` in R2, create-only (`If-None-Match: *`, `Content-MD5`, `HeadObject` read-back), under `releases/<version>/b<build>/` for a release run and `candidates/<version>/b<build>/<run number>.<run attempt>/` for a candidate run. On tag release runs, `tools/promote-release-r2.mjs` verifies the binaries in R2, archives `stable-mac.yml` and `latest.json` under `releases/<version>/b<build>/`, updates `updates/stable-mac.yml`, `updates/latest-mac.yml`, `updates/latest.json`, and `updates/releases.json`, and appends an immutable audit record under `updates/events/` (also supporting `--rollback --version <v> --build <b>`). Then the workflow publishes a lightweight GitHub Release note (changelog, hashes, audit event key, and `dl.berberine.app` links; no binary uploaded). A candidate run with no R2 secret uploads nothing and gives the path of the image in the job summary. The build step takes `/tmp/berberine-smoke.lock` and writes `/tmp/berberine-smoke.lock.owner`; `tools/release-run-cleanup.mjs` runs `--preflight` and `--after` (`always()`) as before. All runs share one concurrency group and stop after 120 minutes. |
| Debug mode | When Electron main starts with `BERBERINE_DEBUG=1`, it opens the trace window (spec `floating_widget.window`, `apps/desktop/src/berberine-trace.ts`). Electron main reads the key one time. Without the key, the trace window does not open. The key `BERBERINE_TRACE=off` is a different key. It turns off the host row `@berberine/trace`. |
| Rename | On 2026-12-02 the operator named the app berberine (spec `rename`). The local folder keeps the old name. Electron main migrates a data home of the old name at each start, after the single-instance lock (`apps/desktop/src/berberine-migration.ts`, `rename.migration`): with no home variable, the old default home becomes `~/.berberine` in one rename, when `~/.berberine` does not exist. A record written in the old home before the rename keeps the old path until each step is done, and each step goes on at the next start after a stop. A file with a note then takes the old place of the home, so the app before the rename stops with an error and does not make a new empty home. Then the data folder, the kit, each profile (the widget folder, the records, the bundle names, the row ids, the absolute `link:` paths, and the links in `node_modules`), and the page sources of each agent widget take the new names. In the page sources, only `data-dw`, `dataset.dw`, `dwm-`, and the core names `dw-core`, `dw-surface`, `dw-state`, `dw-skeleton`, and `dw-notice` change (name-check: old-name). After a move of the data folder, also in a home of `BERBERINE_HOME` or `DSH_HOME`, the main widget moves each entry of a chat app that names an old adapter path of that home to `berberine`, with the new fixed path (`rename-agents.json`). A CLI host does not migrate. The app does not carry the login item of the old bundle id. Electron main uses its own user data folder `<appData>/berberine` (`apps/desktop/src/berberine-user-data.ts`), unless `--user-data-dir` names one, so the app before the rename, which uses `<appData>/@deepseek-ai/dsh-desktop`, never holds the single-instance lock of berberine. The first start copies `desktop/`, `keybindings.json`, and `background-close-confirmed` from that folder. At each start, before the migration, Electron main reads the `SingletonLock` of that folder (`apps/desktop/src/berberine-old-app.ts`, `apps/desktop/src/profile-lock.ts`). When the app before the rename owns it, a dialog asks to quit that app or berberine. berberine goes on only after that app ends, so the home does not move under it, and the two apps never hold the MCP port at the same time. Each check that sets `DSH_HOME` sets `BERBERINE_HOME` to the same folder, and the adapter script sets both. `tools/name-check.mjs` fails when the old name comes back outside the places that it keeps. |
| Checks | The scripts in `tools/` check the app, the host, and the widgets. `head.checks` lists each script and each smoke flag. |

## Checks `head.checks`

The smoke check `tools/smoke-desktop.mjs` boots the app. Each flag below adds a test to the run, or changes how the run works.

- `DSH_SMOKE_PROBE=1` runs the probe test.

- `DSH_SMOKE_TRACE=1` runs the trace test. The run sets `BERBERINE_DEBUG=1`, because the trace window opens only in debug mode. Each other run sets `BERBERINE_DEBUG=0`.

- `DSH_SMOKE_HELLO=1` runs the hello test.

- `DSH_SMOKE_ROWS=<folder>` compares the loaded rows with the row lists in that folder.

- `DSH_SMOKE_ROWS_SAVE=<file>` writes the host row snapshot to that file. It needs `DSH_SMOKE_ROWS`.

- `DSH_SMOKE_ROWS_SNAPSHOT=<file>` compares that snapshot with `rows.host.txt` and does not start the app. It needs `DSH_SMOKE_ROWS`.

- `DSH_SMOKE_INSTALL=<absolute bundle folder>` installs that bundle into the running host. The bundle must apply at once, and its plugin must run.

- `DSH_SMOKE_WIDGET=<slug>` checks the widget page at the widget origin of the slug, and its live refresh. It calls the action `setSkin` of `main` with `dark`, then `light`. The card, the header, and the page fill must have the card colour of that skin in `berberine/shell/src/skins.json`, with no reload of the page. Then `system` must give the theme source `system`. It also checks that the slugs `xn--abc`, `a-`, and a slug of 63 characters each get a window that loads.

- `DSH_SMOKE_MAIN=1` checks the menu bar app. The Dock must have no icon, and the menu bar icon must exist. A click on the icon must open the panel with the page of `main`, `dsh-app://w-main.widget/widget/main.html?slug=main`. The panel must show the tabs Widgets, Activity, Connect, and Settings, and a row for `sample`. A pointer on the row must read the query `widget` before a click on the row opens its detail, and the detail must show the state rev (`main_widget.refresh`). In this item, the row of `sample` is that detail. A state write of `sample` must change that rev. The row of `sample` must show its state viewer, and Turn off and Turn on must change its status. Minimise in the row must minimise `sample`, and the row must show Minimised with Open. Open must open it again, and the row must show On screen. Minimise in the menu of the header must make the row show Minimised too, and a click on its dock item must open the window and show On screen again. The row must show the layer, the lock, and the position (`window_manager.panel`). The layer switch in the row must make `isAlwaysOnTop()` and `isVisibleOnAllWorkspaces()` of the window false, and the window must not move. The lock switch must make `isMovable()` false. After each switch, the menu of the header must show the new check mark. After a drag on the bar, the layer switch must keep the window, the stored position, and its `chosen` entry. Then Reset position must move the window to the default position, and the record must have no position. A click of the lock button on the bar must show in the row. With the page open, 100 writes of `sample` in a row must take at most 3 times the time with no page of `main`, and a burst of 100 parallel writes must give no failure. A write of `sample` while the stream of `main` is down must show in the row after the stream opens again. Then a second click must close the panel and put another app in front, and the window of `sample` must still show. The page of the closed panel must have `document.visibilityState` hidden, and 10 writes of `sample` must give the page no query call. "Open berberine" must open the panel, the open row must show the new rev, and a loss of focus must close it. A second launch of the dev app must exit by itself and open the panel on the Widgets tab. The Settings tab must show the modes, the port and the path from `mcp.json`, and the launch-at-login switch off with its note. A set of the login item must refuse with `dev-run`, and Electron main must register no login item. The switches `create` and `window` must turn their mode off: `widget_install` and `window_set` must give `mode-off`, and `settings.json` must have `false` for the mode. On again, the install must work, and `window_set` must change the layer. While another process holds the kit lock at the start, the section "Widget kit" must show the status `starting` with its controls off. Within 5 s after the kit start ends, the section must show `ready` and 10 core rows with a lock mark. An add of `date-fns@^4` through the page must show its row, and Remove must remove it. While an add runs, the controls must be off. These changes need the npm registry. The Settings tab must have its sections in the order of the check, and no section for the looks. Widget kit and Approved agents must be under Advanced, which starts closed. Then the Widgets tab (`main_widget.widgets.list`) must show the row of `sample` in On screen, in Minimised after Minimise, and in Off after Turn off. A click on the row of `sample` in On screen, in Minimised, and in Off must open its detail and call no `open`. Open in the detail of a minimised `sample` must open its window, and Open in the menu of the row of a `sample` on screen must focus its window. A row at rest shows no button, and on hover Turn off and the eye. The eye must hide and show the window. The icon of the detail must open the popover, and a pick of `bell` and `#F5E663` must show on the row. With 12 widgets, Minimise all and Open all of a group must minimise and open each window. An agent widget whose timer throws must end the host, and the next host must show it in Needs attention with the reason. After a change of its source, Reload must make it live again. At the end, Quit in the tab bar must end the app through `before-quit`. The check logs the confirmation box of `before-quit` and answers Quit, and skips Quit when the run has a flag of a later check.

- `DSH_SMOKE_OLD_PROFILE=1` starts the app with a desktop profile that has no `@berberine/widget-main`, as a profile from before the unit `main.runtime`. The boot must add the bundle in its template place. Use it with `DSH_SMOKE_MAIN=1`.

- `DSH_SMOKE_WINDOWS=1` checks that `sample` gets one window, and that `main` gets no floating window. The action `minimise` of `main` must minimise `sample`. `sample` must stay minimised after a kill of the host, and its new window after Turn off and Turn on. The action `open` must open it again. The window must close when the `sample` row turns off.

- `DSH_SMOKE_WM=1` checks the header of the window of `sample` (spec `window_manager.header`). At rest, the header must show the title and no control. The window button and the more button must show when the hover hook of the check puts the mouse point in the window. The more button must open the menu with Show on All Desktops, Reset Position, and Minimise, and the menu must close when the hook point leaves the window. Escape, a press in the view outside the menu, and a press on the page must each close the menu. After a `window_set` of the layer and the lock, the menu must show the new check marks. At 80 by 80 and at 200 by 100, the more button must open a native menu with the same items, and each item must work. A click and a double click of the window button must each put the window in the dock, with `minimised` true in the record. A `window_set` of `x` and `y` during a native move of the operator must not move the window, and a `window_set` of the lock during a drag on the grip must not stop the drag. Each drop must be stored. A `will-move` with no `moved` must not hold an agent position or a reset. Two clicks of Lock position must make `isMovable()` false and then true. Two clicks of Keep on top must make `isAlwaysOnTop()` and `isVisibleOnAllWorkspaces()` false and then true. A layer click must not move the window, also when it is locked. The host must get each choice. A drag on the grip must move the window, but not a locked window. A drag to the top edge must store the position of `getPosition()`. A press and a release on the grip with no move must store no position. A `window.moveTo` of the page after a native move of the operator must store nothing, also inside the settle time of that move. A move after a change of the displays must store nothing. After Turn off and Turn on, the new window must have the stored position, layer, and lock. A layer click while the host is down must reach the next host, and the next `hello` must not undo it. After Minimise in the menu, Turn off, and Turn on, the window must stay minimised. `widget_screenshot` must then give the image of its page, also when the new window was never on screen. Minimise in the menu must show the narrow dock, which stays, with one item in the colour of `sample` (`dock.rest`, `tools/smoke-dock-window.mjs`, `tools/smoke-dock-attention.mjs`). A second minimised widget must give two items, the older one first. After `setDockHide` it must hide, and the edge strip must open it (`dock.hide`), 220 points wide, with the title and the chip value. A state write of `sample` must change its value. A click on the item must show the window at its last size and place with the focus, with `minimised` false. With no item left, no dock and no chip window may show. A script in the page of `sample` must find no dock element, no bar element, and no window button, and its call of `/api/widget-windows/sample` must get 404. Then `widget_screenshot` of `sample` over MCP must give an MCP image of type `image/png` (spec `window_manager.tools`). Its size must be the size of the page in device pixels, and its pixels must not all have one color. Its text item must give the size of the PNG. With the controls of the header shown, the top of the image must be the same as with the controls hidden. A window that another window covers must give the same image. With `sample` minimised, the tool must give the image of its page with the newest state, and the window must stay minimised. `main` must give `unknown-widget`. After an add of `sample`, the next image must differ from the image before it. A second widget from the template must give its own image. A window of 2400 by 1500 points must give an image with a longest side of 1600 pixels, and `scaledFrom` in its text item. With the renderer of the page ended, the tool must give `window-loading` with a next step to call again. After a reload, it must give an image.

- `DSH_SMOKE_SWITCHER=1` checks the spec `switcher`.

- `DSH_SMOKE_AGENT_FIXES=1` checks `agent_fixes.app` (`tools/smoke-agent-fixes.mjs`).

- `DSH_SMOKE_CONNECT=1` checks the tab Connect of `main` (spec `connect.wizard`). The run uses a temporary `HOME` with `.cursor/` and `Applications/Cursor.app`, and stub `claude` and `codex` CLIs. The Cursor row must go from Not connected to Waiting for the first call. After `tools/list` through the fixed path, it must show Connected, and after Disconnect, Not connected. A second Connect must show Waiting for the first call again, not Connected, until the next `tools/list`. While the stub `claude` runs for 10 s, the query `widgets` must answer in at most 2 s. The check saves `connect.png` in `$TMPDIR/berberine-connect-tab/`. Each smoke run except `DSH_SMOKE_FIRST_RUN` sets `BERBERINE_FIRST_RUN=off`.

- `DSH_SMOKE_FIRST_RUN=1` checks the setup window (`first_run.checks`, `tools/smoke-first-run.mjs`).

- `DSH_SMOKE_CREATE=<widget source folder>` installs that folder over MCP with `widget_install`. Then it finds the window and removes the widget. When the folder has `page/`, the render check must pass, and the built page must be in the profile. With `DSH_SMOKE_CREATE_CASES=<JSON file>`, the render cases in that file install first: each one must be refused with its code and next step, or install with its warnings, or install and show its text in its window. When the folder has `page/`, `DSH_SMOKE_CREATE_NEXT` and `DSH_SMOKE_CREATE_PLAIN` must name the same bundle with new page sources and with no `page/`. The check follows the window through these installs and two renderer crashes (`agent_library.serving`).

- `DSH_SMOKE_CANVAS=1` starts the app with the npm registry blocked and the mode `create` off. The app must install the canvas by itself at the first start (`canvas.ship`): no widget window may show, the profile must have its built page, the seed record must name it, and `widget_install` must give `mode-off`. Then the modes go on, and the check installs the seed folder `berberine/mcp/widget/seed/canvas/` over MCP (`canvas.board`). The render check must pass. With `canvas` minimised by `main`, six agent calls must each answer in at most 500 ms, and `get` must hold their records. After the action `open`, the board must hold the same shapes in at most 2 s, with no input, and at least 1% of its pixels must change. A drag by input events must come back through `get`, and `widget_changes` must name the user only for that edit. An image dropped on the board must show with no policy error, and the board must have no watermark. At the end, the Remove of `main` removes it. After a kill of the host, it must not come back.

- `DSH_SMOKE_STARTUP=1` checks the startup telemetry (`startup_telemetry.checks`). `$DSH_HOME/berberine/startup.jsonl` must get one record with `complete` true, a first shown time, an all shown time, a slowest step, and each mark of a normal start, also the `window-show` of `sample`. The run sets `BERBERINE_SEED=off`, so it needs `seed-end` but not `seed-start`. The log file of the start must have a `main`, a `host`, and a `startup` line.

- `DSH_SMOKE_LOG=1` makes the token folder read-only and asks for a token. The answer must be 500, and the output of the app must have the `ctx.logger` line of `@berberine/mcp`.

- `DSH_SMOKE_UISDK=1` checks the controls of UI SDK in widget windows, in the shared shell and on a page from `widget_template` (spec `ui_sdk`). The header of `tools/ui-sdk-parts.mjs` lists each step: the bound values, the keys, the focus, the actions, a `widget_call` write, and the popups. Each page must have 0 console errors. The check saves `results.json` and the screenshots in `$TMPDIR/berberine-ui-sdk-parts/`.

- `DSH_SMOKE_HOST_RESTART=1` kills the host two times. After the first kill, the `sample` page and the main window must come back. Then the check kills the host again and quits the app while the restart waits. The app must exit by itself.

- `DSH_SMOKE_HOST_RESTART=boot` kills the host while the main window starts.

- `DSH_SMOKE_HOST_RESTART=give-up` checks safe mode and the fatal dialog.

- `DSH_SMOKE_HOST_RESTART=blame` installs a widget that crashes the host. Its page must show failed, and the restart must not use safe mode. A changed file of the widget must lift the quarantine.

- `DSH_SMOKE_HOST_RESTART=watchdog` checks that the watchdog stops a looping widget.

- `DSH_SMOKE_HOST_RESTART=mcp-port` checks the MCP port of Electron main through a host restart. `tools/widgets-mcp-port.mjs` runs this mode.

- `DSH_SMOKE_TIMEOUT_MS` sets the time limit of the run in milliseconds. The default is 240000.

These scripts run with no app, unless the item says otherwise:

- `corepack pnpm exec vitest run apps/desktop/tests` checks the code of Electron main with stubs in place of Electron and the Host. It covers `main.ts`, the supervisor, and the give-up path of the supervisor.

- `corepack pnpm exec vitest run --root berberine/shell` runs the specs of the shell in jsdom (spec `react19`). They use the React 19 and the `recharts` of the shell. `tests/chart-fragments.spec.mjs` renders a bar chart whose children are React 19 fragments. Each bar must have the fill of its `Cell`. With a `react-is` older than 19, a `Cell` in a fragment gives no fill, and the check fails. `tests/skins-source.spec.mjs` runs `scripts/skins.ts` and compares its outputs with git.

- `corepack pnpm run build:check` checks the types of the Host and Client aggregate programs of the workspace with `tsc` (`scripts/build.ts`). It reads the declarations that `build:artifacts` writes. Thus run it after `build:artifacts`.

- `tools/react-copies.mjs` checks four builds (spec `react19`). Each build runs with its real Vite config and one more plugin that records the modules of the output. The builds are the shell build, a page build of the page template, and a page with the kit extras `recharts` and `prop-types`. The fourth build is the page template on the core in `app.asar.unpacked`. Each build must have exactly one copy of `react` and one of `react-dom`, both version 19. The page with kit extras must also have one `react-is`, the copy of the app.

- `tools/react-copies.mjs` also checks that `app.asar.unpacked` holds exactly one folder of each of `react`, `react-dom`, and `react-is`, version 19. For the kit, it starts a CLI host with a new `DSH_HOME`. Thus it needs the npm registry and the machine lock. Run it after `build:artifacts` and `package:mac:arm64:unsigned`. `BERBERINE_SMOKE_APP` names another app.

- `tools/kit-charts.mjs` checks the `react-is` link of the kit with a CLI host and a new `DSH_HOME` (spec `kit`, `kit.folder`). The kit adds `recharts@^3` and `prop-types`, and then `recharts@^2` in their place. Each extra that needs `react-is` must get the copy of the app. A chart page with these extras builds with the config of the gate `page-build`. In jsdom, each bar must have the fill of its `Cell`. It needs the npm registry and the machine lock.

- `tools/page-rebuild.mjs` checks the name of a page build with no host (`kit.gates`). It runs the page gates on one page bundle, with a render check that records the folder that it loads. An install of the same sources with the same core must keep the same build. Then a core package changes its version. After that, an install of the same sources must build the page again. The render check must load the build that is served.

- `tools/widgets-runtime.mjs` and `tools/widgets-mcp.mjs` check the runtime and the MCP server with a host.

- `tools/widgets-mcp-port.mjs` checks the fixed port. It also boots the app two times, unless `WIDGETS_MCP_PORT_SKIP_DESKTOP=1`. Its proxy part puts a fake host behind `McpPortOwner` of Electron main (`turn_delivery.acceptance`). The fake host holds one POST for 45 s and then answers, and the answer must arrive. It holds a second POST for 45 s at the same time and then resets the connection. That POST must get 502 with no `Retry-After`, not before 45 s.

- `tools/connect-adapter.mjs` checks the code of the stdio adapter, `berberine/mcp/lib/adapter.js`, with a host (`connect.adapter`). The adapter must list the tools and answer the old and the new handshake. The host must record the time of the last request of the app. After a host restart with a new nonce, the same adapter must give one `tools/list_changed` and list the tools again (`agent_fixes.app`). The new host must give the same time for the app as before the stop, from `$DSH_HOME/berberine/agents-seen.json` (`first_run.connect.seen`). A `tools/list` with `--app berberine-check` must get no time. A fake server with a wrong proof must get no `/mcp` request. Without `--app`, the adapter must exit with code 2. Through a third adapter (`turn_delivery.acceptance`), a `widget_await` of 45 s with no change must give `timeout`, because the 10 s send budget ends at the send. A `notifications/cancelled` on stdin during a second wait must bring back the old listener count of the host. A kill of the host during a wait must give the error `outcome-unknown`. After the host starts again, the same cursor must give `reset`. A kill of the host comes after the send budget. The held cases add about 60 s to the run. The check does not start the launcher `$DSH_HOME/bin/berberine-mcp`. Run `build:artifacts` before it.

- `tools/trace-late-row.mjs` checks that the trace finds late rows.

- `tools/trace-client-rows.mjs` checks the client half of the trace.

- `tools/widgets-blame.mjs` checks the crash blame and the quarantine with a host.

- `tools/widgets-watchdog.mjs` checks the watchdog with a host.

- `tools/widgets-create.mjs` checks widget creation over MCP with a host, also the page gates with the fixtures of `tools/fixtures/page-widget.mjs`. Then it runs the `DSH_SMOKE_CREATE` smoke with a page bundle, unless `WIDGETS_CREATE_DESKTOP=0`.

- `tools/widgets-test-gate.mjs` checks the stall rule of the test run gate (`widget_phase2.creation.stall`) with no host. It runs the real gates on the widget source of `tools/fixtures/page-widget.mjs`. A stop of 1 s or 2 s of the event loop of the check must not give a stall. A widget action or timer that spins for 1.5 s must give a stall that names its step. It also runs `tools/fixtures/commit-gate-widget.mjs` (spec `commit_at_end.gate`). The stand-in of the service `widgets` keeps a draft for each mutation call, and stores it only when the handler returns with success. An action that writes and then throws must give `threw`, and the next action must not see the write. `w.state` must give the draft, a `ctx.widgets.update` of the slug of the call must change the draft, and a `w.update` after the handler ended must be refused. It also runs `tools/fixtures/query-write-widget.mjs`. A query that writes its own slug must give `threw` with the refusal text of the host, and the stand-in must not store the write. The stand-in must refuse the late write of a query that ran past the limit. A query must read the stored state at each `w.state` read, so it sees a timer write that lands while it runs. It also checks that the gates refuse a missing, blank, or too long `about` or `description`, with a next step that names it. It also runs `tools/fixtures/returns-widget.mjs` (`contract.returns`).

- `tools/widgets-main.mjs` checks the main widget with a host: its query of all widgets, Open, Minimise, Turn off, Turn on, Remove, the actions of the Settings tab, and the MCP rule that hides `main`. The action `reload` must reinstall an agent widget from its source folder and keep its state. It must refuse `main` with `unknown-widget` and `sample` with `not-installed`. The action `quit` must refuse with `unavailable` with no Electron main, and with a parent that never answers. The query `widgets` must give only the fields of the list, and the query `widget` the fields of the detail view (`main_widget.refresh`). After a plugin change, the first query `widgets` must read the package metadata of at most the widget rows, and call no `listPlugins()` and no `listBundles()`. The bundles that the installer reads from the manifests must be the bundles of `listBundles()` for a legacy package with another name and for two shipped dependencies. It also checks the actions `setLayer`, `setLock`, and `resetPosition`. Each one must refuse `main` with `unknown-widget`, and a slug with no window with `no-window`, and must write its value and its `chosen` entry. With a stored position, `setLayer` and `setLock` must keep it and its `chosen` entries, and `resetPosition` must clear it. The minimised state of a window must stay across a host start and an agent `widget_remove`. Only the Remove of `main` must clear it. For the kit section, `kitAdd` and `kitRemove` must answer at once while pnpm runs, and `setRefuseBuilds` must keep each other key of `settings.json`. While another process holds the kit lock, the query `settings` must answer in at most 2 s with the kit status `starting`. These steps need the npm registry. An entry of another home must give its command in `connectApps`, and `connectApp` must repair it (`first_run.connect.drift`). `checkAdapter` must answer at once (`first_run.connect.check`). A missing fixed path, a file with mode 0644, the real adapter, and a stub that never answers must give `adapter-missing`, `adapter-not-executable`, `ok`, and `no-answer` in at most 16 s. Two `addCustomAgent` calls must give two rows. A `tools/list` with one ID must give only that row a call time, and Forget must remove its record (`first_run.agents.custom`). `reload` of `main` must clear `stalePage`. Its part `tools/widgets-main-reach.mjs` checks `widget_reach`.

- `tools/canvas.mjs` checks the canvas with a host (`canvas.board`). `widget_install` of the seed folder must pass, and each call must give its full result in at most 500 ms: `add`, `get`, `tree`, `guide`, `update`, `remove`, `mode`, `set`, and `clear`. An `update` that moves a shape must move its arrow and the label of the arrow. `set` and `sync` must refuse a record that would blank the board. `sync` must keep a change of an agent that came during an edit of the operator. `widget_changes` must name the agent for each call.

- `tools/seed-update.mjs` checks with a host that an app update brings the new version of a seed widget and keeps its state (`canvas.ship.update`).

- `tools/widgets-windows.mjs` checks the window data with a host (`window_manager`). The route must set the layer, the lock, and the position of `sample`, and the `hello` frame must give them with `chosen`, also after a host start. A test widget must get its agent defaults in its first `added` frame. A reinstall, a Turn on, and an agent `widget_remove` must keep them. Only the Remove of `main` must clear them. A record with only the minimised state must take the agent defaults one time. A turned-off or removed slug must get `no-window`. The route must refuse the old field `shown` with `bad-request`, and a host start must make a stored record with `shown` false minimised, one time. The route must take `minimised` as an operator choice, which stays as `chosen` does. Each Minimise must set `minimisedAt`. The route must refuse `chipX` with `bad-request`, and a host start must delete `chipX`, `chipY`, and their `chosen` entries one time (`tools/widgets-dock-window.mjs`). `main` must refuse `minimised`. The frames must give the chip value of `sample`, and a state write of minimised `sample` must give a `window` frame with the new count. The frames and `window_get` must give the `look` of the definition, also after a reinstall. A `setLook` and a `setName` must stay through a reinstall, Turn off and Turn on, and a host start. Their reset and the Remove of `main` must clear them. `widget_list`, `widget_describe`, and the frames must give the picked name (`tools/widgets-windows-name.mjs`). A bad `window` value, also a bad `window.chip`, `window.icon`, or `window.color`, must fail the test gate with a next step that names the field.

- `tools/widgets-seed-refresh.mjs` checks the program of a built-in widget with a host that starts five times (`main_widget.seed`). When the stored program has an older seed hash or no seed hash, a start stores the new seed program of `sample`. A start with the same seed changes nothing. An agent widget keeps its stored program.

- `tools/host-log.mjs` checks the host log with a host: a `ctx.logger` line of `@berberine/mcp` must reach the stdout of the host. Then it runs the `DSH_SMOKE_LOG` smoke, unless `HOST_LOG_DESKTOP=0`.

- `tools/widgets-action-replay.mjs` replays the `action_contract` model paths of widget actions on a host (spec `commit_at_end`). With `WIDGETS_ACTION_REPLAY=crash`, it runs only the replay `crash`, which kills the host after the commit of a call and before its request record. The retry must not run again. The replay `precommit` kills the host before the commit. Nothing must be stored, and the retry must run the handler. The replay `late` puts the commit on a slow disk at the time limit, and the call must give `timeout-after-write`.

- `tools/widgets-storage-migrate.mjs` checks the migration of `widgets.json` and the writer lock with no host. `tools/widgets-storage-bench.mjs` checks the SQLite storage, its write time, and a second host, with hosts on the Node of Electron. The header of each script lists the cases. Run `build:artifacts` before them.

- `tools/widgets-install-replay.mjs` runs the `widget_install` replays of the `widget-state-models` skill on a host.

- `tools/widgets-hmr-guards.mjs` checks the HMR guards of `safe_host` with a host.

- `tools/widgets-row-toggle.mjs` turns the row of an agent widget off and on with `setPluginEnabled` on a host. The widget must come back with its state, and a call must work.

- `tools/widgets-describe-stall.mjs` checks the event-loop delay and the `source` of `widget_describe` with a host. The header of the script lists the limits and the cases.

- `tools/widgets-change-calls.mjs` checks the widget calls after a widget change with a host. The plugin manager installs a widget, installs changed sources of it, turns it off, turns it on, and removes it. After each change, the check times one `widget_call` of another widget every 100 ms for 4 s. No call may take more than 60 ms, and no profile reconcile may start. The check counts the calls of `hmr.reconcileProfile` over the inspector of the host. An outside edit of the profile patch file must still start a reconcile and turn the widget off and on again. It needs the machine lock.

- `tools/widgets-crash-replay.mjs` checks the crash records of `widget_fv.crash` and `safe_host`, and the cleanup at a crash. First it runs the replays and the specs with vitest and no host. Then it runs the crash cases with a host.

- `tools/widget-kit-imports.mjs` checks the import boundary of the widget page. The core imports no component library, and the shell reaches the core only through `@berberine/widget-kit`.

- `tools/ui-sdk-load.mjs` builds the shell and the page template, each with a recorder of the modules of the build (spec `ui_sdk`). Each build must have one copy of `@ui-sdk/core` and one of `@ui-sdk/react`, with the version that the shell pins. The start load of each page must have no module of `@ui-sdk/*`: the files that the built html names, and their static imports. Each control part (`select`, `combobox`, `slider`, `dialog`, and `popover`) must be in its own chunk, out of the start load. The check prints the size of each start load. It starts no host.

- `tools/kit-parts.mjs` runs the page gates with no host on a page that uses the components, and on the example of the page guide.

- `node berberine/storybook/check.mjs` opens each story in headless Chrome in both skins. It needs a running Storybook. `--only <text>` limits the stories.

- `tools/in-host-pin.mjs` checks the pin wrappers of `tools/in-host.mjs` with no host.

- `tools/mcp-hold.mjs` checks the held-call helper of the MCP server with no host (spec `turn_delivery.hold`). It loads `berberine/mcp/lib/index.js`. Each of the four events must end a round: the end function, the time limit, an abort of the request, and the stop. The helper must give that event. After each event, the signals must have no abort listener of the helper, and the timer of the round must be gone. The stop must give the tool error `server-stopped`, with the next step of the tool or the entry of `NEXT_STEP`. Run `build:artifacts` before it.

- `node --test tools/smoke-capture.test.mjs` checks the capture helper of `tools/smoke-capture.mjs` with no app. A capture that fails two times must give the image at the third try. A capture that always fails must give the error of its last try. The helper must also work when the check builds it again from its source text, as the smoke does in Electron main.

- `tools/kit-service.mjs` checks the widget kit with a host and a new `DSH_HOME`: the kit versions, `add` and `remove`, `kit.refuseBuilds`, one React, the offline install at the start, and the page gates with an extra. It needs the npm registry. The host gets the pnpm of the app through `tools/fixtures/kit-host.mjs`.

- `tools/smoke-packaged-app.mjs` checks a built `berberine.app` (`packaged_app`): `Info.plist` (`com.rohanmalik.berberine`, `LSUIElement`, `berberine://`), ad-hoc `codesign`, `.d.ts` retention in `app.asar.unpacked`, the default `~/.berberine` home when `DSH_HOME` is unset, live menu-bar boot with no Dock icon, the row of `canvas` in the panel, `w-main.widget` and `w-canvas.widget`, no `sample` and each seed widget in the dock at the first start, `loginItem.settable === true`, the 10 physical `core/` links of `kit`, `kitAdd` and `kitRemove` of `date-fns@^4`, all 4 host gates and all 4 page gates with zero warnings, and `.app` relocation symlink re-anchoring.

- `tools/app-packages.mjs` fails when the app needs a package of its omit list.

- `tools/check-desktop-release.mjs --dmg <file> --commit <full SHA>` checks the identity of a built macOS disk image. It compares the version, the build, and the commit with `berberine/release.json` at that commit. It prints one JSON line with the SHA-256 of the image. With `--release`, Gatekeeper must also accept the app, and the file name must have no `-unsigned` or `-unnotarized` suffix. The checkout must be clean, and it and the tag `berberine-v<version>` must be at the commit.

- `node --test tools/check-desktop-release.test.mjs` checks three `--release` checks of `tools/check-desktop-release.mjs` in a test repository: the clean flag, the release file at the commit, and the tag. It does not check Gatekeeper, the file name, or the state of the checkout.

- `node --test tools/desktop-release.test.mjs tools/upload-release-r2.test.mjs tools/promote-release-r2.test.mjs tools/release-run-cleanup.test.mjs` checks the release workflow, `tools/write-macos-signing-env.mjs`, `tools/upload-release-r2.mjs`, `tools/promote-release-r2.mjs` (promotion, staging, audit events, and rollback), and `tools/release-run-cleanup.mjs` against fake S3 servers and temporary folders.

- `tools/metrics/report.mjs` prints the numbers of the spec `metrics`.

- `tools/widgets-usage.mjs` checks the sender with a host (spec `usage_data`).

- `node tools/name-check.mjs` checks the rename to berberine (`rename.all.check`) with no host. It searches the text and the path of each tracked file and each new file for the old name in any case, and for the old prefix `dw` (`data-dw`, `dataset.dw`, `dw-`, `dwm-`). It fails on each hit outside its kept paths (the records that `tools/name-check-records.txt` lists, `docs/specs/rename.md`, and the migration code and checks), outside the name of the GitHub repository and of the local folder as a whole name, and outside a line with the marker `name-check: old-name`. A README.md is never a record. A hit in a living doc, which is each other file under `docs/`, is a warning that the check lists by file. The docs PR of the rename renames the living docs and sets `LIVING_DOCS_FAIL` to true, which makes each such hit a finding.

- `tools/rename-migration.mjs` checks the migration of `rename.migration` with hosts. It makes a git worktree of the commit `59c6c5d36d`, the last commit with the old name, installs it offline, and builds it. A CLI host of that commit makes an old home with a page widget and a widget with its second bundle name. After the migration, a CLI host of this commit must list both widgets with their state, `widget_reload` of the page widget must pass each page gate on the migrated kit, and the Cursor entry must become `berberine`. A file with a note must take the old place of the home, and a CLI host of the old commit with no home variable must exit with an error. `RENAME_MIGRATION_OLD_USER=<folder>` uses `<folder>/.deepwidgets` (name-check: old-name) in place instead. The check refuses the home folder of this computer with exit code 2, unless `RENAME_MIGRATION_ALLOW_REAL_HOME=1`. It needs the machine lock.

- `tools/dsh-upstream-check.sh` lists the upstream DSH changes in the parts that berberine uses, and the merge conflicts.

- `tools/verify-import.sh` compares the import commit with the upstream commit in `UPSTREAM.md`.

The files `tools/smoke-desktop-linux.mjs` and `tools/smoke-capture.mjs` are not checks. They give the Linux helpers and the capture helper of `tools/smoke-desktop.mjs`.

The file `tools/widgets-definition-checks.mjs` is not a check to run. It holds the checks of a widget definition for `tools/widgets-runtime.mjs` and `tools/widgets-mcp.mjs`.

The file `tools/in-host.mjs` is not a check. It gives the pin wrappers for inspector calls that wait for a promise.

## Where things are `head.map`

| Path | Content |
|---|---|
| `docs/specs/` | `product-direction.md`, `fork-trim.md` (`fork_trim`), `floating-widget.md` (`floating_widget`), `ts-move.md` (`ts_move`), `widget-rows.md` (`widget_rows`), `widget-mvp.md` (`widget_mvp`), `widget-phase2.md` (`widget_phase2`), `handoff.md` (`handoff`, proposed), `handoff-evidence.md` (`handoff_evidence`), `widget-fv.md` (`widget_fv`), `mcp-consent.md` (`mcp_consent`), `modes.md` (`modes`), `safe-host.md` (`safe_host`), `agent-library.md` (`agent_library`), `main-widget.md` (`main_widget`), `kit.md` (`kit`), `window-manager.md` (`window_manager`), `packaged-app.md` (`packaged_app`), `react19.md`, `connect.md`, `canvas.md` (`canvas`), `widget-contract.md` (`contract`), `ui-sdk.md` (`ui_sdk`), `smoke-queue.md` (`smoke_queue`, retired), `skins.md` (`skins`), `switcher.md` (`switcher`), `kit-components.md` (`kit_components`), `component-reuse.md` (`component_reuse`), `widget-reach.md` (`widget_reach`), `agent-fixes.md` (`agent_fixes`), `metrics.md` (`metrics`) |
| `docs/explore/widget-system/` | The widget decisions (`where-we-stand.md`, `standing.decided`), the checked facts, the open points, and the spikes `widget-kit-spike.md` (`kit_spike`), `plugins-spike.md` (`plugins_spike`), and `packaged-app-decisions.md` |
| `docs/plans/` | The plans of the specs. Each plan unit is one PR. |
| `docs/canvas/` | JSON Canvas boards that show how a system works, such as `floating-widget-processes.canvas` and `control-plane-worker-bus.canvas`. |
| `docs/tasks/` | The task file of a unit, written before the unit starts. `docs/tasks/README.md` is the task protocol. |
| `berberine/` | The `@berberine/*` packages. Each package with code is in TypeScript. `build:artifacts` compiles each one, except `shell` and `widget-kit`, into `lib/`. The app and the tools load `lib/` (spec `ts_move`). `build:web` builds `shell` with Vite into `berberine/shell/dist/widget`. `widget-kit` exports its source, and Vite bundles it into the shell page. `trim` has no package code, only a test bundle. A widget bundle, such as `probe`, has a host half and a client half. |
| `tools/` | berberine scripts, such as the smoke check. `tools/fixtures/` holds their fixtures. |
| `.github/workflows/` | `desktop-release.yml`, the release build on the self-hosted runner of the Mac of the operator (`packaged_app.release_build`). |
| `.agents/skills/` | The skills. `.claude/skills` is a link to this folder. |
| `.claude/hooks/` | Claude Code hooks for this repository. |

## Upstream agent files `head.upstream`

The root `AGENTS.md` and 33 nested `CLAUDE.md` and `AGENTS.md` files come from DSH. Some of the nested files are snapshot fixtures, not rules. Use their code conventions when you edit DSH code. Do not follow their process rules: PR description templates, AI usage sections, labels, `gh stack`, CI gates, release steps, upgrade guides, Agent Notes, bilingual documents, and translations.

## Skills `head.skills`

The repository has 24 skills: 22 from DSH, and the `cordis` and `widget-state-models` skills from berberine. A skill can load from its description alone. Thus check this table before you follow a skill.

| Use | Skills |
|---|---|
| Always, for Cordis work | `cordis`, `dsh-error-handling` |
| When you change a file that the widget state models cover, or fix a finding of `widget_fv` | `widget-state-models` |
| Only when you review Cordis plugin code | `cordis-styling-nitpicking` |
| Only when you write comments or JSDoc in DSH code | `dsh-prose-standard` |
| Only when you change DSH client UI packages | `dsh-client-ui-ux`, `dsh-responsive-ui` |
| Only when you write or fix a test that starts processes or listens on a port | `dsh-ci-test-reliability` |
| Do not use. They serve DSH process rules. | `dsh-archive-agent-notes`, `dsh-code-review`, `dsh-create-upgrade-guide`, `dsh-doc-writing`, `dsh-find-simplifications`, `dsh-merging-stacked-prs`, `dsh-pr-description`, `dsh-pre-push-checks`, `dsh-translate-docs`, `dsh-trim-cot-leakage`, `record-browser-gif` |
| Do not use. Their features are off or out of scope. | `agent-experience`, `dsh-cua-macos-signing`, `dsh-official-plugin-artwork`, `dsh-session-projection`, `dsh-speed-up-perf` |

Some skills that you use point to a skill in a "Do not use" row, or to Agent Notes. Skip those steps.

## Rules for agents `head.rules`

- A task file in `docs/tasks/` is the authority for its unit. Read `docs/tasks/README.md` before you start a task.

- Keep this file current. A change can make a fact in this file wrong or missing. If your task file lets you edit that part of `CLAUDE.md`, fix it in the same PR. Otherwise do not edit this file. Write the proposed change under `Findings` in your PR body.

- Before you change berberine code, read `docs/explore/reviews/coding-rules.md`. Follow each rule whose "When" line fits.

- Do not change the Electron version.

- Do not open the trace window (`BERBERINE_DEBUG=1`, `DSH_SMOKE_TRACE=1`), unless the operator asks for it in their own words.

- Branch names start with `rohan/`. Branch from `origin/main` and open PRs against `main`. Never force-push.

- Before you write a helper, search for one that does the job. The pre-commit hook refuses a function that repeats another one, also with other names (rule R3 of `tools/slop-check.mjs`).

- Put one changelog line in each PR body: `Changelog (new): <what a user can do now>`, with `new`, `better`, or `fixed`. Or `Changelog: none` when no user notices it.

- Never commit secrets.

## Code comments `head.comments`

Berberine code has no comments. The code must say it by itself. DSH code keeps its comments.

- Do not explain code in a comment. Use a clear name, a type, or a smaller function.

- Put a reason where a check or a reader finds it: a rule in a test, a decision in the spec, the history in the commit message.

- Keep a comment only when a tool, a check, or an agent reads it, such as `@ts-expect-error`. `tools/comment-lint/README.md` has the list. Never delete such a comment.

- A hook stops a new comment. Never skip it with `--no-verify`.

## App runs `head.app_runs`

An app run opens windows on the screen of the operator. This rule covers each start of the app, each smoke run, and `tools/widgets-create.mjs`, `tools/host-log.mjs`, and `tools/widgets-mcp-port.mjs`. On 2026-12-23 it replaced the smoke queue. A task file that names a ticket, the widget `smoke-queue`, or `head.smoke_queue` means this section.

- Ask the operator in the chat before a run. Say what they will see. One yes covers only the runs that you named. A subagent does not ask: it lists the run in its report.

- Only one run can occur on this Mac at a time. Take the lock with `mkdir /tmp/berberine-smoke.lock`. When it exists, another run has it: wait, and never remove it.

- Set `BERBERINE_SMOKE_LOCK_HELD=1` for the run. After the run, also when it fails, make sure that no process of it is left, and remove your lock with `rmdir`.

- Never quit or restart the installed app of the operator.

## Commands `head.commands`

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run build:check
corepack pnpm --filter @deepseek-ai/dsh-desktop run build
corepack pnpm run start:desktop
node tools/smoke-desktop.mjs
DSH_SMOKE_<FLAG>=1 node tools/smoke-desktop.mjs
DSH_SMOKE_PROBE=1 DSH_SMOKE_ROWS=berberine/trim node tools/smoke-desktop.mjs
DSH_SMOKE_INSTALL="$PWD/berberine/trim/fixtures/widget-rows-install" node tools/smoke-desktop.mjs
DSH_SMOKE_WIDGET=sample node tools/smoke-desktop.mjs
corepack pnpm exec vitest run apps/desktop/tests
corepack pnpm exec vitest run --root berberine/shell
node tools/page-rebuild.mjs
node tools/widgets-runtime.mjs
node tools/widgets-mcp.mjs
node tools/widgets-mcp-port.mjs
node tools/connect-adapter.mjs
DSH_SMOKE_HOST_RESTART=<mode> node tools/smoke-desktop.mjs
DSH_SMOKE_ROWS=berberine/trim DSH_SMOKE_ROWS_SAVE="${TMPDIR:-/tmp}/rows.json" node tools/smoke-desktop.mjs
DSH_SMOKE_ROWS=berberine/trim DSH_SMOKE_ROWS_SNAPSHOT="${TMPDIR:-/tmp}/rows.json" node tools/smoke-desktop.mjs
node tools/widgets-blame.mjs
node tools/widgets-watchdog.mjs
node tools/widgets-create.mjs
node tools/widgets-test-gate.mjs
node tools/widgets-main.mjs
node tools/widgets-windows.mjs
node tools/widgets-seed-refresh.mjs
node tools/host-log.mjs
node tools/widgets-action-replay.mjs
WIDGETS_ACTION_REPLAY=crash node tools/widgets-action-replay.mjs
node tools/widgets-storage-migrate.mjs
node tools/widgets-storage-bench.mjs
node tools/widgets-install-replay.mjs
node tools/widgets-hmr-guards.mjs
node tools/widgets-row-toggle.mjs
node tools/widgets-describe-stall.mjs
node tools/widgets-change-calls.mjs
node tools/widgets-crash-replay.mjs
node tools/widget-kit-imports.mjs
node tools/ui-sdk-load.mjs
node tools/kit-parts.mjs
corepack pnpm --filter @berberine/storybook dev
node berberine/storybook/check.mjs
node tools/in-host-pin.mjs
node tools/mcp-hold.mjs
node tools/kit-service.mjs
node tools/canvas.mjs
node tools/seed-update.mjs
node tools/kit-charts.mjs
node tools/name-check.mjs
node --test tools/metrics/report.test.mjs
node tools/rename-migration.mjs
corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned
node tools/smoke-packaged-app.mjs
node tools/check-desktop-release.mjs --dmg "$DMG" --commit "$(git rev-parse HEAD)"
node --test tools/check-desktop-release.test.mjs
node --test tools/desktop-release.test.mjs tools/upload-release-r2.test.mjs tools/promote-release-r2.test.mjs tools/release-run-cleanup.test.mjs
node tools/release-run-cleanup.mjs --preflight --work-folder <work folder of the runner> --temp-folder <temp folder of the runner>
gh workflow run desktop-release.yml --ref <tag or branch>
node tools/react-copies.mjs
tools/dsh-upstream-check.sh
tools/verify-import.sh d15b5ec5
node tools/trace-late-row.mjs
node tools/trace-client-rows.mjs
```

Before an install that pulls `@openuidev` packages, set `OPENUI_TELEMETRY_DISABLED=1`.

Under machine load, the watchdog can stop a healthy host. The open point "Watchdog threshold" in `widget_fv.open` (`docs/specs/widget-fv.md`) records this. Until a decision closes that point, run a failed check one more time.

A check that installs a bundle over the Node inspector must run the install in `hmr.executing.exit`. Without it, the install can fail with `HMR transactions cannot be nested`.
