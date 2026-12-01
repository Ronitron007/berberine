# Canvas widget: the calls that drive it `canvas_build.contract`

A proposal from research, 2026-12-01. The canvas is a normal widget with the slug `canvas`. An agent drives it with the fixed MCP tools of deepWidgets. The canvas adds no MCP tool.

## The MCP tools an agent uses

| Tool | Use for the canvas |
|---|---|
| `widget_describe {slug:"canvas"}` | Lists the actions and queries below with their argument schemas |
| `widget_call {slug:"canvas", action, args}` | Runs one action or query |
| `widget_changes` | Shows what the user changed (selection, mode) |
| `widget_screenshot {slug:"canvas"}` | A PNG of the canvas window. Open PR #179, not on main |

## State

```ts
type CanvasState = {
  mode: '2d' | '3d'
  three: { units: 'm' | 'cm' | 'mm'; parts: Part[] }
  two: { width: number; height: number; items: Item[] }
  view: { layout: 'single' | 'quad'; labels: boolean; focus: string[]; azimuth: number; elevation: number }
  selected: string[]
}
```

## 3D parts

Space: right-handed, Y up, ground at y = 0, X right in the FRONT view, Z toward the FRONT camera. Lengths in `units`. Angles in degrees.

Every part has `id` (unique), `shape`, optional `color` (`#rrggbb`) and `opacity`.

| shape | fields |
|---|---|
| `box` | `size:[x,y,z]`, `pos`, `rot?` |
| `cylinder` | `r`, `h`, `rTop?`, `axis?`, `pos`, `rot?` |
| `cone` | `r`, `h`, `axis?`, `pos`, `rot?` |
| `capsule` | `r`, `h`, `axis?`, `pos`, `rot?` |
| `sphere` | `r`, `pos` |
| `torus` | `r`, `tube`, `axis?`, `pos`, `rot?` |
| `rod` | `from:[x,y,z]`, `to:[x,y,z]`, `r` |
| `array` | `of` (one part with no `id`), `count`, and `step:[dx,dy,dz]` or `radial:{axis, center:[x,y,z]}`. Copy k gets the id `<id>.<k>` |

`pos` is the centre. `axis` is `x`, `y`, or `z`, default `y`. `rot` is the three.js Euler order XYZ.

## 2D items

Board coordinates: origin top left, x right, y down, in board units. The board is `width` by `height`.

Every item has `id`, `kind`, optional `stroke`, `fill`, `strokeWidth`.

| kind | fields |
|---|---|
| `rect` | `x`, `y`, `w`, `h`, `radius?` |
| `ellipse` | `cx`, `cy`, `rx`, `ry` |
| `line` | `from:[x,y]`, `to:[x,y]` |
| `arrow` | `from:[x,y]`, `to:[x,y]` |
| `path` | `points:[[x,y],...]`, `closed?`, `smooth?` |
| `text` | `x`, `y`, `text`, `size?` |

## Actions (they change the state)

| action | args | result |
|---|---|---|
| `mode` | `{mode:'2d'|'3d'}` | `{mode}` |
| `set` | 3D: `{units?, parts}`. 2D: `{width?, height?, items}`. Replaces the scene of the current mode | `{count}` |
| `add` | `{parts}` or `{items}` | `{added:[ids]}`. An id that exists is refused |
| `update` | `{changes:[{id, ...fields}]}` | `{updated:[ids]}`. An unknown id is refused |
| `remove` | `{ids}` | `{removed:[ids]}` |
| `clear` | `{}` | `{}` |
| `view` | `{layout?, labels?, focus?, azimuth?, elevation?}` | the new `view` |
| `select` | `{ids}` (the page calls it when the user clicks a part) | `{selected}` |

## Queries (they change nothing)

| query | args | result |
|---|---|---|
| `guide` | `{}` | The text of the two formats and the conventions |
| `tree` | `{}` | One line per part or item: id, shape, the main sizes, the position |
| `measure` | `{ids?}` | 3D: the precise box of each part, the parts on the ground, the floating groups with the nearest part and the gap, the touching list. 2D: the box of each item, overlaps, items off the board |
| `get` | `{}` | The whole state |

## Example calls

```json
{"slug":"canvas","action":"mode","args":{"mode":"3d"}}
```

```json
{"slug":"canvas","action":"set","args":{"units":"m","parts":[
 {"id":"top","shape":"box","size":[1.2,0.04,0.6],"pos":[0,0.73,0],"color":"#b5895a"},
 {"id":"leg","shape":"array","of":{"shape":"box","size":[0.05,0.71,0.05],"pos":[-0.55,0.355,-0.25],"color":"#7a5a3a"},"count":2,"step":[1.1,0,0]},
 {"id":"stay","shape":"rod","from":[-0.55,0.3,-0.25],"to":[0.55,0.3,-0.25],"r":0.01}
]}}
```

```json
{"slug":"canvas","action":"measure","args":{}}
```

```json
{"on_ground":["leg.0","leg.1"],"floating_groups":[{"parts":["lamp"],"nearest":{"from":"lamp","to":"top","gap":0.004},"above_ground":0.754}],"touching":{"top":["leg.0","leg.1"]},"parts":[{"id":"top","min":[-0.6,0.71,-0.3],"max":[0.6,0.75,0.3]}]}
```

```json
{"slug":"canvas","action":"view","args":{"layout":"quad","labels":true,"focus":["lamp","top"]}}
```
