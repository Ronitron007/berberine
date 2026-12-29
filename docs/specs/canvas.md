# Canvas `canvas`

This spec builds the widget `canvas`. On the canvas, an agent and the operator draw in a 2D mode and in a 3D mode. The operator gave the direction on 2026-12-01. The research is in `docs/explore/canvas-widget/README.md` (`canvas_research`) and in `docs/explore/canvas-widget/build/README.md` (`canvas_build`). This spec uses that research, and it does not repeat the reasons.

## Terms `canvas.terms`

- **Host half:** the file `src/index.ts` of a widget. It holds the state and the actions. It runs in the host.

- **Page:** the folder `page/` of a widget. It runs in the widget window.

- **Record:** one shape or one asset of the Quickdraw store, as plain JSON.

- **Simple input:** the short form of a shape that an agent writes, for example a rectangle with a label. The host half makes records from it.

- **Seed install:** the install of the canvas that the app does by itself at a start.

## The decisions `canvas.decisions`

| Decision | Source |
|---|---|
| The canvas ships as a part of the app. | The operator, 2026-12-01: "Create a widget that ships as part of the app which is this canvas." |
| The canvas is a normal widget. An agent in the modes `create` and `library` could make it. It is not a built-in widget such as `main`. | The operator, 2026-12-01: "canvas is one of the widgets" |
| The 2D mode uses Quickdraw (`@quickdrawjs/react`, MIT). | The operator, 2026-12-01: "lets go with quickdraw and ship it" (`canvas_build.decision.quickdraw`) |
| The canvas also has a 3D mode with three.js. The 2D mode ships first. | The operator, 2026-12-01, answer "Both, 2D first" |
| Each agent call completes with its full result in each window state: shown, hidden, covered, or on another Space. | The operator, 2026-12-01 (`canvas_build.decision.calls_any_window`) |
| The operator can pan and zoom, and in 3D can also orbit. | The operator, 2026-12-01: "give a way to pan for the user" |
| OpenUI stays the program layer of the page. | `widget.ui_sdk_under_openui` |
| The seed install uses the same path as `widget_install`. | Derived from the second decision. `canvas.ship` gives the reason. |

## The widget `canvas.widget`

- The slug is `canvas`. The title is "Canvas".

- The window defaults are `{ layer: 'normal', width: 960, height: 640, resizable: true }`.

- The state has these fields:

| Field | Content |
|---|---|
| `mode` | `2d` or `3d` |
| `board` | The records of the 2D mode |
| `scene` | The units and the parts of the 3D mode (`canvas.three`) |
| `view` | The camera of the 3D mode, and the layout (`single` or `quad`) |

- The source folder is `deepwidgets/mcp/widget/seed/canvas/`, next to the widget template. It has `src/index.ts` and `page/`, as an agent folder has.

## The calls of the 2D mode `canvas.board`

The calls are actions of the widget. An agent uses `widget_call {slug: "canvas", action, args}`. The operator uses the same actions through the page.

| Call | Kind | Args | Result |
|---|---|---|---|
| `mode` | mutation | `{ mode }` | The new mode |
| `add` | mutation | `{ elements }`, a list of simple input | The ids that the call added |
| `set` | mutation | `{ elements }`, simple input or records | The number of records |
| `update` | mutation | `{ changes }`, each with an `id` and the fields to change | The ids that the call changed |
| `remove` | mutation | `{ ids }` | The ids that the call removed |
| `clear` | mutation | `{}` | Nothing |
| `get` | query | `{ assets? }` | The records |
| `tree` | query | `{}` | One line for each shape |
| `guide` | query | `{}` | The text of the simple input, the colors, and the coordinates |
| `view` | mutation | `{ focus? }`, a list of ids | The number of shapes that the window shows |
| `sync` | mutation | `{ put, removed }` | Only the page calls it, with the edits of the operator |

Simple input has these fields: `type`, `id`, `x`, `y`, `width`, `height`, `angle`, `text`, `label`, `color`, `fill`, `from`, `to`, `points`, `fontSize`, `strokeWidth`, and `strokeStyle`.

- `type` is one of `rectangle`, `ellipse`, `diamond`, `triangle`, `hexagon`, `star`, `cloud`, `text`, `note`, `arrow`, `line`, and `freedraw`.

- An arrow names the ids of its two shapes in `from` and `to`. The host half routes the arrow between them.

- `color` and `fill` take a hex value or a color name. The host half gives the nearest color of Quickdraw.

- When `update` moves a shape, its label and its arrows move with it.

- `view` moves the board of the operator to the named elements. With no `focus`, it shows the whole board. The state keeps the box and a count, and the page moves one time for each count.

## Calls in each window state `canvas.any_window`

- The host half does all the work of each call. It makes the records with `zod` only. The page converts nothing.

- A call returns its full result at once. `get` holds the new records at once. The state of the window has no effect on these results.

- The page is a view. When it runs, it shows the records of the state. After an Open, it shows the records with no input from the operator.

- An edit of the operator goes to the state through `sync`, 300 ms after the last change. `widget_changes` gives `by: user` only for these edits. A call of an agent gives the id of the agent.

## The page of the 2D mode `canvas.page`

- The page uses the standard page template of `library_template`. One component of the library shows the Quickdraw editor in the whole window.

- The watermark of Quickdraw is off (`watermark: false`). The app keeps the MIT notice of Quickdraw.

- The page bundles the fonts of Quickdraw.

- The page policy does not permit `blob:` images. The page reads an image that the operator adds with a `FileReader`, as a `data:` URL.

- The page draws only when a record changes, or when the operator moves the view (`canvas_build.spike_throttle`).

- The records of an agent do not go into the undo history of the operator.

## The kit `canvas.kit`

- `@quickdrawjs/react` and `@quickdrawjs/core` join the kit core. The app carries them, so the seed install needs no network.

- The core changes only with the app (`kit.core`). An agent page can also import the two packages.

## The ship `canvas.ship`

- At each start of the desktop app, the host checks the seed record `<profile>/deepwidgets-seed-widgets.json`.

- When the record does not name `canvas`, the host installs `deepwidgets/mcp/widget/seed/canvas/` through the path of `widget_install`, with all the gates and the render check. Then it adds `canvas` to the record.

- At the first start, the canvas starts minimised, in the dock. No window of a default widget opens by itself (`setup_flow.default_widgets`).

- When the operator removes the canvas, the record still names it. So the canvas stays removed.

- When the seed install fails, the host writes one log line, and it does not add `canvas` to the record. The next start tries again.

- When the host cannot read the seed record, or the record has no list, the host writes one log line. It installs no seed widget at this start. Else each widget that the operator removed would come back.

- The seed install runs when the mode `create` is off, because the app does it, not an agent.

- Reason for the path of `widget_install`: a folder that the app copies into the profile does not load by itself. It also needs the profile dependency, the bundle entry, and the link in `node_modules`. `widget_remove` needs them too. The path of `widget_install` makes all of them, so the canvas is the same as a widget of an agent.

## An update of a shipped widget `canvas.ship.update`

- A seed widget is a widget that the app installs from its folder `widget/seed/<slug>/`. This part is for each seed widget, not only for the canvas.

- Each install writes the source hash into the install record of the widget, `berberine-widget.json`. The source hash is one hash of the path and the content of each file in `src/` and `page/`. It leaves out `node_modules` and hidden files.

- The installer reads the hash before the gates run. Thus a file that changes during an install gives a different hash at the next start.

- At a start of the desktop app, the host installs a seed widget again in two cases. In the first case, the hash in the record is not the hash of the seed folder in the app. In the second case, the page is stale (`skins.old_pages`).

- A record with no hash is from an older app. The host installs that widget again, one time. This replaces the rule for a widget with no stored output types (`contract.existing`).

- The rules of `skins.old_pages` stay. A seed widget that the operator removed stays removed. A widget that an agent installed from another folder stays as it is.

- The host looks at a seed widget and installs it in one turn of the install queue. Thus no Remove and no install of an agent can come between the two. This is the rule since [Ronitron007/berberine#645](https://github.com/Ronitron007/berberine/pull/645). Before, a Remove during an update waited, and then the update put the widget back.

- The install keeps the state, the notes, the window data, and Turn off, as each install does.

- When the new install fails, the old version stays, and the next start tries again.

- The new version gets the state that the old version stored. Thus a change of a seed widget must read the old state. No gate checks this today.

- Reason: from 0.3.12 to 0.3.13, the source of the canvas changed and the page shell did not. The page was thus not stale, and a rule for only that change carried the new version.

## The host half with packages `canvas.host_packages`

- The 3D mode measures the contact between parts in the host half, with `three` and `three-mesh-bvh`. Both ran in plain Node in a spike (`canvas_build.spike_contact`).

- Today the host half can import only `zod` and `deepwidgets:widget`. This spec lets the host half import the kit core and the kit extras. The bundle step puts the package code into `index.js`.

- `three` and `three-mesh-bvh` join the kit core.

## The 3D mode `canvas.three`

- The calls are those of the contract `canvas_build.contract`. They are `mode`, `set`, `add`, `update`, `remove`, `clear`, `view`, `select`, `get`, `tree`, `guide`, and `measure`.

- The parts are `box`, `cylinder`, `cone`, `capsule`, `sphere`, `torus`, `rod`, and `array`.

- `measure` runs in the host half. It gives the parts on the ground, the floating groups with the nearest part and the gap, and the touching parts. It uses the two-pass method of `canvas_build.spike_contact`.

- `measure` stops after 1 s and gives `complete: false`, because the watchdog stops the host after 2 s.

- The page draws the parts with three.js, with the axes and a ground grid. The operator orbits, pans, and zooms. The toolbar has Reset view, the presets ISO, Front, Right, and Top, and Single or Quad.

- When the operator stops a move of the camera, the page writes the camera to `view`, 300 ms later.

## Open points `canvas.open`

- `canvas.open.arrow_binding`: Quickdraw 0.3.0 has no arrow binding. An arrow follows a moved shape only after the host half routes it again. It stops at the box of a diamond or an ellipse.

- `canvas.open.svg_export`: Quickdraw 0.3.0 has no SVG export.

- `canvas.open.covered_view`: a covered window draws nothing until it shows. The results of the calls do not depend on it.
