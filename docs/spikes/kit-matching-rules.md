# Kit matching spike 1: rules baseline and AST scan

16 December 2026. Branch `rohan/spike-kit-matching-rules`, off `origin/2026-12-16` at `23ab8ec472`. The widget sources are `origin/spike/installed-widgets` at `672675260a`. No Berberine app code changed. No paid model call. The script uses no regular expressions.

Run:

    node data/kit-matching-spike/score-rules.mjs <folder of the 12 widgets>

That command checks the baseline counts below and writes `data/kit-matching-spike/results-rules.json`.

## Baseline (verified)

`detect.mjs` assigns one kit part from the literal `role`, then the tag, then the input `type`. Joined to all 224 hand labels on `widget`, `file`, `line`, and `tag` (0 missing, 0 duplicates). A real control is a label other than `none` or `member` (150). A prediction is a non-null `part`.

| | Count |
|---|---|
| True positive (part equals the label) | 133 |
| False positive (a part, label is `none` or `member`) | 44 |
| Miss (a real control, no part) | 17 |
| True negative (no part, label is `none` or `member`) | 30 |

Precision 133/177 = 0.7514. Recall 133/150 = 0.8867. Top-1 on the 150 real controls is the same 133/150, because the rules emit one part. Exact match on all 224 labels is 163/224 = 0.7277.

The 44 false positives, from the element fields plus an AST walk of the ancestors:

| Cause | Count |
|---|---|
| `button` with `role=tab`, predicted Tabs. The tab list is the Tabs control. The button is a member. | 10 |
| `button` inside an ancestor with `role=group` or `role=tablist`, predicted Button | 15 |
| `button` with `data-active` and no such ancestor, a segment of a hand-made toggle | 2 |
| `div` with `role=slider` (the music rotary knob), predicted Slider. The hand label is `none`. | 1 |
| `button` with no group ancestor and no `data-active` | 16 |

Of those last 16, 11 are labeled `none` (a disclosure, a tree row, a kanban card, icon buttons, a list button) and 5 are labeled `member` (the English/Hindi pair, the music scope pills, and the tracker Details/Private comments pair). The list is in `results-rules.json`.

The 17 misses:

| Cause | Count |
|---|---|
| `textarea`. The kit has no textarea part. | 8 |
| `div` with `role=group`. A hand-made tab row. The rules only map `tablist`, `tab`, and `tabpanel`. | 7 |
| `div` with `role=status`. A hand-made alert. The rules only map `role=alert`. | 2 |

This matches the note in the dataset README: 133 right, 8 textareas, 9 recoverable plain tags (7 tab rows and 2 alerts).

## Scan time (verified)

In-process TypeScript parse and walk in `score-rules.mjs`, no JSON write. Sum 382.7 ms.

| Widget | ms | Elements walked |
|---|---|---|
| ask | 54.6 | 41 |
| board | 22.4 | 99 |
| canvas3d | 19.9 | 39 |
| codex-chess | 44.4 | 28 |
| council | 12.9 | 77 |
| health-compass | 26.0 | 319 |
| mulla-daily | 27.4 | 29 |
| music | 24.1 | 64 |
| portrait | 13.6 | 6 |
| smoke-queue | 10.5 | 0 |
| tracker | 75.7 | 281 |
| visualizer-3d | 51.1 | 55 |

One process of `detect.mjs` on all 12 widgets took 1475 ms, including process start and writing the JSONL files. A separate process per widget is mostly process start (smoke-queue, which has no page, still took 402 ms), so those times are not the scan.

## AST refinement (verified)

Four suppressions and one addition. Each one was checked against the 93 true-positive Buttons: none of those Buttons has `data-active`, and none sits inside `role=group` or `role=tablist`.

1. `role=tab` is a member. Emit no part. The `role=tablist` ancestor still suggests Tabs.
2. A `button` inside `role=group` or `role=tablist` is a member. Emit no Button.
3. A `button` with the attribute `data-active` is a toggle segment. Emit no Button.
4. `role=slider` suggests Slider only on an `input`. A `div` is a custom knob.
5. `role=status` suggests Alert. The dataset has two such elements, both labeled Alert.

| | Baseline | Refined |
|---|---|---|
| True positive | 133 | 135 |
| False positive | 44 | 16 |
| Miss | 17 | 15 |
| True negative | 30 | 58 |
| Precision | 0.7514 | 0.8940 (135/151) |
| Recall | 0.8867 | 0.9000 (135/150) |
| Top-1 on real controls | 0.8867 | 0.9000 |
| Exact match on 224 | 0.7277 | 0.8616 (193/224) |

28 of the 44 false positives drop. Recall does not fall. The two new true positives are the `role=status` alerts. The 8 textareas and the 7 `role=group` tab rows stay misses.

Mapping every `role=group` to Tabs would recover those 7 rows and would also mark two chess groups (`codex-chess` `page/library.tsx` lines 213 and 235, both labeled `none`). That rule is not in the refined pass.

## Rewrite blast (verified)

A warning is one element with a non-null part, across all 1,039 elements, not only the 224 labels.

| | Min | Median | Max | Sum |
|---|---|---|---|---|
| Baseline | 0 | 12.5 | 41 (tracker) | 177 |
| Refined | 0 | 11.5 | 38 (tracker) | 151 |

Health Compass goes from 40 to 27. The board goes from 24 to 18. Portrait and smoke-queue stay at 0. The net drop is 26 because the pass removes 28 false kit parts and adds the 2 Alert warnings.

## Install warning

`widget_install` already returns non-blocking `warnings` strings on the page-build gate. A kit hint can be one more non-blocking object on that answer. It does not fail the install.

```json
{
  "code": "kit-part",
  "blocking": false,
  "file": "page/library.tsx",
  "line": 208,
  "tag": "button",
  "part": "Button",
  "import": "@berberine/shell/ui/button",
  "message": "This button can be the kit Button."
}
```

A textarea gets a different code, `kit-missing`, with `"missing": "textarea"`. That warning does not ask the agent to rewrite, because the kit has no such part. A suppressed member emits no warning. The `role=tablist` element emits the Tabs warning.

## Component labels (read, then inferred)

`data/component-labels.jsonl` has 80 rows, one per definition in `components.jsonl`, `author` `grok-agent`. Each row was labeled after reading that definition on `672675260a` (the excerpt of its start, and the full function where the excerpt did not show the markup). The label is a judgment, not a second human label.

| Label | Count | Category |
|---|---|---|
| none | 61 | widget |
| Badge | 4 | display |
| icon | 4 | display |
| Button | 2 | control |
| Canvas | 2 | composite |
| list-row | 2 | display |
| Alert | 1 | display |
| collapsible | 1 | layout |
| Empty | 1 | display |
| Progress | 1 | display |
| TextContent | 1 | display |

The two Canvas rows are portrait `BoardView` and `Board`: they mount Quickdraw and sync records, so the part has a host half. The 3D scenes (canvas3d, visualizer-3d) and the music waveform stay `none`. They draw on a canvas and they are not the Quickdraw part.

`icon`, `list-row`, and `collapsible` are three of the seven missing kit parts. `textarea`, `field`, `tooltip`, and `toggle-group` do not appear as the label of a whole component. Those controls sit inside a larger component, which is labeled `none`.

## Verdict

The AST rules are clean enough for a non-blocking Scan-at-Install v1 hint, after the member suppressions. Precision on the hand labels rises from 0.7514 to 0.8940 and recall does not fall. They are not clean enough to rewrite code on their own: 16 false Buttons remain, and the 7 plain tab rows stay invisible unless the scan also marks the two chess groups.
