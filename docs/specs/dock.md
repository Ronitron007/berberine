# Dock, looks, and the eye `dock`

This spec builds three features that the operator asked for on 2026-12-09:

- **The dock:** one place on the screen for each minimised widget. It takes the place of the chip of `window_manager.pill`.

- **The look:** an icon and a colour for each widget. The dock and the panel show them.

- **The eye:** the eye on each tile of the Widgets tab acts as a button.

The spec uses the terms of `window_manager.terms`. The research is in `dock.research`.

## Terms `dock.terms`

| Term | Meaning |
|---|---|
| dock | One window of Electron main. It shows one item for each minimised widget, and for each widget that is not in view (`dock.in_view`). |
| item | The part of the dock for one widget. It shows the icon of the widget on the colour of the widget. |
| look | The icon and the colour of a widget |
| icon | A Lucide icon or a glyph |
| glyph | One or two characters, for example `Q` or `3D`. A character is one grapheme, as `Intl.Segmenter` counts it. |
| chip value | The value of the state key that `window.chip` of the definition names. The chip showed it before this spec. The item shows it now. |
| attention | A request of the widget code for the eye of the operator, through `w.attention()` |
| jiggle | One short wobble of an item |
| dot | A small Hive mark on an item. It stays after a jiggle until the operator opens the widget. |
| open on screen | A widget window that is not minimised |

## The decisions `dock.decisions`

The operator decided these points on 2026-12-09, in the ask widget:

| Decision | Choice |
|---|---|
| The place of the dock | The right edge of the screen, in the middle, vertical |
| The cause of a jiggle | Only an explicit call of `w.attention()` in the widget code. A state write and an agent call do not jiggle an item. |
| The colours | Any colour, with a hex picker |

These points follow from the request of the operator and from earlier decisions:

- The dock takes the place of the chip. A widget has one minimised form only.

- Each control that minimises a window writes `minimised: true` through the route of `window_manager.route`. This covers the pill, the more menu, the header of the window chrome, and the shortcut "Minimise all".

- The shortcut "Bring all to front" keeps each item in the dock. The operator decided this for the chip on 2026-12-09, in the work on the shortcuts.

- An operator choice of the look stays through each event, except the Remove of `main` (`wm_design.persistence`).

- The look helps the operator to find a widget. It is not a security mark. A widget can choose any icon and any colour, also the look of another widget.

## What the header gives `dock.header`

Other work of 2026-12-09 adds a header bar on top of each widget window. The dock needs one thing from it:

- The Minimise control of the header writes `minimised: true` through `POST /api/widget-windows/<slug>`, as the Minimise button of the pill does (`window_manager.pill.buttons`).

- The header merged on 2026-12-11 (`window_manager.header`). Its window button, a double click on its drag area, and Minimise in its more menu use one path, `minimiseChosen` in `apps/desktop/src/berberine-windows.ts`. Auto-minimise uses the same path (`window_manager.auto_minimise`).

- An agent minimises and restores a window with `window_set` of `minimised` (`window_manager.agent_minimise`). The dock shows the item of such a window, as for a Minimise of the operator.

The dock does not change the header, and the header does not draw the dock.

## The eye `dock.eye`

### What the eye does today `dock.eye.today`

These facts come from a read of `berberine/shell/src/main-widget/widget-board.tsx`, `grid.ts`, and `main.css` on the base `56f5dd63f1` (verified):

- The eye is a `button`. A click calls the action `show` or `hide` of `main` at once. It does not open the detail.

- The icon shows the current state: an open eye for a shown window, and a closed eye for a hidden window. The second line of the tile shows the same state as text.

- A minimised window is shown, because `shown` is true. Thus its tile shows an open eye, and a click calls `hide`. The chip goes away.

- A second click calls `show`, and the window comes back as a chip. The eye never opens the window of a minimised widget.

- The eye has no hover look, no pressed look, and no `aria-pressed`. Only the shape of the pointer changes.

- The panel check clicks the eye with `element.click()` in the page (`clickMain` of `tools/smoke-desktop.mjs`). This click skips the hit test of a real pointer. Nobody checked that a real pointer click reaches the eye.

- Electron main shows a window with `showInactive()`. Thus the panel keeps the focus after a click on the eye.

Thus the eye works for a shown window and for a hidden window, but it does not look like a button (inferred from the facts). It repeats the status text, and it gives no feedback on hover or on a press. For a minimised window, it does the wrong thing.

### The rules `dock.eye.rules`

- The eye is a toggle button. It has `aria-pressed="true"` while the window is open on screen, and `aria-pressed="false"` at other times.

- The eye uses the raised look and the pressed look of `design.terms`. It shows pressed while the window is open on screen. It also gets a hover look.

- The icon is an open eye while the window is open on screen. At other times, it is a closed eye.

- On 2026-12-17, the unit `wm.one_state` gave the eye its two actions, `minimise` and `open` (`window_manager.one_state`). Before that, the eye called `hide` and `show`.

- A click on the eye of a window that is open on screen calls `minimise`. The window goes to the dock.

- A click on the eye of a minimised window calls `open`. The window comes back at its last size and place.

- The runtime stores each of the two as an operator choice, as a click on an item does.

- Minimise all acts on the group On screen, and Open all acts on the group Minimised (`main_widget.widgets.list`).

- The label of the eye names its action: "Minimise <title>" or "Open <title>". The `title` attribute gives the same text as a tooltip.

- The eye of a tile that is off does nothing, as today.

- The panel check clicks the eye with a real pointer event at the middle of the eye.

## The look `dock.look`

### The definition `dock.look.definition`

- The field `window` of a widget definition gets two optional fields, `icon` and `color`.

- `icon` is `{ lucide: '<name>' }` or `{ glyph: '<text>' }`.

- The name is one of `iconNames` of `lucide-react/dynamic`, in the version of the shell. An example is `bell`.

- The text of a glyph is one or two characters, with at most 8 code points in all. An emoji is not a glyph (`docs/brand/README.md`).

- The text of the refusal names the two limits.

- `color` is a hex colour `#RRGGBB`.

- The test run gate checks both fields, also each Lucide name against the list of `dock.look.names`. A bad value fails the test gate with a next step that names the field, as a bad `window` value does today.

- The runtime checks the shape of both fields at registration. It keeps no list of names.

- For a name that `DynamicIcon` can not draw, the panel and the dock draw the default glyph (`dock.look.default`).

### The list of names `dock.look.names`

On 2026-12-12 the unit `dock.look` closed the open point of the list. The test run gate runs in a child process that can not import `@berberine/widgets`.

- One list of the Lucide names is a JSON file in `berberine/mcp/src/`. A script makes it from `iconNames` of `lucide-react/dynamic`.

- The list is JSON, not TypeScript. `tools/slop-check.mjs` reads only `.ts`, `.tsx`, `.js`, and `.mjs` files. A list of 1936 lines in TypeScript breaks its file limit of 400 lines, and two copies break its rule on duplicates (verified by a read).

- A vitest spec in `berberine/shell/tests/` fails when the list differs from `iconNames` of the `lucide-react` of the shell.

- The current definition gives the look at each registration, as `window.chip` does. Thus a reinstall can change the look. An operator choice wins over the definition.

### The default look `dock.look.default`

- With no `icon`, the glyph is the first letter or digit of each of the first two words of the title, in capitals. A space, a hyphen, or an underscore ends a word. Thus "Canvas 3D" gives `C3`, "Message Board" gives `MB`, and "Music" gives `M`. A title with no letter and no digit gives the first letter of the slug. The operator saw three tiles with the same `C` on 2026-12-13.

- With no `color`, the colour comes from a hash of the slug. `dock.provisional` gives the rule.

- The icon and the glyph use Ink `#0A0A0B` or Flashbang `#F3F0E6`. The runtime uses the one with the higher WCAG 2 contrast ratio on the colour.

### The record `dock.look.record`

- The window record of the slug keeps an operator choice of `icon` and of `color` (`window_manager.data`). Each choice is in `chosen`.

- The record keeps no value of the definition. Thus the look of a slug is the operator choice, else the value of the current definition, else the default look.

- A reinstall, a reload, a Turn on, and an agent `widget_remove` keep the operator choice. The Remove of `main` deletes it with the record.

- The frames `hello`, `added`, and `window` give the look: the icon, the colour, and the foreground colour.

- The queries `widgets` and `widget` of `main` also give the look.

- `window_get` gives the look. `window_set` does not change it. An agent changes the look through the definition.

### The panel `dock.look.panel`

- Each row of the Widgets tab shows the icon on its colour at 26 points (`main_widget.widgets.list`). The detail shows it at 40 points.

- The icon in the detail is a button. It opens one popover with the icon picker, the colour picker, and Reset. The menu of a row has Change look, which opens the detail with the popover open. The Settings tab has no section for the looks. On 2026-12-13 the operator did not find that section: "the option to change the icon...I dont even see it".

- The icon picker has a search field, a grid of the Lucide icons, and a glyph field. The search matches the name of an icon.

- The colour picker is the hex picker of `react-colorful`. It has a colour area, a hue slider, and a hex field.

- Each change is an operator choice. The page calls the action `setLook` of `main` with the slug and the changed field.

- Reset calls the action `resetLook` of `main`. It deletes both choices, so the look of the definition comes back.

- The page does not use the native colour field `input type="color"`. On macOS, that field opens the colour panel in a separate window (inferred). The panel of berberine closes on a loss of focus (`main_widget.menu_bar`).

- The picker loads the full set of icons only when it opens. The full set is not in the start load of the panel.

## The dock `dock.window`

### The place `dock.window.place`

- The dock is one window of Electron main. It exists for the minimised widgets. With no minimised widget, the dock does not show.

- The dock is narrow and in view at rest (`dock.rest`), unless the setting hides it (`dock.hide`).

- The dock sits at the right edge of the work area of the primary display, in the middle of its height. A gap of 8 points separates it from the right edge.

- The dock is a vertical column of items.

- The dock stays above each app window, on each Space, also over an app in full screen, as the chip did.

- The operator can not move the dock. After a change of the displays, Electron main puts the dock at its place again.

- When the column is higher than 80% of the work area, the column scrolls. When a new item comes, the column scrolls to it.

### The items `dock.window.items`

- An item is a square of 28 points with rounded corners (`dock.corners`). It shows the icon on the colour of the widget, 16 points high.

- The runtime writes the time of each write of `minimised: true` to `minimisedAt` in the record. The item of the oldest `minimisedAt` is at the top.

- The open dock is wide. Each item then also shows the title and the chip value. A peek is narrow and shows only the icons (`dock.hide.states`). When a peek becomes open, the dock grows to the left. The right edge of the dock does not move.

- A click on an item opens the window at its last size and place. Electron main writes `minimised: false` through the route, as the click on the chip did. The item leaves the dock.

- A click on an item opens the window with the focus. The operator clicked the item to use that widget. The lead changed this rule on 2026-12-13, in the unit `dock.window`.

- A first click works also when another app is in front, as on a widget window (`window_manager.bar`).

- The items come from the frames of the events route. The chip text of each frame gives the chip value.

- The dock talks only to Electron main, over its own IPC channel, as the bar does (`window_manager.bar`). No widget origin can reach the dock.

- The page of a widget can not find, change, or click the dock.

### The menu of an item `dock.window.menu`

On 2026-12-14 the operator asked for this menu ([Ronitron007/berberine#374](https://github.com/Ronitron007/berberine/issues/374)). It replaces the item "A menu on an item" of `dock.later`.

- A right click on an item opens a native menu at the mouse point. A Control click also opens it, because macOS gives a Control click as a context menu event.

- The menu has "Open", "Settings…", a separator, and "Close", in this order.

- "Open" does the same as a click on the item (`dock.window.items`).

- "Settings…" opens the panel of `main` with the focus. The panel shows the Widgets tab with the detail of the widget open (`main_widget.widgets.list`). This is the detail that the Details item of the row menu opens.

- "Settings…" does not change the window. The window stays minimised, and the item stays in the dock.

- When the panel already shows, "Settings…" changes the panel to the Widgets tab and the detail of the widget.

- The filter field of the list clears, so the filter can not hide the detail.

- The list of the panel can be without the slug for a short time, for example before the first query of the panel ends. Then the panel opens the detail when the slug comes. A Back, or a new open of a detail by the operator, ends the wait.

- The dock page sends only the slug of the item, on the dock channel (`{ menu: <slug> }`). Electron main makes the menu. As for a click, Electron main accepts the command only from the main frame of the dock window. The slug must be the slug of an item.

- Electron main tells the panel the slug through a DOM event, as it does for the first tab (`main_widget.provisional`). The event carries only the slug.

- The page mounts the list only after the first show of the panel and the first query `widgets`. Thus Electron main sends the event again every 250 ms until the page shows the detail, for at most 10 s (`apps/desktop/src/berberine-panel-detail.ts`). A newer Settings… stops the older loop. The connect tab of the first start uses the same loop.

- With no panel, for example on Windows and Linux, the menu has no "Settings…".

The operator asked for "Close" on 2026-12-22: "add close in the right click of widgets in dock". [Ronitron007/berberine#520](https://github.com/Ronitron007/berberine/pull/520) builds it.

- "Close" turns the widget off. An item in the dock is already minimised, so the widget itself is the only thing left to close.

- Electron main calls the action `turnOff` of `main` through `POST /api/widgets/main/call`, with the Host cookie (`apps/desktop/src/berberine-turn-off.ts`). Turn off of the panel calls the same action.

- "Close" removes no widget and no data, and it adds no hidden state (`window_manager.one_state`). The panel shows the widget in the group Off. Turn on brings it back with its state, minimised in the dock.

- "Close" shows no confirmation dialog, because Turn on undoes it.

- The item leaves the dock when the Host says that the widget is off. When the call fails, Electron main writes one warning to the log, and the item stays in the dock.

### The end of the chip `dock.window.chip`

- The dock replaces the chip window. Electron main opens no chip.

- The fields `chipX` and `chipY` of the window data go. At its start, the runtime deletes them and their entries in `chosen` from each record. A second start finds none and changes nothing.

- The route refuses `chipX` and `chipY` with `bad-request`, as it refuses each unknown field.

- Reset position clears `x` and `y` only.

- The field `window.chip` of the definition stays. It gives the chip value of the item.

- Each Minimise of `dock.header` puts the window in the dock: the controls of the header, auto-minimise, the shortcut Minimise all, and `window_set`. This changes `window_manager.pill` and `window_manager.header`, which name the chip.

- The guide, the template, and `widget.d.ts` tell agents about the dock in place of the chip.

## The dock at rest `dock.rest`

On 2026-12-28 the operator asked for a dock that is visible by default: "For a user who is new, they have no clues that the The dock is hidden".

- While the dock has an item, it stays in view. At rest it is narrow.

- A pointer on the dock makes it wide at once. The gap between the dock and the right edge does not count as the dock.

- When the pointer is away for the leave time, the dock is narrow again. It stays wide while the menu of an item is open.

- A new item and an attention give no peek, because the dock is in view.

- The setting `dock.hide` in `settings.json` is false by default. When it is true, the part `dock.hide` applies in full.

- The switch "Automatically hide the dock" of the Settings tab sets it, and the dock changes at once.

## Widgets that are not in view `dock.in_view`

The operator asked for this on 2027-01-02: the dock also shows each widget that other windows cover. The scope and the tests are in `snap_view` of `docs/explore/widget-system/snap-and-in-view.md`. The unit `dock.in_view` builds it.

### The rule `dock.in_view.rule`

- The share in view is the part of a widget window that no other window covers and that is on a display.

- A widget goes into the dock when its share stays below 25% for 1 s. It leaves the dock when its share stays at 40% or more for 150 ms. The two limits stop an item that comes and goes.

- A widget on another desktop has a share of 0.

- The windows of the dock, the switcher, and the snap outline do not count as cover.

- Electron main reads the window list of macOS 4 times each second, only while a widget is open on screen and the screen is not locked. The read needs no permission of macOS. It uses only the number, the layer, the opacity, and the bounds of each window. It reads no title and no content.

- When the read fails, and on Windows and Linux, the dock shows only the minimised widgets. Electron main writes one warning to the log.

### The items `dock.in_view.items`

- The covered widgets come after the minimised ones, the longest covered first. Each covered item shows its icon on an outline in place of a full tile.

- A click brings the window to the front with the focus. Its size and its place do not change. For a window on another desktop, macOS goes to that desktop.

- A covered widget causes no peek of the hidden dock. An `attention` of a covered widget does nothing new.

- The record of the widget does not change. An agent sees `minimised` false, and the panel shows the widget in On screen.

## The dock hides `dock.hide`

This part applies when the setting `dock.hide` is true.

On 2026-12-23 the operator asked: "Dock should hide and appear like a usual mac dock". On 2026-12-26 the operator agreed to each rule of this section, one step at a time.

### The states `dock.hide.states`

| State | What the operator sees |
|---|---|
| hidden | Nothing. The window of the dock is hidden, so it takes no click. |
| resting | The narrow dock, in view, with no end. Only when the setting `dock.hide` is false. |
| open | The wide dock, with the icons, the titles, and the chip values |
| peek | The narrow dock, with the icons only, for a short time |

### How the dock opens `dock.hide.open`

- The edge strip is a thin strip at the right edge of the work area of the primary display. It is as high as the dock, and it is in the same place.

- When the pointer stays in the edge strip for the dwell, the dock opens. The dwell keeps a scroll bar at the edge usable.

- A pointer at the right edge above or below the dock does not open it.

- The dock opens wide at once. It slides in from the right.

### How the dock hides `dock.hide.close`

- The dock stays open while the pointer is on it. The gap between the dock and the right edge counts as the dock.

- When the pointer is away for the leave time, the dock slides out and hides. A pointer that comes back earlier keeps the dock open.

- A pointer that comes back during the slide opens the dock again.

- The dock stays open while the menu of an item is open.

- After a click on an item, the dock hides when the pointer leaves, as at each other time.

- When the last item goes, the dock hides at once.

### When the dock peeks `dock.hide.peek`

- A widget that becomes minimised gives a peek. Thus the operator sees where the window went. This is also true for a Minimise by an agent.

- An accepted attention (`dock.attention`) gives a longer peek. The item jiggles after the dock is in view, and it gets its dot.

- A second peek during a peek can make the peek longer. It never makes the peek shorter.

- When the pointer comes on the dock during a peek, the dock opens.

- When a peek ends, the dock slides out and hides.

- The items that come at an app start give no peek, because no widget became minimised then. Electron main compares `minimisedAt` and `attentionAt` with the time. A value older than 5 s gives no peek.

- The dot stays on the item while the dock is hidden. The operator sees it when the dock opens the next time. The operator accepted this on 2026-12-26.

### The slide `dock.hide.motion`

- The page of the dock slides its content. The window of the dock does not move, so nothing shows on a display to the right.

- With `prefers-reduced-motion`, the dock shows and hides with no slide.

## The corners `dock.corners`

On 2026-12-26 the operator showed a screenshot of the dock and asked: "If apple was making it would it do this". The screenshot gave about 16 points for the corner of the dock and about 6 points for the corner of an icon (measured). The code has 12 and 6. The reason is that macOS also rounds a frameless window (inferred, `roundedCorners` of Electron is true by default).

- The corners of the dock and of an icon have one centre. Thus the radius of an icon is the radius of the dock less the padding.

- The dock has a radius of 16 points and a padding of 6 points. An icon has a radius of 10 points.

- The window of the dock sets `roundedCorners` to false. Only the page draws the corners.

## Attention `dock.attention`

- The widget API gets `w.attention()` in a handler, and `ctx.widgets.attention(slug)` outside a call, for example in a timer. Each one asks for the eye of the operator.

- Only a mutation can call `w.attention()`. In a query, it throws the refusal of a write (`commit_at_end`).

- The runtime stores the attention of a call with the changes of the call, when the handler ends with success. A throw or a timeout stores no attention.

- `ctx.widgets.attention(slug)` stores at once, as `ctx.widgets.update` does.

- An attention has an effect only while the window of the slug is minimised. At other times, the runtime ignores it.

- The runtime accepts an attention when the slug has no dot. It also accepts one when the last accepted attention is at least 10 s old. It ignores each other attention.

- An accepted attention sets `attention` to true and `attentionAt` to the time in the window record. It is not an operator choice. The frame `window` gives both fields.

- When `attentionAt` changes, the item jiggles one time. Then the item shows the dot.

- With `prefers-reduced-motion`, the item does not jiggle. It shows the dot only.

- The dot stays through a host restart. It goes when the window opens (`minimised` false).

- A state write and an agent call do not jiggle an item (`dock.decisions`).

- The guide, the template, and `widget.d.ts` tell agents about `w.attention()`, its limit, and its effect in the dock only.

## Provisional choices `dock.provisional`

The operator did not decide these items. A later decision can change each one.

| Item | Choice |
|---|---|
| The size of an item | 28 points square. `dock.corners` gives the corners. A gap of 6 points separates two items. The column has a padding of 6 points. |
| The width of the open dock | 220 points |
| The edge strip | The last 2 points at the right edge of the work area |
| The dwell | 200 ms |
| The leave time | 300 ms |
| The slide | 200 ms |
| The peek of a new item | 1.5 s |
| The peek of an attention | 3 s |
| The jiggle | A rotation of 8 degrees to each side, three times in 600 ms |
| The dot | A circle of 8 points, a Hive fill with a Bark rim, at the top-right corner of the item |
| The limit of attention | 10 s for each slug |
| The default colour | The FNV-1a hash of the slug, modulo 360, gives the hue. The saturation is 45%, and the lightness is 55%. |
| The surface of the dock | The solid soft surface of the pill, with no material (`design.material`) |

## Errors `dock.errors`

| Code | When |
|---|---|
| `bad-look` | `setLook` gets an icon that does not have the shape of a Lucide name or a glyph, or a colour that is not `#RRGGBB`. The host keeps no list of names (`dock.look.names`). |
| `unknown-widget` | `setLook` or `resetLook` names `main`, or a slug that the host does not know |
| `bad-request` | The route gets `chipX` or `chipY` |

## Research `dock.research`

The research of 2026-12-09 looked at these items:

| Item | What it does | What this spec takes |
|---|---|---|
| The bounce of the macOS Dock (`NSApplication.requestUserAttention`) | The informational kind bounces for 1 s, and the request stays until the app becomes active. The critical kind bounces until then. A badge is a separate API. | One jiggle for each attention, and a dot that stays until the operator opens the widget |
| `app.dock.bounce` and `BrowserWindow.flashFrame` of Electron | They work on the Dock icon and the taskbar button | Nothing. berberine has no Dock icon (`LSUIElement`). |
| `FlashWindowEx` of Windows | It flashes a set number of times, or until the window comes to the front | A finite jiggle with a limit |
| Stage Manager of macOS | A strip at one edge of the screen holds the recent windows. A click brings one back. | One fixed column at one edge |
| `lucide-react` 0.575.0, already in the shell | `lucide-react/dynamic` gives `DynamicIcon` and 1936 names in `iconNames` (verified by an import) | The icon set and the check of a name |
| `react-colorful` 5.9.0 | A small hex picker for React, changed on 2026-12-02 (verified with `npm view`) | The hex picker |
| Dock parts for web pages, such as the dock of Magic UI | A dock inside one page | Nothing. The dock is a window of Electron main, and CSS gives the jiggle. |

## Open points `dock.open`

- **A display to the right:** when another display touches the right edge, the pointer does not stop there. Thus the operator must hold the pointer in the edge strip. Nobody tried this.

- **The corner of the window:** nobody checked that `roundedCorners` false gives the corner of the page on macOS 27. The app run of `dock.hide` checks it.

- **A click on the dock:** nobody checked if a click on an item makes berberine the active app. The unit `dock.window` records it.

- **A real pointer on the eye:** nobody checked if a real pointer click reaches the eye today. The unit `dock.eye` records the result of its first real click.

## Not in this spec `dock.later`

- A drag of the dock, or a choice of its edge

- A dock on a display other than the primary display

- A dot or a jiggle on a window that is open on screen, or on a tile of the panel

- A sound

## Accepted review findings `dock.accepted`

The review of `dock.look` on 2026-12-12 found these points. They stay as they are, because they do not block normal use (operator rule: product before hardening).

- `set_look.lucide_shape_only`: `setLook` stores a Lucide name that is not in the list. The picker offers only names of the list. For another name, the panel and the dock draw the default glyph.

- `set_look.remove_race`: a `setLook` that lands at the same time as the Remove of `main` can make a new record (inferred, not seen).

- `looks.queue_untested`: no spec fails when the panel sends a look change with no queue.

- `look.turned_off_flip`: a widget that is off has no registered definition. Thus its tile shows the operator choice, else the default look, and not the look of its definition.

The review of `dock.menu` on 2026-12-14 found these points. They stay for the same reason.

- `menu.gone_slug_wait`: when the widget goes away between Settings… and the detail, the panel waits for the slug until a Back or another open. A reinstall of that slug in this time opens its detail.

- `menu.extra_event`: the script of Electron main sends the event before it looks for the detail. Thus one more event comes up to 250 ms after the detail opens. A Back of the operator in that time opens the detail again (inferred, not seen).

- `menu.loop_after_close`: the loop does not stop when the panel closes. For a slug that never comes, it sends the event for 10 s. Each event shows the Widgets tab and clears the filter (inferred, not seen).
