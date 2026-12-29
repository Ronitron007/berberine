# Design guidelines and the new look `guidelines`

**Status: built on 2026-12-30 as a proposal. The app does not load it. The operator decides if the new look replaces the look of today.**

The operator said on 2026-12-29 that the apps look tasteless and dated. He asked for the design guidelines of Material 3 and of the Apple Human Interface Guidelines, sorted and ranked. He also asked for a search with the pictures of the guides, and for a new version of the parts that he can compare.

## Terms `guidelines.terms`

| Term | Meaning |
|---|---|
| guide | Material 3 or the Apple Human Interface Guidelines |
| guideline | One rule in our own words, with its source pages, its numbers, and the addresses of its pictures |
| level | How soon a guideline matters for our parts: `first`, `next`, `later`, or `not-for-us` |
| today | The parts as the app ships them |
| next | The new look of the same parts |
| scene | One of six example widgets that both looks draw |

## What exists `guidelines.built`

| Piece | Place | What it does |
|---|---|---|
| Record | `berberine/guidelines/data/guidelines.jsonl` | 1,133 guidelines with stable ids. 250 come from both guides. 787 have a picture. |
| Search | `berberine/guidelines/src/search.ts` | Finds a guideline from plain words, by meaning and by words, on this computer |
| Checker | `berberine/guidelines/scripts/look.mjs` | Measures each story of Storybook and counts the faults of 17 rules |
| New look | `berberine/shell/src/next/` | One style sheet over the same parts |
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
| `guide` | 7 | It is about the content of a page, so it belongs in the guide for agents |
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

The new look has no soft depth. Thus it goes against the decision of 2026-12-02 in [`design.decisions`](design.md). The parts that ship keep that decision until the operator changes it.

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

## Decisions `guidelines.decisions`

- The record has our own words, links, and addresses only. The repository is public, and the text and the pictures belong to Apple and Google.

- Each guideline has a stable id, so that other work can name it.

- The new look is one sheet over the same parts. A copy of the parts would drift from the first day. If the operator takes the new look, its values move into the parts, and the sheet goes away.

- The search runs a small language model in plain TypeScript. A widget cannot load a package in its host half. In a blind test of 18 search methods, this model gave the best answers.

- The model file is not in the repository. Without it, the search compares words only.

## Open points `guidelines.open`

- Yellow means "press this" and also "warning". Should a warning get another colour, such as orange?

- Does the new look replace the look of today, and with it the soft depth of `design.decisions`?

- Can the install answer of an agent page have hints from the checker? `design.agents` says that no gate warns about design.

- `CardHeader` in `berberine/shell/src/ui/card.tsx` has no space at its sides, so a title touches the edge of its card. The look of today needs its own fix.
