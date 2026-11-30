# Scene format: parts list

A scene is one JSON file: `{"units":"m","parts":[ ... ]}`. The renderer builds the parts in order.

## Space

- Right-handed. Y is up. The ground is the plane y = 0.
- X points right in the FRONT view. Z points toward the FRONT camera.
- Lengths are in metres. Angles are in degrees.

## A part

Each part has `"id"` (a short unique word), `"shape"`, and `"color"` (`"#rrggbb"`). `"opacity"` (0 to 1) is optional.

| shape | fields |
|---|---|
| `box` | `"size":[x,y,z]` |
| `cylinder` | `"r"`, `"h"`, optional `"rTop"`, optional `"axis"` |
| `cone` | `"r"`, `"h"`, optional `"axis"`. The tip points along +axis. |
| `capsule` | `"r"`, `"h"` (length of the straight middle), optional `"axis"` |
| `sphere` | `"r"` |
| `torus` | `"r"` (ring radius), `"tube"` (tube radius), optional `"axis"` (the axis that the ring goes around) |
| `rod` | `"from":[x,y,z]`, `"to":[x,y,z]`, `"r"`. A cylinder between two points. It takes no `pos`, `rot`, or `sit`. |

`"axis"` is `"x"`, `"y"`, or `"z"`. The default is `"y"`: an upright cylinder, a ring that lies flat.

## Placement (every shape but `rod`)

- `"pos":[x,y,z]` is the centre of the part.
- `"rot":[rx,ry,rz]` turns the part about its centre, after `axis`. It is the three.js Euler order `XYZ`.
- `"sit":"<id>"` lifts the part until its lowest point rests on the top of that earlier part. The y of `pos` is then ignored.

## Example

```json
{"units":"m","parts":[
 {"id":"slab","shape":"box","size":[1,0.1,1],"pos":[0,0.05,0],"color":"#888888"},
 {"id":"post","shape":"cylinder","r":0.05,"h":0.6,"pos":[0.3,0,0.3],"sit":"slab","color":"#cc4444"},
 {"id":"stay","shape":"rod","from":[0.3,0.7,0.3],"to":[-0.4,0.1,-0.4],"r":0.01,"color":"#222222"}
]}
```
