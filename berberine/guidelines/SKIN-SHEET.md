# Scoring sheet for a skin framework `guidelines.skin_sheet`

This sheet measures how much of the design guidelines a skin framework can carry. `data/skin-sheet.jsonl` has one line for each of the 1,133 guidelines of the record, `data/guidelines.jsonl`. A guideline is in the measure with a test, or it is out with a reason. The two guides are the Human Interface Guidelines of Apple and Material Design 3 of Google.

The sheet was written on 2026-12-30, before its author saw the skin framework of berberine. The author knew one sentence about that framework from an old note: parts name a material and a tone, and a skin is JSON data. No test names a material, a tone, or JSON.

## What is measured `guidelines.skin_sheet.scope`

452 guidelines are in. 133 of them are in both guides. That is the bottom of each percentage.

A guideline is in when it tells how one part looks or behaves, and when a person can test it on that part alone with a clear yes or no.

| Group | In both guides | All | What it holds |
|---|---|---|---|
| `style` | 67 | 294 | Colour, size, space, corner, type, depth, and time. The part has the same pieces with other values. |
| `pieces` | 28 | 73 | Which pieces a part draws, and where they stand |
| `behaviour` | 38 | 85 | What a part does after an action or over time, and what a screen reader hears |

681 guidelines are out.

| Reason | Count | Meaning |
|---|---|---|
| `page` | 282 | The builder of the widget decides it, such as which control to use or how many tabs |
| `refused` | 156 | The ranking said no, mostly because small widgets do not have the part or the pattern, such as a side panel |
| `same` | 118 | Another guideline of the sheet has the same test. `as` names it. |
| `words` | 94 | It tells what a text says |
| `drawing` | 15 | The artist of an icon decides it |
| `system` | 10 | The Mac or the app owns it |
| `eye` | 6 | No test gives a clear yes or no |

66 guidelines are in with the level `other-look`. Our own look refused them, such as a button 40 high. Another skin can want them, so the framework is asked for them.

## Two kinds of guideline `guidelines.skin_sheet.holds`

| `holds` | Count | Meaning |
|---|---|---|
| `every` | 211 | A limit that no good skin breaks on purpose, such as text contrast. Each skin must obey. |
| `choice` | 241 | Two good skins can differ here, such as the space inside a card. A skin must be able to choose. |

## What the framework is `guidelines.skin_sheet.framework`

The framework is the format of a skin, and the code that reads, checks, or applies the data of a skin. Nothing else is the framework.

- Code that works with no data of a skin belongs to the part, such as the arrow keys of a menu. This is so for shared code too, and for what the browser does by itself. A setting that takes one value only is no data of a skin.

- Only a named setting with a meaning counts. Free CSS, a map of any CSS property, and free code inside a skin do not count. What only these can do is `cannot`.

- A check counts when the build, the loader, or the app stops or corrects the bad skin before it draws. A script that a person can forget, a warning, a review, and a rule in a document do not count.

- A part is covered when its component or its style sheet names a value of the skin, also through a CSS variable. The text colour and the font that it inherits from the page do not count. Write down each such part, also a part that reads only one value. Do it one time for a round, before the first test. A name is the file name of the part in `berberine/shell/src/ui/` with no `.tsx`, or `page` for the ground of a widget.

A round counts as a trial until the framework covers these ten: `button`, `list`, `card`, `toolbar`, `popover`, `dialog`, `input`, `page`, `text`, and `select`. The most tests name them.

## How to test one guideline `guidelines.skin_sheet.test`

Each line has `parts`, `must`, and `try`. `must` is what a person sees when the guideline holds. `try` is what to do. A `*` in `parts` means all parts, but not `page`. Test the covered parts only. When none is covered, write no answer: the guideline counts as `cannot`. When `must` compares two parts and only one is covered, the outcome is `cannot`.

### A limit for every skin, `every`

1. Write a skin in which `must` is true in each covered part. When no skin can do it, the outcome is `cannot`.

2. Do `try`. When it names a bad value, write a skin with that value. When it names an action, do it in two skins that are far apart.

3. Write the worst skin that you can think of for `must`, and look again. `try` is one example, not the limit of the test.

4. When a bad skin draws and breaks `must`, the outcome is `expressed`.

5. When no skin breaks it, find out if the property that `must` checks is made from a value of the skin. When it is, and the framework keeps the result inside `must`, the outcome is `guaranteed`. When it is not, or when only the code of the part keeps the result inside, the outcome is `cannot` with `heldByPart`.

### A choice of a skin, `choice`

1. Write a skin with the value of `must`. A fixed step of the framework counts only when it is this value. When no skin can do it, the outcome is `cannot`.

2. Copy this skin and change only the settings that reach the value of `try`. It is a good value too, only another one. When the framework does not allow this value, take the nearest value that it allows and that is not `must`. A shared setting counts, such as one corner size for all parts. A switch to another full look does not count.

3. When both skins draw as written, and they differ, the outcome is `expressed`. The framework may move another value to keep a limit.

4. When no value but `must` is possible, and the framework makes the property from a value of the skin, the outcome is `guaranteed`.

5. When no value but `must` is possible, and the part alone gives it, the outcome is `cannot` with `heldByPart`.

6. In each other case, the outcome is `cannot`.

### Rules that keep the outcomes fair

- Test what runs on the day of the test. A plan counts as `cannot`.

- When a guideline asks for two things, or names several covered parts, judge each one and write the outcome with the fewest points. When `guaranteed` and `cannot` both have 0 points, write `cannot`. Write `heldByPart` only when it is true for each one that fails.

- When the record and `must` differ in a number, `must` wins. A size of 3 points or more may differ by half a point, but never past a limit.

- Tests of `every` run in light and in dark, in one skin with both or in two skins. When the framework cannot draw dark, the tests that name dark are `cannot`, and the others run in light.

## How the outcomes count `guidelines.skin_sheet.score`

| Outcome | `every` | `choice` |
|---|---|---|
| `guaranteed` | 1 | 0 |
| `expressed` | ½ | 1 |
| `cannot` | 0 | 0 |

A limit counts half when a skin only can obey it, because the next author can forget it. A choice counts nothing when the framework makes it for all skins, because no skin can make it. Thus a framework that keeps all limits and lets no skin choose gets 47% at most. A framework with full freedom and no limit gets 77% at most.

The score is the sum of the points divided by the number of guidelines. Each guideline has the same weight. The first number is the score of all 452. The second number is the score of the 133 in both guides, computed in the same way.

Always show the three outcomes and the covered parts beside the score. Show these rows too:

- **Looks: style and pieces** has the 367 guidelines that a skin can change. This row shows best how good the framework is.

- **Level first** has the guidelines that the ranking put first.

- **Behaviour** is mostly the work of the parts, so a low number there is not a fault of the framework. The column "held by the part" shows how much of it works already.

- **Every skin must obey** and **A skin may choose** show if the framework is too loose or too strict.

## Write the answers `guidelines.skin_sheet.answers`

One file holds one round. Its first line names the sheet and the covered parts. After it comes one JSON object on one line for each guideline.

```json
{"sheet": "0123456789ab", "covers": ["button", "card"]}
{"id": "both.dim-behind-modal", "outcome": "expressed", "proof": "skin dim=0.4 dims the page, skin dim=0 draws with no layer"}
```

| Field | Meaning |
|---|---|
| `id` | The guideline |
| `outcome` | `guaranteed`, `expressed`, or `cannot` |
| `proof` | The value that the skin set and what came out. For `guaranteed`, also what held it. For `cannot`, what is missing. |
| `heldByPart` | `true` when the outcome is `cannot` and the parts alone obey |

```bash
node scripts/skin-score.mjs
node scripts/skin-score.mjs round-one.jsonl
node scripts/skin-score.mjs round-two.jsonl --before round-one.jsonl --missing
```

With no file, the script prints the name of the sheet, which is the start of its hash, and the first line of a round. A guideline with no answer counts as `cannot`. The column "no part covered" counts those that name no covered part, and the column "no answer" counts the others.

`--missing` lists each guideline with less than 1 point, with the level `first` at the top. A limit that is only `expressed` and a choice that is `guaranteed` are in the list too.

The script refuses these rounds:

- a round with no `sheet` or no `covers` in its first line, or with the name of another sheet

- a round that names an unknown part, or one part two times

- a later round that no longer covers a part of the round before

- an answer with no proof, with no outcome or a fourth one, or for a guideline that has no test or no covered part

- two answers for one guideline

- `heldByPart` beside another outcome than `cannot`

## Changes of the sheet `guidelines.skin_sheet.changes`

- Never change a test, a reason, or `holds` because the framework fails it.

- When a test is wrong, change it in a commit of its own that says why. Then judge the changed guidelines again in each earlier round.
