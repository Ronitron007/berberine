# Main widget `main_widget`

This spec moves the app from the Dock to the macOS menu bar. It adds the main widget, which opens in a panel under the menu bar icon. The main widget lists each widget with its data, and it holds the settings of the app. The operator gave the direction on 2026-11-11. The decisions are `widget.app_presence`, `widget.relaunch`, `widget.main_window`, and `widget.main_loading` in `docs/explore/widget-system/where-we-stand.md`.

## Terms `main_widget.terms`

- **Menu bar icon:** the icon of the app in the macOS menu bar. Electron calls it a `Tray`.

- **Panel:** the window that opens under the menu bar icon. It shows the page of the main widget.

- **Main widget:** the built-in widget with the slug `main`. The panel is its only window.

- **Widget window:** the floating window of one widget (`widget_mvp.windows`).

- **DSH window:** the main window of today. It shows the DSH client page with `hello` and the probe text.

- **Agent widget:** a widget that `widget_install` installed. A built-in widget, such as `sample`, is not an agent widget.

## The menu bar app `main_widget.menu_bar`

- The app is an accessory app on macOS. It has no Dock icon and no application menu in the menu bar.

- The Dock icon does not show at launch, also not for a short time. Thus the app sets `LSUIElement` in its `Info.plist` and does not call `app.dock.hide()`.

- The app shows one menu bar icon for the whole run. The icon is a template image, so macOS colors it for a light and a dark menu bar.

- A click on the icon opens the panel. A click when the panel is open closes it.

- A right click on the icon opens a menu with "Open deepWidgets", "About deepWidgets" and "Quit deepWidgets". About opens the native build information, also before the host is ready. "Quit deepWidgets" uses the quit path of today.

- A second launch of the app opens the panel (`widget.relaunch`).

- The app does not show the DSH window. `main_widget.provisional` tells what happens to it.

- On Windows and Linux, the app keeps the behavior of today.

### The start of the menu bar `main_widget.menu_bar.start`

menubar binds the click and the menu of the icon. Then it makes the panel, emits `before-load`, and loads the page. It emits `ready` only after that first load ends. A first load that fails or stops gives no `ready` (verified, read `lib/index.mjs` of 11.1.1).

- Electron main counts the menu bar as started at the event `before-load`. At that event, the icon has its click and its menu.

- When `before-load` does not come in 30 s, Electron main shows the fatal dialog.

- The first load of the panel is not part of the start. A first load that fails or stops does not show the fatal dialog.

- When the renderer of the panel ends during the first load, the panel loads its page again. The same rule applies to each other end of the renderer. A second end in 60 s is a failure of the menu bar.

- The first start (`connect.wizard.first_start`) starts at the first `did-finish-load` of the panel. That load can be the load after an end of the renderer.

- The start step of `DSH_SMOKE_MAIN` waits until the first load of the panel ends. The main frame of the panel must then have the origin `dsh-app://w-main.widget`. Before this rule, the step counted the listeners of `ready`. A failed load gives an error page with an opaque origin (inferred).

Before this rule, the start counted only at `ready`. Thus one end of the renderer during the first load showed the fatal dialog after 30 s. The review of [Ronitron007/deepWidgets#302](https://github.com/Ronitron007/deepWidgets/pull/302) found this (`menu_bar_fatal_on_aborted_first_load`). The text of the dialog said that the icon had no click and no menu, but the icon had both.

## Parts from outside `main_widget.parts`

The research for this spec is in `main_widget.research`.

| Need | Part | Reason |
|---|---|---|
| The panel at the menu bar icon | `electron-menubar` 11.1.1, the maintained fork of `menubar` by Gitify | It puts the window at the icon, closes it on a loss of focus, and shows it over an app in full screen. It accepts our own `Tray`. Version 11.1.2 and later need Electron 44.9.1, and `head.rules` keeps Electron at 44.7.0. |
| No Dock icon | The key `LSUIElement` in `mac.extendInfo` of `apps/desktop/scripts/electron-builder-config.mjs`, and the same key in the dev app of `apps/desktop/scripts/development-app.ts` | `app.dock.hide()` and the accessory activation policy show the Dock icon for a short time at launch. |
| Launch at login | `app.setLoginItemSettings` of Electron | It uses `SMAppService` of macOS. The package `auto-launch` is old and does not use it. |
| The state viewer | `react-json-view-lite` 2.5.0 | It is 2.2 kB gzip, has no dependencies, and supports React 18. |
| The menu bar icon | `trayTemplate.png` and `trayTemplate@2x.png`, 16 and 32 pixels, black with alpha | macOS colors a template image. The script `render-tray-icon.ts` already renders the tray icon of Windows. |

## The panel `main_widget.panel`

- The launcher keeps the tabs and the search field in place while the widget or agent list scrolls. Each list takes keyboard focus. The shell overlays a translucent 3 px thumb during native scrolling and starts fading it after 600 ms of inactivity. Reduced motion skips the fade, reduced transparency uses a solid thumb, and contrast overrides keep the system scrollbar.

- The panel is a normal `BrowserWindow` with no frame, not a window of `type: 'panel'`. It opens below the menu bar icon, on the display of the icon.

- The panel does not show in the window switcher.

- The panel opens on the active Space, also over an app in full screen.

- The panel closes when it loses focus.

- The panel takes keyboard focus when it opens. Copy, paste, select all, and undo work in its text fields.

- The panel loads the page of the main widget from disk, so it needs no host to load. While the host starts or restarts, the page shows the loading state of the core (`widget.main_loading`).

- Quit in the tab bar and Quit deepWidgets in Settings call the action `quit` of `main`. The host asks Electron main with the message `deepwidgets-quit`. Electron main calls the same function as the menu item "Quit deepWidgets" (`main_widget.menu_bar`), which is `app.quit()`. The confirmation is the one `before-quit` already shows. A host with no Electron main refuses the action.

## The main widget `main_widget.widget`

- `main` is a built-in slug (`widget.builtin_slugs`). `widget_install` gives `slug-taken` for it.

- The main widget has no widget window. Electron main does not open a floating window for `main`.

- The main widget is for the operator only. The MCP server does not show it to agents:

  - `widget_list` does not list `main`.

  - `widget_describe`, `widget_call`, and `widget_changes` treat `main` as a slug that does not exist.

- The reason for this rule: the actions of `main` change the settings and other widgets. An agent call to them can turn on a mode that the operator turned off.

- The page of the main widget is a second entry of the shell build, `main.html`. It mounts the core of `@deepwidgets/widget-kit` with its own child (`agent_library.main_split`).

- The panel loads the page from the widget origin of `main`, at `dsh-app://w-main.widget/widget/main.html?slug=main`. The route `/widget/` of a widget origin serves the shared shell (`agent_library.serving.routes`).

- The child of `main` has its own component set, `deepwidgets-main@1`. The set holds the parts of the tabs, such as the widget tiles and the state viewer.

- The page has four tabs: Widgets (`main_widget.widgets`), Activity (`tool_trace`), Connect (`connect.wizard`), and Settings (`main_widget.settings`). A Quit control sits at the end of the tab bar. It is not a tab. The first tab stays Widgets, so `deepwidgets-panel-first-tab` still opens it (`main_widget.provisional`).

## The program of a built-in widget `main_widget.seed`

- Today the host stores the program of a built-in widget one time, at its first start. Later, nothing replaces it. Thus a new program of `main` never reaches a profile that ran an older `main`. A review of `main.page` found this.

- At each start, the host compares the seed hash of a built-in widget with the seed hash in its stored program record (`widget_fv.install`). When the two differ, the host stores the new seed program and its hash in one write.

- An agent widget keeps the rules of `widget_fv.install`.

## The catalog of a widget `main_widget.catalog`

- A widget definition gets the optional field `catalog`. The default value is `shadcn-widgets@1`.

- The answer of `GET program` gives `catalog`. The answer of `describe()` also gives it.

- The main widget sets `catalog` to `deepwidgets-main@1`. Thus the default shell page refuses the program of `main`, and the page of `main` refuses the program of each other widget.

## The Widgets tab `main_widget.widgets`

On 2026-12-13 the operator said that the tile grid "looks so so so dizzying". Each unit had added one more control to the tile: the eye, the switch, the icon, and the strip. The operator also did not find the icon picker in the Settings tab. This part replaces the tile grid with a list. The jobs of the operator give the place of each control.

### The jobs `main_widget.widgets.jobs`

| Job | How often | Where |
|---|---|---|
| Bring a widget on screen, or put it away | Many times a day | The row: the eye on hover, or Open and Minimise in its menu |
| See where each widget is | Each time the panel opens | The group of the row |
| Read a live value | Often | The chip value on the row |
| Find one widget among many | With more than ten widgets | The filter field |
| Reload a failed widget | Rarely | The group Needs attention, at the top |
| Read the state, the actions, and the window options | Sometimes | The detail: a click on the row |
| Change the look | Rarely | The icon at the top of the detail |
| Turn a widget off or on | Rarely | The detail, and the row in the group Off |
| Remove a widget | Rarely | The detail, after a confirmation |

### The list `main_widget.widgets.list`

The list puts each widget in one group. The groups come in this order:

1. **Needs attention:** a failed widget, and a widget that safe mode keeps off. The row shows the reason and Reload.

2. **On screen:** a window that is not minimised.

3. **Minimised:** a window that is in the dock (`window_manager.one_state`).

4. **Off:** a widget that the operator turned off. This group starts closed. Its closed line gives the count and the titles.

These rules apply to the list:

- The tab shows no empty group. The tab has no row for `main`.

- Each group sits on one plate (`design.depth`). The line above the plate gives the name of the group and its count. The line of On screen has Minimise all. The line of Minimised has Open all.

- A row is 40 points high. It shows the icon on its colour at 26 points, the title, and the chip value in muted text. A faint chevron at its end shows that the row opens. The row shows nothing else at rest.

- On hover or keyboard focus, the row shows two buttons before the chevron: Turn off and the eye. The eye keeps `dock.eye.rules`. In the group Off, Turn on takes the place of Turn off and the eye. The operator asked for Turn off on the row on 2026-12-17. The unit `main.row_turn_off` builds it.

- A click on a row opens the detail of its widget, in each group. Enter and Space on a row with the focus do the same. The operator asked for this: "the default click should open the widget details in the pane insted of opening it". Before the unit `main.row_details`, a click opened the window or brought it to the front.

- The second click of a double click on a row does not press a control of the detail.

- Back closes the detail and gives the focus back to the row.

- A right click on a row opens a menu with Open, Minimise, Details, Change look, Turn off or Turn on, and Remove. Minimise shows only for a window on screen. For that window, Open brings it to the front with focus.

- The list has no strip, no badge, and no border on a row. The group gives the status. The only strong mark of a row is its icon.

- With more than ten widgets, the tab shows a filter field above the list. The filter matches the title and the slug.

- The detail takes the place of the list. It shows the icon at 40 points, the title, the kind, and the status. Then it shows the controls, the window, and the fields under one closed line, Details. That line shows the slug and the state rev. The icon is a button that opens the look picker (`dock.look.panel`).

- The name in the detail is a button too. A click opens a field in its place. Enter and a loss of focus save the name, and Escape cancels. When the operator has picked a name, the field also shows "Back to" with the title in the widget code. The host refuses an empty name, a name of two lines, and a name of more than 60 visible characters with `bad-name`. The slug does not change. `main` keeps its name.

Open all and Minimise all call `open` or `minimise` once for each widget of the group. Reload calls `reload(slug)` of the widget installer, the same call as the MCP tool `widget_reload`.

The detail shows these fields:

| Field | Value |
|---|---|
| Slug and title | From `list()` |
| Status | Live, failed with the reason (`widget_phase2.isolation.blame`), off in safe mode, or turned off |
| Catalog | The `catalog` of `main_widget.catalog` |
| State | The state JSON and its rev, in a viewer that can fold and unfold each level |
| Program | The program rev. The program text shows when the operator opens it. |
| Actions | The name, the kind, the args schema, and the timeout of each action |
| Source | The source folder of an agent widget (`modes.source`) |
| Row | The plugin row id and the package name |
| Window | On screen or Minimised |

The detail has these controls:

- **Open and Minimise:** puts the widget window on screen or in the dock. For a window on screen, Open brings it to the front with focus. The host keeps the choice (`main_widget.window_state`).

- **Turn off and Turn on:** turns the plugin row of the widget off or on. It uses `setPluginEnabled` of the DSH plugin manager. A widget that is off has no window and no routes. Its state stays.

- **Remove:** removes an agent widget. It uses the same path as `widget_remove`, so the state stays. The page asks the operator to confirm first. A built-in widget has no Remove control.

- **Reload:** runs the gates again on the source of a failed agent widget and replaces its bundle. A built-in widget refuses with the code of the installer.

While the panel is open, the tab shows each change at once. A change can be a new widget, a removal, a state write, a program write, or a window change. `main_widget.refresh` tells when the page reads which fields.

## Refresh of the panel `main_widget.refresh`

The operator decided these rules on 2026-12-04. The rules keep the host free for agent calls. A read of the panel runs on the host thread, and an agent call waits behind it.

The query `widgets` reads too much in its first read after a plugin change. It reads the metadata of each plugin row, about 230 rows, but it needs only the widget rows. It also reads the whole bundle list. A host CPU profile showed the block. It took about 450 ms on `main`, and about 600 ms after the sync with DSH `841f76d3`. The panel also keeps its page while it is hidden (`preloadWindow: true`). Thus each change frame makes the closed panel run each query again.

- `main_widget.refresh.rows`: the query `widgets` reads only the plugin rows of widgets. It reads no metadata of another row. It reads the source folders of the listed slugs only.

- `main_widget.refresh.open`: the page reads data only while the panel is open. While the panel is hidden, the page drops each change frame. The timers of the Widget kit section and of the Connect tab also stop. When the panel opens, the page reads its queries one time.

- `main_widget.refresh.tiles`: the query `widgets` gives only the fields of the list. These are the slug, title, status, turned off, agent, and the window data. The window data is the minimised state, the layer, the lock, the position, the chip, and `chosen`. The host reads the window data from memory, so it costs no file read. A new query `widget` gives the fields of the detail view of one widget. These are the state, program rev, catalog, actions, source, and rows.

- `main_widget.refresh.prefetch`: the page reads the query `widget` of a tile one step before the operator needs it. This is when the pointer enters the tile, or when the tile gets keyboard focus. On a change frame, the page reads `widget` again only while the detail of that tile is open.

The tiles of the Widgets tab use the query `widgets`, and the detail uses the query `widget` (`main_widget.tiles`). The design came from draft [Ronitron007/deepWidgets#209](https://github.com/Ronitron007/deepWidgets/pull/209).

## The state of a window `main_widget.window_state`

- A widget window is on screen or minimised (`window_manager.one_state`). The host keeps the state of each widget window across restarts. A new widget starts on screen.

- Each frame of `GET /api/widgets/events` carries the state. Electron main obeys it: it opens the widget window, or it puts the window in the dock.

- This is the first part of the host half of the window manager (`widget.window_manager`).

- On 2026-12-17, the operator ended the second state, Hidden. Before that day, Hide took a window off the screen with no item in the dock.

- An agent can also open and minimise a window (`window_manager.agent_minimise`). An agent can turn a widget on with `widget_turn_on` (`widget_reach.turn_on`), and off with `widget_turn_off` when the user asks for it (`widget_reach.turn_off`).

## The Settings tab `main_widget.settings`

The Settings tab has these sections, in this order. Widget kit and Approved agents sit under one closed line, Advanced. Quit deepWidgets is the last row. It uses the quit path of `main_widget.panel`.

| Section | Control | The source of the value |
|---|---|---|
| MCP modes | One switch for each gated mode. `interact` shows as always on. | The settings file of `modes.settings` |
| Launch at login | One switch, and the status that macOS gives: `enabled`, `requires-approval`, `not-registered`, or `not-found` | Electron main |
| Shortcuts | One row for each shortcut of `window_manager.shortcuts`: Bring all to front and Minimise all. Each row has the key, the status, Change, Turn off, and Reset. | Electron main, through the host (`window_manager.shortcuts.change`) |
| MCP port | The port number and the path of `mcp.json`. Each one has a copy button. The operator can not change them. | `mcp.json`, which Electron main writes (`safe_host.port`) |
| Widget kit | The status, the version, the core, the extras, and the refused install scripts. It sits under Advanced. | The service `kit` (`kit.pane`) |
| Approved agents | One row for each agent, with its name, its approval time, its last use, and a Revoke button. It sits under Advanced. | `mcp_consent.agents`. Until `mcp.consent_server` ships, the section says that the consent server is not built yet. |

- The section Appearance picks the skin (`skins.switch`). It also has the switch "Automatically hide the dock" (`dock.rest`).

- A change takes effect at once, with no restart.

- After each change of the launch-at-login switch, Electron main reads the status again. The set call of Electron gives no error, so the status is the only answer.

- In a dev run, the launch-at-login switch is off, and the section says that it needs a packaged app. A dev run registers no login item.

- The page talks only to the host (`widget.page_channel`). Thus the host passes the launch-at-login switch to Electron main. Electron main passes the status from macOS back to the host.

- A later section can come from another spec, for example the kit extras of `kit_spike`. Each section is one part of the component set `deepwidgets-main@1`.

## Provisional choices `main_widget.provisional`

The operator did not decide these items. A later decision can change each one.

| Item | Choice |
|---|---|
| Panel size | 420 by 600 pixels. The operator can not resize it. |
| The DSH window | On macOS the app makes no DSH window (`memory_use.dsh_window`). The checks `DSH_SMOKE_HELLO`, `DSH_SMOKE_PROBE`, and `DSH_SMOKE_TRACE` ask for it with `BERBERINE_DSH_WINDOW=1`. |
| A second launch | It opens the panel on the Widgets tab. |
| The program text | Read only in the panel |
| The MCP port | Read only. A change of the port is for later. |

## Risks `main_widget.risks`

- Electron issue 53889 is open for Electron 44 on macOS 27. A click in a panel window activates the app. This Mac runs macOS 27.0. The panel is a normal window, but the unit `app.menu_bar` must check the focus by hand.

- A call of `setVisibleOnAllWorkspaces` without `skipTransformProcessType: true` brings back the Dock icon. The widget windows and the trace window already pass that option.

- Electron says that a login item can fail when the app has no signature and no notarization. A build with an ad-hoc signature can give `not-found` after each rebuild.

- The page of another widget must not call the routes of `main`. `agent_library.serving.routes` covers this: each widget page has its own origin, and Electron main gives 403 for the path of another slug.

## The panel check fails on main `main_widget.smoke_main_flaky`

On 2026-12-08, `DSH_SMOKE_MAIN=1` failed in each run, also on `main` with no change of the unit `wm.pill_buttons`. Each run failed at a different step. Thus the failures do not come from the pill. The operator used the Mac during some of the runs.

| Run | Code | Failed step | Cause |
|---|---|---|---|
| PR #283, run 1 | `cee5d74131` | After "Open berberine", the panel shows but has no focus. | Not checked |
| PR #283, run 2 | `cee5d74131` | After the host restart of `smoke-failing`, the window of `sample` is hidden. | Not checked |
| main, run 1 | `c5452dba7e` | The menu bar did not start in 30 s, and the host ended. The log has `ERR_ABORTED (-3)` for `about:blank`. | A race in the check: the start poll reads the panel before its first load ends (verified, log and code) |
| main, run 2 | `c5452dba7e` | After 4 bundle installs, only the newest window shows. The panel shows "On screen · 1 of 5". | A click or a key from outside the check chose Hide all (inferred) |
| main with the race fix | `51edfacac7` | After Close in the menu of the pill, the row of `sample` shows Shown for 15 s. The host stored `shown` false at 17:34:04. | Not verified. The page skips an update only while it is hidden. Thus the panel page was hidden, or its event stream was down (inferred). |
| main, 05:00 runs 1 and 2 | `7adb3ccc9b` | None, exit 0 | Nobody used the Mac. |
| PR #302, fix runs 1 and 2 | `ce1fd3fca0`, with the failure details not yet committed | None, exit 0 | Nobody used the Mac. |
| PR #302, final runs 1 and 2 | `a00afdac7e` | None, exit 0 | Nobody used the Mac. |
| PR #302, mutants A and C | The race fix taken out, and the first load of the panel held | The `about:blank` swap fails, because its `loadURL` throws. The menu bar start passes. | The mutants do not show the race of main, run 1. Mutant B passed. Why the swap of 2026-12-08 did not throw is not known. |

On 2026-12-09 at 05:00, the unit `main.smoke_flaky` ran the check while nobody used the Mac. Each run passed, on `main` and on the fix. The other four failures of 2026-12-08 did not come back. The implementer of PR #302 counted the runs that reached each step: the menu bar start 9, Close in the menu of the pill 9, Hide all 8, the restart of `smoke-failing` 8, and Open berberine 8. Their cause is not verified. Input of the operator during those runs is a possible cause (inferred).

PR #302 has the race fix and the failure details of the step "Close in the menu of the pill". Its start step also waits for the event `ready` of menubar, so a failed first load fails the step. With it, a failure of that step gives the state of the panel page. This is its visibility, its stream state, its last 20 events, and the shown state of the panel.

The operator merged PR #283 on 2026-12-08 with no passing `DSH_SMOKE_MAIN` run.

## Decisions of the reviews `main_widget.reviews`

The fresh reviews of the units found these points. The operator, or the lead session with the operator's rules, decided each one.

| Decision | Unit |
|---|---|
| A Turn off of the operator stays through a reinstall, a reload, and an agent `widget_remove`. Only a Turn on, from the panel or from `widget_turn_on` (`widget_reach`), and the Remove of `main` clear it. A reinstall of a turned-off slug installs the widget off, with the warning `turned-off`. | `main.runtime` |
| The same rule holds for a Minimise. Only an Open and the Remove of `main` clear it. | `main.window_state` |
| `main` puts only its host calls in `widgetRecords.asHost`: the plugin manager, the installer, and the MCP settings. These calls get the 10 s limit of the host. The rest of each action of `main` keeps the 2 s limit of a widget (`widget.watchdog_rule`). Only a built-in row can call `asHost`. | `main.window_state` |
| The core of the widget page waits on `NoAnswerError` until the first `hello`, because the panel loads its page before the host is ready. The core shows each other error. | `app.menu_bar` |
| The host sends a change frame to `main` at most one time in 250 ms. The `widgets` query keeps the plugin rows until a plugin changes. | `main.page` |
| The Settings tab has one switch for each gated mode: `create` and `library`. | `main.settings` |

These limits are known, and nobody fixes them now:

- `as_host_split_hides_stall`: a loop that calls `asHost` in each turn never runs 2 s in one segment. The watchdog stops it only at 10 s, with no blame. Only built-in code can call `asHost`. The fix needs a change in the watchdog thread, which the model `crash_lifecycle` covers.

- `meta_hand_edit_stale_source`: a hand edit of the file `deepwidgets-widget.json` of a widget folder leaves the field `source` of the `widgets` query old. No operator or agent edits that file by hand.

## Research `main_widget.research`

The Look Before You Build record and the notes of the research agent are in the session scratchpad of 2026-11-11, `/private/tmp/claude-501/-Users-rohanmalik-deepWidgets/88230fd3-8317-47a0-ac44-7a6181fd4633/scratchpad/`. The files are `look-before-you-build.md` and `research-menubar/NOTES.md`.

## Not in this spec `main_widget.later`

- A change of the widget state by hand

- A change of the MCP port

- The window manager rule for all desktops or only the main desktop (`standing.waiting.main_desktop_only`)

- The removal of the DSH window and its checks. That unit also gives the DSH dialogs another parent window (`dsh_dialogs_on_hidden_window`).

- A restart state in the core of the widget page (`panel_restart_no_loading_state`). During a host restart, each window keeps its last view.

- A Turn off step in the model `widget_install` of the skill `widget-state-models`.

- The window manager plugin `@deepwidgets/windows`. Its session can move the shown state of `main_widget.window_state` into that plugin.
