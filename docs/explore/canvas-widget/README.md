# Canvas widget research `canvas_research`

This folder records research for a canvas widget. The goal is a built-in widget with a canvas where a model draws 2D images and builds 3D scenes. The research is from 2026-12-01, with the repository at `main` `f158c36f14`. This file decides no design.

Each claim has a label.

- "verified" means that the session ran the thing or read the primary source.

- "agent-read" means that a research agent read the source through a page-to-text tool. The session did not check the numbers against the PDF files.

- "inferred" is a conclusion.

- "a guess" has no check.

## Files `canvas_research.files`

| File | Content |
|---|---|
| `clicky.md` | heyClicky and two open forks (`clicky`) |
| `prior-art-3d.md` | Raw notes on 3D prior art, with one URL for each claim (`prior_art_3d`) |
| `prior-art-2d.md` | Raw notes on 2D prior art, with one URL for each claim (`prior_art_2d`) |
| `repo-fit.md` | What the widget system has and does not have (`repo_fit`) |
| `spike/` | The spike: the renderer, the brief, the two scene formats, and the scenes of the 8 runs |
| `spike/bakeoff-montage.png` | The first version and the last version of each run, in one image |

## How heyClicky does it `canvas_research.clicky`

- heyClicky is closed source. Version 1.1.1 (2026-10-23) draws on the screen in 2D and 3D. verified (changelog).

- The format that its model writes is not public.

- The open fork `c0mpli/hellobhai` builds the feature again. The model writes JSON lines, one command on each line. A fixed page renders the commands with three.js for 3D, and with rough.js, dagre, and katex for 2D. The model writes no code and gets no render back. verified (read its prompts).

- a guess: heyClicky works the same way.

## Ways to give a model 3D context `canvas_research.context_3d`

| Way | Evidence |
|---|---|
| Give the convention one time: the up axis, the handedness, the units, the ground plane, and that `pos` is the center | The agent found no paper that measures it. The fork does it. Spike: 8 of 8 scenes were upright and to scale, with no control arm. |
| Give a compact scene tree with one line for each object, and let the model read one object in detail | The Blender MCP servers and `threejs-devtools-mcp` do this. The tree is about 2 KB, and the JSON is about 60 KB. agent-read. Not measured. |
| Give measured numbers back: the box of each part, and automatic checks | Spike: a check found a saddle that floated 5 mm. The picture did not show it. verified. |
| Give rendered views back, with marks: the axes, a ground grid with the cell size, and name labels | LayoutVLM: 58.8 with all marks, 46.0 with no coordinate marks, 52.2 with no name labels. SceneAssistant: preference 65% with visual feedback and 26.8% with none. SceneCraft: constraint score 64.5 with the visual loop and 26.1 with none. agent-read. |
| Give relations and numbers together ("on top of", two end points) | LayoutVLM: 58.8 with relations and numbers, 6.7 with no relations, 41.0 with no numbers. agent-read. Spike: see `canvas_research.spike`. |
| Give a look tool with focus: it frames the parts that the model names, with labels on or off | tldraw `review`, and `look` of ahujasid blender-mcp. agent-read. Spike: in the full view, the labels hid small parts. verified. |

Two results limit the value of a render. A 2026 paper (Render-in-the-Loop) studied models with no extra training. It says that such a model gets only a part of the gain from its own render. In P3D-Bench, visual feedback helped Gemini a small amount (0.715 to 0.745) and did not help GPT-5.5 (0.720 to 0.722). agent-read.

## Tool surfaces that exist `canvas_research.tools`

| Surface | Example | Notes |
|---|---|---|
| Declarative commands (parts, groups, arrays, labels, camera) | The heyClicky forks | No code runs. The commands can stream. The renderer limits the vocabulary. |
| Code that the model writes | Blender MCP (`execute_blender_code`), three.js, OpenSCAD | P3D-Bench: OpenSCAD code runs about 100% of the time, and the others 83% to 94%. agent-read. |
| Small setters and one tool that runs code | `threejs-devtools-mcp` (`set_*`, `run_js`), Unity MCP | agent-read |
| Generative 3D as one tool | Meshy and Tripo (cloud, paid), TRELLIS.2 (local, 24 GB GPU) | The result is a mesh, not parts that the model can edit. agent-read. |
| 2D element JSON | The tldraw agent kit (`create`, `update`, `pen`, `review`), the Excalidraw MCP servers | tldraw sends a screenshot and a shape list with each request. The official Excalidraw server sends no image. agent-read. |
| 2D with no coordinates | The rows mode and the diagram mode of `hellobhai`, plots from expressions | dagre does the layout. verified (read the prompt). |
| SVG | The Miro MCP compares the SVG of the model with the board | SketchAgent strokes on a labeled grid match direct SVG on recognition (0.23/0.44 and 0.23/0.43). agent-read. |
| Raster paint | The edit call of an image model: with a mask (OpenAI), or with a prompt only (Gemini). Local: Qwen-Image-Edit, FLUX Kontext dev | A cloud call costs money. The agent found only one small demo of an LLM that paints with brush strokes. agent-read. |

## Fit with the widget system `canvas_research.repo_fit`

`repo_fit` has the details and the lines. A read-only agent verified them.

- A widget page can run WebGL. The Content-Security-Policy does not stop it, and no file sets a GPU switch.

- Gap: an MCP tool result is text only. No tool returns an image, and nothing captures a widget.

- Gap: `three` is not in the kit core. inferred: an extra can add it.

- Gap: the policy does not permit WebAssembly or `blob:`. Thus manifold-3d, replicad, and OpenSCAD-wasm do not run in a page as it is.

- Gap: there is no blob store. The state is JSON tables only.

- The policy has `script-src 'self'`. Thus a page cannot run code that a model writes. Model-written three.js fits only the page install path. A declarative scene fits `widget_call` and the widget state.

- verified (ran it): with hardware acceleration off, Electron 44 cannot make a WebGL context. The error is "Error creating WebGL context". The heyClicky changelog reports the same type of problem on some PCs.

## Spike: build with no render, then look `canvas_research.spike`

### Renderer `canvas_research.spike.renderer`

`spike/render.cjs` opens a hidden Electron 44 window. `spike/page.html` renders a scene there with three.js r170. One render gives two files.

- A PNG with four views: ISO, FRONT, RIGHT, and TOP. Each view has the axes, a ground grid with the cell size, and a label on each part.

- A readback: the measured box of each part, and the checks `floating`, `below_ground`, and `overlap`.

A render takes about 0.3 s on an M1 Pro. verified.

### Runs `canvas_research.spike.runs`

There were 8 runs: 2 formats, 2 objects, and 2 models.

- The formats are a parts list in JSON (`spike/FORMAT-dsl.md`) and three.js code (`spike/FORMAT-code.md`).

- The objects are a city bicycle and an office chair.

- The models are Sonnet and Opus.

Each run wrote `v0` with no render. Then the run looked at the render and the readback. The brief permitted 3 corrected versions for each run. `spike/BRIEF.md` is the brief. The briefs of the 8 runs had absolute paths, and this copy has paths from the repository root.

### Results `canvas_research.spike.results`

The session verified these results from the run files, the renders, and the run reports.

- 8 of 8 first versions rendered with no error, in the two formats.

- 8 of 8 first versions are recognizable. This is the reading of the session. `canvas_research.spike.judge` has the scores of the judge.

- 6 of 8 runs made one corrected version. No run made a second one. The corrections were small. On the bicycles they were wheel clearance, a 5 mm gap, a kickstand, and a second crank. On the chairs they were armrest brackets, and a gap between the seat and the backrest.

- The look did not find each defect. In `dsl-chair-sonnet`, a rod goes through the seat, and the run reported it as intended.

- A model prefers end points to angles. In the parts-list runs, 66 of 120 parts were a `rod`, which has two end points. Only 2 parts used `rot`, and no part used `sit`. In the code runs, the two bicycle runs each wrote a helper that puts a cylinder between two points.

- The box `overlap` check gives many false flags on real objects. A bicycle of 51 parts got about 50 flags. Almost all of them marked a join that the run intended. 5 of 8 runs reported that they did not have a true contact distance or clearance between parts.

- A first version was 2 KB to 6 KB in the two formats. A run used about 110,000 to 136,000 subagent tokens, and 1 to 4 minutes.

- On Opus, code gave more freedom of shape: curved fenders, and loops for spokes. The parts list got a similar result with more parts.

### Judge scores `canvas_research.spike.judge`

A new Opus agent scored the 14 renders. The files had random names and no labels, and the agent did not see the mapping. Each score is the sum of three scores of 1 to 10: recognizable, sound, and detail. There was one judge and one pass.

| Run | `v0`, no render | After the look | Change |
|---|---|---|---|
| `code-bike-opus` | 23 | 25 | +2 |
| `code-bike-sonnet` | 12 | 14 | +2 |
| `code-chair-opus` | 19 | no correction | |
| `code-chair-sonnet` | 15 | 17 | +2 |
| `dsl-bike-opus` | 23 | 24 | +1 |
| `dsl-bike-sonnet` | 18 | 18 | 0 |
| `dsl-chair-opus` | 21 | 21 | 0 |
| `dsl-chair-sonnet` | 18 | no correction | |

- The look gave a mean of +1.2 of 30, for the 6 runs that made a correction. No run got a lower score.

- Final score for Opus: 22.0 with code, and 22.5 with the parts list.

- Final score for Sonnet: 15.5 with code, and 18.0 with the parts list.

- The lowest score for "sound" was 3 of 10, for `code-bike-sonnet` `v0`. It had one crank and no chainring.

- The most common defect was low detail: a flat saddle, solid wheels, and bars with a box shape. Wrong placement was not common.

- `spike/judge/mapping.json` gives the run of each file name.

### Limits `canvas_research.spike.limits`

Each cell has one run. The two objects are easy, the two models are strong, and the render settings are the settings of the session. The spike shows that the loop works, and it shows what the models asked for. It does not measure how much the look helps.

### How to run the renderer `canvas_research.spike.run`

The renderer needs the Electron of the app and three.js r170. Do these steps from the repository root.

1. Install the packages of the repository. `head.commands` in `CLAUDE.md` gives the command.

2. Install three.js into the spike folder.

   ```bash
   npm install --prefix docs/explore/canvas-widget/spike --no-save --no-package-lock three@0.170.0
   ```

3. Render a scene. The second argument is the prefix of the two output files.

   ```bash
   apps/desktop/node_modules/.bin/electron docs/explore/canvas-widget/spike/render.cjs docs/explore/canvas-widget/spike/lamp-v0.json "${TMPDIR:-/tmp}/lamp-v0"
   ```

The option `--focus=id,id` frames only those parts. The option `--no-labels` hides the labels.

To make the judge images again, run `spike/judge-prep.mjs` with an output folder. To make the montage again, run `spike/montage.cjs` with that folder and an output file. The two scripts write nothing into this folder.

```bash
node docs/explore/canvas-widget/spike/judge-prep.mjs "${TMPDIR:-/tmp}/canvas-judge"
```

```bash
apps/desktop/node_modules/.bin/electron docs/explore/canvas-widget/spike/montage.cjs "${TMPDIR:-/tmp}/canvas-judge" "${TMPDIR:-/tmp}/canvas-montage.png"
```

## Not done `canvas_research.not_done`

- No 2D spike.

- No run in the app. Such a run needs a page with three.js in a widget window, and a capture that goes back to the agent.

- No test of a weaker model, of a harder object, or of the readback alone and the picture alone.

- No raster paint test. It needs a paid call to an image model.

- Software GL: one try with the switch `enable-unsafe-swiftshader` failed in the command sandbox. The result is not conclusive.
