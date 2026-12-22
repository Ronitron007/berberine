# Dock restore across Spaces, and a widget switcher `dock_spaces`

This document explores two open design questions of the operator. It gives the facts, each case, the options, and one recommendation for each case. It is not a spec. The operator decides, and then a spec goes into `docs/specs/`.

The base is `994edb5249`. Each fact that needs a live run has a spike in `dock_spaces.spikes`. On 2026-12-14 the operator approved a live run. `dock_spaces.results` gives what the run showed.

The labels are these:

- **verified (read X):** the claim comes from a read of code, docs, or source.

- **verified (ran X):** a command gave the claim.

- **inferred:** the claim follows from verified facts.

- **a guess:** no fact supports the claim yet.

## The questions `dock_spaces.ask`

The operator asked these on 2026-12-14:

- **Restore across Spaces:** "If an app is locked on a desktop and then I minimise it, what do we do when we click on the app in the dock to reopen it?" This is the open point "A restore with the focus on another Space" of `window_manager.open`.

- **Switcher:** "I want to give an app selector like mac has with cmd+tab so people can toggle apps."

Auto-minimise (`window_manager.auto_minimise`) acts on both. Its spec exists, but the base has no code for it. The operator did not decide its default. This document does not decide it.

## Terms `dock_spaces.terms`

| Term | Meaning |
|---|---|
| Space | One macOS desktop, or one app in full screen. A desktop in the words of the operator is a Space. |
| Current Space | The Space that a display shows now |
| Home Space | The one Space of a window of the layer `normal` |
| Full-screen Space | The Space of an app in full screen |
| Go | macOS changes the current Space to the home Space of the window. |
| Bring here | The window moves to the current Space and shows there. |
| Unseen | The window opens on its home Space. The operator sees it only on that Space. |
| Entry | One path in the code that opens a minimised or hidden window |
| Quiet open | An open with no focus, through `showInactive()` |
| Focus open | An open that makes berberine the active app and gives the window the focus |
| Grave | The key above Tab on the US layout. ⌘Grave and ⌥Grave name it with a modifier. |
| Switch setting | The macOS setting "When switching to an application, switch to a Space with open windows for the application" (`AppleSpacesSwitchOnActivate`) |

## The entries today `dock_spaces.today`

### The entries `dock_spaces.today.entries`

All paths are in `apps/desktop/src/` unless the row names another folder.

| Entry | Code path at the base | Calls on the window | Label |
|---|---|---|---|
| `entry.dock_click` | `receive` (`berberine-dock.ts:161`) calls `openFromDock` (`berberine-windows.ts:753`). That calls `minimiseChosen` with false (`:737`), and then `present` (`:386`). | `showInactive()` when the page loaded and `isVisible()` is false. Then, when `isVisible()` is true, `app.focus({ steal: true })` and `focus()` (`:756-758`). | verified (read) |
| `entry.dock_open` | Open in the menu of an item (`berberine-dock.ts:185`) calls the same `open` of the owner. | As `entry.dock_click` | verified (read) |
| `entry.panel_show` | A click on a row of In dock or Hidden, the eye, and Show all call the action `show` of `main` (`berberine/shell/src/main-widget/groups.ts:72`, `berberine/widget-main/src/index.ts:612`). The host writes the record. The `window` frame reaches `obey` (`berberine-windows.ts:266`), then `apply` and `present`. | `showInactive()` only | verified (read) |
| `entry.panel_front` | A click on a row of On screen calls `show` with `front` (`berberine/shell/src/main-widget/list-row.tsx:100`). Electron main runs `frontWindow` (`berberine-window-front.ts:18`). | When `isVisible()` is true, `show()` and `focus()` | verified (read) |
| `entry.agent_restore` | `window_set` of `minimised` false. The base does not have it. Only the route takes `minimised` (`berberine/widgets/src/index.ts:358-366`). The spec gives a quiet open (`window_manager.agent_minimise`). | `showInactive()`, from the spec | verified (read) |
| `entry.auto_minimise` | A click on the item of a window with auto-minimise. The base does not have it. The spec gives a focus open, and `entry.dock_click` already gives one. | As `entry.dock_click` | verified (ran `git grep autoMinimise`, no hit in code) |
| `entry.start` | An app start, or Turn off and Turn on. A `removed` frame destroys the window. The next frame makes a new window in `open` (`berberine-windows.ts:293`). | `new BrowserWindow`, then `showInactive()` at the end of the load (`:437`) | verified (read) |
| `entry.front_all` | Bring all to front (`berberine-shortcuts.ts:311`). It opens no minimised window. The switcher must agree with it. | `showInactive()` of each window with `isVisible()` true | verified (read) |
| `entry.panel_close` | A click on the menu bar icon closes the panel (`giveFocusBack`, `berberine-menu-bar.ts:281`). It opens no minimised window. It hides and shows the widget windows. | `focus()` of the window before, else `app.hide()` and then `showInactive()` of each window with `isVisible()` true | verified (read) |

### The calls on macOS `dock_spaces.today.calls`

| Electron call | What it does on macOS in Electron 44.7.0 | Label |
|---|---|---|
| `showInactive()` | `orderFrontRegardless`. Apple says that it moves the window to the front of its level and does not change the key window. | verified (read `native_window_mac.mm:493-507`, Apple docs) |
| `show()` | `activateIgnoringOtherApps:YES`, then `makeKeyAndOrderFront:`. A window of the type `panel` does not activate the app. | verified (read `native_window_mac.mm:468-491`) |
| `focus()` | It does nothing when `isVisible()` is false. Else `activateIgnoringOtherApps:NO`, then `makeKeyAndOrderFront:`. | verified (read `native_window_mac.mm:447-462`) |
| `hide()` | `orderOut:` | verified (read `native_window_mac.mm:511-535`) |
| `isVisible()` | `[NSWindow isVisible]`, and not minimised, and not "occluded". The code sets "occluded" when `occlusionState` equals the flag Visible. | verified (read `native_window_mac.mm:537-540`) |
| `app.focus({ steal: true })` | `activateIgnoringOtherApps:YES` | verified (read `browser_mac.mm:104-115`) |
| `app.hide()` | `[NSApp hide:]` | verified (read `browser_mac.mm:121-123`) |
| `setVisibleOnAllWorkspaces(v, o)` | It sets the flag `canJoinAllSpaces` to `v`, and the flag `fullScreenAuxiliary` to `o.visibleOnFullScreen`. A missing `visibleOnFullScreen` gives false. | verified (read `native_window_mac.mm:1339-1357`, `electron_api_base_window.cc:854-865`) |
| `type: 'panel'` | An `ElectronNSPanel` with the style `nonactivatingPanel`, the floating level, and always `canJoinAllSpaces` and `fullScreenAuxiliary` | verified (read `electron_ns_panel.mm`, `native_window_mac.mm:284-286`). It explains `challenges.panel_spaces`. |

The source files are at the tag `v44.7.0` of `electron/electron`, the version of the lockfile.

### The window flags `dock_spaces.today.flags`

| Window | `alwaysOnTop` | `canJoinAllSpaces` | `fullScreenAuxiliary` | Label |
|---|---|---|---|---|
| Widget, layer `top` | true | true | false | verified (read `berberine-windows.ts:311`, `:564-567`) |
| Widget, layer `normal` | false | false | false | verified (read the same lines) |
| Dock | true | true | true | verified (read `berberine-dock.ts:128-129`) |
| Panel of `main` | not read | true while it shows | true while it shows | verified (read `applyWorkspaceVisibility` of `electron-menubar` 11.1.1) |

### What each entry does today `dock_spaces.today.matrix`

The cells use the words of `dock_spaces.terms`. "Focus" means that the window gets the focus.

| Entry and layer | Same Space | Other Space | Full-screen Space | Other display |
|---|---|---|---|---|
| `entry.dock_click`, `top` | Here, with focus. verified (smoke step `tools/smoke-dock-window.mjs:213-221`, where `sample` has the layer `top`) | Here, with focus. inferred | Not known. The window has no `fullScreenAuxiliary`. a guess: macOS goes to a desktop, or the window stays out of sight. | Here on its own display, with focus. inferred |
| `entry.dock_click`, `normal` | Here, with focus. inferred | Go, with focus. inferred. Unseen if `isVisible()` is false for a window on another Space. a guess | Go, with focus. inferred | When that display shows another Space, that display goes. inferred |
| `entry.panel_show`, `top` | Here, no focus. verified (read the Show steps of `DSH_SMOKE_MAIN` in `head.checks`) | Here, no focus. inferred | Not known, as for `entry.dock_click`. a guess | Here on its own display. inferred |
| `entry.panel_show`, `normal` | Here, no focus. inferred | Unseen. a guess, because `orderFrontRegardless` on macOS 27 can also use the current Space | Unseen. inferred | Here when that display shows the home Space, else unseen. inferred |
| `entry.panel_front`, `top` | To the front, with focus. inferred | To the front, with focus. inferred | Not known, as for `entry.dock_click`. a guess | Here on its own display, with focus. inferred |
| `entry.panel_front`, `normal` | To the front, with focus. inferred | Go, with focus. inferred. Nothing if `isVisible()` is false. a guess | Go, with focus. inferred | As `entry.dock_click` |
| `entry.agent_restore`, both layers | As `entry.panel_show` | As `entry.panel_show` | As `entry.panel_show` | As `entry.panel_show` |
| `entry.start`, `top` | Here, no focus. inferred | Here, no focus. inferred | Not known, as for `entry.dock_click`. a guess | Here on its own display. inferred |
| `entry.start`, `normal` | The new window opens on the current Space. inferred | The same. The old home Space is lost. inferred | The new window opens on a desktop, not over the app. a guess | The same as Other Space. inferred |

### The reasons for the matrix `dock_spaces.today.reasons`

- **Go:** Apple gives the flag `moveToActiveSpace` this text: "When the window becomes active, move it to the active space instead of switching spaces". Thus a window without the flag changes the Space when it becomes active (inferred). No berberine window sets the flag. `show()` and `focus()` make the window key (verified, read).

- **A hidden window keeps its Space:** a comment in `electron-menubar` 11.1.1 says that a hidden popup can stay on one Space. The comment adds that a show of that popup then switches to that Space (verified, read). Apple forum thread 798325 reports that since macOS 26, a closed window that opens again from another desktop takes the operator back (verified, read). This Mac runs macOS 27.0 (verified, ran `sw_vers`).

- **The switch setting:** the default is on (verified, read Apple Mac Help `mh14112` and macos-defaults). On this Mac, the value is 1 (verified, ran `defaults read -g AppleSpacesSwitchOnActivate`).

- **The guard of `isVisible()`:** the functions `openFromDock` and `frontWindow` skip the focus when `isVisible()` gives false. The AppKit property `[NSWindow isVisible]` gives true for a window on another Space (a guess). The occluded test compares the whole `occlusionState` with one flag. Thus only a run can tell the value on another Space.

- **Layer `top` over a full-screen app:** `setLayer` gives no `visibleOnFullScreen`, so `fullScreenAuxiliary` stays off (verified, read). Apple says that this flag lets a window show "on the same space as the full screen window". The term layer in `window_manager.terms` says that a `normal` window does not show over a full-screen app. This implies that a `top` window does. Thus the code and the spec can differ (inferred). The dock sets the flag.

- **New windows:** macOS puts a new window on the current Space. With the switch setting on, it can use a Space with other windows of the app (verified, read the TextEdit example of `mh14112`). The dock and each `top` window are on each Space. Thus the current Space has windows of berberine (inferred).

- **No Space API:** no public API reads or sets the Space of a window. An Electron maintainer says that the Space APIs of macOS are private (verified, read [electron/electron#5362](https://github.com/electron/electron/issues/5362)).

### Findings for later work `dock_spaces.today.findings`

These come from the read. Each one needs its spike before a fix. None is a decision.

- **`finding.top_full_screen`:** a window of the layer `top` has no `fullScreenAuxiliary`. It can stay out of sight over an app in full screen (inferred). Spike `spike.top_full_screen`. The spike did not show this fault (`results.top_full_screen`).

- **`finding.visible_guard`:** if `isVisible()` gives false for a window on another Space, a dock click opens it unseen. A click on its row of On screen then does nothing (a guess). Spike `spike.visible_other_space`. The spike did not show this fault (`results.visible_other_space`).

- **`finding.panel_close_hide`:** `giveFocusBack` calls `app.hide()`, and then it shows only the windows with `isVisible()` true. A window on another Space with `isVisible()` false then stays hidden until berberine becomes active again (a guess). Spike `spike.panel_close`. The spike did not show this fault (`results.panel_close`).

- **`finding.home_lost`:** each app start, and each Turn off and Turn on, puts a `normal` window on the current Space. Thus "locked on a desktop" lasts only until the next start (inferred). Spike `spike.new_window_space`. The spike showed this for Turn off and Turn on (`results.new_window_space`). The operator accepts it (2026-12-14).

## Facts `dock_spaces.facts`

### macOS `dock_spaces.facts.macos`

| Fact | Source | Label |
|---|---|---|
| `moveToActiveSpace`: "When the window becomes active, move it to the active space instead of switching spaces." | Apple docs, `NSWindow.CollectionBehavior` | verified (read) |
| `canJoinAllSpaces`: the window can show on all Spaces. `fullScreenAuxiliary`: the window shows on the Space of a full-screen window. | Apple docs | verified (read) |
| `nonactivatingPanel`: a panel that does not activate its app | Apple docs, `NSWindow.StyleMask` | verified (read) |
| `orderFrontRegardless` moves a window to the front of its level, also when its app is not active. It does not change the key window. | Apple docs | verified (read) |
| `LSUIElement` makes an agent app with no Dock icon. berberine sets it (`head.status`). | Apple docs | verified (read) |
| ⌘Tab lists no agent app. Thus berberine never shows in ⌘Tab. | General macOS behaviour | inferred |
| The switch setting is on by default. With it on, a switch to an app goes to a Space with its windows. | Apple Mac Help `mh14112`, macos-defaults | verified (read) |
| The switch setting is on, on this Mac. This Mac runs macOS 27.0. | `defaults read -g AppleSpacesSwitchOnActivate`, `sw_vers` | verified (ran) |
| Since macOS 26, a closed window that opens again from another desktop takes the operator back to its desktop. Music, Notes, and Calendar act so. Mail and Messages do not. A comment of September 2026 says that macOS 27.0 still acts so. | Apple developer forum thread 798325 | verified (read) |
| A minimised window that opens again from the Dock on another desktop takes the operator back. A ⌘-click opens it on the current desktop. | Apple Community user reports, a devdaily tip | inferred (third-party reports, not checked on macOS 27) |
| ⌘Grave cycles the windows of the front app on the current Space, and it skips minimised windows. | alt-tab.app help page | inferred (third-party page) |

### Electron `dock_spaces.facts.electron`

| Fact | Source | Label |
|---|---|---|
| `focus()` alone does not make an inactive app active. The dock click needed `app.focus({ steal: true })`. | PR body of [Ronitron007/deepWidgets#353](https://github.com/Ronitron007/deepWidgets/pull/353), its smoke run | verified (read) |
| `showInactive()` puts a `normal` window above the window of another app, and the front app stays. | `window_manager.checked`, spike of `wm.shortcuts` | verified (read) |
| `setVisibleOnAllWorkspaces(false)` makes `isVisibleOnAllWorkspaces()` false on a widget window. The run read only the flag, not the Space. | PR body of [Ronitron007/deepWidgets#160](https://github.com/Ronitron007/deepWidgets/pull/160) | verified (read) |
| A workaround brings a window here: `setVisibleOnAllWorkspaces(true)`, `show()`, then `setVisibleOnAllWorkspaces(false)`. One report says that it fails over a full-screen app on High Sierra. | [electron/electron#5362](https://github.com/electron/electron/issues/5362) | verified (read). Not checked on macOS 27. |
| `globalShortcut` uses `ui::GlobalAcceleratorListener`. On macOS, that listener registers a Carbon hot key and handles only the press event. No release event comes. | `electron_api_global_shortcut.cc` at `v44.7.0`, `global_accelerator_listener_mac.mm` of Chromium `main` | verified (read). The Chromium of Electron 44 matches it (inferred). |
| A global key needs no Accessibility permission, except a media key. | `window_manager.checked` | verified (read) |
| macOS 15 refuses a global key with only ⌥ or ⇧. Reports do not agree if macOS 15.2 removed the rule. | `window_manager.checked`, Apple forum thread 763878 | inferred |
| AltTab registers ⌥Tab with a Carbon hot key on its main branch of 2026-12. Thus macOS accepts ⌥Tab for many users. | AltTab `KeyboardEvents.swift` | inferred |

### Prior art `dock_spaces.facts.prior_art`

| Product | What it does | What this document takes | Label |
|---|---|---|---|
| macOS ⌘Tab | Hold ⌘, press Tab, release ⌘. It lists apps, not windows. It goes to the Space of the app. | Hold and release. The order by last use. | inferred |
| AltTab (`lwouis/alt-tab-macos`, GPL-3.0) | Default keys: hold ⌥, press Tab. It lists the windows of all Spaces, also minimised and hidden ones, by last focus. A passive event tap sees the release, so it needs Accessibility. A private call takes ⌘Tab. Private calls focus the windows of other apps. | The list and the order. Not the tap, not the private calls. | verified (read `Preferences.swift`, `KeyboardEvents.swift`, `SkyLight.framework.swift`) |
| Contexts | A better ⌘Tab with windows, a sidebar by Space, and a search on a held Fn key | Hold and release | verified (read contexts.co) |
| Witch | A switcher for windows, with a sort order for each switcher. The page names no permission. | Nothing new | verified (read manytricks.com) |
| Raycast Switch Windows | A list of open windows with a search. It needs Accessibility. | Nothing new | inferred (search summary of the Raycast manual) |
| `uiohook-napi` 1.5.5 | A global key hook. Its `libuiohook` makes an active event tap and checks Accessibility first. | Rejected: it costs Accessibility. | verified (read `input_hook.c`, `npm view`) |
| `node-global-key-listener` 0.3.0 | A Swift key server. It needs Accessibility on macOS. Its last release is from 2024-05. | Rejected | verified (read README, `npm view`) |
| `electron-menubar` 11.1.1 | It clears `canJoinAllSpaces` at each hide and sets it again before each show. | The fact on hidden windows | verified (read) |

## Cases `dock_spaces.cases`

The cases group the entries in three kinds:

- **`open.one`:** an act of the operator for one widget. These are `entry.dock_click`, `entry.dock_open`, `entry.auto_minimise`, `entry.panel_front`, and a pick in the switcher.

- **`open.quiet`:** an open with no focus. These are `entry.panel_show` (a row of In dock or Hidden, the eye, and Show all) and `entry.agent_restore`.

- **`open.start`:** `entry.start`.

A popup is a window with auto-minimise on.

| Case | Options | Recommendation | Reason | Spike |
|---|---|---|---|---|
| `case.one.top.same` | Here | Here, with focus | The code does it today. | None |
| `case.one.top.other_space` | Here | Here, with focus | The window is on each Space. | `spike.top_full_screen` |
| `case.one.top.full_screen` | Show over the app, go to a desktop, unseen | Show over the app. `setLayer` sets `visibleOnFullScreen` for `top`. | `window_manager.terms` implies that a `top` window shows over a full-screen app. The dock already does. | `spike.top_full_screen` |
| `case.one.top.other_display` | Keep the place, move to the display of the pointer | Keep the place | The place is an operator choice. A choice of display is in `window_manager.later`. | `spike.other_display` |
| `case.one.normal.same` | Here | Here, with focus | The code does it today. | None |
| `case.one.normal.other_space` | Go, bring here, unseen | Go, with focus (`questions.restore_desktop`) | The operator calls `normal` "locked on a desktop". macOS takes the operator to the desktop of a minimised window, and the switch setting is on here. Unseen hides the result of a click. | `spike.go_restore` |
| `case.one.normal.full_screen` | Go, bring over the app, unseen | Go, with focus | A `normal` window does not show over a full-screen app (`window_manager.terms`). The full-screen app keeps its Space. | `spike.go_restore` |
| `case.one.normal.other_display` | Go on that display, move to the display of the pointer | Go on that display, and keep the place | By default, each display has its own current Space. The display of the operator does not change. | `spike.other_display` |
| `case.one.popup.other_space` | Go, bring here | Bring here (`questions.popup_desktop`) | A popup lives in the dock and opens only for use. Go costs one change of Space for each use. The change back takes the focus, and the popup goes to the dock again. | `spike.bring_here` |
| `case.one.popup.full_screen` | Go, bring over the app | Go, with focus | One report says that the path of bring here fails over a full-screen app. | `spike.bring_here` |
| `case.quiet.top.any` | Here | Here, no focus. Over a full-screen app, as `case.one.top.full_screen`. | The code does it today. | `spike.top_full_screen` |
| `case.quiet.normal.other_space` | Go, bring here, unseen | Unseen | A quiet open never changes the Space of the operator. Show all can open windows on many Spaces. An agent call works in any window state (`canvas_build.decision.calls_any_window`). The row then shows On screen, and its click is `case.front.normal.other_space`. | `spike.quiet_restore` |
| `case.quiet.normal.full_screen` | Go, bring here, unseen | Unseen | The reason of `case.quiet.normal.other_space` | `spike.quiet_restore` |
| `case.start.normal` | Accept the current Space, keep the Space with private calls | Accept the current Space | No public API exists. Private calls of SkyLight can break at each macOS release. | `spike.new_window_space` |
| `case.front.normal.other_space` | Go, bring here | Go, with focus | The rule of `case.one.normal.other_space`. This covers a row of On screen and a pick of an open window in the switcher. | `spike.go_restore` |

### The paths that the cases need `dock_spaces.cases.paths`

- **`path.go`:** one `show()` call on the window. Electron gives `show()` no guard of `isVisible()`, and it activates berberine (verified, read). Thus `path.go` takes the place of `showInactive()`, `app.focus()`, and `focus()` in `openFromDock`, and of the guard in `frontWindow`. On the same Space, `show()` gives "here, with focus" (inferred).

- **`path.bring_here`:** `setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true })`, then `showInactive()`. After a wait of 300 ms, `setVisibleOnAllWorkspaces(false, { skipTransformProcessType: true })`, then `app.focus({ steal: true })` and `focus()`. After the calls, the current Space is the home Space of the window (verified, ran: `results.bring_here`). The first form of this path, with `show()` and no wait ([electron/electron#5362](https://github.com/electron/electron/issues/5362)), failed in the spike.

- **`path.quiet`:** `showInactive()`, as today.

- **`path.top_full_screen`:** `setLayer` gives `visibleOnFullScreen: layer === 'top'`, as the dock does.

Each path keeps the size and the place of the window. Each path writes `minimised: false` through the route, as today. A window whose page did not load yet shows at the end of its load, as today.

## The switcher `dock_spaces.switcher`

berberine is an agent app, so ⌘Tab never lists it (inferred). ⌘Grave cycles only the windows of the active app, and berberine is rarely active. Thus today the operator has no key that moves between widgets. Bring all to front and Minimise all act on all widgets at one time.

### The design points `dock_spaces.switcher.points`

| Point | Options | Prior art | Recommendation | Reason |
|---|---|---|---|---|
| `switcher.key` | ⌘Tab, ⌥Tab, ⌃Tab, ⌘Grave, ⌥Grave, ⌃⌥Tab | ⌘Tab of macOS. ⌥Tab of AltTab. AltTab takes ⌘Tab through a private call. Contexts also offers a ⌘Tab. | ⌃⌥Tab, and ⌃⌥⇧Tab for the item before. The section Shortcuts can change both (`questions.switcher_key`). | ⌘Tab belongs to macOS. Apps use ⌃Tab for tabs. ⌘Grave is the key of macOS for the next window. ⌥Grave types an accent on the US layout. ⌥Tab fails the rule `needs-modifier` (`window_manager.shortcuts.keys`). |
| `switcher.mode` | Hold and release, a tap for each step, a list with a search | ⌘Tab, AltTab, and Contexts: hold and release. Raycast: a list with a search. | Hold and release | The operator asked for the ⌘Tab model. One press and release goes back to the widget before. |
| `switcher.release` | An event tap, the key events of the switcher window, a native read of the modifier keys | AltTab: a passive event tap with Accessibility | The key events of the switcher window | That window takes the keys with no permission (inferred, `spike.switcher_panel`). A tap costs Accessibility. |
| `switcher.window` | A window of the type `panel`, a normal window | Panels of the Spotlight kind | A window of the type `panel`, in the middle of the display of the pointer | Electron gives each panel the styles `nonactivatingPanel`, `canJoinAllSpaces`, and `fullScreenAuxiliary` (verified, read). Thus it shows on each Space and over full-screen apps, and the front app stays active. |
| `switcher.fast_tap` | Keep the list open, pick at once | AltTab has a setting for the release. | When no key-up of the modifier comes, the list stays open. Return or a click picks, Escape closes, and the key moves on. | A tap can end before the panel takes the keys. Then the panel never sees the release (inferred). |
| `switcher.list` | On screen, in the dock, hidden, off | AltTab: minimised and hidden windows show by default. ⌘Tab: open apps only. | On screen and in the dock. Hidden and off stay in the panel. | Close means that the operator put the widget away. A short list is fast to cycle. |
| `switcher.order` | Last focus, the order of the dock, the title | AltTab and ⌘Tab: last use first | Last focus first. The first press selects the second item. | One press and release toggles two widgets. Electron main keeps the order in memory, from the `focus` events of the widget windows. |
| `switcher.scope` | The current Space, all Spaces | AltTab: all Spaces by default | All Spaces and all displays | berberine knows each of its windows. It can not read the Space of a window. |
| `switcher.pick` | The rules of `dock_spaces.cases` | AltTab focuses a window on another Space, and macOS goes there. | A pick is an `open.one`. A widget in the dock leaves the dock. A `normal` window on another Space uses `path.go`. Escape changes nothing. | The dock and the switcher follow one rule. |
| `switcher.auto_minimise` | The switcher counts as a loss of focus, or it does not | None found | It does not count. A pick takes the focus, so the widget before goes to the dock when it is a popup. Escape gives the focus back to the widget before. | Else each press would send the widget in use to the dock. |
| `switcher.dock` | One open path, two open paths | None found | One open path for a dock click, Open, and a pick | One rule for Spaces |
| `switcher.panel` | An item that opens the panel, no item | None found | No item | The menu bar icon opens the panel. |
| `switcher.all` | Items for Minimise all and Bring all to front, no items | None found | No items. The two shortcuts stay. | They act on all widgets, not on one. |
| `switcher.permissions` | None, Accessibility, Input Monitoring, Screen Recording | AltTab: Accessibility, and Screen Recording for its previews | None | `globalShortcut` needs no permission. The panel reads its own keys. |
| `switcher.preview` | A live image, the look | AltTab: an image of each window, with Screen Recording | The look, the title, and the chip value, as an item of the dock on hover | It needs no permission. The operator knows the looks from the dock. |

### The recommendation `dock_spaces.switcher.recommendation`

Build the switcher in Electron main with no new package. A press of ⌃⌥Tab shows a panel window with the widgets on screen and in the dock, by last focus. The second item has the selection. Each new press of Tab moves the selection, and ⇧ moves it back.

The panel reads the key-up of ⌃ or ⌥, and the release picks the selection. A pick uses the open path of the dock, with the Space rules of `dock_spaces.cases`. Escape closes the panel and changes nothing. The design needs no Accessibility permission.

No package fits. Each global key hook costs Accessibility, and AltTab and Contexts are apps, not parts. The research notes are in the scratchpad of this session, `/private/tmp/claude-501/s/028688049267/scratchpad/dock-spaces/research.md`.

## Questions `dock_spaces.questions`

- **`questions.restore_desktop`:** a click on the dock item of a `normal` widget whose desktop is not in front: go to its desktop, or bring it here? Recommendation: go to its desktop. The operator decided on 2026-12-15: go to its desktop (`widget.restore_desktop`).

- **`questions.popup_desktop`:** a `normal` widget with auto-minimise: open it on the desktop in front, or go to its own desktop? Recommendation: open it on the desktop in front. The operator decided on 2026-12-15: open it on the desktop in front (`widget.popup_desktop`).

- **`questions.switcher_key`:** the switcher key: ⌃⌥Tab, or ⌥Tab with a change of the rule `needs-modifier`? Recommendation: ⌃⌥Tab. The operator decided on 2026-12-15: ⌃⌥Tab (`widget.switcher_key`). On 2026-12-16 the operator changed it to ⌃⌥→ and ⌃⌥←, because ⌃⌥Tab is hard to press.

This document settles each other point with its reason in `dock_spaces.cases` and `dock_spaces.switcher.points`.

## Spike results `dock_spaces.results`

The run took place on 2026-12-14, on macOS 27.0 with Electron 44.7.0, at `917952a308`. The spike app used a temporary home. The primary display had three desktops and some full-screen Spaces. Each claim in this section is verified (ran), unless it says otherwise.

The run read the facts as follows:

- The active Space came from `CGSGetActiveSpace`.

- The Spaces of the window came from `CGSCopySpacesForWindows`.

- The front app came from `NSWorkspace`.

- The windows on screen came from `CGWindowListCopyWindowInfo`.

The run called the code of Electron main over its inspector. It did not click the dock or the panel. A key combination of ⌃← or ⌃→ changed the desktop. In this section, Desktop A is the home Space of `sample`, and Desktop B is the other desktop.

The operator used the Mac during part of the first run. One run of `results.bring_here` gave no clear result, because the Space changed during it. The run does not count it. A second run on the same day did the switcher spikes with no use of the Mac by the operator. TextEdit took the place of Safari.

| Spike | Result | Runs |
|---|---|---|
| `results.go_restore` | The code of today (`openFromDock`) takes macOS to Desktop A. `sample` gets the focus, and berberine is the front app. This is the expected result. | 2 |
| `results.visible_other_space` | On Desktop B, `isVisible()` gives true, `isFocused()` gives false, and `isVisibleOnAllWorkspaces()` gives false. The calls of the row On screen (`show()`, then `focus()`) take macOS to Desktop A. The guard of `frontWindow` does not stop the click. | 1 |
| `results.quiet_restore` | The calls of Show in the panel (`present`, then `showInactive()`) show `sample` on Desktop A only. The operator stays on Desktop B, and Desktop B shows no window. This is the expected result. | 1 |
| `results.bring_here` | The first form of `path.bring_here` takes macOS to Desktop A. A form with `showInactive()` and no wait also takes macOS to Desktop A. The form with a wait of 300 ms moves `sample` to Desktop B. The operator stays on Desktop B, and `sample` gets the focus. After a change to Desktop A and back, `sample` is on Desktop B only. The run did not try waits between 0 ms and 300 ms. | 2 that failed, 3 that passed |
| `results.top_full_screen` | TextEdit in full screen took the place of Safari, because a browser cannot get full control. A `top` window shows over TextEdit in full screen with the flags of today. It shows when TextEdit goes to full screen after it, and when it shows again in the full-screen Space. The call with `visibleOnFullScreen` changes nothing. The app stays an accessory app, so no Dock icon shows. | 1 |
| `results.full_screen_normal` | A change of the layer to `normal` in a full-screen Space keeps the window in that Space. When that Space closes, the window moves to a desktop and stays shown. The spike list did not have this step. | 1 |
| `results.new_window_space` | `close` and then `open` of the window, the calls of Turn off and Turn on, put the new window on Desktop B. The run did not quit and start the app. | 2, 1 with no clear result |
| `results.panel_close` | The panel opened on Desktop B and closed by a click, through `open()` and `hideWindow()` of the menu bar. Finder was the front app again. `sample` stayed on Desktop A and showed there. | 1 |
| `results.switcher_keys` | `globalShortcut.register` gives true for `Control+Alt+Tab`, `Control+Alt+Shift+Tab`, `Alt+Tab`, and `Command+Tab`. With TextEdit in front, three presses of each of the first three keys gave three calls. One press of ⌘Tab gave no call, because the app switcher of macOS took the key and put another app in front. Thus a `true` from `register` does not prove that a key works. | 1 |
| `results.switcher_panel` | The test window had the type `panel`. One press of ⌃⌥Tab ran `show()` and `focus()`, and the window had the focus 16 ms after the call. The page got the `keyup` of Alt and of Control. TextEdit stayed the front app, but the panel held the keys. After Escape hid the panel, typed text went into TextEdit. The run sent Escape into the page from Electron main, because the tool refuses a key while a window of berberine holds the keys. | 1 |
| `results.fast_tap` | Twelve presses of ⌃⌥Tab each showed the panel, and the page got the release each time. The release came 25 ms to 32 ms after the call. Two presses were 75 ms apart, and ten presses were about 200 ms apart. The tool did not allow more fast presses, because the panel held the keys at the next press. No press lost its release. A person holds keys longer than the tool, so this is a hard case (inferred). | 12 |
| `results.not_run` | `spike.other_display` did not run, because the Mac had one display. The quit and start of `spike.new_window_space` and the full-screen part of `spike.bring_here` did not run. | 0 |

A later run took place on 2026-12-22, on macOS 27.0 with plain windows of Electron 44.7.0 and two displays. It did not use the berberine app or a real key press. Another app was in front, the picked window was on another Space, and a `top` window was on all Spaces.

| Spike | Result | Runs |
|---|---|---|
| `results.pick_focus` | The pick changed the Space each time. The activation ended about 15 ms after the pick, and the `top` window got the focus. The picked window did not get it. With the order of `switcher.list`, the next presses then moved between the `top` window and one other window. They did not reach the window on the other Space. A second `focus()` at `did-become-active` gave the picked window the focus. | 8 that failed, 4 with the fix that passed |

The results of 2026-12-14 change the document as follows:

- `path.bring_here` now has the form that passed.

- The switcher of `dock_spaces.switcher.recommendation` works without Accessibility permission. ⌃⌥Tab reaches the app, and a `panel` window reads the release of ⌃⌥ while the app in front stays in front. ⌘Tab is not available.

- `case.one.top.full_screen` needs no change of `setLayer` for TextEdit. Safari did not get a test (inferred).

- `case.one.normal.full_screen` assumes that a `normal` window never shows over a full-screen app. `results.full_screen_normal` shows that a `normal` window can live in a full-screen Space.

## Spikes `dock_spaces.spikes`

Each spike starts the app. Get the smoke-queue gate and the machine lock of `head.commands` first. Make two desktops on the primary display. Put each macOS setting back after the run.

### `spike.go_restore`

- On Desktop 1, turn off Show on All Desktops for `sample`.

- Minimise `sample`.

- Go to Desktop 2, and open TextEdit there.

- Read `isVisible()` of the window of `sample` over the inspector of Electron main.

- Click the item of `sample` in the dock.

- Record the desktop that shows, the key window, and the front app.

- Do the same steps from Safari in full screen.

- Do the same steps with the switch setting off.

- Do the same steps with `path.go` in place of the code of today.

Expected, inferred: macOS goes to Desktop 1, and `sample` has the focus.

### `spike.visible_other_space`

- Show `sample` with the layer `normal` on Desktop 1.

- Go to Desktop 2.

- Read `isVisible()`, `isFocused()`, and `isVisibleOnAllWorkspaces()` over the inspector.

- Click the row of `sample` in the panel. The row is in the group On screen.

- Record whether macOS goes to Desktop 1.

Expected, a guess: `isVisible()` gives true, and macOS goes to Desktop 1.

### `spike.quiet_restore`

- Minimise `sample` with the layer `normal` on Desktop 1.

- Go to Desktop 2.

- Click the row of `sample` in the group In dock of the panel.

- Record the desktop that shows the window.

- Do the same steps with Show all of the group In dock.

Expected, a guess: the window shows on Desktop 1 only, and the operator stays on Desktop 2.

### `spike.bring_here`

- Show `sample` with the layer `normal` on Desktop 1, then minimise it.

- Go to Desktop 2.

- Run the three calls of `path.bring_here` on the window over the inspector.

- Record the desktop that shows the window.

- Go to Desktop 1, then back to Desktop 2.

- Record the desktops that show the window.

- Do the same steps from Safari in full screen.

Expected, inferred: the window shows only on Desktop 2. Over the full-screen app, the result is not known.

### `spike.top_full_screen`

- Give `sample` the layer `top`.

- Go to Desktop 2, and record whether `sample` shows.

- Put Safari in full screen, and record whether `sample` shows.

- Run `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })` on the window over the inspector.

- Record whether `sample` shows over Safari.

- Record whether a Dock icon shows.

Expected, inferred: `sample` shows over Safari only after the call, and no Dock icon shows.

### `spike.new_window_space`

- Show `sample` with the layer `normal` on Desktop 1.

- Go to Desktop 2.

- Turn off `sample` in the panel, then turn it on.

- Record the desktop that shows the new window.

- Quit the app on Desktop 2, then start it there.

- Record the desktop that shows the window.

Expected, inferred: Desktop 2 shows the window in both runs.

### `spike.other_display`

- Connect a second display. Make two desktops on it.

- Put `sample` with the layer `normal` on the first desktop of the second display.

- Minimise `sample`.

- Show the second desktop on the second display.

- Click the item of `sample` in the dock on the primary display.

- Record the display that changes its desktop, and the place of the window.

Expected, inferred: only the second display changes its desktop, and the window keeps its place.

### `spike.panel_close`

- Show `sample` with the layer `normal` on Desktop 1.

- Go to Desktop 2.

- Open the panel with the menu bar icon, then close it with a second click.

- Go to Desktop 1.

- Record whether `sample` shows.

Expected, a guess: `sample` shows.

### `spike.switcher_keys`

- In Electron main, register `Control+Alt+Tab`, `Control+Alt+Shift+Tab`, and `Alt+Tab` with `globalShortcut`.

- Record the value that `register` gives for each key.

- Bring Safari to the front.

- Hold ⌃⌥, and press Tab three times.

- Record the count of calls of the first key.

- Do the same steps for `Alt+Tab`.

Expected, inferred: each key registers, and three presses give three calls.

### `spike.switcher_panel`

- Make a window of the type `panel` whose page logs each `keydown` and `keyup`.

- Bring Safari to the front.

- Register `Control+Alt+Tab`. Its call runs `show()` on the panel.

- Hold ⌃⌥, press Tab, and then release ⌃⌥.

- Record the `keyup` events of Control and Alt in the page.

- Record the front app with `osascript`.

- Press Escape in the panel, and then type in Safari.

- Record the time from the call to the focus of the panel.

Expected, inferred: the page gets both `keyup` events, Safari stays the front app, and Safari gets the typed keys.

### `spike.fast_tap`

- Use the panel of `spike.switcher_panel`.

- Tap ⌃⌥Tab fast, 20 times.

- Count the taps that give no `keyup` of Control or Alt in the page.

Expected, a guess: a few fast taps give no `keyup`. The count decides if `switcher.fast_tap` is enough.
