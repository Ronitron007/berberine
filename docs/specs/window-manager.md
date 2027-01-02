# Window manager `window_manager`

This spec builds the window manager of each widget window. The operator gave the direction from 2026-11-23 to 2026-11-26. The design talk and its facts are in `docs/explore/window-manager.md` (`wm_design`). This spec uses those decisions, and it does not repeat their reasons.

The work has three stages, in this order:

- **user:** the operator controls each widget window on the window itself.

- **settings:** the same controls show in the row of each widget, in the panel.

- **agents:** agents get the same controls through MCP tools.

## Terms `window_manager.terms`

- **Window data:** the minimised state, the layer, the lock, the position, the size, and the resize flag of one widget window. The slug is its key.

- **Layer:** `top` or `normal`. A window of the layer `top` shows above each app window, on each desktop. A window of the layer `normal` stays on the one desktop where it is. App windows can cover it, and it does not show over an app in full screen.

- **Lock:** a locked window can not move. It still takes clicks.

- **Bar:** the controls that show on a widget window when the mouse is over the window. Since the decision of 2026-11-29 (`window_manager.pill`), the bar is a small pill at the top-right corner with a grip and a more menu. Since the decision of 2026-12-08 (`window_manager.pill.buttons`), the pill also shows a Close button and a Minimise button while the mouse is over the pill. Since the decision of 2026-12-09 (`window_manager.header`), the bar is a header on top of each widget window.

- **On screen:** a widget window that is not minimised.

- **Minimised:** a widget window that is not on screen while its widget still runs. Its item is in the dock (`window_manager.one_state`).

- **Chip:** the small form of a minimised widget window. It shows the title and one live value.

- **Operator choice:** a value of the window data that the operator set, on the bar or in the panel.

- **Agent default:** a value of the window data that the widget definition gives. Only a new widget gets it.

- **New widget:** a slug that has no window record.

- **Default position:** the place of a window that has no stored position. Both layers use the same default position.

- **Shortcut:** a key with modifiers that runs one action of the window manager from any app (`window_manager.shortcuts`).

- **Minimised form:** the form of a minimised widget window. It is the chip until the unit `dock.window` merges, and the item of the dock after it (`docs/specs/dock.md`).

- **Auto-minimise:** an option of one widget window. While it is on, the window minimises when it loses the focus (`window_manager.auto_minimise`).

- **Choice protection:** the setting `window.protectChoices`, which is not built. While it is on, an agent can not change a field with an operator choice (`window_manager.agent_choices.protection`).

## The decisions `window_manager.decisions`

| Decision | Source |
|---|---|
| The runtime `@deepwidgets/widgets` keeps the window data. No new plugin. | `wm_design.owner` |
| Move, resize, size, layer, lock, reset position, and one display place. On 2027-01-02, the operator added snap (`window_manager.snap`). No opacity, no desktop level, no click-through. | `wm_design.operations` |
| A bar on hover, with a drag handle, a layer button, and a lock button. No Hide button. | `wm_design.controls` |
| An operator choice stays through each event, except the Remove of `main`. An agent default applies only to a new widget. | `wm_design.persistence` |
| The reset goes in the panel. One desktop only is not in scope. The screenshot tool goes in `interact`. The tools that change a window go in a new gated mode `window`. An agent can change only a field with no operator choice. On 2026-12-10, the operator made this last rule a setting that is off by default (`window_manager.agent_choices`). | `wm_design.derived` |
| The first code unit adds the shown-state line to `head.status` in `CLAUDE.md`. | The operator, 2026-11-26 |
| A header on top of each widget, with the title, one window button, and a more menu. Show on All Desktops is in the menu, with a mark while it is on. | The operator, 2026-12-09 (`window_manager.header`) |
| The lock is not a control of the header. It stays only in the panel (`window_manager.panel`) and in `window_set`. | The operator, 2026-12-09: "I really dont want to lock position on most days" (`window_manager.header`) |
| The header shows a lock mark while the window is locked. | The operator, 2026-12-12, after a locked window did not move: "can we not have an icon on the header to show that it is locked" (`window_manager.header`) |
| An agent can change each field that `window_set` takes, also a field with an operator choice. A Settings switch, off by default, brings back the refusal `operator-choice`. The switch is not built (`window_manager.agent_choices.protection`). | The operator, 2026-12-10, on the message board (`window_manager.agent_choices`) |
| `window_set` minimises and restores a widget window. | The operator, 2026-12-10, on the message board (`window_manager.agent_minimise`) |
| An agent can show a hidden widget window. On 2026-12-17, `minimised` replaced `shown` for this. On 2026-12-23, the operator let an agent turn on a widget too (`widget_reach.turn_on`). | The operator, 2026-12-16 (`window_manager.one_state`) |
| A window off the screen has one state, Minimised. Close, Hide, and Hidden go. Turn off stays, because it stops the widget. | The operator, 2026-12-17 (`window_manager.one_state`) |
| The header has a Close button again. It turns the widget off and keeps its data. | The operator, 2027-01-02: "add a close button on header that closes the widget for good" (`window_manager.header.close`) |
| A widget window snaps to the left or the right side of a display, or fills it. It is not on top while it is snapped. A widget with a fixed size keeps its size. | The operator, 2027-01-02 (`window_manager.snap`) |
| Each widget window has the option auto-minimise. A click on the minimised form opens the window, and a click outside the window minimises it again. | The operator, 2026-12-10, on the message board (`window_manager.auto_minimise`) |

## One state off the screen `window_manager.one_state`

On 2026-12-17 the operator pressed Close on a widget window, and the panel showed the widget as Hidden. The operator found this wrong: the button said one thing, and the result said another. The operator also wanted one state in place of Hidden and In dock, if the two states cost the same. They cost the same (`window_manager.one_state.cost`).

### The rules `window_manager.one_state.rules`

- A widget window is on screen or minimised. A widget that is turned off has no window.

- A minimised widget still runs. Its page, its state, its timers, and its calls go on. Its item is in the dock.

- The action is Minimise, the state is Minimised, and the way back is Open. The header, the panel, the dock, the shortcuts, the agent tools, and the guide use these words.

- The panel has no Hide and no Show. Two controls with one result would be one control too many.

- Close is no state. Since 2027-01-02, Close in the header turns the widget off (`window_manager.header.close`). It does not hide a window of a widget that runs.

- Turn off stays a different thing. It stops the widget, and the panel puts the widget in the group Off.

- The dock shows the item of each minimised widget. A long column scrolls (`dock.window.place`). When a new item comes to a column that scrolls, the dock scrolls to the item.

### The end of `shown` `window_manager.one_state.shown`

- The window data, the route, the frames, `window_get`, and `window_set` have no field `shown`.

- `window_set` refuses a call with `shown`. Its next step names `minimised`: `false` opens the window, and `true` puts it in the dock. Thus an agent with an old tool list corrects its call.

- At its start, the runtime changes each record with `shown` false to `minimised` true, one time. The choice is an operator choice. For a window that was not in the dock, the time of the last write of the record gives its place there.

- Each write keeps `shown` true in the stored record, and nothing reads it. Thus version 0.3.6 of the app can still open the table after a step back.

### What each word did `window_manager.one_state.before`

| Word | What it did before the unit `wm.one_state` | What it is now |
|---|---|---|
| Close, in the header menu and as a double click on the window button | `shown` false: `window.hide()`, and no item in the dock | Gone on 2026-12-17. The Close of 2027-01-02 turns the widget off (`window_manager.header.close`). |
| Hide and Show, in the panel | The same write of `shown` | Minimise and Open |
| `shown` of `window_set` | The same write of `shown`, by an agent | `minimised` |
| Minimise, in the header, in the shortcut, and in `window_set` | `minimised` true: `window.hide()`, and an item in the dock | The one state off the screen |
| Turn off | It stops the plugin row. The window, its page, and its routes go. | No change |

### The cost of the two states `window_manager.one_state.cost`

On 2026-12-17 a test copy of the app measured the widget `sample` on a Mac with an M1 Pro. The app code was `origin/main` `6d3c5a70f4`. Each row is the range of 15 s samples, with and without state writes.

| State | Samples | Memory of the page | CPU of the page | Page timer of 100 ms | Frames | `document.visibilityState` |
|---|---|---|---|---|---|---|
| On screen | 4 | 25 to 31 MB | 2.1% to 3.0% | 10 to 11 each second | 78 to 84 each second | `visible` |
| Hidden | 6 | 25 to 32 MB | 0% to 0.3% | 0 to 1.1 each second | 0 | `hidden` |
| In dock | 6 | 25 to 32 MB | 0% to 0.3% | 0 to 0.2 each second | 0 | `hidden` |

- **Measured:** the page kept the same process and did not load again in all samples. The header process had 18 MB in each state. The timer sample of 1.1 each second was the first one off the screen. Each later sample was 0.2 or less.

- **Measured:** the dock is one window for all items. Its page has 23 to 25 MB and uses 0.1% of the CPU or less. Electron main used 2.3% to 2.7% of one CPU core in Hidden, and 2.7% to 3.3% with the item in the dock. The probable cause is the dock window, and more items do not add windows. After the first Minimise, the dock process also stays while no widget is minimised.

- **Read in the code:** `present()` of `apps/desktop/src/berberine-windows.ts` makes one call, `window.hide()`, for both states. The widget runs in the host, so its actions and its timers there do not depend on the window.

- **Read in the code:** a state write of a minimised widget with `window.chip` gives one `window` frame, which updates the value in the dock. A write of a hidden widget gave no such frame.

Thus Minimised costs the same as Hidden for each widget. The shared dock is the only extra cost, and it runs already when one widget is minimised.

## The window data `window_manager.data`

The table `windows` of the storage domain `widgets` keeps one record for each slug (`main_widget.window_state`). This spec adds fields to that record.

| Field | Values | Default | Who can change it |
|---|---|---|---|
| `layer` | `top`, `normal` | The agent default, else `top` | The operator, and an agent |
| `locked` | `true`, `false` | `false` | The operator, and an agent |
| `x`, `y` | Screen points | None. The window uses the default position. | The operator by a drag, and an agent |
| `width`, `height` | Screen points | The agent default, else 320 by 300 | The operator at the window edges, and an agent. Only when `resizable` is true. |
| `resizable` | `true`, `false` | The agent default, else `false` | Nobody after the first record |
| `minimised` | `true`, `false` | `false` | The operator (`window_manager.one_state`, `window_manager.auto_minimise`), and an agent (`window_manager.agent_minimise`) |
| `autoMinimise` | `true`, `false` | The agent default, else `false` | The operator, and an agent (`window_manager.auto_minimise`) |
| `snap` | `side` (`left`, `right`, or `fill`), and `x` and `y`, the middle of the display | None | The operator, by a drag and in the more menu (`window_manager.snap`) |
| `name` | The name that the operator picked | None. The title in the widget code shows. | The operator, with `setName` and `resetName` of `main`. A reinstall, Turn off, Turn on, an agent `widget_remove`, and a host start keep it. The Remove of `main` deletes it. |
| `chosen` | The names of the fields with an operator choice | None | The runtime. An operator change adds the name of each field that it changes. An agent change removes the name of each field that it changes (`window_manager.agent_choices`). |

- A write of the window data is one job on the domain write chain, as each write of `minimised` is. The last request wins.

- The frames `hello`, `added`, and `window` of `GET /api/widgets/events` carry the whole window data of the slug. A missing field means its default.

- The frames never name `main`. Electron main opens no window for `main`.

## The agent defaults `window_manager.defaults`

- A widget definition gets the optional field `window`, with the optional fields `layer`, `width`, `height`, and `resizable`. The unit `wm.auto_minimise` adds the optional field `autoMinimise`.

- The runtime checks the field at registration. A bad value fails the registration with a `TypeError`, as a bad `catalog` does.

- When a slug has no window record, the runtime writes one record with the agent defaults. Thus a new widget gets the agent defaults.

- A reinstall, a reload, and a Turn on of a slug with a record change nothing in the record. This also holds for a field with no operator choice.

- The Remove of `main` deletes the record (`main_widget.window_state`). The next install of the slug is a new widget.

- An agent `widget_remove` keeps the record. Thus a minimised widget stays minimised after a new install.

- A record with no agent defaults takes them one time, at the next registration of its slug. Such a record comes from before the unit `wm.store`, or from a Minimise of a failed entry. It keeps its minimised state. The operator decided this on 2026-11-28.

- The template and the guide of `deepwidgets/mcp` tell the agent about the field `window`.

## The bar `window_manager.bar`

- Electron main adds the bar to each widget window. The bar is a separate view over the page, not a part of the page. Thus the page of an agent can not hide, change, or click the bar.

- The unit `wm.bar` built a strip, 24 points high, at the top of the window, with a drag handle, a layer button, and a lock button. The unit `wm.pill` replaces it with the pill of `window_manager.pill`.

- The bar shows only while the mouse is over the window.

- A first click on a widget window takes effect at once, also when another app is in front (`acceptFirstMouse: true`). The click also reaches the page. The operator decided this on 2026-11-29.

- The bar talks only to Electron main, over its own IPC channel. It never calls a route of the widget origin. A route under `/api/widgets/<slug>/` is open to the page of the slug (`agent_library.serving.routes`). Thus a bar call through the widget origin would let an agent page act as the operator.

- Electron main writes each operator choice to the host route `window_manager.route`.

- Electron main finds the mouse with `screen.getCursorScreenPoint()`. It does not use the page for this, because the page is agent code.

## The pill and the chip `window_manager.pill`

The operator chose this design on 2026-11-29, after the research of `wm_design.chrome`. A widget shows its content, and its window controls stay out of the way.

On 2026-12-09, the operator replaced the chip with the dock (`dock.window`). The rules of the chip in this section stay true until the unit `dock.window` merges.

On 2026-12-17, the operator ended the Close of this section (`window_manager.one_state`).

On 2026-12-09, the operator also replaced the pill with the header of `window_manager.header`. The rules of the pill in this section stay true until the unit `wm.header` merges.

- **At rest:** the window shows only the page. It has no chrome.

- **On hover:** a small pill shows at the top-right corner, over the page. It has two parts: a grip and a more button.

- **Grip:** a drag on it moves the window. A locked window does not move.

- **More menu:** a click on the more button opens a menu with four items:

  - **Keep on top:** a check mark. It changes the layer from `top` to `normal`, and back.

  - **Lock position:** it locks or unlocks the window.

  - **Minimise:** the window becomes a chip.

  - **Close:** it hides the window. This is the Hide of `main_widget.window_state`. Show in the panel brings the window back.

- **Window buttons:** while the mouse is over the pill, the pill shows a Close button and a Minimise button to the left of the grip. `window_manager.pill.buttons` gives the rules.

- **Chip:** a minimised window shows a small pill with the title and one live value. The chip is as wide as its text, up to a maximum width. A click opens the window again at its last size and place. A drag moves the chip, and the chip keeps that place as an operator choice. A chip with no stored place opens at the place of the window. Reset position clears the stored place of the window and of the chip.

- The minimised state is window data, and an operator choice. It stays through a restart, as the other fields do (`wm_design.persistence`).

- Each control of the pill and of the menu is an operator choice, as the controls of the strip were.

### The window buttons `window_manager.pill.buttons`

The unit `wm.header` removes the wide pill and its window buttons (`window_manager.header`).

The operator decided this on 2026-12-08. The window buttons are a Close button and a Minimise button in the style of macOS. The operator let the side of the buttons follow the design with the fewest edge cases.

- **Narrow pill:** the pill with only the grip and the more button. It shows while the mouse is over the window and not over the pill.

- **Wide pill:** the narrow pill with the window buttons at its left. The Close button is red and comes first. The Minimise button is yellow and comes second, as on macOS.

- The pill becomes wide when the mouse point goes into the narrow pill.

- The pill stays wide while the mouse point is in the wide pill. It also stays wide while the more menu is open, and while a drag on the grip lasts. After that, it becomes narrow again.

- The grip and the more button do not move when the pill changes its width. The pill keeps its top-right corner and grows to the left.

- The buttons go to the left of the grip, because the pill touches the right edge of the window. The view of the bar already grows to the left for the more menu, and it keeps its top-right corner. Thus a change of width moves no control that is under the mouse.

- Electron main decides the width from the mouse point of the hover check (`window_manager.bar`). When the pointer goes into the pill, the bar tells Electron main. Electron main then reads the mouse point at once. Thus the buttons show with no wait for the next hover check.

- The Close button does the same as Close in the more menu. The Minimise button does the same as Minimise in the more menu. Each one is an operator choice.

- The more menu keeps Minimise and Close.

- A window that is too narrow for the wide pill keeps the narrow pill. Its more menu still has Minimise and Close.

- The marks × and − show on the window buttons while the mouse is over one of them.

- The window buttons also work on a locked window. A lock stops only a move.

- The guide, the template, and `widget.d.ts` give agents the size of the narrow pill and of the wide pill.

## The header `window_manager.header`

The [listening indicator](header-presence.md) beside the title shows held MCP waits.

The operator decided the header on 2026-12-09, after research on the Human Interface Guidelines of Apple (`window_manager.checked`). The header replaces the pill of `window_manager.pill` and its window buttons. The chip stays until the dock of `docs/specs/dock.md` replaces it.

- **Header:** a strip of 28 points at the top of each widget window. The page of the widget starts under the header. The header never covers the page.

- **Look:** the header has the colour of the page surface, with no divider and no extra colour. Its text and its marks use the colours of the app (spec `design`).

- **Drag area:** the whole header, except its controls, moves the window. A locked window does not move. Electron main moves the window, as it does for the grip (`window_manager.move`).

- **At rest:** the header shows the title of the widget in the secondary text colour. It shows no control.

- **On hover:** while the mouse is over the window, the header also shows the Close button and the window button at the left, and the more button at the right.

- **Close button:** a plain X mark at the left of the window button. A click turns the widget off (`window_manager.header.close`).

- **Window button:** a plain minus mark, not a coloured circle. A click minimises the window at once. The unit `wm.one_state` removes the double click that closed the window, and the wait of 300 ms for it.

- **Double click on the header:** a double click on the drag area minimises the window, as a double click on a macOS title bar can.

- **More menu:** the more button opens a menu with Show on All Desktops, Reset Position, and Minimise. Show on All Desktops has a check mark. A right click or a Control-click on the header opens the same menu. The unit `wm.auto_minimise` adds the item Minimise When Inactive (`window_manager.auto_minimise`). The unit `wm.snap` adds Snap Left, Snap Right, Fill Screen, and Put Back (`window_manager.snap.menu`).

- **Show on All Desktops:** the new name of Keep on top. It stays one setting, the layer `top` of `window_manager.terms`. The operator decided this on 2026-12-09.

- **State mark:** the header always shows a pin, also at rest. While the layer is `top`, it is the Lucide shape `pin`. While the layer is `normal`, it is the crossed-out shape `pin-off`. A click on it changes Show on All Desktops. Its tooltip tells the state and what a click does.

- **Minimised window:** a minimised window has no header view. Electron main closes the header at a minimise and makes it again at an open. The window shows at once, with the card colour in the header strip, and the header draws when it is loaded. The page of the widget stays loaded.

- **Lock mark:** while the window is locked, the header shows a lock mark, also at rest. The lock mark is at the right, before the all-desktops mark. A click on the lock mark unlocks the window. Electron main sends the same command `lock` as the panel, as an operator choice.

- **Lock:** the header has no control that locks a window. The operator sets the lock in the panel (`window_manager.panel`). An agent sets it with `window_set`. A drag on the header of a locked window does not move the window.

- **Tooltips:** each control and each mark has a tooltip that says what a click does. The tooltip of the Close button says "Click to close. Turn it on again in the panel." The tooltip of the window button says "Click to minimise." The tooltip of the lock mark says "Position locked. Click to unlock."

- **Tooltip view:** the header draws each tooltip itself, as a small label below the control, 500 ms after the pointer stops on it. It does not use the HTML `title` attribute. On 2026-12-13 the operator saw the all-desktops mark with no tooltip: "no one can tell what it is about". The header code had a `title`, but the native tooltip did not show (inferred: a widget window is often not the key window of the active app). The label shows also when the window has no focus. Each mark and button keeps its `aria-label`.

- **The all-desktops mark** uses the Lucide shape `pin`, not `layers`. A pin is the common sign for a window that stays on top.

- **Inactive window:** the controls and the marks are grey while another window has the focus.

- **Title:** the header shows the `title` of the widget definition. The shared shell does not draw its own title row. The guide tells agents that the header shows the title, so that a page does not show it two times.

- **Size:** the size in the window data is the size of the page. The window is 28 points higher than the page.

- **Narrow window:** below 130 points of width, each control of the header is 13 points wide. Thus all controls fit at 80 points.

- **Small window:** when the menu does not fit in the window, the more button and the right click open a native menu, as for the pill.

- **Operator choices:** each control of the header is an operator choice, as each control of the pill was.

- **Not in the header:** red and yellow circles. Apple says that an app must not copy the look of the system controls.

### Close in the header `window_manager.header.close`

The operator asked for this on 2027-01-02. [Ronitron007/berberine#678](https://github.com/Ronitron007/berberine/pull/678) builds it.

![The Close button in light and dark](../assets/close-button/light-and-dark.png)

- A click on Close turns the widget off. It calls the action `turnOff` of `main`, as Close in the menu of a dock item does (`docs/specs/dock.md`).

- The widget stops, and its window and its page go. It does not go to the dock. It stays off after a restart.

- Close removes no widget and no data. The panel shows the widget in the group Off, and Turn on brings it back. Remove in the panel deletes a widget.

- Close shows no confirmation dialog, because Turn on undoes it.

- The window hides at the click, before the Host answers. When the call fails, the window shows again, and Electron main writes one warning to the log.

- While the Host has not answered, Minimise all and the switcher leave the window out.

- The more menu has no Close.

- Electron main draws the header, so a widget that was built before this change has the button too.

## Move and resize `window_manager.move`

- After a drag, Electron main sends the new position to the host one time. It does not send the position during the drag.

- Electron main tells a move by the operator from its own move. On macOS, `moved` also comes for a move from code.

- A window with `resizable` true resizes from its edges. Electron main sends the new size to the host one time, after the resize.

- A window with `resizable` false does not resize.

- At each open, and at each change of the displays, Electron main checks the position of each window. When the window touches no display, it moves to the default position. This move is not an operator choice.

- The default position is on the primary display, for both layers. `window_manager.provisional` gives the place.

- A layer change does not move the window. Thus a locked window stays in place.

- A window of the layer `top` has `alwaysOnTop` true, and it is visible on all Spaces. A window of the layer `normal` has `alwaysOnTop` false, and it is visible only on its Space. Each call of `setVisibleOnAllWorkspaces` keeps `skipTransformProcessType: true`.

- Electron main stores the position that the window has after a move, from `getPosition()`. macOS can put a window at another place than the place that Electron main asked for.

- A press and a release on the drag handle with no move store no position.

- Only a move that the operator starts is an operator choice. A move that macOS makes, for example at a change of the displays, is not one.

## Snap to a side `window_manager.snap`

The operator asked for this on 2027-01-02. The scope, the tests, and the three decisions are in `snap_view` of `docs/explore/widget-system/snap-and-in-view.md`. The unit `wm.snap` builds it.

### The sides `window_manager.snap.sides`

| Side | A widget that resizes | A widget with a fixed size |
|---|---|---|
| `left`, `right` | It takes that half of the work area. | It goes to that side at its own size, in the middle of the height. |
| `fill` | It takes the full work area. | It does not fill. |

- A snapped window acts as a window of the layer `normal`. It is not on top, and it shows on one desktop. The stored layer does not change, so the window is on top again after it leaves the side.

- When the work area changes, the window takes its new bounds. When the display is gone, the window goes to the nearest display.

### The drag `window_manager.snap.drag`

- The pointer within 4 points of the left or the right edge of a display picks that half. The top edge picks `fill`. A corner picks the left or the right half.

- An edge that touches another display picks a side only after the pointer stays there for 400 ms. Thus a drag to the other display does not stop.

- An outline shows where the window goes. A release there snaps the window. A release at another place moves the window, as before.

- A drag of a snapped window gives its old size back at the first move, and the window stays under the pointer.

- While a drag goes on, the hidden dock does not open at the right edge.

- A locked window does not snap, because it does not move.

### The menu `window_manager.snap.menu`

- The more menu and the native menu have Snap Left, Snap Right, Fill Screen, and Put Back. They use the display that holds the most of the window.

- The item of the present side has a check mark. Put Back is grey while the window is not snapped. Fill Screen is grey for a fixed size. All four are grey for a locked window.

- Put Back gives the window the size and the place from before the snap.

- While a window is snapped, its pin shows the layer `normal`. A click on the pin puts the window back and on top.

### The data `window_manager.snap.data`

- `x`, `y`, `width`, and `height` keep the place and the size from before the snap. Electron main works out the snapped bounds, and it never stores them.

- The snap stays through a minimise, a reinstall, Turn off and Turn on, and a start of the app.

- A write of `x` and `y`, of `width` and `height`, of `layer` `top`, or of `reset` clears the snap, also from an agent. A write that has `snap` too keeps the new snap.

- A resize at the edges of a snapped window ends the snap. The window keeps the bounds that the operator gave it.

- The route takes `snap` as an object or as null. `fill` for a window with a fixed size gives `not-resizable`.

- `window_get` gives `snap`. `window_set` does not take it. `snap` is never in `chosen`, because only the operator can set it.

- macOS gives no animation here. An animated `setBounds` stops Electron main for about 350 ms.

## The host route `window_manager.route`

- `POST /api/widget-windows/<slug>` takes a part of the window data: `layer`, `locked`, `x` and `y`, `width` and `height`, or `reset`. Each value in it is an operator choice. The unit `wm.chip` added `minimised`. The unit `wm.auto_minimise` adds `autoMinimise`. The unit `wm.snap` adds `snap`.

- The route refuses `shown` with `bad-request`, as it refuses each unknown field (`window_manager.one_state`).

- The route is not under `/api/widgets/<slug>/`. Thus a widget origin does not forward it, and an agent page can not call it (`widgetRoute` in `apps/desktop/src/deepwidgets-origin.ts`).

- `reset` deletes `x`, `y`, and their operator choice. The window then moves to the default position.

- A size for a slug with `resizable` false gives the error `not-resizable`.

- The route refuses `main` and a slug with no live or failed entry, as the actions `open` and `minimise` of `main` do.

- A slug that the current host never knew gets the shared 404 of the connection, not `no-window`. The connection matches exact paths only (`rpc-host.ts`).

## The panel `window_manager.panel`

- The detail of each widget in the Widgets tab shows the layer, the lock, and the position (`main_widget.widgets`). The field Window shows On screen or Minimised.

- The detail gets three controls: the layer, the lock, and Reset position. The unit `wm.auto_minimise` adds a fourth control, the switch of auto-minimise.

- Each control is an action of `main`, as Open and Minimise are. The MCP server hides these actions, as each action of `main`.

- An action of `main` puts only its host call in `host(...)` (`main_widget.reviews`).

- Each change on the bar shows in the detail at once, and each change in the detail shows on the window at once.

## The agent tools `window_manager.tools`

- A new gated mode `window` has the tools `window_get` and `window_set`. The setting is `modes.window` in `$DSH_HOME/deepwidgets/settings.json` (`modes.settings`).

- The Settings tab of `main` gets one switch for `window` (`main_widget.settings`).

- `window_get` gives the window data of a slug, with `chosen`.

- `window_set` changes `layer`, `locked`, `x` and `y`, `width` and `height`, or `minimised`. The unit `wm.auto_minimise` adds `autoMinimise`. A value that an agent sets is not an operator choice.

- An agent can change a field with an operator choice. The field then leaves `chosen` (`window_manager.agent_choices`).

- A lock stops each move, also a move by an agent. `window_set` of `x` and `y` on a locked window gives the error `window-locked`. Its next step tells the agent to unlock the window first (`window_manager.agent_choices`). The operator decided on 2026-11-29 that a lock also stops an agent.

- `window_set` does nothing for a field that it refuses. A call with one refused field changes no field.

- Both tools treat `main` as a slug that does not exist (`main_widget.widget`).

- The operator paused the tool `widget_screenshot` on 2026-11-29, and started it again on the same day.

- On 2026-12-01 the operator kept `widget_screenshot` in the mode `interact`. The operator counts a screenshot of a widget page as live observation, which `interact` allows. Thus it does not conflict with the rule "Keep capabilities explicit and separable" of `docs/specs/product-direction.md` (revision `f1d069f850`).

- The tool `widget_screenshot` belongs to the mode `interact`. It gives a PNG of the page of one widget window, as an MCP image.

- Electron main makes the image with `webContents.capturePage()`. The host asks for it over IPC, as it asks for the render check (`apps/desktop/src/deepwidgets-render-check.ts`).

- The image holds the page only, without the bar and without the screen around the window.

- The image is at most 1600 pixels on its longest side. A larger page is scaled down, and the answer says so.

- A minimised window gives its image too. The window stays in the dock.

- For a minimised window, Electron main makes the image with the DevTools command `Page.captureScreenshot`. A test on 2026-12-17 gave the reason. The page of such a window draws no frame, so `capturePage()` gives an old image. For a window that was never on screen, as after a start of the app, it gives an error. The command gives the newest state in both cases, and the page gets no event.

## Shortcuts `window_manager.shortcuts`

The operator asked for two shortcuts on 2026-12-09. The operator also chose the default keys and the rule for minimised windows on that day. The research of that day is in `window_manager.checked` and `window_manager.shortcuts.parts`.

| Shortcut | Default key | Accelerator | What it does |
|---|---|---|---|
| Bring all to front | ⌃⌥⌘B | `Control+Alt+Command+B` | Each window on screen comes in front of the windows of the other apps. |
| Minimise all | ⌃⌥⌘M | `Control+Alt+Command+M` | Each window on screen becomes minimised. |

- Each shortcut is a global shortcut. It works while another app is in front. A widget window and the panel do not keep the focus. Thus a key that works only in the app would almost never run.

- Electron main owns the shortcuts. It registers each key with `globalShortcut` of Electron. The host and the pages register no key.

- Neither shortcut changes the panel of `main`.

- The widget switcher adds a third shortcut, Switch widgets. `switcher.settings` in [the spec of the switcher](switcher.md) gives its keys. The rules below also apply to it.

- In this unit, only macOS gets the shortcuts. On Windows and Linux, Electron main registers no key, and the section Shortcuts says that the shortcuts need macOS.

### Bring all to front `window_manager.shortcuts.front`

- The shortcut acts on each widget window on screen.

- A minimised window stays minimised, and its item does not change. The operator decided this on 2026-12-09. Open all in the panel brings the minimised windows back.

- A widget that is off has no window, so nothing changes for it.

- The app in front keeps the focus. The shortcut does not make berberine the front app. Thus the keys of the operator stay in their app.

- Each window stays on its desktop. The shortcut does not change the desktop.

- The shortcut writes no window data. A later click in another app can cover the windows again.

- A window whose page did not load yet shows when its load ends, as before.

### Minimise all `window_manager.shortcuts.minimise`

- The shortcut acts on each widget window on screen.

- For each such window, it runs the path of Minimise in the more menu of the header. That path is `minimiseChosen` in `apps/desktop/src/berberine-windows.ts`. Thus each window gets the minimised state as an operator choice, and its item shows in the dock.

- A later form of a minimised window, such as a dock, uses the same path. Thus the shortcut needs no change for it.

- A minimised window does not change.

- A locked window also becomes minimised. A lock stops only a move.

- While the host is down, the choices wait and go to the next host (`window_manager.route`).

- Minimise all is not a toggle. A second press changes nothing. A click on an item of the dock opens its window.

### Change a shortcut `window_manager.shortcuts.change`

- The Settings tab of `main` gets the section Shortcuts, after Launch at login (`main_widget.settings`).

- Each shortcut has one row with its name, its key, and its status. The row has three controls: Change, Turn off, and Reset.

- The section shows the note "If another app uses the same key, both react." (`window_manager.shortcuts.keys`).

- Change starts a recording. The next key press with its modifiers becomes the new key. Escape stops the recording and keeps the old key.

- During a recording, Electron main stops each global shortcut with `globalShortcut.setSuspended(true)`. Thus a press of a current key goes to the recording, and its action does not run.

- A recording ends at a new key, at Escape, or when the panel closes. Backspace and Delete with no modifier also end it and keep the old key. It also ends after 30 s with no key. Electron main then starts the shortcuts again with `setSuspended(false)`.

- The page also ends a recording after 30 s. Electron main can not tell the page about its time limit.

- Turn off removes the key. The shortcut has no key until the next Change or Reset.

- Reset gives the shortcut its default key again.

- A change takes effect at once, with no restart.

- The page talks only to the host (`widget.page_channel`). The host sends each request to Electron main with the IPC message `berberine-shortcuts`, as it does for the login item. Electron main answers with the state of each shortcut.

- A host with no Electron main, such as a CLI host, answers `unavailable`.

- The MCP server hides each action of `main`. Thus an agent can not change a shortcut.

### The key rules `window_manager.shortcuts.keys`

Electron main checks each new key. A key that fails a rule does not change the shortcut, and the row shows the error.

- A key must have ⌘ or ⌃. macOS 15 refuses a global key whose modifiers are only ⌥ or ⇧ (`window_manager.checked`). Another key gives `needs-modifier`.

- A key must have exactly one key that is not a modifier. It can be a letter, a digit, a function key, an arrow, Space, or a punctuation key. Another key gives `bad-key`.

- Two shortcuts can not have the same key. The key of another shortcut gives `same-key`.

- When another app uses the same key, macOS gives each press to both apps. `globalShortcut.register` still gives true. Thus Electron main can not see the clash. The operator accepted this limit on 2026-12-10. A clash check is later work ([Ronitron07/deepWidgets#321](https://github.com/Ronitron007/deepWidgets/issues/321)).

- When macOS refuses a key, `globalShortcut.register` gives false. Then the shortcut keeps its old key, and the change gives `refused`.

- The page sends the physical key code (`KeyboardEvent.code`) and the modifiers. Electron main makes the accelerator from them. Electron maps a global key to its position on the US layout (electron/electron#19747). Thus the physical code is the key that works on each layout.

The status of a shortcut is one of these values:

| Status | Meaning |
|---|---|
| `on` | Electron main registered the key. |
| `off` | The shortcut has no key. |
| `refused` | The stored key did not register at the start. macOS refused it, or another shortcut has it. The row names the key. Change gives a new key. |

### The shortcut file `window_manager.shortcuts.file`

- Electron main keeps the keys in `<home>/berberine/shortcuts.json`. The home is the data home of `packages/util/home-paths`. Electron main is the only writer, and it writes the file in one rename.

- The file has one field for each shortcut: `front`, `minimise`, and `switcher`. A value is an accelerator, or `null` after Turn off. A missing field means the default key. Reset removes the field.

- Electron main reads the file at its start, before the host starts. Thus the shortcuts also work while the host is down.

- When the file does not parse, Electron main does not change it. It then registers the default keys. The section shows the error and the path of the file, and each change gives `bad-file`.

- The shortcuts do not go into `keybindings.json`. That file holds the keys of the DSH window, and the DSH renderer owns its list of commands.

### Parts from outside `window_manager.shortcuts.parts`

| Part | Use |
|---|---|
| `globalShortcut` of Electron 44.7.0 | `register`, `unregister`, `isRegistered`, and `setSuspended` |
| `@deepseek-ai/dsh-client-shortcuts/protocol` | `normalizeBinding` and `presentBinding` make the key label, such as ⌃⌥⌘B. The accelerator comes from the label, as `menuAccelerator` in `apps/desktop/src/keyboard.ts` does it. |
| `useHotkeyRecorder` of `@tanstack/react-hotkeys` 0.35.0 | The recording in the section, if a spike shows that it gives `KeyboardEvent.code` while ⌥ is down, and that Escape stops it. Else the section uses a `keydown` handler, and the PR body says why. |
| The login item path of the host (`apps/desktop/src/host-process.ts`, `apps/desktop/src/berberine-login-item.ts`) | The pattern of the IPC message `berberine-shortcuts` |

The DSH shortcut service is not a part of this design. It acts only in the focused DSH window, and berberine keeps that window hidden.

## Agent changes of operator choices `window_manager.agent_choices`

The operator decided this on 2026-12-10, on the message board. Before this decision, `window_set` refused each field with an operator choice. Now an agent can change such a field. The decision also has a switch that brings back the refusal (choice protection). [Ronitron007/berberine#428](https://github.com/Ronitron007/berberine/pull/428) merged on 16 December 2026. It built the rule without the switch.

These parts are built:

- An agent change of a field with an operator choice writes the field. It also removes the name of the field from `chosen`, because the value is now the value of an agent.

- A lock stops each move of an agent, also when an agent set the lock. `window_set` of `x` and `y` on a locked window gives `window-locked`, and the call changes no field.

- `window_set` with `locked` false, `x`, and `y` in one call also gives `window-locked`.

- The next step of `window-locked` tells the agent to unlock the window first with `locked` false. The agent then sends `x` and `y` in a second call.

- The guide of the mode `window` and the descriptions of `window_get` and `window_set` tell agents these rules.

### Choice protection `window_manager.agent_choices.protection`

Choice protection is not built. The operator did not cancel the switch. The implementer left it out, and it stays a possible later unit. The design is:

- The setting is `window.protectChoices` in `$DSH_HOME/berberine/settings.json` (`modes.settings`). Its value is `true` or `false`. A missing key means `false`.

- The service `mcpSettings` of `@berberine/mcp` is the only writer of the key. It writes the file in one rename, and it keeps each other key (`main_widget.settings`). It does not write a file that does not parse.

- The section MCP modes of the Settings tab gets the switch "Protect my window choices", under the switch of the mode `window`. The switch is off by default.

- The note of the switch says: "While this is on, agents can not change a window setting that you chose."

- A click on the switch calls an action of `main`. The MCP server hides this action, as it hides each action of `main`.

- The MCP server reads the setting at each call of `window_set`, as it reads the modes. It gives the value to the runtime with the change.

- While choice protection is on, a field with an operator choice gives `operator-choice`, and the call changes no field. The next step tells the agent to ask the operator.

- The runtime checks `chosen` on the domain write chain. Thus an operator choice that lands just before an agent change still refuses the change while choice protection is on.

- A later switch to on protects only the fields that the operator set after the last agent change.

- `window_get` gives `protectChoices`, the value of the setting. Thus an agent knows if `chosen` stops a change.

## Minimise and restore by an agent `window_manager.agent_minimise`

The operator asked for this on 2026-12-10, on the message board. [Ronitron007/berberine#428](https://github.com/Ronitron007/berberine/pull/428) built it, and it merged on 16 December 2026. No smoke run checked it.

- `window_set` takes `minimised`. The value `true` minimises the window. The value `false` restores the window at its last size and place.

- An agent change of `minimised` is not an operator choice (`window_manager.agent_choices`).

- Electron main obeys the change in the `window` frame, as it obeys a Minimise of the operator. The unit needs no new path in Electron main.

- A restore by an agent shows the window with no focus, as `showInactive()` does. The app in front keeps the focus, and the keys of the operator stay in their app.

- The guide tells the agent to open a minimised widget only when the operator asks for it.

- `window_set` does not turn a widget on. For a widget that is turned off, it gives `widget-off`, and `widget_turn_on` turns the widget on (`widget_reach`).

- A lock does not stop a change of `minimised`. A lock stops only a move.

- After the unit `dock.window`, a minimise by an agent puts the item of the widget in the dock and sets `minimisedAt` (`dock.window.items`). A restore by an agent removes the item and clears the dot (`dock.attention`).

## Auto-minimise `window_manager.auto_minimise`

The operator asked for this option on 2026-12-10, on the message board. A widget with auto-minimise acts as a pop-up. It stays in its minimised form, and it opens only while the operator uses it.

- The window data gets the field `autoMinimise`, `true` or `false`. The default is the agent default, else `false`.

- The operator sets the option with the item Minimise When Inactive in the more menu of the header. The detail of the panel also has a switch for it. Each one is an operator choice.

- Minimise When Inactive has a check mark while the option is on. It comes after Show on All Desktops in the menu, and in the native menu of a small window.

- An agent sets the option with `window_set`, or with `window.autoMinimise` in the definition. A value of the definition is an agent default, so only a new widget gets it (`window_manager.defaults`).

- While the option is on, Electron main minimises the window when the window loses the focus. The signal is the `blur` event of the window.

- This minimise uses the path of Minimise in the header, `minimiseChosen` in `apps/desktop/src/berberine-windows.ts`. Thus the record gets `minimised` true as an operator choice, and the window goes to its minimised form.

- The window loses the focus when the operator clicks another app, another widget window, or the menu bar icon. A switch of app with ⌘Tab also takes the focus.

- The rule acts only on a window on screen.

- A click on the minimised form of a window with the option opens the window with the focus. Thus a later click outside the window minimises it again.

- Without the option, a click on the minimised form opens the window with no focus, as before.

- Each other open gives no focus: the Open of `main`, `window_set` of `minimised` false, and a start of the host. Such a window minimises only after the operator clicks in it and then outside it.

- A switch of the option to on does not minimise an open window. The window minimises at its next loss of focus. A switch to off changes nothing at once.

- A drag on the header and a resize at the edges keep the focus in the window. Thus they do not minimise the window (inferred).

- A lock does not stop auto-minimise. A lock stops only a move.

- Minimise all and Bring all to front do not change (`window_manager.shortcuts`).

- The guide, the template, and `widget.d.ts` tell agents about `window.autoMinimise`. They also say that the window minimises when the operator clicks outside it.

## Errors `window_manager.errors`

| Code | When |
|---|---|
| `not-resizable` | A size for a slug with `resizable` false |
| `operator-choice` | Not built. `window_set` names a field with an operator choice while choice protection is on (`window_manager.agent_choices.protection`) |
| `window-locked` | `window_set` moves a locked window, also with `locked` false in the same call |
| `window-loading` | `widget_screenshot` names a window whose page loads, or whose renderer ended. The agent can try again in a moment. |
| `capture-failed` | Electron main could not make the image |
| `screenshot-unavailable` | The host has no Electron main, for example a CLI host |
| `no-window` | The slug has no live or failed entry |
| `mode-off` | The mode `window` is off (`modes.refusal`) |
| `needs-modifier` | A new shortcut key has no ⌘ and no ⌃ (`window_manager.shortcuts.keys`) |
| `bad-key` | A new shortcut key has no key that is not a modifier, or more than one |
| `same-key` | A new shortcut key is the key of the other shortcut |
| `refused` | macOS refused the new shortcut key, so `globalShortcut.register` gave false |
| `bad-file` | The shortcut file does not parse (`window_manager.shortcuts.file`) |
| `write-failed` | Electron main could not write the shortcut file. The shortcut keeps its old key. |
| `platform` | A shortcut request reaches Electron main on Windows or Linux, which have no shortcuts |
| `unavailable` | A shortcut request reaches a host with no Electron main, for example a CLI host |

## Provisional choices `window_manager.provisional`

The operator did not decide these items. A later decision can change each one.

| Item | Choice |
|---|---|
| The default position | The column at the left edge of the primary display, as before. The operator decided on 2026-11-28 that both layers use the same place. |
| The lock and the size | A lock stops a move. It does not stop a resize. |
| The hover check | Electron main reads the mouse position 10 times each second, while a widget window shows. |
| The bar height | 24 points |
| The header | 28 points high. The marks are the Lucide shapes `x`, `minus`, `ellipsis`, `pin`, and `lock`. |
| The lock mark | A click on it unlocks the window. The operator asked only for a mark. The header menu has no lock item. Thus the click is the direct way to unlock from the header. |
| The window buttons | Circles of 12 points, with 8 points between them. Close is `#FF5F57`, and Minimise is `#FEBC2E`. The unit `wm.pill_buttons` sets the width of the wide pill. |
| The value of the chip | The agent names one key of the widget state at build time, in `window.chip`. Without it, the chip shows only the title. |
| The size limits | A width or a height from 80 to 4096 points. The route and the definition refuse another value. |
| The time limit of a recording | 30 s with no key (`window_manager.shortcuts.change`) |
| The place of the section Shortcuts | After Launch at login, in the Settings tab |
| The shortcut file | `<home>/berberine/shortcuts.json`, written only by Electron main |
| The switch of choice protection (not built) | "Protect my window choices", under the switch of the mode `window` in the section MCP modes |
| The name of the menu item of auto-minimise | Minimise When Inactive |
| A switch of auto-minimise to on | The window does not minimise at once. It minimises at its next loss of focus. |

## Checked facts `window_manager.checked`

| Fact | Label |
|---|---|
| Apple says: avoid custom window UI, and do not copy the look of the system controls. Controls are grey in an inactive window. | verified (read https://developer.apple.com/design/human-interface-guidelines/windows) |
| Apple says: let people reveal controls with the pointer, and put each hidden control that people need in a context menu too. | verified (read https://developer.apple.com/design/human-interface-guidelines/pointing-devices) |
| macOS names the Spaces choice of an app "Assign To": All Desktops, This Desktop, or None. | verified (read https://support.apple.com/guide/mac-help/mh14112/mac) |
| The double-click interval of the Mac of the operator is 1.1 s. A button that waits for that interval holds back each single click by 1.1 s. | verified (ran `defaults read -g`, 2026-12-09) |
| In Electron 44.7.0, a drag region of the page takes the clicks of a WebContentsView over it. Electron 44.11.5 fixes this. Thus Electron main moves the window, and the header uses no `app-region: drag`. | verified (read https://github.com/electron/electron/pull/55819) |
| A widget origin forwards only `/api/widgets/<slug>/`. Another path under `/api/widgets/` gets 403 or 404. Any other path gets 404. | verified (read `widgetRoute`) |
| Widget windows have no preload. | verified (read `deepwidgets-windows.ts`) |
| No widget page has a drag area today. | verified (`git grep app-region`) |
| Electron 44.7.0 has `setBounds`, `setAlwaysOnTop`, `setMovable`, `setResizable`, `will-move`, `moved`, `resized`, the `screen` display events, and `webContents.capturePage`. | verified (`electron.d.ts`) |
| A window of the type `desktop` gets no focus, no key events, and no mouse events. | verified (Electron docs) |
| The MCP core 2.2.0 has `ImageContentSchema`. | verified (read the package) |
| Electron 44.7.0 has `globalShortcut` with `register`, `registerAll`, `unregister`, `isRegistered`, `setSuspended`, and `isSuspended`. | verified (`electron.d.ts`) |
| `globalShortcut.register` gives true for a key that another app holds. `isRegistered` gives true only for a key of this app. | verified (spike of `wm.shortcuts`, two runs) |
| `showInactive()` puts a window of the layer `normal` above the window of another app. The front app does not change. `moveTop()` and a short `setAlwaysOnTop(true)` do not move the window. | verified (spike of `wm.shortcuts`, one run on 2026-12-10). In that run, the second app was not the front app. |
| macOS 15 refuses a global key whose modifiers are only ⌥, only ⇧, or only ⌥ and ⇧. Reports do not agree if macOS 15.2 removed this rule. | inferred (Apple developer forums, thread 763878) |
| No code of the repository calls `globalShortcut`. | verified (`git grep globalShortcut`) |
| The DSH shortcut service catches keys only in the focused DSH window. | verified (read `apps/desktop/src/keyboard.ts`) |
| A global key does not need the Accessibility permission on macOS, except a media key. | verified (the doc text in `electron.d.ts`) |
| Electron main obeys a change of `minimised` in a `window` frame. The frame handler calls `present()`, which hides or shows the window and its chip. | verified (read `apps/desktop/src/berberine-windows.ts` on `eae6f8fefe`) |
| `present()` shows a window with `showInactive()`. Thus a click on the chip opens the window with no focus today. | verified (read `apps/desktop/src/berberine-windows.ts` on `eae6f8fefe`) |
| `setWindow` with `by` `agent` checks `chosen` and the lock inside the job on the domain write chain. | verified (read `berberine/widgets/src/index.ts` on `eae6f8fefe`) |
| The panel uses the package `menubar`, which hides the panel at a loss of focus. | verified (read `apps/desktop/src/berberine-menu-bar.ts`) |
| On `eae6f8fefe`, no berberine code listens for `blur` on a widget window. The header of `wm.header` listens for `blur` to grey its controls (`berberine-window-bar.ts` on `31adeb9773`). The unit `wm.auto_minimise` uses that listener. | verified (`git grep blur` on both commits) |

## Open points `window_manager.open`

- **A drag area in a child view:** nobody checked if `app-region: drag` in a separate view moves the parent window in Electron 44.7.0. The unit `wm.bar` checks it first. If it does not work, the bar sends the pointer moves to Electron main, and Electron main moves the window.

- **The layer `normal` in a menu bar app:** nobody checked what a click on a window of the layer `normal` does to the app in front. `wm.bar` did not record it.

- **One Space for a widget window:** a window of the type `panel` ignores `setVisibleOnAllWorkspaces(false)` (spike of 2026-10-27). Our widget windows are not of that type. Nobody checked them yet. The unit `wm.store` checks it first. If it does not work, the unit stops and reports.

- **The review of `wm.bar`:** these findings stay open. `page_moves_locked_window` (a page script moves a locked window) waits for the operator. `clamp_misses_window_mostly_off_screen` and `check_misses_hide_and_poll_stop` also wait. The operator accepted `page_drag_area_takes_bar_clicks` on 2026-11-29 and does not want a fix now. The goal is a product that people like to use first, not a hardened one. The operator closed `accept_first_mouse_reaches_page` on 2026-11-29: the first click reaches the page. The review is the comment on PR #154.

- **Bring to front with no focus:** closed on 2026-12-10. The spike of `wm.shortcuts` found that `showInactive()` works (`window_manager.checked`).

- **A key of another app:** closed on 2026-12-10. `register` gives true. The operator accepted this limit (`window_manager.shortcuts.keys`).

- **A recording of a key of another app:** macOS can send a press of that key to the other app, not to the panel. Then a recording does not get that key. The review of `wm.shortcuts` inferred this.

- **A key that macOS keeps:** a key of System Settings, such as ⌘Space, can register and never run. Electron main can not see this. The section can not show it.

- **A capture of a window behind other windows:** nobody checked if `capturePage` gives the page of a window that another window covers. The unit `wm.screenshot` checks it.

- **The focus of a widget window:** a click on a widget window gives it the focus (inferred from the grey controls of an inactive header, `window_manager.header`). The unit `wm.auto_minimise` checks this first. If a click gives no focus, the `blur` event never comes. The unit then stops and reports.

- **The menus of the header:** nobody checked if the more menu, the native menu, or a tooltip takes the focus from the window. If one does, the unit `wm.auto_minimise` keeps the window open while the menu is open.

- **The close of the panel:** the close gives the focus back to the widget window that had it (`panel_close_takes_widget_focus` in `apps/desktop/src/berberine-menu-bar.ts`). With auto-minimise, that window is minimised by then. A `focus()` of a hidden window can show it (a guess). The unit `wm.auto_minimise` checks that the close does not open it.

- **A restore with the focus on another Space:** closed on 2026-12-15. A restore with the focus takes the operator to the Space of the window (`results.go_restore` in `docs/explore/widget-system/dock-spaces-switcher.md`). The operator decided that a window with auto-minimise opens on the desktop in front instead (`widget.popup_desktop`). Thus the unit `wm.auto_minimise` opens such a window through `path.bring_here` of that document.

## Not in this spec `window_manager.later`

- Snap to a quarter of the display, to a grid, or to another widget

- A key for snap, and a snap by an agent

- Opacity

- A choice of display

- One desktop only (`standing.waiting.main_desktop_only`)

- The desktop level and click-through. The operator does not need them.

- Shortcuts on Windows and Linux

- Other shortcuts, such as Open all, or a shortcut for one widget

- A toggle for Minimise all, or a shortcut that opens each chip
