# Plan for kit components in programs `kit_in_programs.plan`

This plan implements `docs/specs/kit-in-programs.md`. The process is `widget_mvp.plan.process`. Each unit is one PR with a check that can fail.

## Order `kit_in_programs.plan.order`

The units come in the order of the table. Each one needs the unit before it. The unit `programs.guide_names` waits until the build stops at the guide limit.

## Units `kit_in_programs.plan.units`

| Unit | Change | Check | Mutant that must fail the check |
|---|---|---|---|
| `programs.base` | One list of Nodes. The rule of `kit_in_programs.own`. The tag `@program` on each part, and its check in `scripts/parts.ts`. The groups and the limit of the guide. The code of the entries moves to `berberine/shell/src/program/`, and `library.tsx` stays the import path. The `files` of the shell package get the new folder. | `tests/old-programs.spec.mjs`: a program with each old entry gives the same HTML as before the change. The saved HTML comes from `main`. `tests/own-names.spec.mjs`: a page adds a `Button` of its own, and the program draws it. `tests/parts-guide.spec.mjs`: a part with no tag, a wrong name, and a `none` with no reason each stop the build. | Call `extend` of OpenUI directly. Then the own `Button` throws. |
| `programs.facts` | `kit_in_programs.entries.facts` except `CodeEditor`, the icon data, and the new arguments of `Stat`, `Empty`, `Badge`, and `Table` | `tests/program-entries.spec.mjs` draws one program for each entry with 0 program errors. An `Icon` draws its shape, and a wrong name logs it. A press on a `ListRow` from `@Each` runs the action of that row. | Give each `ListRow` the action of the first row. Then the press runs the wrong one. |
| `programs.controls` | The rows of `kit_in_programs.entries.controls` that the operator kept (`ChipGroup`, `Composer`, and the `Button` kinds `confirm` and `copy`, with `icon`), and `Heatmap`. The other rows, the draft rule, and the new arguments of `Input` and `Checkbox` come in a later PR of the same unit. | The same spec, with each control two times: with a `$variable`, and with a Query field and a `choice`. The Mutation must get the new value. A host write while a person types must not change the typed text. A refused `Composer` keeps its text. | Drop the draft at a host write. Then the typed text goes away. |
| `programs.frame` | `kit_in_programs.entries.frame`, `CodeEditor`, the box of `Card`, and the error view over a `Page` | The same spec. Close, rename, and move of `ClosableTabs` must each send their data to a Mutation. `tools/ui-sdk-load.mjs` with the new CodeMirror rule and the start limit. | Use the key `value` in the data of close. Then the Mutation gets no tab. |
| `programs.guide_names` | `kit_in_programs.count.steps`: the guide lists names in groups, and `widget_guide` with the mode `create` gets `entries`. | `tests/parts-guide.spec.mjs`: the guide of a set of 200 entries stays below the limit. `tools/widgets-mcp.mjs`: `entries` gives the full line of each name, and an unknown name gives an error with a next step. | Put the full lines back in the guide. Then the set of 200 entries goes above the limit. |

## Checks of each unit `kit_in_programs.plan.checks`

- The typecheck, the lint, and the specs of the shell pass.

- `tools/ui-sdk-load.mjs`, `tools/react-copies.mjs`, `tools/widget-kit-imports.mjs`, and `tools/kit-parts.mjs` pass.

- Storybook gets one story for each new entry, drawn from a program. `berberine/storybook/check.mjs` opens each story in both skins at 320 points. The session that wrote the unit looks at each story before the review.

- Until its unit lands, a part has the tag `@program later: <unit>`. `programs.frame` removes this form from the check.

- These checks start the app or need the machine lock: `DSH_SMOKE_UISDK=1`, `tools/widgets-mcp.mjs`, `tools/widgets-create.mjs`, and `tools/widgets-install-replay.mjs`. Each run needs a ticket of the smoke queue and the word of the operator.

## Notes `kit_in_programs.plan.notes`

- A code PR of this plan merges only after the operator says yes.

- After `programs.frame`, one install each of Studio, Lab, and Darkroom shows that their own `Toggle` still works.

- The table `head.map` of `CLAUDE.md` gets this spec in its own PR.
