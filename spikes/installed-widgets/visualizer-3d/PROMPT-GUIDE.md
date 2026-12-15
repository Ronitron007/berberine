# Prompt guide for the 3D Visualizer

This guide matches the runtime. Every key, shape and material name here is the name that `getScene()` returns. Copy a key from `getScene()`, never from memory.

## 1. The call shape

```js
await setScene({objects: [...], links: []})
```

- Use `await`. `window.setScene` returns a Promise. The host runs `normalize` on the scene, then the page runs `verify()` on the result. The Promise rejects with the message of a failure.
- The agent action `setScene` takes the same path. It is a query, so that it can wait for the verdict of the page.
- `objects` and `links` are the minimum. A scene with no objects and no links is refused.
- `getScene()` needs no `await`. It returns a copy of the scene on screen, or null.

## 2. Keys

### Scene keys

| Key | Type | When you omit it |
|---|---|---|
| `title` | string, up to 120 characters | `"Untitled scene"` |
| `notes` | string, up to 600 characters | `""` |
| `background` | `"#rrggbb"` or null | null: the dark default `#1b1c1f` |
| `objects` | array of objects, up to 600 | `[]` |
| `links` | array of links, up to 300 | `[]` |
| `steps` | array of strings, up to 12, or null | null |
| `precaution` | string, up to 90 characters, or null | null: no red note at top right |
| `timeline` | array of entries, up to 60, or null | null: the scene stays still |

### Object keys

| Key | Type | When you omit it |
|---|---|---|
| `id` | string, up to 40 characters, or null | null. A timeline can then name the part only by `label`. |
| `shape` | a name from the shapes table | `"box"`. An unknown name also gives `"box"`. |
| `position` | `[x, y, z]`, the center of the box of the part | `[0, 0, 0]`. A short array gets 0 for each missing number. |
| `size` | `[x, y, z]`, the full extent before rotation | `[1, 1, 1]`. Each number becomes positive, at least 0.001. |
| `rotation` | `[x, y, z]` in degrees, or null | null: no rotation. `[0, 0, 0]` also becomes null. |
| `pivot` | `"top"`, `"base"`, `"mouth"`, `"grip"`, `"pour"`, or null | null: the part turns about its centre. |
| `parent` | the `id` or `label` of another part, or null | null. A name of no part, or of the part itself, becomes null. |
| `fill` | number, or null | null: 0.6 in a container shape, full in any other shape. |
| `color` | `"#rrggbb"` | `"#9aa4b2"`. `"#abc"` grows to `"#aabbcc"`. An unknown name gives `"#9aa4b2"`. |
| `material` | a name from the materials table, or null | null: `glass` for conical flask, watch glass, pipette and thermometer, `plastic` for the rest. |
| `label` | string, up to 40 characters, or null | null: no label. |
| `spin` | `[x, y, z]` in degrees per second, or null | null. Each value is cut to -720..720. |
| `motion` | `"bob"`, `"sway"`, `"pulse"`, `"orbit"`, or null | null |
| `step` | whole number 1 to 12, or null | null: the part is always there. |

`normalize` drops an unknown key without a message. A key spelled from memory, such as `pos`, is lost, and the part gets the default.

### Link keys

| Key | Type | When you omit it |
|---|---|---|
| `from` | `[x, y, z]` | `[0, 0, 0]` |
| `to` | `[x, y, z]` | `[0, 0, 0]`. A link with `from` equal to `to` is dropped. |
| `color` | `"#rrggbb"` | `"#6b7280"` |
| `arrow` | boolean | false. With true, an arrow head shows at `to`, and dots flow from `from` to `to`. |
| `width` | number, up to 5, or null | null: the default rod width |
| `label` | string, up to 40 characters, or null | null |

### Timeline keys

| Key | Type | When you omit it |
|---|---|---|
| `t0` | seconds, 0 to 600 | 0 |
| `t1` | seconds, at least `t0` | `t0` |
| `caption` | string, up to 160 characters, or null | null |
| `precaution` | string, up to 90 characters, or null | null |
| `actions` | array of actions, up to 40 | `[]` |
| `part` (action) | the `id` or `label` of a part | The action is dropped. |
| `prop` (action) | `position`, `scale`, `rotation`, `opacity`, `colour`, `text`, `visible`, `carry`, `drop`, `fill` | The action is dropped. `color` becomes `colour`. |
| `from` (action) | a value of the prop, or null | null: start from the current value |
| `to` (action) | a value of the prop | The action is dropped. |
| `ease` (action) | `"in-out"`, `"linear"`, `"in"`, `"out"` | `"in-out"` |

## 3. Shapes

| Shape | What `size` does |
|---|---|
| `box` | fills the size |
| `rounded box` | fills the size, with soft edges |
| `sphere` | `[d, d, d]` gives a ball. Unequal values give an ellipsoid. |
| `cylinder` | axis on Y: `[diameter, height, diameter]` |
| `cone` | axis on Y, tip up: `[base diameter, height, base diameter]` |
| `capsule` | axis on Y, round ends: `[diameter, total height, diameter]` |
| `torus` | a ring flat in XZ: `[outer diameter, tube thickness, outer diameter]` |
| `plane` | a sheet in XZ: `[width, 0.01, depth]` |
| `tube` | an open pipe that stretches to the size |
| `beaker` | a container. It keeps its proportions: the largest side equals the largest size value. |
| `bottle` | a container that keeps its proportions |
| `vase` | a container that keeps its proportions |
| `bowl` | a container that keeps its proportions, open at the top |
| `conical flask` | a container that keeps its proportions. `flask` and `erlenmeyer flask` also give it. |
| `watch glass` | a shallow dish that keeps its proportions. `dish` also gives it. |
| `thermometer` | keeps its proportions, narrow end down |
| `pipette` | keeps its proportions, narrow end down |
| `stir bar` | keeps its proportions, lies along X |

A shape that keeps its proportions is not as wide as its `size`. A `beaker` of size `[0.08, 0.08, 0.08]` is 0.08 high and 0.063 wide.

## 4. Materials

| Material | Look, from the viewer |
|---|---|
| `glass` | clear: transmission 0.92, roughness 0.05 |
| `liquid` | opaque, with a gloss coat. Glass shows only opaque parts behind it, so a liquid shows through glass. |
| `metal` | fully metallic, roughness 0.3 |
| `iron` | metallic 0.85, rougher: roughness 0.5 |
| `wood` | not metallic, roughness 0.7 |
| `plastic` | the default: roughness 0.45, a light coat |
| `ceramic` | roughness 0.25, a gloss coat |
| `rubber` | roughness 0.85 |
| `matte` | roughness 0.9 |

## 5. Tracks

A track is one action in one timeline entry:

```js
{t0: 2.2, t1: 3.2, caption: "The jug travels to the cup", precaution: null,
 actions: [{part: "jug", prop: "position", from: null, to: [0.195, 0.95, -0.05], ease: "in-out"}]}
```

- `t0` and `t1` are absolute seconds from the start of the scene. They are not offsets from the entry before.
- A track holds at both ends. Before `t0`, the part holds `from`, or its value from the object keys when `from` is null. After `t1`, the part holds `to`.
- A part with no track stays still.
- The timeline plays one time and stops at the last `t1`. It does not loop.
- `position` and `rotation` take `[x, y, z]`. `scale` takes a number or `[x, y, z]`. `opacity` takes 0 to 1. `visible` takes true or false. `colour` takes `"#rrggbb"`. `text` takes a string.

## 6. Anchors

Each part has five anchors, from the box of the part:

| Anchor | Point |
|---|---|
| `top` | the centre of the top face |
| `base` | the centre of the bottom face |
| `mouth` | the centre of the top face, the same point as `top` |
| `grip` | the -X side, at half height |
| `pour` | the top edge on +X |

- `pivot` names the anchor that a part turns about. The anchor stays at its place while the part turns.
- The default is the centre. With `pivot: null`, the part turns about the centre of its box.
- `position` is the place of the part with no rotation. The pivot keeps that anchor fixed when a rotation applies.

## 7. parent, carry and drop

- `parent` sets a holder from the start. The `position` and `rotation` of the part are then in the frame of the parent, from the centre of the parent.
- A child moves and turns with its parent. A parent of a parent also counts.
- `carry`: `{part: "cup", prop: "carry", from: null, to: "tray", ease: "linear"}`. At `t0`, the tray picks up the cup. The cup does not jump. After the carry, its `position` and `rotation` keys are in the frame of the tray.
- `drop`: `{part: "cup", prop: "drop", from: null, to: true, ease: "linear"}`. At `t0`, the cup is free again, at the place where it is.
- A liquid with the same `shape`, `position`, `size` and `rotation` as a container becomes the child of that container. A liquid that the timeline moves, turns, carries or drops stays free.

## 8. fill

- `fill` is the level of a liquid, from 0 (empty) to 1 (to the rim). It rises from the floor of the container.
- A `fill` key changes it on the timeline: `{part: "cup water", prop: "fill", from: 0, to: 0.8, ease: "linear"}`.
- At 0 the liquid shows nothing.
- With no `fill` and no fill key, a liquid in a container shape shows 0.6. The container shapes are `beaker`, `bottle`, `vase`, `bowl` and `conical flask`. A liquid in any other shape shows full.
- A `fill` outside 0..1 fails `verify()`.

## 9. window.VERIFY

| State | What `setScene` does with a scene that fails `verify()` |
|---|---|
| `window.VERIFY = true`, or not set (the default) | It rejects with the message. The scene on screen stays. A red notice over the stage shows the message. |
| `window.VERIFY = false` | It shows the scene. Each failure goes to the console as a warning and comes back in `warnings`. An amber notice over the stage shows the failures. |

- The page reads `window.VERIFY` at each call. A change applies to the next call.
- A scene that passes gives no message.
- A refusal names the part, and the second part where there is one, and the time: `a and b overlap by 10 mm at 0 s`.
- `verify()` refuses:
  - two solid parts that overlap by more than 6 mm, at any time. A liquid, a part and its parent, and a part whose base sits in an open container do not count.
  - a move that ends with a part outside the frame. The frame is the box that the camera fits around the scene at load.
  - a turn about `pour` that ends with the lip over a part that is not an open container, or over the floor. Each rotation track of a part with `pivot: "pour"` counts, also the turn back.
  - a carrier that hides while it carries a part, and a dropped part with no support before its next carry.
  - a `fill` or a fill key outside 0..1.

## 10. Mistakes

| Mistake | Cause | Fix | Does verify() catch it? |
|---|---|---|---|
| A part rides with its carrier for ever | A `carry` with no `drop` | Add a `drop` at the time the part must stay | No |
| The cup fills before the water arrives | The fill key starts before the tip ends | Start the fill key at the `t1` of the tip | No |
| A part travels out of view | A `position` target outside the frame | Keep each target inside the scene at load, or add a part that widens the frame | Yes: `has a target outside the frame` |
| The scene is refused on load | Two parts share a point, or overlap by more than 6 mm | Work out each `position` from the size of the part under it | Yes: `a and b overlap by N mm at 0 s` |
| A part sits at the origin, or a key does nothing | A key spelled from memory, such as `pos` or `material: "steel"` | Copy each key and value from `getScene()` | No. `normalize` drops the key without a message. |
| A tool swings through the wall, or the pour misses | The pivot is left at the centre | Set `pivot: "pour"` for a pour, or the anchor the tool turns about | Only when the swing hits a solid part. The pour check runs only for `pivot: "pour"`. |

## 11. Camera and controls

- At load, the camera fits the whole scene, and the view turns slowly. Press **Turn** to stop or start the turn. The turn stops while the timeline plays.
- Drag to turn, scroll to zoom, right-drag to move. Double-click or press **Reset view** to go back to the fitted view.
- **Play steps** runs the timeline one time. It does not loop. Drag the bar to scrub to any time, forward or back.
- Label at most 8 parts. The viewer does not stop more labels, but more labels crowd.
- The background is dark. Give each part a medium or light colour. Do not use black.

## Worked example: a jug, a cup, a tap and a table

The jug leaves the tap, travels to the cup, pours, fills the cup to 0.8, and returns. Paste it into the console of the widget. It passes `verify()` with no message.

```js
await setScene({
  "title": "Jug pours into a cup",
  "notes": "A jug leaves the tap, travels to the cup, pours until the cup is 0.8 full, and returns.",
  "background": null,
  "objects": [
    {"id": "table", "shape": "box", "position": [0, 0.73, 0], "size": [1.2, 0.04, 0.6], "rotation": null, "pivot": null, "parent": null, "fill": null, "color": "#a0703f", "material": "wood", "label": "Table", "spin": null, "motion": null, "step": null},
    {"id": "leg1", "shape": "cylinder", "position": [-0.55, 0.355, -0.25], "size": [0.05, 0.71, 0.05], "rotation": null, "pivot": null, "parent": null, "fill": null, "color": "#8a6642", "material": "wood", "label": null, "spin": null, "motion": null, "step": null},
    {"id": "leg2", "shape": "cylinder", "position": [0.55, 0.355, -0.25], "size": [0.05, 0.71, 0.05], "rotation": null, "pivot": null, "parent": null, "fill": null, "color": "#8a6642", "material": "wood", "label": null, "spin": null, "motion": null, "step": null},
    {"id": "leg3", "shape": "cylinder", "position": [-0.55, 0.355, 0.25], "size": [0.05, 0.71, 0.05], "rotation": null, "pivot": null, "parent": null, "fill": null, "color": "#8a6642", "material": "wood", "label": null, "spin": null, "motion": null, "step": null},
    {"id": "leg4", "shape": "cylinder", "position": [0.55, 0.355, 0.25], "size": [0.05, 0.71, 0.05], "rotation": null, "pivot": null, "parent": null, "fill": null, "color": "#8a6642", "material": "wood", "label": null, "spin": null, "motion": null, "step": null},
    {"id": "tap", "shape": "cylinder", "position": [-0.45, 0.9, -0.15], "size": [0.04, 0.3, 0.04], "rotation": null, "pivot": null, "parent": null, "fill": null, "color": "#c0c4cc", "material": "metal", "label": "Tap", "spin": null, "motion": null, "step": null},
    {"id": "spout", "shape": "cylinder", "position": [-0.37, 1.03, -0.15], "size": [0.03, 0.12, 0.03], "rotation": [0, 0, 90], "pivot": null, "parent": null, "fill": null, "color": "#c0c4cc", "material": "metal", "label": null, "spin": null, "motion": null, "step": null},
    {"id": "jug", "shape": "beaker", "position": [-0.36, 0.82, -0.15], "size": [0.14, 0.14, 0.14], "rotation": null, "pivot": "pour", "parent": null, "fill": null, "color": "#e3f1f6", "material": "glass", "label": "Jug", "spin": null, "motion": null, "step": null},
    {"id": "jug water", "shape": "beaker", "position": [-0.36, 0.82, -0.15], "size": [0.14, 0.14, 0.14], "rotation": null, "pivot": null, "parent": null, "fill": 0.7, "color": "#4a8fd8", "material": "liquid", "label": null, "spin": null, "motion": null, "step": null},
    {"id": "cup", "shape": "beaker", "position": [0.25, 0.79, -0.05], "size": [0.08, 0.08, 0.08], "rotation": null, "pivot": null, "parent": null, "fill": null, "color": "#dfeef4", "material": "glass", "label": "Cup", "spin": null, "motion": null, "step": null},
    {"id": "cup water", "shape": "beaker", "position": [0.25, 0.79, -0.05], "size": [0.08, 0.08, 0.08], "rotation": null, "pivot": null, "parent": null, "fill": 0, "color": "#4a8fd8", "material": "liquid", "label": "Water", "spin": null, "motion": null, "step": null}
  ],
  "links": [
    {"from": [0.25, 1.02, -0.05], "to": [0.25, 0.84, -0.05], "color": "#9cc9f0", "arrow": true, "width": 0.004, "label": "Pour"}
  ],
  "steps": null,
  "precaution": null,
  "timeline": [
    {"t0": 0, "t1": 1.2, "caption": "The jug slides out from under the tap", "precaution": null, "actions": [{"part": "jug", "prop": "position", "from": null, "to": [0, 0.82, -0.05], "ease": "in-out"}]},
    {"t0": 1.2, "t1": 2.2, "caption": "The jug lifts", "precaution": null, "actions": [{"part": "jug", "prop": "position", "from": null, "to": [0, 0.95, -0.05], "ease": "in-out"}]},
    {"t0": 2.2, "t1": 3.2, "caption": "The jug travels to the cup", "precaution": null, "actions": [{"part": "jug", "prop": "position", "from": null, "to": [0.195, 0.95, -0.05], "ease": "in-out"}]},
    {"t0": 3.2, "t1": 4.4, "caption": "The jug tips about its lip", "precaution": null, "actions": [{"part": "jug", "prop": "rotation", "from": null, "to": [0, 0, -100], "ease": "in-out"}]},
    {"t0": 4.4, "t1": 6.4, "caption": "The cup fills to 0.8", "precaution": null, "actions": [{"part": "cup water", "prop": "fill", "from": 0, "to": 0.8, "ease": "linear"}, {"part": "jug water", "prop": "fill", "from": 0.7, "to": 0.15, "ease": "linear"}]},
    {"t0": 6.4, "t1": 7.6, "caption": "The jug turns upright", "precaution": null, "actions": [{"part": "jug", "prop": "rotation", "from": null, "to": [0, 0, 0], "ease": "in-out"}]},
    {"t0": 7.6, "t1": 8.6, "caption": "The jug travels back", "precaution": null, "actions": [{"part": "jug", "prop": "position", "from": null, "to": [0, 0.95, -0.05], "ease": "in-out"}]},
    {"t0": 8.6, "t1": 9.6, "caption": "The jug sets down", "precaution": null, "actions": [{"part": "jug", "prop": "position", "from": null, "to": [0, 0.82, -0.05], "ease": "in-out"}]},
    {"t0": 9.6, "t1": 10.8, "caption": "The jug returns under the tap", "precaution": null, "actions": [{"part": "jug", "prop": "position", "from": null, "to": [-0.36, 0.82, -0.15], "ease": "in-out"}]}
  ]
})
```
