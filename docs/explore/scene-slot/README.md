# A 3D scene in a Slot `scene_slot`

Status: spike, 2026-12-23. The operator asked for it. Nothing here ships in the app.

## Goal `scene_slot.goal`

An agent draws a 3D scene in a widget through the Slot contract. The renderer is [threejs-lang](https://github.com/jaibhasin/openui/blob/feat/threejs-lang/packages/threejs-lang/README.md), at commit `02a8fbee`. The spike then compares its time with the time of the widget `visualizer-3d-v2`.

## The interface `scene_slot.interface`

The widget has two slots. Each one uses the same actions: `draw`, `edit`, `open`, `drop`, `seen`, and `get`.

| Slot | Language | Who checks a drawing |
|---|---|---|
| `scene` | OpenUI Lang with the catalog of threejs-lang | The widget, with the parser of threejs-lang |
| `main` | OpenUI Lang with the catalog of the shell | `ctx.slot`, unchanged |

- `ctx.slot` has one catalog for each runtime. It refuses a `Figure`. Thus the widget wraps the stock actions and handles the slot `scene` itself.

- `draw` and `edit` of the slot `scene` take `partial: true`. It means that more text follows. The page draws the parts that are complete.

- `stop` ends a partial drawing. The page keeps the parts that it has. A later partial `draw` of that name is refused.

- A port of the widget is a variable in the scene, such as `$explode`. A control in the slot `main` moves it.

- The page keeps one renderer for a drawing. A new rev changes the scene in place.

## The comparison `scene_slot.comparison`

Performance means elapsed time. Each case runs in the two renderers, on the same computer, canvas size, and three.js release (r187).

| Case | Object |
|---|---|
| `simple` | A table of 5 parts |
| `complicated` | `scenes/v12.json` of the visualizer, 86 parts, with no timeline |
| `stopped` | `complicated`, with the model text cut at 50% |

One script writes the two programs from the same part list. A check compares the world box of each part in the two scenes. The benchmark is invalid when they differ.

The measures are the time to the first part, the time to the full object, the work of the main thread, and the time of one frame. The text arrives at the speed of a recorded Opus reply of the threejs-lang repository.

## Limits `scene_slot.limits`

- threejs-lang has no timeline, no `verify`, and no lessons. The comparison leaves them out.
