# Task `wm.one_state`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `wm.one_state.goal`

Implement the unit `wm.one_state` of `docs/plans/window-manager.md`. A widget window is on screen or minimised, and each surface uses the same words for it. The operator asked for this on 2026-12-17. They pressed Close on a widget window, and the panel then showed the widget as Hidden.

## Setup `wm.one_state.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file |
| Branch | `rohan/wm-one-state` |

## Read first `wm.one_state.read`

- `docs/specs/window-manager.md`: `window_manager.one_state`, `window_manager.header`, `window_manager.route`, and `window_manager.agent_minimise`.

- `docs/specs/main-widget.md`: `main_widget.window_state` and `main_widget.widgets.list`.

- `docs/specs/dock.md`: `dock.window` and `dock.eye`.

- `docs/plans/window-manager.md`: the row `wm.one_state`.

## Rules `wm.one_state.rules`

- Remove the field `shown` and its actions. Do not keep an alias.

- A stored record keeps `shown` true. Nothing reads it. It only lets version 0.3.6 open the table after a step back.

- Do not change the layer, the lock, the position, or the look of a window.

- The code PR can change the facts of `CLAUDE.md` about Close, Hide, Show, `shown`, the groups of the panel, and the header.

- The code PR merges only after the operator says yes.

## The check `wm.one_state.check`

Run the checks of the plan row `wm.one_state`. Run these commands too, and capture each exit code:

- `corepack pnpm run build:artifacts`, `corepack pnpm run build:check`, and the desktop build.

- `corepack pnpm run lint` and `node tools/name-check.mjs`.

- `corepack pnpm exec vitest run apps/desktop/tests`, and the same command with `--root berberine/shell` and `--root berberine/widgets`.

- `node tools/widgets-windows.mjs`, `node tools/widgets-mcp.mjs`, and `node tools/widgets-main.mjs`.

- `DSH_SMOKE_WM=1`, `DSH_SMOKE_MAIN=1`, `DSH_SMOKE_WINDOWS=1`, and `DSH_SMOKE_SWITCHER=1` with `node tools/smoke-desktop.mjs`, after the ticket of `head.smoke_queue` in `CLAUDE.md`.
