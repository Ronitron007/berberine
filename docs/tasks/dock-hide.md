# Task `dock.hide`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `dock.hide.goal`

Implement the unit `dock.hide` of `docs/plans/dock.md`. The dock of the minimised widgets hides and appears like the Mac Dock, and its corners have one centre.

## Setup `dock.hide.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file |
| Branch | `rohan/dock-hide` |
| Temporary files | `$TMPDIR/berberine-dock-hide/` |

## Read first `dock.hide.read`

- `CLAUDE.md`: `head.rules`, `head.comments`, and `head.app_runs`.

- `docs/specs/dock.md`: `dock.window`, `dock.hide`, `dock.corners`, `dock.attention`, and `dock.provisional`.

- `docs/explore/reviews/coding-rules.md`.

- `apps/desktop/src/berberine-dock.ts`, `berberine-dock-place.ts`, `berberine-dock-protocol.ts`, and `berberine-dock-preload.ts`.

- `berberine/shell/src/dock/dock.tsx`, `dock.css`, and `attention.ts`.

- `tools/smoke-dock-window.mjs`, `tools/smoke-dock-attention.mjs`, and each use of `clickItem` and `chip` in `tools/smoke-desktop.mjs`.

## Rules `dock.hide.rules`

- Put the states in one pure module, `apps/desktop/src/berberine-dock-reveal.ts`. It is a state machine with one type for the state. It takes the time and the place of the pointer as arguments, and it uses no Electron.

- Use the timer that reads the pointer in `berberine-dock.ts`. Do not add a second timer that reads the pointer, and do not add a window at the edge.

- The jiggle starts after the slide of the peek, so that the operator sees it.

- `clickItem` of the smoke helpers must open the dock through the edge strip, as the operator does.

- Do not start the app or a smoke run. List the needed runs in your report. The lead asks the operator.

## Look Before You Build `dock.hide.look_before_you_build`

The search of 2026-12-26 found no maintained Electron package for a window that opens at a screen edge. The dock already reads the pointer each 100 ms. The unit adds no package.

## Check `dock.hide.check`

The check of the row `dock.hide` in `docs/plans/dock.md`. Also run `corepack pnpm --filter @deepseek-ai/dsh-desktop run build`, `corepack pnpm run build:check`, and `node tools/name-check.mjs`.

## Files `dock.hide.files`

- `apps/desktop/src/berberine-dock.ts`, `berberine-dock-place.ts`, `berberine-dock-protocol.ts`, `berberine-dock-preload.ts`, the new `berberine-dock-reveal.ts`, and `berberine-windows.ts` when the fields of an item need it

- `apps/desktop/tests/berberine-dock.spec.ts`, and a new `berberine-dock-reveal.spec.ts`

- `berberine/shell/src/dock/`, and the dock specs in `berberine/shell/tests/`

- `tools/smoke-dock-window.mjs`, `tools/smoke-dock-attention.mjs`, `tools/smoke-desktop.mjs`, `tools/smoke-agent-fixes.mjs`, and `tools/slop-baseline.json`

- `CLAUDE.md`, only the text of `DSH_SMOKE_WM` and the row Main window
