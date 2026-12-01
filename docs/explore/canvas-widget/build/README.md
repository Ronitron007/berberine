# Canvas widget: refined shape `canvas_build.research`

This folder is the research record behind `docs/specs/canvas.md`. The spike scripts are records, not tools. Their paths use the placeholders `<repo>` (the repository root) and `<work>` (the session folder of the spike), so they do not run as they are.

Date: 2026-12-01. Repo at main `f1d069f850`. Look Before You Build record for the build of the built-in `canvas` widget. No code written. Earlier research: `docs/explore/canvas-widget/README.md` (`canvas_research`).

Labels: "verified" = I ran it or read it. "agent-read" = a research agent read it. "inferred", "a guess".

## Inputs read

- `docs/specs/product-direction.md`, `docs/explore/reviews/future-of-ui-verdict.md`, `docs/tasks/README.md`, `docs/specs/react19.md`, `docs/plans/react19.md`. verified (read).
- Open PRs on 2026-12-01: #179 `wm.screenshot` (`widget_screenshot`), #180 `react19.move`, #187 `wm.pill`, #192, #166, #164. verified (`gh pr list`).
- Repo anatomy: Explore agent report (in the session). Package and MCP facts: `stack/notes.md` (agent-read, with its own spikes).

## Facts that shape the build

| Fact | Source |
|---|---|
| A third built-in needs: 6 package files, `BUILT_IN_WIDGET_FOLDERS`, the `web` template list, `apps/cli/package.json`, `tsconfig.host.json`, `deepwidgets/trim/rows.host.txt`, a third Vite input, `PROFILE_BUNDLES` in the smoke | agent-read, lines in its report |
| Own page for a built-in with a floating window: smallest change is in `widgetUrl` (`apps/desktop/src/deepwidgets-origin.ts:57-62`), map the slug to `/widget/canvas.html?slug=canvas`. No route change | agent-read |
| `WidgetDef.window` gives default `width`, `height`, `resizable` for a registration. A slug takes them only when it has no window record | agent-read (`deepwidgets/widgets/src/index.ts:245-257, 1203-1211`) |
| Action handler: `(args, w)` with `w.state`, `w.update`, `w.signal`. Async allowed. `timeoutMs` default 5 s, settable. Mutations queue one at a time per slug. Queries skip the queue | agent-read |
| The watchdog kills the host when widget code stalls 2 s synchronously | agent-read (`watchdog.ts:37`) |
| No size limit on args, result, or state in the runtime | agent-read |
| MCP results are text only (`toolOk`). `WidgetAction` has no description field. An agent learns an action from its arg schema only | agent-read |
| PR #179 adds `widget_screenshot` in mode `interact`: an MCP `image/png` of the page of one widget window, by `capturePage`. Hidden window gives `window-hidden`. CLI host gives `screenshot-unavailable` | verified (read the PR body) |
| A page mounts today with `mountWidget({catalog, child})` and an OpenUI program. `main` uses a 5-line pass-through program and its own React components. No `useWidget` yet. React 18.3.1. No `@ui-sdk/*` | agent-read |
| The product direction says: no OpenUI, React 19, `mountWidget({render})` + `useWidget`. Not on main yet | verified (read) |
| `three` is allowed as an import in the shell, not in widget-kit (`tools/widget-kit-imports.mjs`) | agent-read |
| three r187 (0.187.0, MIT). `three.module.js` imports `three.core.js`. WebGL2 only, throws with no context. No eval, Worker, wasm, or blob in core | agent-read |
| `@react-three/fiber` 9 needs React 19. It adds about 400 KB | agent-read |
| three-mesh-bvh 0.10.0, MIT. `intersectsGeometry`, `closestPointToGeometry`. Main entry needs no Worker | verified (installed, read d.ts, ran) |
| roughjs 4.6.6 (no release since 2023), perfect-freehand 1.2.3, @dagrejs/dagre 3.1.4, all MIT. elkjs is EPL/GPL and 1.65 MB | agent-read |
| MCP image cost depends on pixels: `ceil(w/28) x ceil(h/28)` tokens. Keep a picture near 1024 px | agent-read |

## Spike: true contact check `canvas_build.spike_contact`

Folder: `spike-contact/`. The harness page of `canvas_research` plus three-mesh-bvh. Ran on the 14 saved scenes of the bakeoff.

Method: precise boxes (`setFromObject(mesh, true)`). Pass one tests each near pair with `intersectsGeometry` and joins the parts into groups. Pass two measures the gap with `closestPointToGeometry`, only between different groups and only within 2% of the scene size. A part on y = 0 joins the ground. A group with no path to the ground is a floating group, and the report gives its nearest part and the gap.

Results (verified, ran it):

- The old box check gave up to 49 `overlap` flags a scene. The new check gives 0 or 1 floating group a scene.
- Each flag is real: `code-bike-sonnet` v0 saddle 3 mm above the seatpost (v1 has none). `dsl-bike-opus` v0 and v1: the left crank and pedal touch nothing, gap 10 mm. `dsl-bike-sonnet`: the chainring touches nothing, gap 2 mm. `code-bike-opus` v1: the rear fender touches nothing, gap 2.5 mm, and the fix round made that defect.
- No run and no judge had found the crank, the chainring, or the fender defect.
- Time: every parts-list scene 15 to 220 ms (51-part bicycle 95 ms). Code scenes 2 to 395 ms, one at 2.75 s (dense tori).
- First form (no two-pass, reach 25%): up to 19 s. So the two-pass order matters.
- three r170 and three-mesh-bvh run in plain Node 24, no browser: intersect and gap are right on a 3-part test, 217 ms cold. verified (`spike-contact/node-check.mjs`). So the check can run in the host half of the widget.
- `closestPointToGeometry` gives the second point in the frame of the second geometry. verified (world distance matched in every unscaled scene).

Limits: 14 scenes, two objects. Not tested above 51 parts. A pathological scene can pass 2 s, which is the watchdog limit, so the check must yield and stop at a time budget.

## Refined shape `canvas_build.shape`

Derived from the operator's words (built-in, 2D and 3D modes, basic helpers) and the evidence. A proposal until the operator confirms it.

| Part | Shape | Why |
|---|---|---|
| Package | `deepwidgets/widget-canvas`, slug `canvas`, floating window, default 720 by 560, resizable | Built-in anatomy. 320 by 300 is too small for a 4-view sheet |
| Page | Own Vite entry `canvas.html` in the shell. Plain three.js, no react-three-fiber | R3F needs React 19 and adds 400 KB |
| State | One document: `mode`, a 3D parts list, a 2D item list, `view` | "One action, two doors": the agent and the user use the same actions |
| 3D format | The parts list of the spike: box, cylinder, cone, capsule, sphere, torus, `rod`. Add `group` and `array` (line, radial). Keep `pos` and `rot`. Drop `sit` | Models used `rod` for 66 of 120 parts, `rot` for 2, `sit` for 0. Spokes took 30+ rods, and the code runs wrote loops |
| 2D format | Item list drawn as SVG: rect, ellipse, line, arrow, path (points), text, group. Board coordinates, origin top left | Models write these well. SVG is crisp and needs no library |
| Edit actions | `set` (whole scene), `add`, `update`, `remove` by id, `clear`, `mode` | Small edits without a resend |
| Helper: guide | A query that returns the format and the conventions | `WidgetAction` has no description field |
| Helper: tree | A query: one line per part | Blender MCP and threejs-devtools-mcp do this |
| Helper: measure | A query: precise boxes, on-ground parts, floating groups with nearest gap, touching list. 2D: boxes, overlaps, items off the board | 5 of 8 runs asked for it. The spike shows it works |
| Helper: view | An action: single or quad view (ISO, FRONT, RIGHT, TOP), focus on parts, labels on or off. The page always draws axes and a ground grid with the cell size. 2D: ruler grid with numbers, id labels | LayoutVLM and SceneAssistant gains. Labels hid small parts in the spike |
| Picture | The agent calls `widget_screenshot` (PR #179). The canvas adds no image path | One screenshot tool for every widget |
| User | Orbit, zoom, pan. Click a part to select it. The selection is in the state | The agent can read what the user points at |

Deferred, with the reason:

- Extrude, lathe, loft, tube shapes: not basic. The judge's most common defect was low detail, so these come next.
- Auto-layout 2D modes (dagre), hand-drawn look (roughjs), pen strokes by the user, raster paint, generated meshes: not basic.
- Undo and history: not basic.
- A software path when WebGL is missing: three has none but `SVGRenderer`. The 3D mode shows a notice. `measure` still works, because it runs in the host.

## Conflicts for the operator `canvas_build.conflicts`

- The direction says no OpenUI. Main still mounts every page through OpenUI, and the removal unit has not started. A canvas built now mounts like `main` (a pass-through program) and moves with `main` in that unit.
- The picture path needs PR #179, which is open.
- PR #180 (`react19.move`) is open and touches the shell. A new shell entry and a new shell dependency will conflict with it in `package.json` and the lockfile.

## The canvas as a normal widget `canvas_build.create_path`

Operator direction, 2026-12-01: the canvas is one of the widgets, not a built-in mounted like `main`. Question: what calls drive it, and can the system on main create a widget that offers them.

The calls: `contract.md` in this folder (`canvas_build.contract`). No new MCP tool. The agent uses `widget_call {slug:"canvas", action, args}`.

### Create-path facts (agent-read, lines in the session report)

- `widget_install` takes `{dir}`, an absolute folder. So the agent needs file access on the PC.
- The host half may import only `zod` and `deepwidgets:widget`. No npm package, no kit extra.
- A page may import kit extras. Only the operator adds an extra (`kitAdd` of `main`). No MCP tool does.
- Data reaches a page component as props from the OpenUI program through `Query`.
- The render check: hidden window 320 by 300, waits for `window.__dw.state === 'ready'`, no special case for WebGL.
- No path ships a widget made the `widget_install` way with the app. The boot adds only workspace bundles of the `web` template.

### Spike: an Opus agent created the canvas through the real gates

Folder: `create-spike/` (widget in `create-spike/canvas`, each tool answer in `create-spike/answers`). Fresh `DSH_HOME`, main `f1d069f850`.

Results (the agent ran them; I checked the file list and two screenshots):

- Possible on main today, with one condition: the kit has the extras `three`, `@types/three`, `three-mesh-bvh`.
- Every call of the contract works on the desktop app. On a CLI host, 3D `measure` gives `stale:true`, because the page computes it.
- 12 installs: 10 passed, 2 refused (a lint type error in the host half, a `page-types` error in the page). The render check passed on every desktop install, with no warning. An install takes 8 to 9 s.
- WebGL in the real window: ANGLE Metal, WebGL 2.0.
- What the system forced: three.js, the BVH, and the 3D `measure` live in `page/`. The page stores the report with a page-only mutation, and `measure` returns it. The page put the `toolProvider` of the core into a React context to call actions with computed args.
- User camera controls added on the operator's request: orbit, pan, zoom, presets, reset, Single or Quad, 2D pan and zoom. Checked with CDP input events, not with a real trackpad. The camera goes to the state through `view`.
- Mate cup test (photo from the operator): 13 parts, 19 after arrays, drawn only with `widget_call`. `measure`: no floating group. One fix round: the straw went through the wall.

Problems found:

- The format has no lathe and no hollow body. The cup is stacked solid cones.
- `measure` in the page took about 38 s on the cup and froze the window. Pair pruning by boxes plus `maxThreshold` at the tolerance gives 0.5 s in Node with the same result. That fix is not installed.
- three-mesh-bvh 0.9.18 (the version the kit got) gives wrong distances on later measures when the other geometry has `boundsTree` set. Leaving it unset fixes it.
- After an agent `view`, the page wrote back a camera that differs by about 2.5 degrees. Not traced.
- The agent's first desktop run did not set `DSH_DESKTOP_USER_DATA_DIR`, so it used the default dev Electron user-data folder.

### Gaps in the system for this widget

1. A kit extra needs the operator. An agent cannot add `three`.
2. The host half cannot import a package, so a heavy query must run in the page, and it answers only while the window is open.
3. No picture goes back on main (PR #179 is open).
4. No path ships such a widget with the app.

## Open-source alternatives to tldraw `canvas_build.alternatives`

Survey: `tldraw-alternatives/notes.md` (agent-read: npm registry, `gh api`, grep of the package files).

| Rank | Candidate | Licence | Port effort |
|---|---|---|---|
| 1 | Excalidraw 0.18.1 | MIT | Small to medium. Ported in a spike, see below |
| 2 | Quickdraw `@quickdrawjs/react` 0.3.0 | MIT | Small. 4 months old, no bound arrows, no SVG export, image import uses `blob:` |
| 3 | tldraw 5.6.2 | Custom, needs a key | The licence rules it out |
| 4 to 6 | Leafer, Fabric.js, Konva | MIT | Large: engines, no editor |
| 7 | xyflow | MIT | Node graphs, not a whiteboard |
| 8+ | BlockSuite, Plait, Drauu, AntV | MIT or MPL | Large or stale |

## Spike: Excalidraw as a normal widget `canvas_build.port_excalidraw`

Folder: `port-excalidraw/` (widget in `port-excalidraw/board`, answers, shots). Main `f1d069f850`, fresh home. The agent ran it; I checked the file list.

- Works through the real gates. One kit extra: `@excalidraw/excalidraw@0.18.1`. 254 lines host half, 231 lines page. 5 installs, 1 refusal (`page-types` has no `vite/client` types for `import.meta.glob`). Page build 8.9 MB. Install 12 to 16 s.
- Agent calls: `add` (simple input: shapes with labels, text, arrows between ids), `set`, `update`, `remove`, `clear`, `tree`, `get`, `guide`.
- The host half cannot import Excalidraw. Agent input waits in `pending`. The page converts it and writes back with a page-only mutation. So agent input lands only while the window runs.
- User edits come back to the state (400 ms debounce). `widget_changes` marks them `by: user`, and also the page's own write-back.
- Blocked or degraded by the page policy: fonts (fixed in the page by bundling the woff2 files), image resize (`blob:` blocked), SVG export font subset (`new Function` blocked), Browse libraries (`window.open` denied).
- Open bugs: an agent `update` that moves a shape leaves its label and arrows behind. A deleted id stays taken.

## Spaces: why the window came to the front `canvas_build.spaces`

Operator report, 2026-12-01: the widget was on another macOS Space. The agent seemed unable to drive it, and the window came to the front.

- verified (read `apps/desktop/src/deepwidgets-windows.ts:320-447`): the app never calls `show()`, `focus()`, or `moveTop()` on a widget window. It only calls `showInactive()` after a load. A `removed` frame destroys the window, and the next `added` frame makes a new one.
- verified (read `:342`): widget windows do not set `backgroundThrottling: false`. The render check window does.
- Agent report: pan and zoom input worked only after it turned off background throttling from Electron main, over the inspector. It restarted the app once after the app quit.
- inferred: a window on another Space counts as hidden for Chromium, so the page stops its animation frames and slows its timers. The host still takes the agent's calls, but the page does the drawing and the conversion, so nothing shows until the window runs again.
- inferred: the window came to the front when the app or the widget made a new window. macOS opens a new window on the Space in front. The restart of the app does this for every widget window.
- not verified: whether the agent also called `show()` or `focus()` over the inspector. `main-js.mjs` does not save the expressions it ran.

## Operator decision: agent calls do not wait on the window `canvas_build.decision.calls_any_window`

2026-12-01, the operator's words: "ideally every agent call should get thru irrespective of it was hidden or not and that should be the de-facto case."

- Rule: an agent call completes, and returns its full result, whether the widget window is shown, hidden, covered, or on another Space.
- Both spikes break it today. In the canvas spike, 3D `measure` is computed by the page. In the Excalidraw port, agent input waits in `pending` until the page converts it.
- Ways to meet it, not decided:
  - The host half does all work that a call result needs. Today the host half imports only `zod`, so this needs either hand-written logic or kit packages in the host half (a system change in `deepwidgets/mcp/src/creation.ts`).
  - The page is only a view. It catches up when it runs again. `backgroundThrottling: false` on widget windows (`apps/desktop/src/deepwidgets-windows.ts:342`) would let it catch up while covered or on another Space, at a cost in CPU and GPU for windows that nobody sees.
- The Quickdraw port spike tests the host-half route and the hidden and covered cases.

## Spike: Quickdraw as a normal widget `canvas_build.port_quickdraw`

Folder: `port-quickdraw/` (widget in `port-quickdraw/quickboard`, answers, shots, `main-expressions.log`, `reuse.txt`). Main `f1d069f850`, fresh home. The agent ran it on a CLI host and the desktop app; I checked the file list and the expression log.

- Works through the real gates. Kit extras `@quickdrawjs/react@0.3.0` and `@quickdrawjs/core@0.3.0`. React peer `>=17`, fits 18.3.1. 2 installs, no refusal, no fence warning. Page build 952 KB. Install 7.6 s on the desktop app.
- Every agent call is complete in the host half: the records are plain, so the host builds them with zod only and routes the arrows. 441 lines host half, 181 lines page.
- Meets `canvas_build.decision.calls_any_window`: with the window hidden, 6 calls in 4 to 28 ms; with it covered (default throttling, page hidden, no frames), 4 calls in 5 to 19 ms. `get` held the records at once. The board showed them after Show.
- `widget_changes` marks only real user edits `by: user`. Agent writes carry the agent id.
- An agent `update` that moves a labeled shape moves the label and its arrows.
- Gaps: no SVG export in 0.3.0. Image import needs a 58-line patch (`blob:` blocked). Arrows have no binding, so they follow a moved shape only after the host round trip, and they stop at the bounding box of a diamond or an ellipse. Arrow labels overlap the line. One color per shape (12 color ids).
- Pan, zoom, and drags by input events still need frames. While the window is covered, nothing draws. The agent turned throttling off for those tests and back on (logged).

## The two ports side by side `canvas_build.ports_compared`

| | Excalidraw 0.18.1 | Quickdraw 0.3.0 |
|---|---|---|
| Calls work while the window is hidden or covered | No: input waits in `pending` | Yes |
| Where agent input becomes elements | The page | The host half |
| Page build | 8.9 MB | 952 KB |
| Fonts | Shim in the page | Bundled, no shim |
| Bound arrows | Yes, for the user. An agent move leaves them behind | No binding. The host routes them again |
| SVG export | Yes, fonts not subset | None |
| Image import | Works, resize degraded | Needs a patch |
| Maturity | Large, stable, yearly releases | 4 months, 6 versions |
| `by: user` on page write-back | Yes (wrong) | No |

System changes both ports point to:

- `blob:` in `img-src` of the widget page policy.
- A page public folder, or `font-src 'self' data:`.
- `backgroundThrottling: false` on widget windows, so a covered or hidden view catches up.
- Kit packages in the host half, for work that needs a package.
- The page route writes `caller: 'user'` for every page call. A page needs its own author.

## Spike: what a page costs when nobody sees it `canvas_build.spike_throttle`

Folder: `spike-throttle/`. Electron 44.7.0, M1 Pro, a window that was never shown, 6 s samples. verified (ran it, `result-hidden.txt`).

| Page | Frames/s | Renderer CPU | GPU process CPU |
|---|---|---|---|
| Static WebGL, drawn once | 0 | 0% | 0% |
| Empty animation-frame loop | 120 | 0.5% | 0.2% |
| WebGL loop, redraw each frame | 120 | 1.2 to 1.4% | 2.2 to 2.6% |
| 10 ms timer | 0 | 0.1% | 0% |

- The numbers are the same with `backgroundThrottling` on and off, because a window that was never shown counts as visible to its page.
- So a page that draws only on change costs nothing when idle. The cost comes only from a page that runs a loop all the time. A real three.js scene costs more than a clear.
- Not measured: a window that was shown and then hidden or covered. My try to show a window off screen failed: macOS moved it on screen, and the script destroyed it at once.

## Operator decision: tldraw `canvas_build.decision.tldraw`

2026-12-01. First "lets choose the more stable package and ship it", then "I think tldraw is the right way to go". The later words win.

- verified (read `LICENSE.md` of `tldraw/tldraw`, 2026-12-01): use in a Production Environment needs a trial or commercial licence key. Development use is permitted. The software checks the key, shows a watermark by licence type, and "may collect and transmit usage data". Do not interfere with the key check.
- verified (`npm view tldraw@5.6.2`): React peer `^18.2.0 || ^19.2.1`. It fits the kit core (18.3.1) and React 19.
- Open for the operator: which key the app ships with.
- Not yet spiked: tldraw as a widget (assets and fonts under the page policy, IndexedDB, whether the key check needs the network, which the policy blocks).

## Operator decision: Quickdraw, and ship it `canvas_build.decision.quickdraw`

2026-12-01, the operator's words: "lets go with quickdraw and ship it". This replaces `canvas_build.decision.tldraw`. The operator asked first whether Quickdraw needs a licence like tldraw's.

- verified (npm and the GitHub `LICENSE`): Quickdraw is MIT. No key. No network call in either package (grep of the installed code). The watermark link turns off with `watermark: false`. The app must keep the MIT notice.
