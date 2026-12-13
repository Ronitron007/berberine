# Task `wm.mark_tips`

Read `docs/tasks/README.md` first. This file is the authority for the task.

## Goal `wm.mark_tips.goal`

Implement the unit `wm.mark_tips` of `docs/plans/window-manager.md`. Each mark and button of the window header shows its tooltip as a label that the header draws itself, also when the window has no focus. The all-desktops mark uses the Lucide shape `pin`.

## Setup `wm.mark_tips.setup`

| Item | Value |
|---|---|
| Base | `origin/main`. The brief gives the SHA. |
| Branch | `rohan/wm-mark-tips` |
| Temporary files | `$TMPDIR/berberine-wm-tips/` |

## Read first `wm.mark_tips.read`

- `docs/specs/window-manager.md`: `window_manager.header`, the items Tooltips, Tooltip view, and the all-desktops mark.

- `apps/desktop/src/berberine-window-bar.ts`, `berberine-window-lock.ts`, and their specs in `apps/desktop/tests/`.

- `tools/smoke-desktop.mjs`: the header steps of `checkWm`, and `tools/slop-check.mjs`.

## Rules `wm.mark_tips.rules`

- The label is quiet: small text on the plate of the header, no arrow, and one label at a time. It hides when the pointer leaves the control or when the operator clicks.

- The label must fit inside the window. Near the right edge, it aligns to the right.

- `node tools/slop-check.mjs` must exit 0. `berberine-window-bar.ts` is near its line limit, so put the tooltip code in a new file.

- Put new smoke steps in a new module `tools/smoke-wm-tips.mjs`.

- `CLAUDE.md` must not grow in bytes. Else write the text under `Findings`.

- Fix only what breaks normal use. Accept each edge case, and list it in the PR.

## Phase `wm.mark_tips.build`

1. Build the label and the `pin` shape.

2. Render the header of a window with no focus, with the pointer on the all-desktops mark. Save `tips.png`, and name its path in the PR.

3. Add the vitest and the smoke step of the plan row.

4. Run `corepack pnpm run build:artifacts`, the desktop build, desktop vitest, slop-check, name-check, and the lint of the changed files. Capture each exit code.

5. Run the plan mutant. The vitest run must fail. Restore the code.

6. Run `DSH_SMOKE_WM=1` under the smoke rules of `head.commands`.

7. Commit, push, and open the PR.

## Files you can change `wm.mark_tips.files`

- `apps/desktop/src/berberine-window-bar.ts`, and a new file for the tooltip view

- `apps/desktop/tests/`

- `tools/smoke-desktop.mjs` and the new `tools/smoke-wm-tips.mjs`

- `CLAUDE.md`, under rule R7
