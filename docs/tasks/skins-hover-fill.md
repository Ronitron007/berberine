# Task `skins.hover_fill`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `skins.hover_fill.goal`

Implement the unit `skins.hover_fill` of `docs/plans/skins.md`. The operator wants a white light skin and a dark skin. Today a control or a menu item under the pointer has a fill that does not show. The hover fill gives 1.06:1 on a card in each skin, and 1.02:1 on a popover in the dark skin. After this unit, the hover fill shows in each skin.

## Setup `skins.hover_fill.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/skins-hover-fill` |
| Temporary files | `$TMPDIR/berberine-skins-hover-fill/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/skins.md`: `skins.source`, `skins.tokens`, `skins.light`, `skins.dark`, and `skins.checks`

- `docs/plans/skins.md`: the row `skins.hover_fill` and `skins.plan.order`

- `berberine/shell/src/skins.tokens.json`: the palette colours `bb-light-well` and `bb-charcoal-well`, and the token `dsw-alias-interactive-bg-hover` of each skin

- `berberine/shell/scripts/skins.ts`, `berberine/shell/src/berberine-tokens.css`, and `berberine/shell/src/skins.json`

- `berberine/shell/page.css` and `berberine/shell/src/styles.css`: the map names `--accent` and `--well`

- `berberine/shell/tests/contrast.spec.mjs` and `berberine/shell/tests/skins-source.spec.mjs`

## Look Before You Build `skins.hover_fill.look`

Search for code that already does the job before you write new code. `contrast.spec.mjs` has the pairs, the two limits, and the code that resolves a map name in each skin. Use it for the new pairs. If you write a part from scratch, write one line in the PR body that says why.

## Scope `skins.hover_fill.scope`

You can change these files:

- `berberine/shell/src/skins.tokens.json`

- `berberine/shell/src/berberine-tokens.css` and `berberine/shell/src/skins.json`, only through the script

- `berberine/shell/tests/contrast.spec.mjs`

These items are out of scope:

- The value of the well, and each token that points at the well for another role

- Each part, each sheet, and each class of the shell

- `apps/desktop/`, `tools/`, and `CLAUDE.md`

- The files under `docs/`

## Rules for the work `skins.hover_fill.rules`

- The palette gets one colour for the hover fill of the light skin, `#DCDFE4`, and one for the dark skin, `#28282C`. Name them as the palette names its other colours.

- The token `dsw-alias-interactive-bg-hover` of each skin points at its new palette colour. No other token changes its value.

- Write the two outputs with the script. Do not edit an output by hand.

- `contrast.spec.mjs` gets two new pairs with a new limit of 1.1: the hover fill on a card, and the hover fill on a popover. Each pair runs on each skin, as the other pairs do.

- Each pair that the spec has must still pass. If a pair fails with the new values, stop and report the pair and its ratio. Do not change a limit and do not change a value of this task file.

- Before the change, list each place that reads `--accent`, `bg-accent`, or the token, and that is not a hover, a focus, a highlight, or an open state. Write the list in the PR. If a control at rest reads the hover fill, stop and report.

- Copy each screenshot that a smoke run saves into `/private/tmp/claude-501/s/895473704437/scratchpad/skins-hover-fill/shots/`.

## Check `skins.hover_fill.check`

The check is the row `skins.hover_fill` of `docs/plans/skins.md`. After the change, run each mutant of that row. Each mutant must make one check fail. Remove each mutant. Write the result of each mutant in the PR.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run build:web
corepack pnpm run typecheck
corepack pnpm exec vitest run --root berberine/shell
node tools/brand-classes.mjs
node tools/name-check.mjs
DSH_SMOKE_UISDK=1 node tools/smoke-desktop.mjs
```

## App runs `skins.hover_fill.lock`

The last command starts the app. Follow `head.smoke_queue` of `CLAUDE.md` and `smoke_queue.requester` of `docs/specs/smoke-queue.md`. Do not run `mkdir` or `rmdir` on the lock. Run a granted command with `BERBERINE_SMOKE_LOCK_HELD=1`.

First read the state of the widget `smoke-queue`. When `allowed` is false, the operator blocked the queue. Then file no ticket and start no run. Open the PR as a draft, and write under `Findings` that `DSH_SMOKE_UISDK=1` did not run.

## Pull request `skins.hover_fill.pr`

Follow `tasks.protocol.pull_request`. The title is `skins.hover_fill: the hover fill shows in each skin`. In `Findings`, give these items:

- The result of each mutant run

- The ratio of each new pair in each skin

- The list of the places that read the hover fill

- Each command that did not run

## Report `skins.hover_fill.report`

Report in at most 150 words. Give the PR link or the stop reason, each check with its exit code, and each open question.
