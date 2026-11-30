# How heyClicky draws `clicky`

This file records what is public about the drawing feature of heyClicky, on 2026-12-01. It is a part of `canvas_research`.

Each claim has a label. "verified" means that the session read the source. "inferred" is a conclusion. "a guess" has no check.

## What is public `clicky.public`

- heyClicky is closed source. The open repository `farzaa/clicky` is the first prototype, which has a pointer only. verified (read the file tree with `gh`, last push 2026-10-28).

- Version 1.1.1 (2026-10-23) draws on the screen in 2D and 3D. It draws circles, points, and sketches. It shows cards with photos. It builds a 3D model that the user turns, and the user clicks a part to ask about it. verified (read https://www.heyclicky.com/changelog).

- The shapes look hand-drawn, in the style of Excalidraw, from version 1.0.40. verified (changelog).

- A 3D figure is in the window of a drawing. Some PCs have a graphics card that cannot draw 3D the usual way. heyClicky has a second path for them. heyClicky keeps each drawing in the chat. From version 1.1.7, a drawing moves with the page when the page scrolls. verified (changelog).

- "Spatial context" (version 1.0.33): the user draws on the screen, and the drawing goes to the model as context. verified (changelog).

- The prototype points with a tag in the reply, `[POINT:x,y:label:screenN]`. The coordinates are pixels of the screenshot, and the origin is the top left corner. The app sends one screenshot for each display, at most 1280 pixels wide. One transparent window on each screen shows the pointer and lets clicks go through. verified (read https://isaac-flath.kit.com/posts/point-and-talk-how-clicky-s-ai-interface-works).

## What is not public `clicky.unknown`

- The format that the model of heyClicky writes for 2D and 3D. not found.

- The renderer. inferred: it is WebGL in a web view. The app has a path for weak graphics cards, and the app runs on macOS and Windows.

- Whether the model sees its own drawing. not found.

## Open forks that build the feature again `clicky.forks`

These forks are not heyClicky code.

### `c0mpli/hellobhai`

The fork has a Swift app and a Tauri app. Its last push was on 2026-11-02. verified (read `tauri/generated/prompts/model3d.txt`, `visual_explanation.txt`, the README, and the file tree).

- The renderer is a set of web pages in a web view. `three.min.js` draws 3D. `rough.js`, `dagre`, `katex`, and `prism` draw 2D.

- The model writes JSON lines, one command on each line. The model writes no JavaScript.

- The 3D commands are `anchor`, `part`, `group`, `array`, `cutaway`, `arrow`, `move`, `explode`, `label`, `highlight`, `focus`, `spin`, `fade`, and `camera`. The helpers `pins`, `smd`, and `port` add common detail in one line.

- A `part` has one of these shapes: box, cylinder, cone, tube, sphere, torus, capsule, extrude, loft, lathe, ribbon, cable.

- The prompt gives the 3D rules one time. It gives one unit (millimeters or meters). Y is up, X is the length of the object, and Z points to the viewer. The center of the object is the origin. `pos` is the center of a part, and `rot` is in degrees. `"sit":"board"` puts a part on top of a different part. Materials have names.

- `anchor` gives the box of the real object in screenshot pixels, with its yaw, pitch, and roll. Thus the model matches the object on the screen.

- The 2D commands have three modes. The rows mode and the diagram mode take no coordinates, because `dagre` does the layout. The math mode takes board coordinates. The board calculates each curve from an expression, and the prompt tells the model not to calculate curve points.

- Speech and drawing alternate. A `say` line comes first, then the commands for that sentence.

- The session found no sign that the model gets a render back. A search of `docs/architecture.md` found nothing. The session did not read that file in full.

### `DwijKansagara/heyclicky`

The fork is an Electron app that uses Gemini. verified (read `packages/shared/src/primitives.ts` and `packages/shared/src/gemini/prompts.ts`).

- The model puts tags in its reply text: `[DRAW:circle:{...}]`, `[DRAW:highlight:{...}]`, `[DRAW:arrow:{...}]`, and `[SCENE3D:{...}]`.

- A `SCENE3D` tag has a title and a list of parts. Each part has a geometry, a position, a color, and a text.

## The pattern `clicky.pattern`

Each of the three projects uses a stream of declarative commands and a fixed renderer. The model writes no code. The two forks send no render back to the model.

a guess: heyClicky works the same way.
