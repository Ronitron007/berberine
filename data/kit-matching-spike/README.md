# Parts detection dataset

Every element the 12 installed widgets draw, and every component they define. Made on 2026-12-16 from
`spikes/installed-widgets/` at commit `672675260a`.

`detect.mjs` reads each source file with the TypeScript compiler API (`ts.createSourceFile`) and walks the
syntax tree. It runs no widget code, it matches no text patterns, and it stores no text content of a page:
only tag names, attribute names, the literal `role` and `type`, component names, files and lines.

Run it from the repository root:

    node spikes/parts-detect/detect.mjs spikes/installed-widgets spikes/parts-detect/data

Score the stored rules, and the stricter AST pass, against `data/hand-labels.jsonl`. The argument is the
folder of the 12 widgets (`spikes/installed-widgets` on `spike/installed-widgets` at `672675260a`):

    node data/kit-matching-spike/score-rules.mjs <widgets folder>

The command writes `data/kit-matching-spike/results-rules.json`. `data/component-labels.jsonl` is the
agent labels for the 80 components (`author` is `grok-agent`). The report is `docs/spikes/kit-matching-rules.md`.

## Files in `data/`

- `elements.jsonl`: one line for each element. `tag`, `file`, `line`, `how` (`jsx`, or `call` for
  `createElement`), `component` (the definition it sits in), `parent` (the tag around it), `attrs` (names only),
  `spread`, `role`, `type`, `kids` (tags directly inside), `hasText`, `kind`, `class`, `part`, `from`.
  - `kind`: `tag` (a lower-case tag), `local` (a component of the widget), `imported` (from a package),
    `kit` (from `@berberine/shell/ui/`), `member` (`A.B`), `dynamic` (the tag is a variable).
  - `class`, for lower-case tags: `has-kit-part` (the tag, role or input type names a kit part, in `part`),
    `control-no-part` (a control or a role the kit has no part for), `clickable` (a plain tag with an event
    handler), `plain`.
- `components.jsonl`: one line for each definition that draws an element or is used as a tag. `name`, `file`,
  `line`, `endLine`, `kind` (`component`, `helper`, `constant`), `form` (how it is written), `exported`,
  `elements`, `roots` (its outermost tags), `props`, `used` (times the widget uses it as a tag).
- `hand-labels.jsonl`: the 224 places labelled by hand on 2026-12-15. `label` is the kit part a person would use
  there, `none`, or `member` (a part of a larger control, such as one tab).
- `summary.json`: the counts for each widget.

## Counts

| Widget | Files read | Elements | Tags with a kit part | Controls with no kit part | Clickable plain tags | Definitions |
|---|---|---|---|---|---|---|
| ask | 5 | 41 | 15 | 7 | 0 | 4 |
| board | 5 | 99 | 24 | 20 | 0 | 6 |
| canvas3d | 5 | 39 | 1 | 0 | 0 | 7 |
| codex-chess | 7 | 28 | 6 | 2 | 1 | 3 |
| council | 7 | 77 | 13 | 5 | 0 | 9 |
| health-compass | 5 | 319 | 40 | 19 | 0 | 7 |
| mulla-daily | 5 | 29 | 10 | 0 | 1 | 4 |
| music | 8 | 64 | 12 | 0 | 2 | 6 |
| portrait | 6 | 7 | 0 | 0 | 0 | 4 |
| smoke-queue | 3 | 0 | 0 | 0 | 0 | 0 |
| tracker | 25 | 281 | 41 | 10 | 2 | 26 |
| visualizer-3d | 31 | 55 | 15 | 3 | 1 | 4 |

Total: 1,039 elements and 80 definitions in 112 files (25,905 lines). No widget imports a kit part.
`smoke-queue` has no page. Folders named `vendor` and `node_modules` are not read.

## How the detection was checked

1. A second, minimal walk of the same syntax trees counts 1,038 JSX elements. The dataset holds 1,038, plus
   1 element made with `document.createElement`.
2. A plain walk of the text finds 2,624 places where `<` is followed by a letter (vendored code included).
   1,038 are the elements. 763 are type arguments (`useState<string>`). 79 are in comments. 744 are inside
   strings: 712 of them in the vendored 3D library of visualizer-3d, and the other 32 were read by hand: test
   input, usage text and music patterns, none of them page markup.
3. All 224 places and all 55 components that were labelled by hand on 2026-12-15 are in the dataset.
4. The check found two faults, both fixed: a component written inside `defineComponent({ name, component })`
   took the name `component`, and a component that draws nothing (it only runs effects) was left out.

## What this detection can not see

- What a `<canvas>` draws. Three pages have one (music, portrait, visualizer-3d), and canvas3d draws a 3D scene
  with 18 scene tags (`mesh`, `boxGeometry`), which are lower-case tags but not HTML.
- A control that a package mounts without a tag, such as a code editor made with `new EditorView(...)`.
- HTML written as a string. No widget sets `innerHTML`, so there is none in this set.
- What an element means. `part` is the plain tag-and-role hint. Of the 150 places a person called a real
  control, the hint is right for 133, 8 are `textarea` (the kit has no part), and 9 get no hint: 7 hand-made tab
  rows and 2 hand-made alerts, which are plain `div` and `button` tags. Naming those is the matching problem.

The 40 page files were not each read from top to bottom by a person. The check rests on the three comparisons
above.
