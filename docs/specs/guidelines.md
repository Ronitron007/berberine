# Design guidelines and the new look `guidelines`

**Status: merged on 2026-12-30 with [Ronitron007/berberine#649](https://github.com/Ronitron007/berberine/pull/649). The part of the new look that a skin can say is the skin Plain. On 2026-12-31 the operator decided that Plain is the default look of the app, also for widgets built before it (`skins.default`). No skin picker exists in the app.**

The operator said on 2026-12-29 that the apps look tasteless and dated. He asked for the design guidelines of Material 3 and of the Apple Human Interface Guidelines, sorted and ranked. He also asked for a search with the pictures of the guides, and for a new version of the parts that he can compare.

## Terms `guidelines.terms`

| Term | Meaning |
|---|---|
| guide | Material 3 or the Apple Human Interface Guidelines |
| guideline | One rule in our own words, with its source pages, its numbers, and the addresses of its pictures |
| level | How soon a guideline matters for our parts: `first`, `next`, `later`, or `not-for-us` |
| today | The parts as the app ships them |
| next | The new look of the same parts, as a style sheet in Storybook |
| Plain | The skin that holds the part of the new look that a skin can say |
| scene | One of six example widgets that both looks draw |

## What exists `guidelines.built`

| Piece | Place | What it does |
|---|---|---|
| Record | `berberine/guidelines/data/guidelines.jsonl` | 1,133 guidelines with stable ids. 250 come from both guides. 787 have a picture. |
| Search | `berberine/guidelines/src/search.ts` | Finds a guideline from plain words, by meaning and by words, on this computer |
| Checker | `berberine/guidelines/scripts/look.mjs` | Measures each story of Storybook and counts the faults of 17 rules |
| New look | `berberine/guidelines/look/` | One style sheet over the same parts, for Storybook and the widget only |
| Skin Plain | `berberine/shell/src/skin/skins/plain.json` | The new look as skin data: colours, sizes, bars, and plain controls, in light and dark |
| Skin score | `berberine/guidelines/scripts/skin-score.mjs` | Counts how much of the guidelines the skin framework can say |
| Switch in Storybook | The toolbar item "Components" | Shows each story in the look today or next |
| Widget | `berberine/guidelines/widget/` | Compares the two looks in six scenes, and shows the guidelines with their pictures |

## The levels `guidelines.levels`

One agent marked each guideline for its effect on the look, its effect on use, and its cost. A guideline of both guides gets more points than a guideline of one guide.

| Level | Guidelines |
|---|---|
| `first` | 77 |
| `next` | 178 |
| `later` | 648 |
| `not-for-us` | 230 |

`berberine/guidelines/data/adopted.jsonl` tells what happens with each of the 77 guidelines of the level `first`.

| State | Count | Meaning |
|---|---|---|
| `next` | 53 | The new look does it |
| `today` | 9 | The parts did it before |
| `checked` | 6 | The checker holds it |
| `guide` | 7 | It is about the content of a page. The guide of `widget_guide` for the mode `create` says it. |
| `part` | 1 | It needs a change in the code of a part |
| `open` | 1 | It is a choice of the operator (`guidelines.open`) |

## The new look `guidelines.look`

One idea holds the look together. Space separates, a fill groups, yellow means "now", and a line shows only where a person types.

| Point | Today | Next | Guideline |
|---|---|---|---|
| Buttons | An outline and a bevel | A quiet grey fill. Only the main button is yellow. | `both.tinted-secondary-controls` |
| Fields | The same outline as a button | A clear line, with a contrast of 3 to 1 | `m3.color-outline-strong` |
| Lists | A line under each row | Rows on plates with a small gap | `m3.divider-around-groups` |
| Cards | A dark outline | A lighter plate with no line | `m3.color-outline-soft` |
| Shadows | On most controls | Only on a menu, a dialog, and a tooltip | `both.few-depth-effects` |
| Text sizes | 10 to 24 points in eight close steps | 11, 13, 15, 17, 22, and 26 points | `hig.type-mac-titles` |
| Corners | Seven sizes | 4, 8, 12, and 16 points | `both.nested-corners-concentric` |
| Spaces | About 20 sizes | 2, 4, 6, 8, 12, 16, 20, 24, and 32 points | `m3.spacing-base-eight` |
| Click area | Down to 16 points | At least 24 points, and 28 for most controls | `both.pointer-target-size` |
| Window edge | 12 points | 16 points | `both.window-margin-sixteen` |
| Delete | A red block | Red text on a quiet fill. The second press is red. | `both.destructive-not-filled` |

Where the two guides contradict, the value for a pointer on a Mac wins. 18 guidelines contradict. The field `pick` of each one gives our choice, and `pick_why` gives its reason.

The new look has no soft depth. Thus it goes against the decision of 2026-12-02 in [`design.decisions`](design.md). On 2026-12-31 the operator changed that decision (`skins.default`).

## What the checker found `guidelines.counts`

The checker drew 329 stories in the light and in the dark skin on 2026-12-30.

| Fault | Today | Next |
|---|---|---|
| A control that takes clicks in less than 24 by 24 points | 108 | 4 |
| Text under 11 points | 171 | 0 |
| Text less than 16 points from the window edge | 62 | 4 |
| An inner corner that does not fit its outer corner | 28 | 0 |
| Two controls less than 8 points apart | 338 | 84 |
| A space outside the scale | 365 | 2 |
| Outlines in one drawing, on average | 2.3 | 1.1 |

The six scenes have no fault in the new look. Most of the 84 places are the button lists that the stories of the split view, the date picker, and the closable tabs draw by themselves.

The checker is not a gate. [`docs/explore/guidelines/enforcement.md`](../explore/guidelines/enforcement.md) compares nine ways to enforce such rules, and recommends the measure of the drawn page.

## How much a skin can say `guidelines.skin_score`

The score tells how much of the guidelines the skin framework can say. It covers the 452 guidelines that a person can test on one part. A guideline counts in full, in half, or not at all. `berberine/guidelines/SKIN-SHEET.md` gives the rules of the score, and the rules stay the same between rounds.

| Part of the guidelines | Round 1 | Round 2 | Round 3 | Round 4 | Round 5 | Round 6 | Round 7 |
|---|---|---|---|---|---|---|---|
| All | 12.7% | 20.4% | 23.2% | 23.1% | 27.0% | 29.5% | 32.9% |
| In both guides | 8.6% | 15.8% | 19.2% | 18.8% | 19.9% | 20.3% | 22.6% |
| Level `first` | 20.8% | 33.1% | 43.1% | 42.3% | 43.1% | 46.9% | 49.2% |
| About the look | 15.4% | 24.8% | 28.3% | 28.2% | 33.0% | 36.1% | 40.2% |

- Round 2 gained most from the sizes and the bars that a skin can set.

- Round 3 gained most from the text sizes and the motion of a skin.

- Round 4 tests stricter checks of a skin file. The new checks refuse many bad skins, but the score stays almost the same. A limit gets its full points only when no skin can break it. For each of these limits, the judges still found a skin that loads and breaks it.

- The small drop in round 4 comes from one guideline. The click area of a small control is now always at least 24 points. A part holds this limit, and not the skin framework, so the rules of the score give no points for it.

- Round 5 gained most from new sizes and spaces, and from looks for more states. 20 guidelines got more points, and none lost points.

- Round 6 gained most from the motion of rows, Alerts, and charts, and from the icons. 14 guidelines got more points, and none lost points. Icons count as a covered part since this round, because a skin can now set them.

- Round 7 gained most from wider sizes and spaces, and from the looks of a part under the pointer and on a press. 17 guidelines got more points, and one lost half a point. A Card that a person can press has a hover look now, and a skin can make that look the same as the page.

The largest groups of missing points are pieces that the parts do not have, behaviour of the parts, and values that a part holds by itself. After them come checks of a skin file, the arrangement of the parts, and sizes and spaces.

## Decisions `guidelines.decisions`

- The record has our own words, links, and addresses only. The repository is public, and the text and the pictures belong to Apple and Google.

- Each guideline has a stable id, so that other work can name it.

- The new look is one sheet over the same parts. A copy of the parts would drift from the first day. If the operator takes the new look, its values move into the parts, and the sheet goes away.

- The search runs a small language model in plain TypeScript. A widget cannot load a package in its host half. In a blind test of 18 search methods, this model gave the best answers.

- The model file is not in the repository. Without it, the search compares words only.

- On 2026-12-30 the operator said yes to this plan. The part of the new look that fits becomes a skin now. The rest follows when skins learn text and motion.

- On 2026-12-30 the operator chose orange for warnings, with a warning icon. Yellow keeps one meaning, which is "press this". Plain has the orange. The icon shows in each skin.

- On 2026-12-31 the operator said yes to Plain as the default for everyone, with no switcher for now. It replaces the look before it, and with it the soft depth of `design.decisions`. Widgets built before it get it too (`skins.default`).

## Open points `guidelines.open`

- Can the install answer of an agent page have hints from the checker? `design.agents` says that no gate warns about design.
