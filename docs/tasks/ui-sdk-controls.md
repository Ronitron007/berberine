# Task `ui_sdk.controls`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `ui_sdk.controls.goal`

Implement the unit `ui_sdk.controls` of `docs/plans/ui-sdk.md`. Add four control parts to the parts library, each with a catalog entry in `shadcn-widgets@1`: the Combobox, the Slider, the Dialog, and the Popover. An agent must be able to use each one in the shared shell and on its own page. A page that uses none of them must load no UI SDK module at the start.

## Setup `ui_sdk.controls.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file. The brief gives the SHA. |
| Branch | `rohan/ui-sdk-controls` |
| Worktree | `.worktrees/rohan-ui-sdk-controls` |
| Temporary files | `$TMPDIR/deepwidgets-ui-sdk-controls/` |

Read these files before you edit code:

- `CLAUDE.md`, `docs/specs/ui-sdk.md` (all parts), and `docs/plans/ui-sdk.md`, the row `ui_sdk.controls`

- The code of `ui_sdk.select`, merged in [Ronitron007/deepWidgets#220](https://github.com/Ronitron007/deepWidgets/pull/220). It is the pattern for each new control: `deepwidgets/shell/src/ui/select.tsx`, the entry `Select` and `LazySelect` in `deepwidgets/shell/src/library.tsx`, `deepwidgets/shell/tests/select-hold.spec.mjs`, `tools/ui-sdk-parts.mjs`, `tools/fixtures/ui-sdk-widgets.mjs`, `tools/ui-sdk-load.mjs`, and the Select part of `tools/smoke-packaged-app.mjs`

- The review of #220 and its fix comment (`gh pr view 220 --repo Ronitron007/deepWidgets --comments`). They show the defects that the Select had, such as the stale hold.

- `docs/explore/widget-system/ui-sdk-spike.md`, the sections `ui_sdk_spike.popups` and `ui_sdk_spike.openui`

- The UI SDK parts in `node_modules/@ui-sdk/react` at `0.1.0-beta.20`: `combobox`, `slider`, `dialog`, and `popover`

## The catalog signatures `ui_sdk.controls.signatures`

| Entry | Signature | Rules |
|---|---|---|
| Combobox | `Combobox(label, options, value?, action?, choice?, placeholder?)` | The same props as the Select. Typed text filters the options by label. The value rule `ui_sdk.value` applies, with the hold of the Select. |
| Slider | `Slider(label, min, max, step?, value?, action?, choice?)` | `value` and `choice` are numbers. The action runs one time for each commit, at the end of a drag or of a key press, never at each move (`ui_sdk.value`). The thumb shows the value while it moves. |
| Dialog | `Dialog(label, title, children)` | A button with the text `label` opens a modal box with `title` and the program nodes in `children`. Escape, the close button, and a press on the backdrop close it. A button inside the box runs its action, and the box stays open. The open state is page state, so a host write does not open the box. |
| Popover | `Popover(label, children)` | A button with the text `label` opens a small box next to it with the program nodes in `children`. Escape and a press outside close it. The open state is page state. |

Each part obeys `ui_sdk.surface`, `ui_sdk.theme`, `ui_sdk.lazy`, and `ui_sdk.agent_bridge`. Each catalog entry loads its part in its own lazy chunk, as `LazySelect` does. The `data-dw` names are `combobox`, `combobox-input`, `combobox-content`, `slider`, `slider-thumb`, `dialog`, `dialog-trigger`, `dialog-content`, `popover`, `popover-trigger`, and `popover-content`.

## Scope `ui_sdk.controls.scope`

You can change these files:

- New parts in `deepwidgets/shell/src/ui/`: `combobox.tsx`, `slider.tsx`, `dialog.tsx`, and `popover.tsx`

- `deepwidgets/shell/src/library.tsx`, for the four catalog entries

- New shell specs in `deepwidgets/shell/tests/`, at least one for the Combobox hold and one for the Slider commit

- `tools/ui-sdk-parts.mjs`, `tools/fixtures/ui-sdk-widgets.mjs`, `tools/ui-sdk-load.mjs`, and `tools/smoke-packaged-app.mjs`

- `CLAUDE.md`: the text of `DSH_SMOKE_UISDK=1` and of `tools/ui-sdk-load.mjs` in `head.checks`, and the sentence about UI SDK in the row "Our packages" of `head.status`. Do not edit other parts of `CLAUDE.md`.

These items are out of scope:

- The parts that exist (`ui_sdk.existing`), the main panel, and the guide text beyond the lines that the catalog makes

- `createAgent()`, the page gates, `CORE` of the kit, and the version of UI SDK

- The look of glass and soft depth (spec `design`)

## Check `ui_sdk.controls.check`

The check is the row `ui_sdk.controls` of `docs/plans/ui-sdk.md`. Run its mutant: make the Slider run its action at each change of the value. The check must then fail. Remove the mutant. Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run build:web
corepack pnpm run typecheck
corepack pnpm run lint
corepack pnpm exec vitest run --root deepwidgets/shell
corepack pnpm exec vitest run apps/desktop/tests
node tools/ui-sdk-load.mjs
node tools/widget-kit-imports.mjs
node tools/widgets-create.mjs
DSH_SMOKE_UISDK=1 node tools/smoke-desktop.mjs
DSH_SMOKE_WIDGET=sample node tools/smoke-desktop.mjs
corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned
node tools/smoke-packaged-app.mjs
```

On 2026-12-03, `lint` on `main` fails with 3 errors in `apps/desktop/tests/packaged-runtime-verification.spec.ts` and `apps/desktop/tests/main-startup.spec.ts`. They are not errors of this unit. Write them under `Findings`. Compare the whole `apps/desktop` vitest with a run on the base, too.
