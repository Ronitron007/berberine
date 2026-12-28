# The widget switcher `switcher`

On 2026-12-14 the operator asked for a selector of widgets, as ⌘Tab of macOS selects apps. This spec builds it. The operator chose the key on 2026-12-15, and changed it on 2026-12-16.

The spec uses the terms of `window_manager.terms` and `dock.terms`. The research and the spikes are in `docs/explore/widget-system/dock-spaces-switcher.md` (`dock_spaces`).

## Terms `switcher.terms`

| Term | Meaning |
|---|---|
| switcher | One window of Electron main that shows the list of widgets while the operator holds the key |
| next key | The key that opens the switcher and moves the selection to the next item. The default is ⌃⌥→. |
| back key | The modifiers of the next key with ←. It moves the selection to the item before. The default is ⌃⌥←. |
| item | The part of the switcher for one widget. It shows the look, the title, and the chip value of the widget. |
| selection | The item that a release picks |
| release | The key-up of the last held modifier. Each of ⌃, ⌥, ⇧, and ⌘ counts, also one that the next key does not use. |
| pick | The open of the widget of the selection |
| open on screen | A widget window that is not minimised (`dock.terms`) |
| in the dock | A widget window that is minimised (`dock.window.items`) |

## The decisions `switcher.decisions`

The operator decided these points:

| Decision | Choice | Source |
|---|---|---|
| The feature | A selector of widgets, as ⌘Tab selects apps | The operator, 2026-12-14 |
| The key | ⌃⌥ with the arrow keys → and ←, and no Tab. ⌃⌥Tab is hard to press. The arrow keys replace Tab of the choice of 2026-12-15. | `widget.switcher_key`, 2026-12-16 |
| A widget of the layer `normal` on another desktop | The pick takes the operator to that desktop. | `widget.restore_desktop`, 2026-12-15 |
| A widget with auto-minimise on another desktop | The pick opens it on the desktop in front. | `widget.popup_desktop`, 2026-12-15 |

These points follow from the decisions and from the research (`dock_spaces.switcher.points`):

- The switcher works as ⌘Tab works. The operator holds the modifiers, presses an arrow key, and releases the modifiers. One press and one release go back to the widget before.

- The switcher needs no permission of macOS. The spikes showed that a window of the type `panel` reads the release with no Accessibility permission (`results.switcher_panel`, `results.fast_tap`).

- ⌘Tab is not available. macOS keeps it, and `globalShortcut` never gets a press of it (`results.switcher_keys`).

- A pick uses the open paths of the dock and the panel. The dock, the panel, and the switcher follow one rule for desktops.

## The keys `switcher.keys`

- Electron main registers the next key and the back key with `globalShortcut`, as it registers the keys of `window_manager.shortcuts`. The host and the pages register no key.

- The keys work while another app is in front, on each desktop, and over a full-screen app.

- The keys work while the host is down. Electron main makes the list from the windows and the data that it holds.

- Only macOS gets the switcher, as for `window_manager.shortcuts`. On Windows and Linux, Electron main registers no key.

## The list `switcher.list`

- The list has one item for each widget window that is open on screen or in the dock.

- A widget that is off is not in the list. The panel turns it on.

- `main` is not in the list. It has no floating window.

- The order is the order of the last focus, with the latest first. The signal is the `focus` event of each widget window. An event of a window that lost the focus since then does not count.

- After the widgets with a focus come the widgets with no focus since the start of Electron main. They keep the order in which their windows opened.

- Electron main keeps the order in memory only. A start of the app starts a new order.

- The list includes widgets on each desktop and each display. Electron main can not read the desktop of a window (`dock_spaces.facts.macos`).

- Each item shows the look, the title, and the chip value of its widget. An item of the dock shows the same on hover (`dock.window.items`).

- An item of a widget in the dock also shows a mark that says so.

## The switcher window `switcher.window`

- The switcher is a window of the type `panel`. Electron gives such a window the styles `nonactivatingPanel`, `canJoinAllSpaces`, and `fullScreenAuxiliary` (verified, read). Thus it shows on each desktop and over a full-screen app, and the app in front stays the front app.

- The switcher shows in the middle of the display that has the pointer.

- The switcher has the level of the dock or higher. Thus no widget window covers it.

- The switcher has no frame and no shadow of its own. Its page draws its look with the design language of `design`.

- Electron main makes the switcher once and keeps it hidden between uses. Thus the first press does not wait for a page load.

## The flow `switcher.flow`

- A press of the next key opens the switcher, when it is closed. The selection is on the second item. With one item, the selection is on that item.

- With no item, a press does nothing.

- The switcher takes the keys with `show()` and `focus()`. The app in front stays the front app (`results.switcher_panel`).

- While the switcher is open, each press of the next key moves the selection to the next item. Each press of the back key moves it to the item before. At the end of the list, the selection goes to the other end.

- The arrow keys ← and → also move the selection with no modifier. Tab does nothing.

- ↓ does what the next key does, and ↑ does what the back key does. They do not open the switcher.

- While the switcher has the focus, Electron main registers ↓ and ↑ with the modifiers of the next key. It unregisters each other key of `window_manager.shortcuts`. Thus another app that uses these keys can not keep them from the switcher. That app still reacts too.

- A change of a key gives ↓ and ↑ back first. Until its write ends, the switcher does not take them.

- A release picks the selection and closes the switcher.

- Return picks the selection. A click on an item picks that item.

- Escape closes the switcher with no pick.

- A loss of focus of the switcher closes it with no pick. A click in another app causes this.

- When no release comes, the switcher stays open. A tap can end before the switcher takes the keys. Then the switcher never sees the release. The operator then uses Return, a click, or Escape.

- A close with no pick writes nothing. After Escape, the focus goes back to the window that had it before the switcher opened.

- After a loss of focus, the window that took the focus keeps it. Thus a click on another widget goes to that widget.

## The pick `switcher.pick`

- A pick of a widget in the dock uses the path of a dock click, `openFromDock` in `apps/desktop/src/berberine-windows.ts`. The widget leaves the dock, and its window gets the focus.

- A pick of a widget that is open on screen uses the path of its row of On screen in the panel. That path is `frontWindow` in `apps/desktop/src/berberine-window-front.ts`. The window comes to the front and gets the focus.

- Each pick makes berberine the active app, as a dock click does. Thus the keys of the operator go to the widget.

- When another app is in front, the activation of berberine ends after the pick. macOS can then give the keys to a widget on the desktop that it leaves. Thus the picked window takes the focus again when the activation ends (`results.pick_focus`). The wait for the activation ends after 1 s.

- A widget of the layer `normal` on another desktop: macOS takes the operator to that desktop (`widget.restore_desktop`, `results.go_restore`).

- A widget of the layer `top` shows on each desktop. Thus the operator stays on the current desktop.

- A pick writes `minimised` false through the route as an operator choice, as a dock click does. A pick of an open widget writes nothing.

- A pick of the widget that has the focus closes the switcher and changes nothing else.

- After a pick, each widget window takes the focus at most one time. Electron sends the event `focus` late. Thus a widget window gives its page the keys only while the window still has the focus. Without this rule, two windows take the focus from each other without end, and all windows flicker ([Ronitron007/berberine#432](https://github.com/Ronitron007/berberine/pull/432)).

- When the widget of the selection goes away while the switcher is open, the pick does nothing, and the switcher closes. A Remove and a Turn off cause this.

## Auto-minimise `switcher.auto_minimise`

This part needs the unit `wm.auto_minimise` (`window_manager.auto_minimise`).

- A pick of a widget with auto-minimise opens its window on the desktop in front, through `path.bring_here` of `dock_spaces.cases.paths` (`widget.popup_desktop`). The window gets the focus.

- The switcher does not count as a loss of focus. While the switcher is open, a widget with auto-minimise that had the focus stays open.

- After a pick of another widget, that widget minimises, because the focus went to another window.

- After Escape, the focus goes back to that widget, and it stays open.

## The settings `switcher.settings`

- The section Shortcuts of `window_manager.shortcuts.change` gets a third row, Switch widgets. Its default key is ⌃⌥→ (`Control+Alt+Right`).

- The row has Change, Turn off, and Reset, as the other rows.

- The back key is not a row. It always has the modifiers of the next key and the arrow key ←.

- Turn off removes the next key and the back key.

- The file of `window_manager.shortcuts.file` gets the field `switcher`.

- Each rule of `window_manager.shortcuts.keys` applies to the next key. Thus ⌃⌥→ passes the rule `needs-modifier`, because it has ⌃.

- A next key with no → gives `needs-right-arrow`. The row changes only the modifiers.

- The rule `same-key` applies to both keys. Thus the next key and the back key can not be the key of Bring all to front or Minimise all.

## Errors `switcher.errors`

| Code | Meaning | Next step |
|---|---|---|
| `needs-right-arrow` | The new next key does not have the arrow key →. | Press the new modifiers with →. The back key uses the same modifiers with ←. |

## Provisional choices `switcher.provisional`

These choices are not decisions of the operator. A unit can change them when its first render shows a better choice.

- The items are in one row, as the items of ⌘Tab. With more than 8 items, the items go into more rows.

- An item is a tile of 72 points with the icon on the colour of the widget. The title and the chip value show below the tile of the selection only.

- A widget in the dock has a small dot at the corner of its tile.

## Research `switcher.research`

- The design points, the prior art, and the rejected packages are in `dock_spaces.switcher` and `dock_spaces.facts.prior_art`.

- The spikes of 2026-12-14 are in `dock_spaces.results`. They checked the keys, the panel window, the release, the fast taps, and the paths of a pick on another desktop.

- No package fits. Each global key hook needs Accessibility, and AltTab and Contexts are apps, not parts.

## Open points `switcher.open`

- **A press while the switcher has the keys:** Electron main stops the global keys while the switcher has the focus. Thus the press goes to the page as a `keydown`. On 2026-12-16 the operator held ⌃⌥ and pressed Tab 4 times in a test run. The first press was the only call of `globalShortcut`, and each later press moved the selection one time. Nobody repeated this check with the arrow keys. They use the same path (inferred). The operator merged `sw.panel` with no new run.

- **A conflict with other apps:** a global key takes the press from each app. Window tools such as Rectangle use ⌃⌥← and ⌃⌥→ by default (inferred). With such a tool, one of the two apps does not get the press. The operator can change the modifiers in the row Switch widgets (`switcher.settings`).

- **The focus after a close with no pick:** the spike typed into TextEdit after the switcher closed (`results.switcher_panel`). Nobody checked the focus when a widget window had it before. The unit `sw.panel` checks it.

- **A pick over a full-screen app:** nobody checked a pick of a `normal` widget while a full-screen app is in front. The unit `sw.panel` records the result.

## Not in this spec `switcher.later`

- A search in the list

- Windows of other apps

- A live image of each window. It needs Screen Recording.

- The switcher on Windows and Linux

- A list for the current desktop only
