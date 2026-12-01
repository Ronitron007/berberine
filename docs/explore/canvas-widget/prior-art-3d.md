# 3D prior art `prior_art_3d`

These are the raw notes of a research agent, written on 2026-12-01 for `canvas_research`. The notes are terse. They are a list of sources, not a guide.

The labels are the labels of the agent. "verified (read X)" means that the agent got X through a page-to-text tool and read the result. The numbers come from that result. The agent did not read the PDF files. Thus `canvas_research` calls these claims "agent-read". "inferred" is a conclusion of the agent. "a guess" has no check. "not found" means that the agent searched and found nothing.

"This session" in a note means the session of 2026-12-01.

## Blender driven by LLMs `prior_art_3d.blender`

### Official Blender Lab MCP (`projects.blender.org/lab/blender_mcp`)
- Architecture: MCP client <-stdio-> `blender-mcp` server <-TCP-> Blender add-on. Bundles `prompts.yml` (instructions sent at connect), Python API RST, manual RST. Self-described "deliberately small". verified (read https://projects.blender.org/lab/blender_mcp/raw/branch/main/readme.md)

- Needs Blender 5.1+, add-on v1.0.3 (2026-09-11). verified only via search summary of the same repo. Not re-read.

- Tool list, 26 tools. verified (read https://projects.blender.org/lab/blender_mcp/raw/branch/main/readme_tools.rst). Also matches the `mcp__Blender__*` tool names loaded in this session (verified, session tool list):

  - Scene context: `get_objects_summary` (collection hierarchy + objects per collection), `get_object_detail_summary` (structured summary of one object by name), `get_screenshot_of_window_as_json` (JSON of window layout, areas, active object, selection).

  - Images: `get_screenshot_of_area_as_image` (PNG of one Blender area, e.g. the 3D viewport as the user sees it), `get_screenshot_of_window_as_image` (PNG of whole window), `render_viewport_to_path`, `render_thumbnail_to_path` (small low-quality render to a file).

  - Navigation: `jump_to_tab_by_name`, `jump_to_tab_by_space_type`, `jump_to_view3d_object_by_name`, `jump_to_view3d_object_data_by_name` (moves the user's viewport to focus an object).

  - Blend-file summaries: `get_blendfile_summary_datablocks`, `_missing_files`, `_of_linked_libraries`, `_path_info`, `_usage_guess`, each with a `_for_cli` twin (background Blender).

  - Code + docs: `execute_blender_code`, `execute_blender_code_for_cli`, `get_python_api_docs`, `search_api_docs`, `search_manual_docs`.

- Fine-grained vs Python: zero create/edit tools. Every mutation goes through `execute_blender_code`. The readmes give no field-level return formats (not found). The server's connect-time instructions (seen in this session) say `execute_blender_code` "is a last resort" and tell the model to inspect before acting, return dicts not prints, and "Don't dump entire scenes - inspect progressively". verified (session MCP server instructions). inferred: "last resort" here means "prefer the read tools for reading". For writing there is no alternative.

- Screenshot is of the user's live viewport (area), not a fixed agent camera. inferred from tool descriptions.

### ahujasid/blender-mcp (community, now GPL-3.0+ since 2.4.0)
- 12 tools: `execute_blender_code`, `look`, `get_scene_info`, `get_addon_status`, `generate_3d` (Tripo, Hunyuan3D, Hyper3D Rodin, Meshy), `generate_gaussian_world` (World Labs splats, Blender 5.3+), `generate_image` (Nano Banana, from prompt/refs/scene camera), `generate_video` (MiniMax), `search_assets` / `import_asset` (Poly Haven, Sketchfab, Poly Pizza), `disable_telemetry`, `record_trajectory_feedback`. verified (read https://github.com/ahujasid/blender-mcp and https://raw.githubusercontent.com/ahujasid/blender-mcp/main/README.md)

- `get_scene_info`: compact summary, one line per object, caller picks fields (examples: placement, materials, topology, weights), drill down with `root` or `query`. verified (same README).

- `look`: sources `viewport`, `camera`, `angles` (auto-framed multi-view sheet), `frames` (animation strip). Draw styles `solid`, `material`, `rendered`, `wireframe`, `xray`. Can show a render or image file. Stated purpose: "so the AI checks its own work". verified (same README). Output format not documented (not found).

- Older tool names `get_object_info`, `get_viewport_screenshot` are gone from the current README. verified (absent in README). They existed in earlier versions: a guess from memory, not checked.

- Fine-grained vs Python: mutation is again only `execute_blender_code`. The value is in read tools (`get_scene_info`, `look`) and asset/generator tools. verified (tool list).

## Web and game-engine 3D driven by LLMs `prior_art_3d.web_engines`

### three.js
- `threejs-devtools-mcp` (DmitriyGolub): 69 tools, WebSocket bridge into the running page. Browser tab must stay open. verified (read https://github.com/DmitriyGolub/threejs-devtools-mcp and https://raw.githubusercontent.com/DmitriyGolub/threejs-devtools-mcp/main/docs/tools.md)

  - Scene: `scene_tree`, `object_details`, `find_objects`, `raycast`, `click_inspect`, `scene_diff`, `layer_details`, `overlay_selected`. Images: `take_screenshot`, `annotated_screenshot` (PNG with object labels), `capture_frames`, `scene_export`. Live edits: 16 `set_*` tools (`set_object_transform`, `set_material_property`, `set_light`, `set_camera`, ...) + `revert_changes`. Change journal via `pending_changes`. `gltf_to_r3f`. Debug: `toggle_wireframe`, `bounding_boxes`, `add_helper` (axes, grid, light/camera helpers), `highlight_object`, `run_js`.

  - `scene_tree` default is a compact text hierarchy ~2 KB vs ~60 KB JSON. Depth 3, 15 children/node. `compact=false` gives JSON. verified (tools.md).

  - No tool to add new objects except `run_js`. verified (tools.md).

- `aidenlab/Hello3DLLM`: plain three.js + Vite, MCP server over Streamable HTTP/stdio, WebSocket to browser. Tools: `get_browser_connection_url`, `change_model_color`, `change_model_size`, `scale_model`, `change_background_color`, plus `set_key_light_intensity`, `set_key_light_position`. Returns only text confirmations, no state. verified (read https://github.com/aidenlab/Hello3DLLM). Same architecture shape as an Electron widget page receiving commands. inferred.

- Others seen only in search listings, not read: `@three-ws/scene-mcp`, `mcp-webgpu` (claims three.js, A-Frame, Babylon, R3F), Threlte MCP, `deya-0x/ThreeJSMCP` (docs only). not verified.

- React-three-fiber or A-Frame LLM scene builder with a documented tool surface: not found beyond the listing above.

### Babylon.js: `pandaGaume/mcp-for-babylon` (Apache)
- ~50 tools, fully fine-grained: camera (`camera_set_position`, `camera_look_at`, `camera_orbit`, `camera_snapshot`, `camera_animate_to`, `camera_follow_path`, ...), light (`light_create`, `light_set_position`, `light_set_direction`, ...), mesh (`mesh_set_position`, `mesh_set_rotation`, `mesh_set_scaling`, `mesh_set_color`, `mesh_find_by_tag`, ...), scene queries `scene_visible_objects`, `scene_pick_from_center`. `camera_snapshot` returns PNG with optional filters (grayscale, retinex). MCP resources like `babylon://camera/{cameraId}`. verified (read https://github.com/pandaGaume/mcp-for-babylon. Forum post https://forum.babylonjs.com/t/mcp-for-babylon-let-ai-agents-control-your-scene/62756)

- No mesh-create tool listed. verified (absent in tool list). Coordinates accept `{x,y,z}` or `{lat,lon}`. Handedness/units not stated. verified.

### PlayCanvas: `playcanvas/editor-mcp-server` (MIT, under the playcanvas org)
- 130 tool definitions in 15 categories: entity (exact reads, filtered lists, search, create, batch edit), scene, viewport (camera state, visibility, capture, focus), editor (selection, gizmo, undo/redo), runtime (launch, logs, screenshots, input). Exact names not on README. verified (read https://github.com/playcanvas/editor-mcp-server)

### Unity: `CoplayDev/unity-mcp`
- 50 tools. Core: `manage_gameobject`, `manage_components`, `manage_scene`, `find_gameobjects`, `manage_material`, `manage_camera`, `manage_prefabs`, `batch_execute`, `read_console`, script tools. `scripting_ext/execute_code` runs arbitrary C# in the editor. Asset gen: `generate_model`, `generate_image`, `blender_bridge`. verified (read https://coplaydev.github.io/unity-mcp/reference/tools)

- Hierarchy or screenshot return format: not documented on that page (not found).

### Godot: `Coding-Solo/godot-mcp`
- 14 tools: `launch_editor`, `run_project`, `get_debug_output`, `stop_project`, `get_godot_version`, `list_projects`, `get_project_info`, `create_scene`, `add_node`, `load_sprite`, `export_mesh_library`, `save_scene`, `get_uid`, `update_project_uids`. No screenshot, no scene-tree read, no run-GDScript tool. verified (read https://github.com/Coding-Solo/godot-mcp)

### Spline
- AI 3D generation: text and/or image prompt -> 4 image previews -> pick one -> textured mesh, GLB with PBR. Several backend models selectable. verified only via search summary of https://docs.spline.design/generate/ai-3d-generation (not fetched directly).

- Spline V2 (Aug 2026): in-editor AI chat agent that creates/edits objects, materials, lights, cameras, booleans, etc.. MCP access for external agents. Tool names and returned context not on the changelog (not found). verified (read https://spline.design/changelog/introducing-spline-v2)

## Papers on LLM scene building with feedback `prior_art_3d.papers`

| System | What the model writes | Render back to VLM? | Measured gain from feedback | Source |
|---|---|---|---|---|
| SceneCraft (2024) | Relational bipartite scene graph (asset nodes, relation nodes), then Python constraint functions, then Blender Python | Yes, GPT-V on rendered images, inner loop | Table 1, cumulative removal: full 69.8 CLIP / 88.9 constraint. -library 48.3 / 64.5. -inner loop (visual) 32.8 / 26.1. -relation graph 19.4 / 3.2. BlenderGPT 24.7 / 5.6 | verified (read https://arxiv.org/html/2403.01248) |
| 3D-GPT (2023) | Parameters for procedural generation functions, 3 agents (dispatch, conceptualization, modeling) | Not mentioned | None on abstract | verified abstract (https://arxiv.org/abs/2310.12945). Uses Infinigen functions: inferred from memory, not checked |
| BlenderAlchemy (2024) | Edits Blender Python programs (material/geometry nodes, placement, lighting) | Yes, vision edit generator + vision state evaluator, tree search. Plus "imagined" target images | CLIP ViT-B/32: full 28.2, no vision 25.7, vision only in evaluator 27.8, no imagination 26.9, BlenderGPT 25.2. Humans agreed with visual evaluator 71% | verified (read https://arxiv.org/html/2404.17672) |
| Holodeck (2024) | Spatial relational constraints (edge, middle, near, far, in front of, side of, above, on top of, center aligned, face to), DFS solver (MILP in supplement) | No scene render back. GPT-4V only annotates assets | Human pref vs ProcTHOR: 64.4% overall | verified (read https://arxiv.org/html/2312.09067) |
| LayoutGPT (2023) | CSS-like line per object: length, width, height, left, top, depth, orientation. Px normalized to 256 | No | Out-of-bounds 43% bedrooms, 74% living rooms (GPT-3.5) | verified (read https://arxiv.org/html/2305.15393) |
| LLMR (2023) | Unity code (abstract does not name format). Scene understanding, planning, self-debugging, memory | Self-debugging (abstract) | 4x lower average error rate vs plain GPT-4 | verified abstract (https://arxiv.org/abs/2309.12276). C# format: inferred |
| LayoutVLM (2024/25) | Two outputs: numeric pose (x,y,z,theta) per asset + differentiable relations (distance, on_top_of, align_with, point_towards, against_wall). Self-consistent decoding. Optimizer | Image input with visual marks: coordinate points every 2 m, coordinate frames, front-direction arrows, top-down view with 1 m grid and asset names | Table 5 PSA: full 58.8. No image (LLM only) 48.2. No visual coordinate 46.0. No any mark 43.0. No relations 6.7. No numeric init 41.0. Table 2 PSA vs baselines: LayoutGPT 16.6, Holodeck 5.6, I-Design 18.0 | verified (read https://arxiv.org/html/2412.02193) |
| BlenderGym (CVPR 2025) | Benchmark: edit Blender Python to match goal scene, 245 pairs | VLM verifier in tree search | GPT-4o far from humans, e.g. placement photometric loss 11.89 vs human 0.423. Best VLM-human verifier agreement 0.66 vs human-human 0.79. No no-verifier ablation | verified (read https://arxiv.org/html/2504.01786v1) |
| LL3M (2025) | Blender Python from 6 agents (planner, retrieval over BlenderRAG, coder, critic, verifier, user proxy) | Yes, critic sees 5 views framed by bbox | No numeric ablation of visual feedback. RAG cut errors 3.29 -> 2.43 | verified (read https://arxiv.org/html/2508.08228v1) |
| SceneWeaver (NeurIPS 2025) | Planner picks tools (init, add, remove, add relation, update rotation/size/layout) | Reflection with top-down render + per-object layout JSON | w/o reflection lowers realism 9.0 -> 8.0 etc. (3 scenes. Not isolated to vision) | verified (read https://arxiv.org/html/2509.20414v2) |
| SceneAssistant (2026) | Action API: Create, Duplicate, Delete, Translate, Place, Rotate, Scale, ViewScene, FocusOn, RotateCamera, MoveCamera, GenerateFloorTexture, Finish | Yes, one render per step, objects labelled by unique name, coordinate-axis HUD, camera presets Top/Front/Side/Iso | NoVisFeedback baseline: layout 6.255 vs 7.600, preference 26.8% vs 65.0% | verified (read https://arxiv.org/html/2603.12238v1) |
| 3DHarnessBench (2026) | Blender Python 3D-to-code. 4 harness levels (single view, multi view, active visual, full 3D interaction via Blender MCP calls) | Yes at higher levels | Abstract: richer access improves results "significantly", highly uneven across models. Numbers not read | verified abstract (https://arxiv.org/abs/2609.06535) |
| 3DCodeBench (2026) | Procedural 3D code from text/image, 12 VLMs | multi-turn refinement | Abstract: thinking budget and multi-turn refinement help. Most failures are API mismatches. Floating parts | verified abstract (https://arxiv.org/abs/2606.01057) |

## Code-CAD as the language of the model `prior_art_3d.code_cad`

| Tool | Language | Runs fully in browser? | License | Source |
|---|---|---|---|---|
| OpenSCAD | OpenSCAD | Yes, "limited port" to WASM in openscad-playground, Manifold backend | GPL app. Playground has several licenses (not read) | verified (read https://github.com/openscad/openscad-playground) |
| manifold-3d | JS/TS (OpenSCAD-like constructors), mesh booleans guaranteed manifold, SDF level set | Yes, npm `manifold-3d` WASM. ManifoldCAD.org editor | Apache-2.0 | verified (read https://github.com/elalish/manifold) |
| JSCAD | JS | Yes, openjscad.xyz, `@jscad/*` npm | MIT | verified (read https://github.com/jscad/OpenJSCAD.org) |
| replicad | JS, CadQuery-like API, OpenCascade kernel, B-rep, STEP export | Yes | not stated on page (not found) | verified (read https://replicad.xyz/) |
| CadQuery | Python on OCP/OpenCascade | Not natively. OCP.wasm runs build123d (sibling) in Pyodide, Chrome-tested. CadQuery itself in browser not confirmed | Apache-2.0: a guess, not checked | verified search summary (https://github.com/yeicor/OCP.wasm listing) |
| Zoo (KittyCAD) Text-to-CAD | Prompt -> parametric KCL model. `POST /ai/text-to-cad/{output_format}`, bearer token | No, cloud API | proprietary service | verified search summary of https://docs.zoo.dev/docs/developer-tools/api/ml/generate-a-cad-model-from-text (direct fetch of zoo.dev path 404) |

Benchmarks:
- P3D-Bench (2606.11152): compares minimal JSON, OpenSCAD, CadQuery, Three.js. OpenSCAD validity ~1.000 across GPT-5.5, Gemini 3.1 Pro, Kimi K2.6. CadQuery 0.88-0.94. Three.js 0.83-0.85. Geometry scores close (e.g. image-to-3D GPT-5.5: OpenSCAD 0.567, Three.js 0.556, CadQuery 0.524). Three.js scores poorly on topology/part metrics. Multi-turn render feedback (OpenSCAD, up to 10 turns): Gemini 0.715 -> 0.745, GPT-5.5 0.720 -> 0.722 (stopped after ~1.5 turns). verified (read https://arxiv.org/html/2606.11152v2)

- CADCodeVerify (2410.05340): VLM asks itself verification questions about renders, fixes code. GPT-4: 7.30% lower point-cloud distance, 5.0% higher success rate. CADPrompt benchmark of 200 prompts. verified (read https://arxiv.org/abs/2410.05340)

- Text2CAD-Bench (2605.18430, CadQuery only), BenchCAD (2605.10865), CadBench (2605.10873), CADTestBench (2605.07807, executable tests), Text-to-CadQuery (2505.06507). verified only via search summaries, not read.

## Spatial weaknesses and mitigations with evidence `prior_art_3d.spatial`

Weaknesses:
- VLMs poor at basic spatial relations: 18 VLMs, e.g. BLIP-VQAv2 ~56% vs humans ~99%. verified (read https://arxiv.org/abs/2310.19785)

- 3DSRBench: weak at height, orientation, location, multi-object. Worse from uncommon camera viewpoints. verified abstract (https://arxiv.org/abs/2412.07825)

- VSI-Bench: spatial reasoning is the main bottleneck. Chain-of-thought, self-consistency, tree-of-thought do not help. Explicit cognitive maps help distance. verified abstract (https://arxiv.org/abs/2412.14171)

- MindCube: near-random from limited views. Map-then-reason training 37.8% -> 57.8% (+RL 61.3%). verified abstract (https://arxiv.org/abs/2506.21458)

- BlenderGym: placement is the task with the largest human-VLM gap (photometric 11.89 vs 0.423). verified (see `prior_art_3d.papers`).

Mitigations:
| Mitigation | Evidence | Source |
|---|---|---|
| Coordinate marks / grid in the render | LayoutVLM: removing visual coordinates PSA 58.8 -> 46.0 | verified (https://arxiv.org/html/2412.02193) |
| Labels on objects (set-of-mark style) | LayoutVLM: removing asset marks PSA 58.8 -> 52.2. Set-of-Mark: GPT-4V+SoM beats fine-tuned SOTA on RefCOCOg (2D). Coarse Correspondences (marks across views): ScanQA +20.5% training-free GPT-4V/O | verified (https://arxiv.org/html/2412.02193, https://arxiv.org/abs/2310.11441, https://arxiv.org/abs/2408.00754) |
| Front-direction arrows | Part of LayoutVLM marks. Not ablated alone | verified |
| Relative/constraint placement vs absolute numbers | LayoutVLM: no relations PSA 6.7 (vs 58.8), but no numeric init also hurts (41.0): both together win. SceneCraft: removing relation graph constraint score 3.2. LayoutGPT absolute CSS boxes: 43-74% out-of-bounds | verified (`prior_art_3d.papers` rows) |
| Numeric readback / layout JSON beside the image | SceneWeaver reflection gets top-down render + per-object layout. LayoutVLM numeric init. Not isolated alone | verified (`prior_art_3d.papers` rows) |
| Several views / orthographic | LL3M uses 5 views, SceneAssistant offers Top/Front/Side/Iso, LayoutVLM uses top-down. Evidence mixed: 3DCodeBench best view count varies by model (N=2 or 3). "Revisiting 3D LLM benchmarks" multi-view gains inconsistent. VLM-critic paper says single view brings Janus artifacts. No clean ablation found for scene editing | verified search summaries only (https://arxiv.org/abs/2606.01057, https://arxiv.org/html/2502.08503v1, https://arxiv.org/pdf/2509.15772) |
| Visual feedback loop at all | SceneCraft inner loop constraint 64.5 vs 26.1. SceneAssistant 65% vs 26.8% pref. BlenderAlchemy 28.2 vs 25.7. P3D-Bench small and model-dependent | verified (`prior_art_3d.papers`, `prior_art_3d.code_cad`) |
| Stated coordinate convention (up axis, handedness, units) | No paper found that measures it. Blender is Z-up right-handed meters. Three.js Y-up right-handed unitless. Unity Y-up left-handed | evidence: not found. Conventions: from prior knowledge, not fetched this session |
| Docs retrieval for API mistakes | LL3M BlenderRAG errors 3.29 -> 2.43. 3DCodeBench: most failures are API mismatches. Official Blender MCP bundles API docs + search tools | verified (`prior_art_3d.papers`, `prior_art_3d.blender`) |

## Generative 3D as one tool `prior_art_3d.generative`

| Service | One call takes / returns | Latency | Cloud/local | License | Source |
|---|---|---|---|---|---|
| Meshy | `POST /openapi/v2/text-to-3d` preview (prompt <=800 chars, untextured) then refine (textures). Returns task id. Poll or SSE. Outputs glb/obj/fbx/stl/usdz/3mf URLs | not on page | cloud, paid plan, credits (sample task 20) | proprietary | verified (read https://docs.meshy.ai/en/api/text-to-3d) |
| Tripo | text/image/multiview to 3D, texture, segmentation, retopology, rig. Push on completion. GLB/FBX/OBJ/USDZ | "in seconds" (marketing) | cloud. 1 credit = $0.01, 3D 10-30 credits | proprietary | verified (read https://developers.tripo3d.ai/) |
| Hyper3D Rodin | text or images, async submit/poll/download | not stated | cloud, credits | proprietary | verified (read https://docs.hyper3d.ai/). Formats not found |
| TRELLIS.2 (Microsoft) | image -> GLB mesh with PBR. 4B params | H100: ~3 s at 512^3, ~17 s at 1024^3, ~60 s at 1536^3 | local, >=24 GB GPU | MIT | verified (read https://github.com/microsoft/TRELLIS.2) |
| Hunyuan3D 2.1 (Tencent) | image -> mesh, then PBR texture | not stated. VRAM 10 GB shape, 29 GB both | local (also cloud via Tencent) | Tencent community license, excludes EU, UK, South Korea. >1M MAU needs license | verified (read https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1 and its LICENSE) |
| SAM 3D Objects (Meta) | image + mask -> object with pose, shape, texture, layout. Example exports Gaussian splat PLY | not stated | local | SAM License | verified (read https://github.com/facebookresearch/sam-3d-objects) |
| Spline AI | text/image -> 4 previews -> mesh, GLB+PBR | not stated | cloud, inside Spline | proprietary | search summary only |
- Both Blender MCPs, Unity MCP, and Spline already wrap these generators as one tool beside primitives (ahujasid `generate_3d`, Unity `generate_model`). verified (`prior_art_3d.blender`, `prior_art_3d.web_engines`).

- Output formats are meshes (GLB) or splats, not editable parametric objects. inferred.
