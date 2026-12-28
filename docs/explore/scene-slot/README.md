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

The measures are the time to the first part, the time to the full object, the work of the main thread, and the time of one frame. The text arrives at the speed of a recorded Opus reply of the threejs-lang repository, 113 tokens in one second.

## The result `scene_slot.result`

threejs-lang shows an object earlier, because it draws while the text arrives. Its engine is not faster. With the whole text there and no opening animation, the visualizer is ready first.

Each value is a median. The brackets give the range. The file `results/2026-12-23T09-47-04-869Z.json` holds each run. An Apple M1 Pro ran them in Chrome 159, at 900 by 600 points with a pixel ratio of 2.

### The text arrives at the speed of a model `scene_slot.result.stream`

| Case | Measure | threejs-lang | Visualizer | Runs for each side |
|---|---|---|---|---|
| `simple` | First part | 0.35 s (0.31 to 0.36) | 2.48 s (2.48 to 2.49) | 7 |
| `simple` | Full object | 2.01 s (1.98 to 2.01) | 3.14 s (3.14 to 3.15) | 7 |
| `complicated` | First part | 3.4 s (3.3 to 3.4) | 45.1 s (45.1 to 45.1) | 5 |
| `complicated` | Full object | 39.7 s (39.7 to 39.7) | 47.9 s (47.8 to 47.9) | 5 |
| `stopped` | Parts on the screen | 40 of 86 | 0 of 86 | 5 |

- The limit is the speed of the text. The program of threejs-lang for the V12 has 4485 tokens, and the JSON has 5069.

- The visualizer needs the whole JSON. The cut JSON does not parse, so the scene from before stays on the screen.

- The first part of the V12 comes after 3.4 s, because the `Figure` line names all 86 parts before the first part.

### The whole text is there at the start `scene_slot.result.whole`

| Case | Measure | threejs-lang | Visualizer | Runs for each side |
|---|---|---|---|---|
| `simple` | Full object, as it ships | 233 ms (225 to 243) | 716 ms (707 to 724) | 10 |
| `complicated` | Full object, as it ships | 240 ms (233 to 249) | 2849 ms (2840 to 2855) | 10 |
| `simple` | Full object, no opening animation | 93 ms (86 to 100) | 44 ms (30 to 46) | 10 |
| `complicated` | Full object, no opening animation | 102 ms (88 to 106) | 54 ms (48 to 57) | 10 |
| `complicated` | One frame in a drag | 6.1 ms (5.4 to 6.4) | 6.0 ms (4.9 to 6.6) | 5 |
| `complicated` | Frames in 2 s with no input | 0 | 120 | 5 |

- The limit of the visualizer, as it ships, is its opening animation. The parts grow one after the other for up to 2.9 s.

- The first scene after an install of a new shader is slow in threejs-lang. Three early runs with an empty shader cache took 0.5 s to 0.7 s, and the browser compiled shaders for most of that time.

- A frame in a drag shows no measurable difference.

### What the numbers do not say `scene_slot.result.scope`

- The test sends the text to the renderer in the page. It runs no model, and it leaves out the host, the labels, and the React page.

- An agent that uses MCP sends a drawing in tool calls, and a tool call arrives whole. Thus the object grows with each call and not with each token. A partial call to the open widget took 73 ms to 341 ms, 8 calls in one run.

- The JSON of the test has no empty fields, which helps the visualizer. The same scene with each field of its schema has 20499 characters, and not 12551.

- threejs-lang works while the text arrives. It used the main thread for 6.7 s of the 40 s of the V12. The visualizer used it for 1.5 s in total.

## The review `scene_slot.review`

Codex reviewed the spike with the model `gpt-5.6-luna`, in read-only mode. It gave eight findings.

- Five were correct, and the spike has their fixes. The host now refuses a program with no `root` and an unknown `$` variable. A late `seen` writes nothing. The benchmark stops when a run does not finish or when the boxes differ. The recorded runs pass these new checks.

- Three were not correct. A stop keeps the parts in each of the 5 runs. The different length of the two texts is a part of the measure. The two sides can run at the same time in the long streams, because the visualizer adds 2851 ms after its text, and it needs 2849 ms alone.

No second review looked at the fixes.

## Limits `scene_slot.limits`

- threejs-lang has no timeline, no `verify`, and no lessons. The comparison leaves them out.

- `shown: true` says that the page has the rev and that the language gave no error. It does not say that pixels are there.

- The parser of threejs-lang sends usage events to PostHog when it runs in Node. `build-vendor.mjs` takes this out.

## Commands `scene_slot.commands`

`OPENUI_SRC` is a checkout of the openui repository at `02a8fbee`. `WORK` is a folder where npm installed `esbuild`, `three@0.187.0`, `zod`, `playwright-core`, and `gpt-tokenizer`.

```bash
OUT=widget node build-vendor.mjs
node --no-warnings --test scene.test.mjs
node --no-warnings bench/run.mjs
python3 bench/summary.py results/<file>.json
```

With `OUT=widget`, `build-vendor.mjs` writes the bundles of the spike in `widget/page/vendor/` and `widget/src/vendor/`. Git ignores them. With no `OUT`, it writes the bundles of the seed widget `berberine/mcp/widget/seed/scene-slot/`. Then copy `widget/` to `~/berberine-widgets/scene-slot/` and call `widget_install` with that folder.
