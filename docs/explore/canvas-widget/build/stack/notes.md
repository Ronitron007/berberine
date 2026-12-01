# Canvas widget stack: fact check (2026-12-01)

Labels: **verified (read X)**, **verified (ran X)**, **inferred**, **a guess**, **not found**.
Downloaded tarballs: `dl/` (npm pack). Spikes: `spike/bench.mjs`, `spike/*.jsx|js` (esbuild bundles).

Look Before You Build record: this file is the record. Nothing was built. Every package below is an adoption candidate; none was rejected for being a dependency.

## A. MCP image results

- Current spec version is `2026-07-28` (all links on the tools page point to it). Verified (read https://modelcontextprotocol.io/specification/latest/server/tools).
- Image content item: `{ "type": "image", "data": "<base64>", "mimeType": "image/png", "annotations"?: { audience, priority, lastModified } }`. Verified (same page).
- Other content types: `text`, `audio`, `resource_link` (`uri`, `name`, `description?`, `mimeType?`), `resource` (embedded, `resource: { uri, mimeType, text | blob }`). Servers that embed resources SHOULD implement the `resources` capability. Resource links "are not guaranteed to appear in the results of a `resources/list` request". Verified (same page).
- `structuredContent` + `outputSchema` exist; a tool with structured content SHOULD also return the JSON in a text block. Verified (same page).
- New in 2026-07-28: every request MUST carry `_meta` (`io.modelcontextprotocol/protocolVersion`, `clientInfo`, `clientCapabilities`); results carry `resultType`. Verified (same page).
- SDK gap: `@modelcontextprotocol/sdk` latest 1.32.2 (MIT, 2026-10-23) has `LATEST_PROTOCOL_VERSION = '2025-11-25'`. The v2 split packages (`@modelcontextprotocol/core|server` 2.4.0, 2026-10-23) also have `LATEST_PROTOCOL_VERSION = "2025-11-25"`. Verified (ran npm registry query; grepped `dist` of both tarballs). Neither SDK speaks 2026-07-28 yet. The image content shape is unchanged across these versions. Verified (spec page + `ImageContentSchema` in sdk types).
- The repo already uses the v2 split packages: `deepwidgets/mcp/package.json` pins `@modelcontextprotocol/server` 2.2.0, `client` 2.2.0, `node` 2.0.0. Verified (read file).
- SDK usage: a tool handler returns `{ content: [{ type: 'image', data: base64, mimeType: 'image/png' }, { type: 'text', text: '...' }] }`. Verified for the shape (spec + schema); exact `registerTool` call signature in 2.x: inferred from 1.x, not read.

Clients:

| Client | Model sees MCP image? | Limit | Source |
|---|---|---|---|
| Claude Code | Yes, inline (PNG, JPEG, GIF, WebP); may be scaled/compressed; original bytes saved to `tool-results/` (v2.1.283+) | `MAX_MCP_OUTPUT_TOKENS` default 25,000 tokens, and image results stay under it even when `anthropic/maxResultSizeChars` is set; warning at 10,000; HTTP/SSE response cap 16 MiB | verified (read https://code.claude.com/docs/en/mcp, "MCP output limits and warnings", "Images in tool results") |
| Cursor | `cursor.com/docs/context/mcp` now 308-redirects to `docs.grok.com/build/agents-window/mcp` ("Grok Build"). That page: images are attached to chat; "If the model supports images, it analyzes them." No size limit given | not found | verified (read redirected page); a forum thread reports model receives image but UI did not render it: https://forum.cursor.com/t/regression-mcp-tool-image-content-no-longer-renders-in-agent-chat-model-receives-it-ui-does-not/168824 (title only, not read) |
| Codex CLI | Yes since openai/codex#5600 "Render MCP tool call result images to the model", merged 2025-10-27 | not found | verified (ran `gh pr view 5600 -R openai/codex`); https://github.com/openai/codex/pull/5600 |
| Claude Desktop / claude.ai | Mixed. Open issue: model sees the image but UI does not render it inline; later reports on Claude Desktop 1.8555.0 of empty image slots and only the first image arriving | ~150,000 characters: above it, with the code sandbox on, the result goes to the sandbox filesystem. A "1MB" tool-result error is reported by the community only | verified (read https://github.com/anthropics/claude-ai-mcp/issues/238, https://claude.com/docs/connectors/building/mcp-apps/troubleshooting); 1 MB: a community report, not official |

- Claude API image limits: 10 MB base64 per image (API), 8000x8000 px max; cost is `ceil(w/28) x ceil(h/28)` visual tokens; Claude 4.7+ long edge 2,576 px / 4,784 tokens max, other models 1,568 px / 1,568 tokens; more than 20 images in a request lowers the per-image limit (keep each side at most 3,000 px). Verified (read https://platform.claude.com/docs/en/build-with-claude/vision).
- Token cost depends on pixels, not bytes. A 1024x768 render is about 37x28 = 1,036 visual tokens whether the PNG is 200 KB or 1 MB. Inferred from the formula above.
- Base64 grows bytes by 4/3: 1 MB PNG is about 1.33 M characters, far above the ~150,000-character claude.ai/Desktop threshold. Inferred.
- `resource_link` vs embedded resource vs `image`: only `image` is documented as shown to the model in Claude Code. No source found that says any of these four clients sends a `resource_link` or an embedded `blob` PNG to the model as pixels. Not found. Inferred: return `image` (downscaled, about 1024 px long edge, PNG or WebP) plus a `resource_link` (or a file path in text) to the full-size file for a client or agent that wants it.

## B. three.js

- Current: r187, npm `three` 0.187.0, MIT, published 2026-10-30. Verified (ran npm registry; https://github.com/mrdoob/three.js/releases/tag/r187).
- `build/three.module.js` does NOT stand alone: it imports from `./three.core.js` (1.47 MB) and is 0.66 MB itself. Package `exports["."].import` = `./build/three.module.js`. Verified (read tarball `build/`, `package.json`). With a bundler (Vite) this is transparent. Inferred.
- Addon paths (via `exports["./addons/*"]` -> `examples/jsm/*`), all present in 0.187.0. Verified (read tarball, `@three_import` doc tags):
  - `import { OrbitControls } from 'three/addons/controls/OrbitControls.js'`
  - `import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'`
  - `import { Line2 } from 'three/addons/lines/Line2.js'` (+ `LineGeometry`, `LineMaterial`, `LineSegments2`; a `lines/webgpu/` variant also ships)
- CSS2DRenderer draws labels as DOM elements over the canvas, so `canvas.toDataURL()` does not contain them. Inferred (from how CSS2DRenderer works; not run). Labels in a snapshot need sprites/canvas textures or text meshes.
- WebGL: `WebGLRenderer` asks only for `'webgl2'` and throws `Error creating WebGL context` when it gets null; no WebGL 1 fallback. Verified (read `build/three.module.js` ~line 16234).
- Detection: `import WebGL from 'three/addons/capabilities/WebGL.js'`; `WebGL.isWebGL2Available()` (try `canvas.getContext('webgl2')`). Also wrap `new WebGLRenderer()` in try/catch and listen for `webglcontextlost`. Verified (read `examples/jsm/capabilities/WebGL.js`).
- No-WebGL fallback: `SVGRenderer` still ships at `three/addons/renderers/SVGRenderer.js` (with `Projector.js`). Its doc lists limits: no advanced shading, no textures, no shadows. No software rasterizer ships. Verified (read `examples/jsm/renderers/`).
- CSP: no `new Function`, `eval(`, `new Worker`, `WebAssembly` in `three.core.js` or `three.module.js`; the one `createObjectURL` hit is in a JSDoc comment (LoadingManager). Shaders compile through the GL API, not JS eval. A tree-shaken bundle of renderer + mesh + light + `toDataURL` has no `blob:`/Worker/WebAssembly string. Verified (ran grep on tarball; ran esbuild bundle `spike/plain.js`). Runs under `script-src 'self'`, no wasm, no blob: inferred (not run in a CSP page).
- `toDataURL` after render: needs `new WebGLRenderer({ preserveDrawingBuffer: true })`, or call `toDataURL` right after `render()` in the same task. Inferred (WebGL drawing-buffer rule; option name verified in source).
- Bundle size (esbuild, minified, production): plain three scene 539 KB min / 135 KB gzip. Verified (ran `spike/plain.js`).

## C. three-mesh-bvh

- 0.10.0, MIT, 2026-11-24, peer `three >= 0.159.0`. Verified (ran npm registry; https://github.com/gkjohnson/three-mesh-bvh/releases/tag/v0.10.0).
- API (verified, read `src/index.d.ts` and `src/core/MeshBVH.js` in tarball):
  - `new MeshBVH(geometry: BufferGeometry, options?: BVHOptions)`; or patch `BufferGeometry.prototype.computeBoundsTree = computeBoundsTree`, then `geometry.computeBoundsTree()`.
  - `bvh.intersectsGeometry(geometry: BufferGeometry, geometryToBvh: Matrix4): boolean`. Uses `geometry.boundsTree` of the other geometry when it exists.
  - `bvh.closestPointToGeometry(geometry, geometryToBvh: Matrix4, target1?: HitPointInfo, target2?: HitPointInfo, minThreshold = 0, maxThreshold = Infinity): HitPointInfo | null` (`.distance`, `.point`, `.faceIndex`).
  - Also `intersectsBox(box, boxToMesh)`, `intersectsSphere`, `closestPointToPoint`, `shapecast`, `bvhcast(otherBVH, matrixToLocal, callbacks)`.
  - `geometryToBvh` = `inverse(meshA.matrixWorld) * meshB.matrixWorld`. Inferred from the parameter name.
- Workers: main entry has no Worker or WebAssembly. Workers are a separate entry `three-mesh-bvh/worker`; in 0.10.0 those worker classes fall back to a `blob:` URL when the module fails to load. Do not import `/worker` under the CSP. Verified (read `package.json` exports, grep, release notes). 0.10.0 also sets a `window.__THREE_MESH_BVH__` global. Verified (release notes).
- Cost, Node 22-ish on this Mac, TorusKnot 4,000 tris vs Sphere 3,968 tris (verified, ran `spike/bench.mjs`):
  - build both BVHs: 9.3 ms
  - `intersectsGeometry`: 0.33 ms overlapping, under 0.01 ms apart
  - `closestPointToGeometry`: 17 ms touching, 6.4 ms near (gap 0.2), 4.9 ms far
  - So pairwise distance for 200 parts (19,900 pairs) is too slow without a bounding-box broad phase. Inferred.

## D. @react-three/fiber

- Latest 9.8.2, MIT, 2026-10-14. Peer `react >=19 <19.4`, `react-dom >=19 <19.4`, `three >=0.156`. React latest is 19.3.1. Verified (ran npm registry). v9.0.0 (2025-02-19) was the first stable React 19 release (`react ^19.0.0`). v10 is alpha (`10.0.0-alpha.6`). Verified (registry; https://github.com/pmndrs/react-three-fiber/releases).
- v8 latest is 8.18.0 with peer `react >=18 <19`. Verified (registry).
- The repo pages are on React 18.3.1 today: `deepwidgets/shell/package.json` and `deepwidgets/widget-kit/package.json`. `docs/specs/react19.md` exists. Verified (read files). So R3F 9 needs the React 19 move first; R3F 8 is the React 18 line.
- Paragraph: for a scene rebuilt from a JSON list of 20 to 200 primitives, R3F adds declarative diffing (keyed parts update in place, unmount disposes), a render loop, pointer events and raycast hooks, and the drei helper library. Plain three needs a small reconcile function (map part id to Object3D; add, update, remove, dispose), which at this scale is about 100 lines. Inferred. Cost: R3F imports `* as THREE` and registers the whole namespace, so three does not tree-shake. Bundles (esbuild, minified, production; verified, ran `spike/`): plain three scene 539 KB / 135 KB gzip; React only 223 KB / 69 KB; full three namespace + React 976 KB / 262 KB; R3F minimal scene 1,160 KB / 321 KB. So R3F costs about 400 KB min more than plain three + React. The bundle has no `eval`/`new Function`; its `blob:` strings are three loader URL helpers. Verified (grep on bundle). Offscreen render: one `<Canvas>` is one WebGL context. A second picture (other camera, other size) is done with the `gl` from `useThree` into a `WebGLRenderTarget` + `readRenderTargetPixels`, or a second plain `WebGLRenderer`; that is plain three code either way. Chromium limits live WebGL contexts per page (about 16). Inferred / a guess for the number.

## E. 2D packages

| Package | Version | Licence | Last release | CSP (`script-src 'self'`, no wasm, no blob:) |
|---|---|---|---|---|
| `roughjs` | 4.6.6 | MIT | 2023-11-20; repo last push 2024-07-28, not archived, 42 open issues | no eval/Worker/wasm/blob in package. Verified (grep tarball) |
| `perfect-freehand` | 1.2.3 | MIT | 2026-02-01 | no deps, none of those APIs. Verified (grep) |
| `@dagrejs/dagre` | 3.1.4 | MIT | 2026-11-24 (2.0.0 2025-11-20, 3.0.0 2026-03-22); ESM `dist/dagre.esm.js`, dep `@dagrejs/graphlib` 4.0.8 | none of those APIs. Verified (grep) |
| `elkjs` | 0.12.2 | EPL-2.0 OR GPL-3.0-or-later | 2026-11-25 | use `elkjs/lib/elk.bundled.js` (1.65 MB, GWT output): with no `workerUrl` it runs a fake in-thread worker. `new Worker` appears only in the `workerUrl` path. Do not use `elk-api.js` + `workerUrl` (needs a worker script; script-src 'self' could serve it, but default `worker-src` falls back to `script-src`). Verified (read README, grep bundle); the `worker-src` point is inferred |

Sources: https://registry.npmjs.org/roughjs, /perfect-freehand, /@dagrejs/dagre, /elkjs; https://github.com/pshihn/rough; https://github.com/kieler/elkjs (README in tarball).

- roughjs SVG mode: `rough.svg(svgElement)` returns a RoughSVG whose shape calls return `<g>` nodes; `rough.generator()` returns drawables without DOM. Verified that `bundled/svg.d.ts`, `generator.d.ts`, `canvas.d.ts` exist; method names from memory, inferred. Rough output is random per call unless `options.seed` is fixed. Inferred (a known roughjs option; not read here).
- elkjs licence (EPL-2.0) is weak copyleft; dagre is MIT. Verified (registry).

SVG to PNG data URL without `blob:`:

1. `const xml = new XMLSerializer().serializeToString(svgEl)` (with `xmlns` set).
2. `img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)` (allowed by `img-src data:`).
3. `await img.decode()`, `ctx.drawImage(img, 0, 0, w, h)` on a canvas, `canvas.toDataURL('image/png')`.

Inferred (standard method; not run under the CSP here).

Limits:
- SVG used as an image runs no script and loads no external resources (images, stylesheets); only `data:` inlined ones work. Verified (read https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image). So fonts must be inlined as `@font-face { src: url(data:font/woff2;base64,...) }` inside the SVG, or text falls back to system fonts. Inferred. Page CSS does not apply inside the image; styles must be inline. Inferred.
- `foreignObject`: Chromium taints the canvas for SVG with `foreignObject` loaded over http, but not for a `data:` URL; a 2024 Intent to Ship extends no-taint to `blob:` URLs. WebKit taints on `foreignObject`. Sources: https://groups.google.com/a/chromium.org/g/blink-dev/c/JpA2vmA9XT8 (title read via search, body not read), https://bugs.webkit.org/show_bug.cgi?id=180301 (search snippet). Status in Electron 44's Chromium: not checked. Avoid `foreignObject`: use `<text>`. Inferred.
- `img-src 'self' data:` must also allow the SVG's inner `data:` images. Inferred.
