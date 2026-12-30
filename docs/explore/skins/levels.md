# At which level a skin works `skins.levels`

The operator asked for a study of the level at which skins are worth it. The request had two examples, and a better idea was welcome. This page is that study. The decision is in the spec `materials` (`docs/specs/skin-materials.md`, `materials.level`).

## The answer `skins.levels.answer`

A skin works on **materials**, one level under the component. A Button says "I am a raised surface in the accent tone". A skin says how a raised surface looks. Neither one knows the other.

Both examples of the operator lose as the main level, and each one gives a piece to the answer:

- From the first example, classes: a class on a part still wins over the skin.

- From the second example, a component with fixed props: the fixed contract. It moves from 53 parts down to ten materials.

## The five levels `skins.levels.list`

| Level | What a skin is |
|---|---|
| `tokens` | Values for the colours, the corners, and the depth. This is what berberine had. |
| `classes` | The first example. A sheet with rules for each part. shadcn works like this. |
| `views` | The second example. A React view for each part, with typed props. The library keeps the behaviour. |
| `materials` | A recipe for each material, such as raised, well, or overlay |
| `materials_and_marks` | The same, plus small marks that the library owns, such as `[ ]` around a word |

## The pictures `skins.levels.pictures`

A prototype drew the same parts at each level, and gave each level the same four looks: Bevel, Frost, Ink, and Terminal. The rows are the levels, from `tokens` at the top to `materials_and_marks` at the bottom.

![The five levels, each with four looks](levels.jpg)

## What it cost `skins.levels.cost`

Scripts measured each number on 2026-12-30.

| Question | `tokens` | `classes` | `views` | `materials` | `materials_and_marks` |
|---|---|---|---|---|---|
| Details of the four looks that it can draw, of 32 | 7 | 32 | 31 | 21 | 29 |
| Decisions that the author of a skin makes | 28 | 69 | 169 | 58 | 48 |
| A new part: lines to write for four skins | 0 | 13 | 15 | 0 | 0 |
| A new part that the author of a skin forgot | A weak look | The old look, with no message | A type error, or a blank page | It follows | It follows |
| A control that an agent made by hand looks like the Button, of 32 properties | 32 | 17 | 14 | 32 | 31 |
| A widget page that is already built takes a new skin | Yes | The sheet only | Only as code | Yes | Yes |
| Two skins can be mixed | A little | Colours leak | Only part by part | Yes | Yes |
| A hostile skin | Covers the page | Hides a control and fakes its words | Runs code in the page | Covers the page | Refused |

The skin of the prototype was CSS in the first four columns and checked data in the last one. The version that berberine built is `materials` as checked data, so it refuses a hostile skin too.

## Against the three goals `skins.levels.goals`

| Goal | `classes` | `views` | `materials` |
|---|---|---|---|
| Customisation | The highest | The highest | High. It cannot draw a new shape, such as a folder tab. |
| Composition | Low. Two skins fight over the same part. | Low. One part has one owner. | High. Colours, surface, corners, and type mix freely. |
| Uniformity | Low. A part that a skin forgot stays in the old look. | Low. Each author draws each part again. | High. A Button, a Toggle, and the box of an agent use one recipe. |

## What other systems do `skins.levels.others`

| System | Level | What happened to it |
|---|---|---|
| shadcn/ui, eight styles | `classes` | Each style is about 1,840 lines. A new part needs an edit in all eight. |
| GTK 3 | `classes`, on the inside of the parts | Themes broke at small updates, because the inside of a part was never a contract. |
| WPF, Qt Quick | `views` | Full freedom. A style of Qt has 55 to 69 files. A skin can remove a function and give no message. |
| MUI | `classes`, on named pieces | Version 9 removed many names, and the themes had to be written again. |
| daisyUI, libadwaita | `tokens` | Cheap and stable. Many people wanted more than colours. |
| Winamp | Data in a fixed layout | People made and shared skins for years, because a skin was one file with no code. |

`materials` takes the contract from WPF, the fallback from Qt, the names from libadwaita, and the file from Winamp.

## The strongest case against it `skins.levels.against`

- `views` can draw nearly each detail, and TypeScript names each part that a skin forgot. If only berberine writes skins, and there are three of them, `views` is a fair choice.

- It fails for a skin from another person. In the prototype, a hostile view read the fields of the page, called the actions of the widget, and tried to send the values away. The policy of a widget window did not stop the calls.

- In this study, `materials` could not change a size or a structure. In the eight styles of shadcn, between 26% and 59% of the differences are spacing and size. The first improvement round added sizes for each kind of part (`materials.sizes`). They are a list beside the materials, because a size does not fit a material. A structure still cannot change.

## The next step up `skins.levels.next`

Marks. The prototype needed them for the last eight details: brackets around a word, `[x]` in a checkbox, a `>` before the chosen row, and a dotted focus line inside the control. The library owns a short list, and a skin picks a mark by name. This keeps the skin as data. It is not in the first version.

## Limits of this study `skins.levels.limits`

- The prototype has 6 parts of 53, one window size, and one browser.

- One agent built each level, wrote each skin, and chose the 32 details. Thus the numbers compare the levels. They are not a score.

- The prototype is not in the repository. The first version in the repository is new code.
