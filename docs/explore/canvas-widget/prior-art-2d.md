# 2D prior art `prior_art_2d`

These are the raw notes of a research agent, written on 2026-12-01 for `canvas_research`. The notes are terse. They are a list of sources, not a guide.

The labels are the labels of the agent. "verified (read X)" means that the agent got X through a page-to-text tool, or through `gh api` on the default branch, and read the result. Thus `canvas_research` calls these claims "agent-read". "inferred" is a conclusion of the agent. "a guess" has no check. "not found" means that the agent searched and found nothing.

The model names and the prices come from live pages on 2026-12-01. Check them again before you use them.

## Canvas apps with an agent `prior_art_2d.canvas_apps`

### tldraw agent starter kit (`templates/agent` in tldraw/tldraw)
- Docs: https://tldraw.dev/starter-kits/agent , https://tldraw.dev/docs/ai . Source: https://github.com/tldraw/tldraw/tree/main/templates/agent

- Prompt parts (what the model sees), one util each in `client/parts/`: `AgentViewportBounds`, `BlurryShapes`, `CanvasLints`, `ChatHistory`, `ContextItems`, `Data`, `Debug`, `Messages`, `Mode`, `ModelName`, `PeripheralShapes`, `Screenshot`, `SelectedShapes`, `Time`, `TodoList`, `UserActionHistory`, `UserViewportBounds`. verified (read repo dir listing).

- `screenshot`: `editor.toImage(shapes in request.bounds, {format:'jpeg', background:true, pixelRatio:1})`, scaled down only if the bounds exceed 8000 px, sent as a data URL. Empty string if no shapes. verified (read `ScreenshotPartUtil.ts`).

- `blurryShapes`: every shape inside the agent viewport as `{shapeId, type, text?, x, y, w, h}`, coordinates offset and rounded. verified (read `BlurryShapesPartUtil.ts`, `shared/format/BlurryShape.ts`).

- `peripheralShapes`: shapes outside the viewport collapsed into clusters `{numberOfShapes, bounds}` (padding 75). verified (read `PeripheralShapesPartUtil.ts`).

- `canvasLints`: computed problems on shapes the agent made: `growY-on-shape`, `overlapping-text`, `friendless-arrow`. Each lint surfaced once. verified (read `AgentLintManager.ts`, `CanvasLintsPartUtil.ts`).

- Coordinates: positions are offset by the chat's start position and rounded before they reach the model, then un-offset on apply (`applyOffsetToVec`/`removeOffsetFromVec`, `roundShape`). verified (read https://tldraw.dev/starter-kits/agent and `PenActionUtil.ts`).

- Actions the model writes (`client/actions/`): `addDetail`, `align`, `bringToFront`, `clear`, `countShapes`, `countryInfo`, `create`, `delete`, `distribute`, `label`, `message`, `move`, `pen`, `place`, `resize`, `review`, `rotate`, `sendToBack`, `setMyView`, `stack`, `think`, `update`, `upsertTodoListItem`. verified (read repo dir listing. Type strings inferred from file names except `pen`, `review`, verified).

- Shape write format "Focused" shapes, zod schemas: geo `{_type, color, fill, x, y, w, h, text?, note, shapeId}`, line `{x1,y1,x2,y2}`, note, text `{anchor, fontSize?, maxWidth}`. Color is an enum of 13 names (red, light-red, green, ..., white), not hex. verified (read `shared/format/FocusedShape.ts`, `FocusedColor.ts`).

- `pen` action: `{_type:'pen', shapeId, color, closed, fill, intent, points:[{x,y}], style:'smooth'|'straight'}`. Client densifies points (every 10 px smooth, 2 px straight) and makes a tldraw `draw` shape. Description to model: pen is down until the action ends. Start a new pen action to lift. verified (read `AgentActionSchemas.ts`, `PenActionUtil.ts`).

- Streaming: actions apply as they stream. Partial pen strokes drop the last (maybe incomplete) point and stay locked until complete. Sanitizer fixes bad ids and vectors. verified (read `PenActionUtil.ts`, https://tldraw.dev/docs/ai).

- Look-again loop: `review` action `{intent, x, y, w, h}` schedules a follow-up request. Result text "A new screenshot of the review area comes in your next request." verified (read `ReviewActionUtil.ts`).

- Every action carries an `intent` string shown in the UI. verified (read schemas).

- Licence: tldraw SDK needs a licence key in production. Hobby licences show a watermark. Trial 100 days. verified (read https://tldraw.dev/community/license). npm `tldraw` 5.6.2, licence "SEE LICENSE IN LICENSE.md". verified (read npm registry).

- No measured evaluation of the kit found. not found.

### tldraw make real
- Draw a UI, select it, image of selection goes to GPT-4V, returned HTML shown in an iframe shape on the canvas. Annotate and run again to iterate. verified (search summary of https://tldraw.dev/blog/make-real-the-story-so-far and https://github.com/tldraw/make-real-starter. I did not read the post body). Screenshot-only input. inferred.

### tldraw computer, Draw Fast
- tldraw computer: no primary source found. not found.

- Draw Fast: tldraw + realtime image generation demo, taken down, runnable locally. verified (read https://github.com/tldraw/draw-fast README). A hybrid sketch-to-image precedent (see `prior_art_2d.raster`).

### tldraw MCP App
- MCP App (server returns an interactive canvas UI). Three tools: create, edit, delete shapes. Canvas state passed back into chat. User edits reach the agent. No tool schemas or metrics in post. verified (read https://tldraw.dev/blog/tldraw-mcp-app , 2026-03-03, and https://tldraw.dev/blog/text-is-not-enough , 2026-03-30). Evidence is two anecdotes. verified (same).

### Excalidraw official MCP (excalidraw/excalidraw-mcp, 5.7k stars)
- Tools: `read_me` (format cheat sheet. "Call this BEFORE using create_view"), `create_view` (elements JSON string), `export_to_excalidraw`, `save_checkpoint`, `read_checkpoint`. verified (read `src/server.ts`).

- Write format: Excalidraw element JSON plus pseudo-elements `cameraUpdate {width,height,x,y}` (4:3 only, warned if not), `delete {ids}`, `restoreCheckpoint {id}`. The model streams camera moves to direct the viewer. verified (read `src/server.ts`).

- What goes back: text only: "Diagram displayed! Checkpoint id ..." and advice to read widget context first. No screenshot to the model. verified (read `src/server.ts`. Grep found no image export in `mcp-app.tsx`).

- User edits: widget debounces 2 s, saves checkpoint, sends a compact text diff (added/removed/moved ids) via `app.updateModelContext`. verified (read `src/edit-context.ts`).

- Input cap `MAX_INPUT_BYTES`. Error text tells the model to build up through checkpoints. verified (read `src/server.ts`).

### Excalidraw community MCP (yctimlin/mcp_excalidraw)
- 27 tools incl. element CRUD, `align_elements`, `group_elements`, `describe_scene` (text), `get_canvas_screenshot` (image), `get_selection`, `snapshot_scene`/`restore_snapshot`, `set_viewport`, `create_from_mermaid`. README describes a draw, screenshot, adjust loop. verified (read https://raw.githubusercontent.com/yctimlin/mcp_excalidraw/HEAD/README.md). No measurement. not found.

### Figma MCP
- Write: `use_figma` runs JavaScript against the Plugin API in a file ("general-purpose tool for writing"). Also `generate_vector_illustration`, `generate_image`, `upload_assets`, `html_to_figma`, `generate_diagram`. Remote server only. verified (read https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts).

- Read: `get_metadata` = "lightweight XML outline" (ids, names, types, positions, sizes). `get_screenshot` = screenshot of selection. `get_design_context` = main context tool. verified (same page).

- Write tools free in beta, later usage-based. verified (search summary of https://developers.figma.com/docs/figma-mcp-server/write-to-canvas . Not read directly).

### Miro MCP
- Board read and write are both SVG: `canvas_create_from_svg`, `canvas_update_from_svg` (diffs an SVG document against the live board, applies create/update/delete), `canvas_read_as_svg`, `canvas_search`, `canvas_get_canvas_composer_skill` (DSL spec). Items carry `data-miro-id`. `board_show` = interactive preview. `image_get_data` = pixels of an image item. verified (read https://developers.miro.com/docs/miro-mcp-tools). Whether any tool returns a rendered board image: not found.

### Canva MCP
- Edit is transactional: `start-editing-transaction`, `perform-editing-operations`, `commit-editing-transaction`, `cancel-editing-transaction`. `get-design-thumbnail` returns a page thumbnail. verified (read https://www.canva.dev/docs/mcp/tools/). Operation schema: not found. `generate-design` exists per third-party page (https://jan.ai/docs/mcp-examples/design/canva). verified (search summary only).

## Stroke-level drawing by LLMs `prior_art_2d.strokes`

### SketchAgent (Vinker et al., MIT CSAIL / Stanford, CVPR 2025)
- Paper https://arxiv.org/abs/2411.17673 , code https://github.com/yael-vinker/SketchAgent (MIT licence, 237 stars). verified (read arXiv HTML, gh api).

- Coordinate aid: 50x50 grid, numbered 1-50 on bottom and left edges, cells named `x1y1` (bottom-left). 12 px cells, 612x612 canvas, 600x600 drawing area. verified (read arXiv HTML).

- Stroke language: per stroke tag `<s1>`, `<points>x1y1, x15y20, ...</points>`, `<t_values>` (0 start, 1 end), `<id>`. Strategy in `<thinking>`. Points are samples on the curve. Client fits cubic Bezier by least squares, splits long high-error strokes. Polyline rejected as unnatural (qualitative only). verified (read arXiv HTML. `prompts.py`).

- Backbone Claude 3.5 Sonnet (20240620). verified.

- Measured (CLIP ViT-L/14 zero-shot, 500 sketches, 50 QuickDraw classes), top-1/top-5: Claude 3.5 Sonnet SketchAgent 0.23/0.44. Same model direct SVG prompt 0.23/0.43. GPT-4o 0.15/0.30. Claude 3 Opus 0.13/0.27. GPT-4o-mini 0.04/0.10. Human QuickDraw 0.27/0.49. verified (read arXiv HTML).

- So the stroke language did not beat direct SVG on recognisability. Its gain is in human-likeness: 2AFC, SketchAgent judged human-drawn 74.90% vs direct prompting. verified (read arXiv HTML). Interpretation: inferred.

- Ablations: no CoT 0.14/0.29. Single-stroke ICL example 0.07/0.16. No system prompt 0.20/0.42. No grid ablation. Grid motivated by a GPT-4o failure figure. verified (read arXiv HTML).

- Chat editing: 92% instruction-following on 54 sketches. Cost about $0.05 and about 20 s per sketch. About 8 s per stroke in collaborative mode. verified (read arXiv HTML).

- Feedback: rendered canvas goes back to the model between turns (chat edit, collaboration), not within one generation. verified (read arXiv HTML).

### Similar
- Visual Sketchpad (Hu et al., NeurIPS 2024): LM draws lines, boxes, marks as visual chain of thought. GPT-4o + Sketchpad V*Bench 80.3%, BLINK spatial 83.9%. https://arxiv.org/abs/2406.09403 . verified (search summary of the paper. Not read in full). Reasoning aid, not art. inferred.

- Paint MCP (joeyballentine/paint-mcp, 0 stars): pygame 800x600 canvas, `batch_strokes`, `undo`, `get_canvas_pixels`, `preview_canvas` (writes PNG, returns path), oil-paint mode with colour pickup. verified (read README via gh api).

- MS Paint MCP servers (ghuntley, miguelcespedes, others) drive Windows Paint by UI automation. verified (search summary of https://ghuntley.com/mcp/ and https://mcpservers.org/servers/miguelcespedes/mcp-server-microsoft-paint-nodejs . Not read). Windows-only. verified (same).

## Vector output `prior_art_2d.vector`

- SVGenius (2025): 2,377 queries, 8 task categories, 22 models. Quality falls with complexity: Claude-3.7-Sonnet perceptual QA 80.25% to 33.33% easy to hard. GPT-4o text-to-SVG PSS 19.72 to 10.39. Reasoning models help. https://arxiv.org/abs/2506.03139 . verified (read arXiv HTML first 100k chars).

- SGP-Bench (ICLR 2025): LLMs answer questions about a program without the render. On symbolic MNIST GPT-4o is near chance. Models cannot "see" SVG code. https://arxiv.org/abs/2408.08313 . verified (search summary of abstract). Implication that renders must go back to the model: inferred.

- StarVector / SVG-Bench (CVPR 2025): specialised image/text-to-SVG model. 10 datasets. DinoScore metric. https://arxiv.org/abs/2312.11556 . verified (search summary). Numbers: not read.

- RLRF (NeurIPS 2025): RL from rendering feedback on StarVector and Qwen2.5-VL beats SFT. E.g. StarVector-1B MSE 4.60 to 3.46. https://arxiv.org/abs/2505.20793 . verified (search summary of project page https://starvector.github.io/rlrf).

- Pelican on a bicycle: Simon Willison's informal SVG test since 2024-10, many posts. https://simonwillison.net/2024/Oct/25/pelicans-on-a-bicycle . verified (search summary). Tom Gally's extension: 30 prompts x 9 frontier models (https://gally.net/temp/20251107pelican-alternatives/index.html). In two examples shown Gemini 3.0 Pro Preview and Claude Sonnet 4.5 were best. verified (read https://simonwillison.net/2025/Nov/25/llm-svg-generation-benchmark/). Labs may train on the test. verified (search summary).

- Command lists: TurtleAI (ACL Findings 2026): 823 turtle tasks, most of 20+ VLMs incl. GPT-5 solve under 30%. Spatial reasoning and precise replication are the failure. https://arxiv.org/abs/2606.03626 . verified (read abstract).

- LogoMotion: LLM writes animation code with visually-grounded program repair. https://arxiv.org/abs/2405.07065 . verified (read abstract. Repair contribution not isolated).

- Canvas 2D op lists, p5.js as LLM output with a benchmark: not found.

- Miro uses SVG as the agent's read and write format (see `prior_art_2d.canvas_apps`). verified.

- GPT-Image-2.6 lists "SVG output" in the Image API. verified (read https://developers.openai.com/api/docs/guides/image-generation). How to request it: not found.

## Paint and brush engines for a web page `prior_art_2d.engines`

All MIT licence. verified (read npm registry and gh api, 2026-12-01).

| Package | npm latest | Concepts a tool surface could reuse |
|---|---|---|
| perfect-freehand | 1.2.3 | `getStroke(points[[x,y,pressure]], {size, thinning, smoothing, streamline, simulatePressure, easing, start, end, last})` returns an outline polygon. Pressure-like ink from a point list. verified (read GitHub README). |
| p5.brush | 3.3.2 | Standalone `brush.js` (WebGL2) or p5 2.x build. Brushes (pen, HB, 2B, charcoal, crayon, marker, spray, custom, image), `hatch`, `mass`, watercolour `fill` with `fillBleed`/`fillTexture`, `wash`, flow `field`s, `clip`. verified (read README). |
| roughjs | 4.6.6 | Hand-drawn look for line/rect/ellipse/polygon/path. Repo last push 2024-07. verified (gh api). API detail: inferred from known usage. |
| paper | 0.17.0 | Vector scene graph with layers, paths, boolean ops, hit test. Concepts: inferred (not read this session). |
| fabric | 7.4.0 | Object model, selection, free drawing brushes, JSON/SVG serialise. inferred (not read). |
| konva | 10.12.0 | Stage/layer/shape tree, transformer. inferred (not read). |
| pixi.js | 8.23.0 | WebGL/WebGPU renderer, Graphics API, filters. inferred (not read). |
| @excalidraw/excalidraw | 0.18.1 | Full editor component. Element JSON (see `prior_art_2d.canvas_apps`). verified (npm). |
| tldraw | 5.6.2 | Full editor. Licence key for production. verified. |

- Paint MCP (above) shows undo stack and colour mixing as tool concepts. verified.

- A layered paint MCP server "with layers, brushes, fills, gradients, filters, undo/redo" was in a search snippet but I could not identify or verify it. not found.

## Raster image generation as one tool `prior_art_2d.raster`

Prices and names are from live pages on 2026-12-01. They are newer than my training data.

- OpenAI: models `gpt-image-2.6-sunburst`, `gpt-image-2.6-flare`, `gpt-image-2.5-*`, `gpt-image-2`. `POST /v1/images/edits` takes one or more images (extra ones are references), `prompt`, optional `mask` (alpha PNG, same size and format as image, under 50 MB. Applied to first image. Prompt-based, may not follow exact shape). 2.6 adds `markup`: a transparent PNG of circles or sketches, same size as first image, not combinable with `mask`. Returns `b64_json`. Streaming 0-3 partial images. Sizes 1024x1024, 1536x1024, 1024x1536, or custom up to 3840 edge. Complex prompts up to 2 min. `quality:"low"` and JPEG are faster. Price by tokens: image in $8/M, image out $30/M. Older models e.g. 272 tokens low square, 4160 high square. verified (read https://developers.openai.com/api/docs/guides/image-generation and https://developers.openai.com/api/docs/pricing). Per-image dollar for 2.6: not found (inferred about $0.01 low to $0.13 high square from those token counts at $30/M. A guess for 2.6).

- Google: `gemini-nano-banana-2.1`, `gemini-3.1-flash-image`, `gemini-3.1-flash-lite-image`, `gemini-3-pro-image`, `gemini-2.5-flash-image` (deprecated, off 2027-03-15). Image + text in, image out. Multi-turn via `previous_interaction_id`. Up to 14 reference images. 0.5K/1K/2K/4K. SynthID on all outputs. Mask: not found (edits are prompt-driven). Price per image 1K: Nano Banana 2.1 $0.0336, 3.1 Flash $0.067, 3 Pro $0.134, 2.5 Flash $0.039. 4K: 2.1 $0.113, 3 Pro $0.24. verified (read https://aistudio.google.com/docs/image-generation and https://aistudio.google.com/docs/pricing). Latency: not found.

- Black Forest Labs: FLUX.1 Kontext [pro]/[max] now "previous-generation", FLUX.2 recommended. [pro] 5-6 s claimed. [dev] open weights, non-commercial. FLUX.1 Fill [pro] = text-driven inpainting. Credit = $0.01. FLUX.2 priced per megapixel. Exact numbers not shown on page. verified (read https://docs.bfl.ai/kontext/kontext_overview , https://docs.bfl.ai/quick_start/pricing). Response format (polling): not found this session.

- Local: Qwen-Image-Edit and Qwen-Image-Edit-2509, Apache-2.0 (verified, HF API). FLUX.1-Kontext-dev and FLUX.1-Fill-dev licence "other" (non-commercial per BFL page, verified). mflux = MLX ports for Apple silicon, active (verified, gh api). Speed on this Mac: not measured.

- Hybrids: GPT-Image-2.6 `markup` takes an annotation sketch as edit guide (verified, above). Chat2SVG: LLM writes SVG template from primitives, then diffusion-guided optimisation of paths and points (https://arxiv.org/abs/2411.16602 , verified abstract). tldraw Draw Fast: sketch to realtime image (verified README). make real: sketch to HTML (verified summary).

## Visual feedback `prior_art_2d.feedback`

| System | When the picture goes back | Coordinate aid |
|---|---|---|
| tldraw agent | Each request: JPEG of agent viewport + shape list + lints. Agent asks for more with `review` | Offset to chat origin, rounded numbers. 13-name colour enum |
| Excalidraw official | Never as an image. Text checkpoint id + text diff of user edits | `cameraUpdate` 4:3 frames |
| Excalidraw community | On request `get_canvas_screenshot` | `describe_scene` text |
| Figma | On request `get_screenshot` + `get_metadata` XML | XML positions |
| Miro | Read back as SVG (`canvas_read_as_svg`) | SVG coordinates, stable ids |
| Canva | `get-design-thumbnail` | not found |
| SketchAgent | Between turns (render fed back) | 50x50 labelled grid drawn on canvas |
| Paint MCP | On request, PNG path (not inline image) | `get_canvas_pixels` |

All rows verified from the sources in `prior_art_2d.canvas_apps` and `prior_art_2d.strokes`.

- Coordinate aids with evidence: Scaffold prompting (labelled dot matrix on image + coordinates in text) beat GPT-4V textual CoT on 11 benchmarks, https://arxiv.org/abs/2402.12058 (verified, search summary). SketchAgent grid: no ablation (verified). Set-of-Mark: cited in Sketchpad paper as unlocking GPT-4V grounding (verified, search summary).

- Look-then-fix evidence, mixed:

  - Idea2Img: GPT-4V loop of prompt revision, draft selection, feedback. User preference up to +26.9% with SDXL. https://arxiv.org/abs/2310.08541 . verified (search summary).

  - Render-in-the-Loop (2026): naive render loop on off-the-shelf models "suboptimal". Needs training (VSF) plus Render-and-Verify filtering. https://arxiv.org/abs/2604.20730 . verified (read abstract). Search summary adds that naive renders often degrade and can cause repetition loops. verified (search summary only).

  - IntroSVG (2026): one VLM as generator and critic over renders, trained with SFT + DPO. Claims SOTA, no numbers in abstract. https://arxiv.org/abs/2603.09312 . verified (read abstract).

  - RLRF: render feedback as training reward helps (above). verified.

  - tldraw, Excalidraw community: loop built in, no measurement. not found.

- Diff-style feedback: Excalidraw official sends text diff of user edits (verified). Miro diffs SVG on write (verified). Image diff to model: not found.
