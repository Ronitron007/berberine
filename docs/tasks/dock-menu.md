# Task `dock.menu`

Read `docs/tasks/README.md` first. It holds the rules for every task. This file is the authority for the task.

## Goal `dock.menu.goal`

Implement the unit `dock.menu` of `docs/plans/dock.md`. A right click on an item of the dock opens a menu with Open and Settings…. Settings… opens the panel of `main` on the detail of the widget.

## Setup `dock.menu.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file |
| Branch | `rohan/dock-menu` |
| Worktree | `.worktrees/rohan-dock-menu` |
| Temporary files | `$TMPDIR/berberine-dock-menu/` |

## Read first `dock.menu.read`

- `CLAUDE.md`: `head.rules`, `head.checks`, and the smoke lock.

- `docs/specs/dock.md`: `dock.window.items` and `dock.window.menu`.

- `docs/specs/main-widget.md`: `main_widget.widgets.list` and `main_widget.provisional`.

- `apps/desktop/src/berberine-dock.ts`, `berberine-dock-protocol.ts`, `berberine-dock-preload.ts`, and `berberine-windows.ts`.

- `apps/desktop/src/berberine-menu-bar.ts`: `open` and the event of the first tab.

- `berberine/shell/src/dock/dock.tsx`, and `berberine/shell/src/main-widget/library.tsx` and `widget-board.tsx`.

## Rules `dock.menu.rules`

- Follow `dock.window.menu` of the spec.

- Use the `Menu` of Electron, as the more menu of the bar does. Do not draw a menu in the dock page.

- Use the path of the first tab event for the panel. Do not add an IPC channel to the panel.

- Do not start the app or a smoke run unless the `smoke-queue` status allows it.

## Look Before You Build `dock.menu.look_before_you_build`

The dock channel, the native menus of the bar, and the event of the first tab already exist. The unit adds no package.

## Check `dock.menu.check`

The check of the row `dock.menu` in `docs/plans/dock.md`.

## Files `dock.menu.files`

- `apps/desktop/src/berberine-dock.ts`, `berberine-dock-protocol.ts`, `berberine-dock-preload.ts`, `berberine-windows.ts`, `berberine-menu-bar.ts`, and `main.ts`

- `apps/desktop/tests/berberine-dock.spec.ts` and `berberine-menu-bar.spec.ts`

- `berberine/shell/src/dock/dock.tsx`, `berberine/shell/src/main-widget/library.tsx`, and `widget-board.tsx`

- `berberine/shell/tests/dock-settings.spec.mjs`
