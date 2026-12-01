# tldraw alternatives for a canvas widget: survey notes (2026-12-01)

Look Before You Build record. Desk research only, no product code.

Method: npm registry JSON (`https://registry.npmjs.org/<pkg>`) for versions, dates, licence, peers; `gh api repos/<repo>` for stars, licence, last push; published npm tarballs downloaded to `pkgs/` in this folder and grepped with `grep.sh` for CSP-relevant code (`new Worker`, `WebAssembly`, `blob:`, `createObjectURL`, `new Function`, `eval(`, `indexedDB`, `localStorage`, CDN hosts). Grep counts are of shipped `.js/.mjs/.cjs` files, maps excluded.

Widget CSP under test: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:`. Consequences used below (inferred from CSP spec): no `'wasm-unsafe-eval'` so WebAssembly compile fails; no `'unsafe-eval'` so `new Function`/`eval` fail; `worker-src` falls back to `script-src 'self'`, so a same-origin module worker file is allowed but a `blob:` worker is not; `img-src` blocks `blob:` image URLs; `font-src` falls back to `default-src 'self'`, so self-hosted fonts work.

---

## Excalidraw `@excalidraw/excalidraw`

- Licence: MIT. Verified (npm registry latest manifest; `gh api repos/excalidraw/excalidraw` spdx MIT). No key, no watermark.
- Stars 136,663; last push 2026-11-30. Verified (gh api).
- Latest stable 0.18.1, published 2026-04-20; prior stable 0.18.0 on 2025-03-10. Verified (npm `time`). Cadence: stable releases about yearly; `next` builds near daily (latest `0.18.0-dabd83c`, 2026-11-25). Verified (npm dist-tags).
- Peer: `react ^17.0.2 || ^18.2.0 || ^19.0.0`. Verified (npm manifest). Fits React 18.3.1 and 19.
- What it is: a complete editor component with toolbar. Shapes, arrows that bind to shapes, text, freehand, images, selection and transform, undo, pan and zoom, PNG/SVG export. Inferred (well-known product; feature list not re-read today).
- Program API: `excalidrawAPI` gives `updateScene`, `getSceneElements`, `getSceneElementsIncludingDeleted`, `getAppState`, `addFiles`, `getFiles`, `scrollToContent`, `setActiveTool`, `onChange` (subscribe, returns unsubscribe), `onPointerDown/Up`, `history.clear`. Verified (read https://plus.excalidraw.com/docs/sdk/excalidraw/api/props/excalidraw-api). Scene is plain JSON elements. Inferred (known format; `convertToExcalidrawElements` skeleton helper exists, not re-read).
- Agent integrations: `excalidraw/excalidraw-mcp` "Fast and streamable Excalidraw MCP App", 5,718 stars, no licence file reported, last push 2026-03-24. Verified (gh api). `yctimlin/mcp_excalidraw` MIT, 2,709 stars, push 2026-11-28, "MCP server and Claude Code skill ... real-time canvas sync". Verified (gh api).
- Run time vs CSP (verified by grep of `dist/prod` of 0.18.1):
  - `new Worker(url, {type:"module"})` and WebAssembly (an emscripten chunk, `chunk-EIO257PC.js`, 1.7 MB) are used only for font subsetting. Code: when the worker fails it logs "Failed to use workers for subsetting, falling back to the main thread" and runs the WASM on the main thread. When that fails too, `getContent` catches and falls back to the font URL. Verified (read `chunk-K2UTITRG.js`). Consequence: under the CSP, SVG export and copy-as-SVG embed a font URL instead of a subset font, and the console logs errors. Inferred.
  - `new Function` only inside the emscripten chunk. Verified (grep).
  - Fonts: by default fetched from CDN; fallback base `https://esm.sh/@excalidraw/excalidraw@<ver>/dist/prod/`. Verified (grep `ASSETS_FALLBACK_URL`). Self-host: copy `dist/prod/fonts` and set `window.EXCALIDRAW_ASSET_PATH`. Verified (read https://plus.excalidraw.com/docs/sdk/excalidraw/installation). The docs set it in a `<head>` script; under `script-src 'self'` it must be set from a bundled module before import. Inferred.
  - `localStorage` used through a try/catch wrapper. Verified (grep `index.js`). No `indexedDB`, no `createObjectURL` in shipped JS. Verified (grep). `blob:` strings appear in export paths. Verified (grep).
- Size: `dist/prod/index.js` 492 KB + `chunk-K2UTITRG.js` 432 KB minified, plus lazy chunks and locales; `fonts/` 13 MB (Xiaolai CJK has 209 files). Verified (du on tarball). Unpacked package 46.8 MB. Verified (npm `unpackedSize`). Needs `index.css`. Verified (file present).

## tldraw `tldraw` (reference)

- Licence: custom "tldraw license", npm says `SEE LICENSE IN LICENSE.md`; GitHub spdx NOASSERTION. Verified (npm manifest; gh api; read LICENSE.md via gh api). Terms: use permitted in Development Environments only; "Not to use the Software in Production Environments" without a trial or commercial licence; must not interfere with licence-key enforcement; software "may collect and transmit usage data". Verified (LICENSE.md).
- Key behaviour: in production, without a key it logs errors and stops rendering after 5 s. "Production" for the check = HTTPS on a non-loopback domain with `NODE_ENV=production`. Hobby licence: free, non-commercial, discretionary approval, keeps a "made with tldraw" watermark; hobby/trial send licence id, type, SDK version, page URL. Commercial: priced by sales; 100-day trial. Verified (read https://tldraw.dev/sdk-features/license-key; search results for https://tldraw.dev/get-a-license/hobby).
- Note: the widget loads from `dsh-app://`, which the technical check may treat as non-production. That does not change the licence terms. Inferred.
- Old MIT line: `@tldraw/tldraw` 1.29.2 is MIT; 2.0.0 onward is the custom licence. Verified (npm manifest per version). 1.x is old and unmaintained. Inferred.
- Latest 5.6.2, 2026-11-20; releases several per month. Stars 51,686. Peer `react ^18.2.0 || ^19.2.1`. Verified (npm; gh api).
- Run time: `@tldraw/editor` default asset CDN `https://cdn.tldraw.com`; uses `createObjectURL`/`blob:` and `indexedDB` (persistence). Verified (grep tarball). Self-host assets possible (`@tldraw/assets`). Inferred.

## Quickdraw `@quickdrawjs/core`, `@quickdrawjs/react` (new, 2026)

- Licence MIT, "no license key". Watermark "Made with Quickdraw" on by default, off with `watermark: false`, "no phone-home". Verified (read README via `gh api repos/quickdrawjs/quickdraw/readme`; npm manifest MIT).
- Repo created 2026-07-31; 646 stars; last push 2026-11-30. Latest 0.3.0 on 2026-10-12, 6 versions total. Verified (gh api; npm). Young, pre-1.0.
- What it is: complete editor with floating toolbar, or headless. Pressure ink, highlighter, shapes (rect, ellipse, triangle, diamond, hexagon, star, cloud) with hand-drawn wobble, arrows "with draggable bend", lines, text, sticky notes, images (stored in document), selection/move/resize/rotate, undo/redo, pan/zoom/pinch, PNG export, grids, light/dark. Verified (README). Arrow binding: not found. The shape code has no binding fields (`src/shapes.js` arrow case). Verified (grep). SVG export: not found (no `svg` in `editor.js`). Verified (grep).
- Program API: `Store` with `listen(fn,{source})`, `transact`, `put`, `update`, `remove`, `applyDiff`, `undo`, `redo`, `getSnapshot`, `loadSnapshot`, each write tagged with a source (`user`/`remote`). Document = "flat map of immutable records", JSON-safe diffs. React `<Quickdraw snapshot onChange ref>`; `ref.current.editor.setTool`. Verified (read `src/store.js` signatures; README). MCP server: not found.
- Run time vs CSP: zero runtime deps, plain ESM source (`src/*.js`, 161 KB unminified). Verified (tarball). No Worker, WASM, eval, storage, CDN. Verified (grep). Fonts: two Libre Baskerville woff2 files shipped, referenced relative from `quickdraw.css`. Verified. One conflict: image import `readImage` does `img.src = URL.createObjectURL(blob)` (`src/editor.js:1990`), which `img-src 'self' data:` blocks; fix is a FileReader data URL (small patch). Verified (read code); impact inferred. Toolbar download uses `createObjectURL` for an anchor href (`src/ui.js:424`), not governed by `img-src`. Inferred.
- React peer `>=17`. Verified (npm).

## BlockSuite / AFFiNE edgeless

- `@blocksuite/affine` 0.22.4, MIT, published 2025-07-01; no stable since. `@blocksuite/presets` stuck at 0.19.5 (2024-12), MPL-2.0. Verified (npm). Repo `toeverything/blocksuite` MPL-2.0, 6,106 stars; its last commits (2025-06/07) are "sync affine blocksuite to packages"; development lives in the AFFiNE monorepo `blocksuite/` folder. Verified (gh api commits; AFFiNE contents). AFFiNE licence: MIT outside `packages/backend` and `packages/common/native`. Verified (AFFiNE LICENSE).
- What it is: `EdgelessEditor` web components (Lit), Yjs document, rich text. Verified (blocksuite README; integration-test deps list `lit`, `yjs`). Framework-agnostic, not a React component. Verified (README).
- CSP details: not checked. Size: large. A guess.

## Drauu `drauu`, `@drauu/core`

- MIT; 1.0.0 on 2026-01-13 (previous 0.4.3 on 2025-02-24). Repo moved to `made-in-common/drauu`, 1,529 stars. Verified (npm; gh api).
- What it is: headless SVG drawing for Slidev: stylus/pressure, line, rectangle, ellipse, undo/redo, serializable SVG. Verified (README). No selection/transform, no pan/zoom, no text. Inferred (not in README feature list).
- CSP: grep found none of the patterns. Verified. Size: `@drauu/core` unpacked 38.8 KB. Verified (npm).

## Konva `konva` + `react-konva`

- Konva MIT (LICENSE file; GitHub spdx shows NOASSERTION). Verified (tarball LICENSE; gh api). 15,081 stars; 10.12.0 on 2026-11-30, releases weekly. Verified.
- react-konva MIT, 6,448 stars; latest 19.3.2 with peer `react ^19.3.0`. For React 18 use the `legacy` tag 18.2.16. Verified (npm dist-tags, peers).
- What it is: canvas 2D scene-graph engine (shapes, `Transformer` for select/resize/rotate, drag, events, `toDataURL`, `toJSON`). No editor, no tools UI, no arrow binding, no text editing, no undo. Inferred (known API; not re-read today).
- CSP: no patterns found. Verified (grep). `konva.min.js` 196 KB. Verified (du).

## Fabric.js `fabric`

- MIT; 31,574 stars; 7.4.0 on 2026-05-18, about every 2 months. Verified (npm; gh api).
- What it is: canvas object model with built-in selection/transform, `PencilBrush` free drawing, `IText` editing, `toJSON`/`loadFromJSON`, `toSVG`/`toDataURL`, object events; zoom/pan via `viewportTransform`. No arrow binding, no undo, no toolbar. Inferred (known API; not re-read).
- CSP: only `import.meta.url` found. Verified (grep). Not a React component. `index.min.mjs` 292 KB. Verified (du).

## xyflow `@xyflow/react`

- MIT; 39,217 stars; 13.0.3 on 2026-11-23 (13.0.0 on 2026-11-16). Peer `react >=18`. Verified.
- What it is: node-and-edge graph editor (nodes, bound edges, pan/zoom, selection). No freehand, no free shapes. Inferred.
- CSP: none of the patterns. Verified (grep). Needs `style.css`. Verified (file present).

## Leafer `leafer-ui`, `leafer-editor`

- MIT; leafer-ui 4,528 stars; 2.3.4 on 2026-11-10, releases about every 2 weeks. Verified (npm; gh api).
- What it is: canvas engine "for the AI era" with scene tree; plugins `@leafer-in/editor` (select/scale/rotate/multi-select), `@leafer-in/arrow`, `@leafer-in/viewport`, `@leafer-in/export`, `@leafer-in/text-editor`, all 2.3.4 MIT. Verified (npm; read https://github.com/leaferjs/leafer-ui). No ready whiteboard; a commercial editor suite from PxGrow is mentioned. Verified (repo page). Freehand tool, undo: not found.
- CSP: `blob:` only as a URL-prefix check and export option. Verified (read min bundle context). `web.module.min.js` 304 KB. Verified. Not React.

## AntV infinite canvas

- `antvis/infinite-canvas-tutorial` 30 stars, last push 2024-05 (stale). The live one is `xiaoiver/infinite-canvas-tutorial`, MIT, 1,123 stars, push 2026-12-01. Verified (gh api). Packages `@infinite-canvas-tutorial/ecs` 0.0.9 and `/webcomponents` 0.0.11 (2026-03-11), MIT, Lit + `@antv/g-device-api` (WebGL/WebGPU). Verified (npm deps). A tutorial, pre-1.0. WASM use under WebGPU: a guess.
- `@antv/g` 6.3.3 MIT (renderer). Verified (npm). Engine only.

## Penpot

- App only (design tool), MPL-2.0, 63,016 stars. Verified (gh api). No embeddable library found. Not a candidate.

## JSON Canvas (Obsidian format)

- Spec repo `obsidianmd/jsoncanvas` MIT, 4,046 stars. Verified (gh api).
- `json-canvas-viewer` 4.3.2 (2026-05-18), MIT, 89 stars; viewer only, with React/Vue/Preact wrappers. Verified (npm; README). No editor found. Useful only as a storage format idea.

## Plait / Drawnix

- `@plait/core` 0.94.1 (2026-09-23) MIT, framework-agnostic drawing framework (roughjs). Verified (npm). `@plait-board/react-board` 0.4.0-0 prerelease (2025-11), no licence field. Verified (npm). Drawnix app MIT, 15,128 stars, push 2026-09-08. Verified (gh api). Mind map, flowchart, freehand. Verified (repo description). CSP: not checked.

## Others found (one line each)

- Freero `antonber/freero`: MIT whiteboard app with MCP server, 18 stars, created 2026-10-27. App, no library. Verified (gh api).
- Flowscape `@flowscape-ui/canvas-react` 1.1.1 (2025-08-28), Apache-2.0, 21 stars, node canvas, React 18/19. Verified (npm; gh api).
- `react-sketch-canvas` 8.0.0 (2026-05-27) MIT, freehand only. Verified (npm).
- `perfect-freehand` 1.2.3 MIT, stroke library (used by tldraw/Excalidraw). Verified (npm).
