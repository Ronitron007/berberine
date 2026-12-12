# Task `dock.look`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `dock.look.goal`

Implement the unit `dock.look` of `docs/plans/dock.md`. Each widget gets an icon and a colour. The agent gives them in the definition. The operator changes them in the Settings tab. The tiles and the detail of the Widgets tab show the icon.

## Setup `dock.look.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of `dock.eye`. The brief gives the SHA. |
| Branch | `rohan/dock-look` |
| Worktree | The worktree that the brief gives |
| Temporary files | `$TMPDIR/berberine-dock-look/` |

Do these steps first:

1. Open a shell in the worktree.

2. Run `git fetch origin` and `git status`.

3. If `HEAD` is not the base SHA of the brief, run `git reset --hard <base SHA>`.

4. Make the branch `rohan/dock-look` at the base SHA.

## Read first `dock.look.read`

- `CLAUDE.md`: `head.what`, `head.rules`, `head.checks` (the items `DSH_SMOKE_MAIN`, `tools/widgets-windows.mjs`, and `tools/widgets-main.mjs`), `head.commands`, and the smoke lock.

- `docs/specs/product-direction.md` at the base. Write its revision in the PR body.

- `docs/specs/dock.md`: `dock.terms`, `dock.decisions`, `dock.look`, `dock.provisional`, `dock.errors`, and `dock.open`.

- `docs/specs/window-manager.md`: `window_manager.data`, `window_manager.defaults`, and `window_manager.tools`.

- `docs/specs/main-widget.md`: `main_widget.widgets` and `main_widget.settings`.

- `docs/brand/README.md`: the colours Ink and Flashbang, and the rule of no emoji.

- `docs/plans/dock.md`: the row `dock.look`.

- `berberine/widgets/src/index.ts`: the type `WidgetWindowDefaults`, the check of the field `window`, `WINDOW_CHOICES`, the window record, and the frames.

- `berberine/widget-main/src/index.ts`: the queries `widgets` and `widget`, and `changeWindow`.

- `berberine/shell/src/main-widget/settings.tsx`, `widget-board.tsx`, `widget-row.tsx`, `schema.ts`, and `main.css`.

- `berberine/mcp/widget/widget.d.ts`, `berberine/mcp/widget/template/src/index.ts`, and `berberine/mcp/src/library-guide.ts`.

- `tools/widgets-windows.mjs`, `tools/widgets-main.mjs`, and `checkMainSettings` of `tools/smoke-desktop.mjs`.

- `tools/slop-check.mjs` (the rules R1 to R8) and `tools/slop-baseline.json`. These came to `main` after the spec.

- `.agents/skills/widget-state-models/SKILL.md`.

## Rules `dock.look.rules`

- `node tools/slop-check.mjs` must exit 0. Do not change `tools/slop-baseline.json`.

- A file or a function in the baseline must not grow past its count in the baseline. Put new code in new files of at most 400 lines, with functions of at most 80 lines. Call the new code from the locked file with few lines.

- `CLAUDE.md` must not grow in bytes (rule R7). Change `CLAUDE.md` only where its bytes do not grow. Else write the proposed text under `Findings` in the PR body.

- Put new smoke steps in a new module `tools/smoke-<area>-look.mjs`, as `tools/smoke-main-eye.mjs` does. Put new host checks in a new module `tools/widgets-<area>-look.mjs`, as `tools/widgets-main-eye.mjs` does.

- Follow `dock.look` of the spec.

- The record keeps only the operator choices of `icon` and `color`. Do not store a value of the definition in the record.

- Resolve the look in one pure function of the runtime: the operator choice, else the definition, else the default look. The frames, the queries of `main`, and `window_get` use that function.

- Put the default look and the rule of the foreground colour in pure functions, so that a vitest spec can call them.

- The actions `setLook` and `resetLook` of `main` write through the runtime as operator choices. An action of `main` puts only its host call in `host(...)` (`main_widget.reviews`).

- The picker loads the full icon set in a lazy chunk. `tools/ui-sdk-load.mjs` must still pass, and the start load of the panel must not hold the icon set.

- Use `react-colorful` for the hex picker. Pin its exact version in `berberine/shell/package.json`. The shell must still have exactly one copy of React.

- Follow `dock.look.names` for the list of Lucide names. Write in Findings that the runtime checks only the shape of a name.

## Look Before You Build `dock.look.look_before_you_build`

The research of 2026-12-09 is in `dock.research`. It found `lucide-react/dynamic` 0.575.0 with `DynamicIcon` and 1936 names in `iconNames`, and `react-colorful` 5.9.0. If you find code that fits better, write one line about it in the PR body.

## Phase `dock.look.build`

Do not start the app or a smoke run in this phase. The operator may use the app. You can run host scripts with no window.

1. Change the code in the files of `dock.look.files`.

2. Add `berberine/widgets/tests/look.spec.ts`. Rule R6 of `tools/slop-check.mjs` refuses a test in `apps/desktop/tests/` that imports from `berberine/`. The spec checks the default colour of two fixed slugs, the default glyph, and the foreground colour on a light colour and on a dark colour.

3. Add the checks of the plan row to `tools/widgets-windows.mjs` and `tools/widgets-main.mjs`.

4. Add the steps of the plan row to `checkMainSettings` and `checkMainTiles` in `tools/smoke-desktop.mjs`. Do not run them in this phase.

5. Change the text of the window field in `widget.d.ts`, the template, and the guide. Give `icon`, `color`, and the default look.

6. Change `CLAUDE.md`:

   - Only where the bytes of `CLAUDE.md` do not grow: in `head.status`, add the icon and the colour to the sentences about the Widgets tab and the Settings tab.

   - In `head.checks`, change the items `DSH_SMOKE_MAIN`, `tools/widgets-windows.mjs`, and `tools/widgets-main.mjs`.

7. Run these commands. Capture each exit code:

   - `export OPENUI_TELEMETRY_DISABLED=1`

   - `corepack pnpm --filter @berberine/shell add --save-exact react-colorful@<version>`, with the current version. Commit the lockfile.

   - `corepack pnpm run build:artifacts`

   - `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`

   - `corepack pnpm run typecheck`

   - `corepack pnpm run lint`

   - `corepack pnpm exec vitest run apps/desktop/tests`

   - `corepack pnpm exec vitest run --root berberine/shell`

   - `corepack pnpm exec vitest run --root berberine/widgets`

   - `node tools/widgets-seed-refresh.mjs`, because the program of `main` changes

   - `node tools/ui-sdk-load.mjs`

   - `node tools/widget-kit-imports.mjs`

   - `node tools/widgets-windows.mjs`

   - `node tools/widgets-main.mjs`

   - `node tools/widgets-mcp.mjs`

   - `node tools/widgets-install-replay.mjs`

   - `node tools/widgets-action-replay.mjs`

   - `node tools/widgets-crash-replay.mjs`

   - `node tools/slop-check.mjs`

   - `node tools/name-check.mjs`

8. Do the steps of the skill `widget-state-models` for each changed file in `widget_state_models.coverage`.

9. Run the plan mutant against `tools/widgets-windows.mjs`: a reinstall writes the colour of the definition over the operator colour. The check must fail. Paste the failing lines in the PR body, and restore the code.

10. Commit, push, and open the PR as `docs/tasks/README.md` says. Mark the PR as a draft.

11. Report, and stop. Do not start the next phase.

## Phase `dock.look.smoke`

Start this phase only after the operator gives a yes for app runs. The brief or a later message tells you.

1. Run `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs`.

2. Run `DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs`.

3. Name the path of `looks.png` in the PR comment.

4. Post the results in one PR comment. Mark the PR as ready.

## Machine rules `dock.look.machine`

- Use Node 24.8.0. Use a Bash timeout up to 600000 ms. Run each command in the foreground.

- Before each app run or smoke run, do the steps of the widget `smoke-queue` in `head.commands`. Then take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`. After the run, remove it with `rmdir /tmp/berberine-smoke.lock`. Do not remove a lock that you did not take.

- Before each smoke run, check the screen with `ioreg -n Root -d1 | grep -c '"CGSSessionScreenIsLocked"=Yes'`. If the result is 1, the screen is locked. Then stop and report, and do not count the run.

- Before an install, check the disk with `df -h /System/Volumes/Data`. If less than 5 GB is free, stop and report.

- A run that fails under load gets one more run. An npm `ENOTFOUND` also gets one more run.

- After a smoke run, make sure that no app process of your worktree stays. Run `pgrep -f <worktree path>`, and stop each process that it finds.

- Do not start background sub-agents.

## Files you can change `dock.look.files`

- `berberine/widgets/src/index.ts`, and a new file `berberine/widgets/src/look.ts`

- `berberine/widget-main/src/index.ts`

- `berberine/shell/src/main-widget/settings.tsx`, `widget-board.tsx`, `widget-row.tsx`, `schema.ts`, and `main.css`, and new files for the icon square and the pickers in `berberine/shell/src/main-widget/`

- `berberine/shell/package.json` and `pnpm-lock.yaml`: only `react-colorful`

- `berberine/mcp/src/`: the tool `window_get`, the text of the guides, the check of `window` in `testrun-child.ts`, `WINDOW_NEXT_STEP` in `creation.ts`, and the new JSON list of names with its script

- A new vitest spec in `berberine/shell/tests/` for the list of names

- `berberine/mcp/widget/widget.d.ts` and `berberine/mcp/widget/template/src/index.ts`

- `berberine/widgets/tests/look.spec.ts`

- `berberine/shell/src/main-widget/library.tsx`: only one catalog component for the section "Icons and colours"

- `tools/widgets-windows.mjs`, `tools/widgets-main.mjs`, `tools/smoke-desktop.mjs`, and their fixtures in `tools/fixtures/`

- `tools/ui-sdk-load.mjs`: only a check that the start load of `main.html` holds no icon set and no `react-colorful`

- New files next to the files that you can change, for code that the limits of `tools/slop-check.mjs` keep out of a locked file

- New modules `tools/smoke-<area>-look.mjs` and `tools/widgets-<area>-look.mjs`

- The files of the skill `widget-state-models` that its steps tell you to change

- `CLAUDE.md`: only the lines of `dock.look.build`

Do not change the docs, the Electron version, or the pnpm version. If you must change another file, stop and report why.

## Report `dock.look.report`

Report in 150 words or fewer. Give the PR link, the head commit, each command with its exit code, each mutant result, and each open question. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
