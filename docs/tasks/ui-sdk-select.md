# Task `ui_sdk.select`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `ui_sdk.select.goal`

Implement the unit `ui_sdk.select` of `docs/plans/ui-sdk.md`. Land the Select of the spike as a part of the parts library and as a catalog entry of `shadcn-widgets@1`. An agent must be able to use the Select in the shared shell and on its own page. This must work in the dev app and in the packaged app. A page that uses no Select must not load UI SDK at the start.

## Setup `ui_sdk.select.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file. The brief gives the SHA. |
| Branch | `rohan/ui-sdk-select` |
| Worktree | `.worktrees/rohan-ui-sdk-select` |
| Temporary files | `$TMPDIR/deepwidgets-ui-sdk-select/` |
| Spike code | The branch `rohan/ui-sdk-under-openui` at `9de60da0c8`, with the commits `4f8abd2576` and `9de60da0c8` on `f316b27eb6` |

Read these files before you edit code:

- `CLAUDE.md`, and the [product direction](../specs/product-direction.md) at revision `fc724dddf1`. This unit does not change a product rule.

- `docs/specs/ui-sdk.md`, all parts

- `docs/explore/widget-system/ui-sdk-spike.md`, the section `ui_sdk_spike.openui`

- The diff of the spike: `git diff f316b27eb6 9de60da0c8`

- `deepwidgets/shell/src/library.tsx`, the lazy charts (`LazyBar`) and the entry `Checkbox`

- `deepwidgets/shell/scripts/guide.ts`, the list `EDITS` and the check of the text that is left

- `tools/react-copies.mjs`, its recorder of the modules of a build

- `scripts/deepwidgets-packages.mjs` and `tools/smoke-packaged-app.mjs`

## Scope `ui_sdk.select.scope`

You can change these files:

- `deepwidgets/shell/package.json` and `pnpm-lock.yaml`. Add `@ui-sdk/core` and `@ui-sdk/react` at exactly `0.1.0-beta.20`.

- `deepwidgets/shell/src/ui/select.tsx`, a new file from the spike file `ui-sdk-select.tsx`

- `deepwidgets/shell/src/library.tsx`, for the catalog entry `Select`. Load the part in a lazy chunk (`ui_sdk.lazy`).

- `deepwidgets/shell/src/styles.css` and `deepwidgets/shell/page.css`, for `@layer ui-sdk` (`ui_sdk.theme`)

- `deepwidgets/shell/scripts/guide.ts`. Change the sections "Interactive Filters" and "Forms" (`ui_sdk.select`). Add `SelectItem`, `FormControl`, and `Form(` to the check of the text that is left.

- `tools/ui-sdk-parts.mjs`, a new file from `tools/spike/ui-sdk-select.mjs`, and the flag `DSH_SMOKE_UISDK=1` in `tools/smoke-desktop.mjs`

- `tools/ui-sdk-load.mjs`, a new file from `tools/spike/ui-sdk-copies.mjs`

- `tools/smoke-packaged-app.mjs`, to install a page with a Select through the page gates

- New fixtures in `tools/fixtures/` for the test widgets of the checks

- `CLAUDE.md`: add `ui-sdk.md` (`ui_sdk`) to `head.map`. Add one sentence about UI SDK in the shell to the row "Our packages" of `head.status`. Add the new flag and the new script to `head.checks` and `head.commands`. Do not edit other parts of `CLAUDE.md`.

These items are out of scope:

- `tools/spike/ui-sdk-extra-copy.mjs`. Do not port it.

- The Combobox, the Slider, the Dialog, the Popover, the parts that exist, and the main panel. Later units change them.

- `createAgent()` and the `data-agent-*` attributes (`ui_sdk.agent_bridge`)

- The page gates, `CORE` of the kit, and `ALLOWED_PREFIXES`

- A version of UI SDK other than `0.1.0-beta.20`

Obey these rules:

- Do not add `@ui-sdk/*` to `minimumReleaseAgeExclude`. pnpm 11 can add a beta to that list with no prompt. Check the diff of `pnpm-workspace.yaml` before each commit.

- Set `OPENUI_TELEMETRY_DISABLED=1` before each install.

- Take the machine lock of `CLAUDE.md` for each app run, smoke run, and check that starts a host. Never remove a lock that you did not take.

- Before the first app build, copy `/Users/rohanmalik/deepWidgets/apps/desktop/.desktop-build/downloads` into `apps/desktop/.desktop-build/` of your worktree.

- Before each build of the app, make sure that the disk has at least 5 GB free (`df -h`). If it has less, stop and report.

## Facts `ui_sdk.select.facts`

The spike measured these facts on 2026-12-01 at `9de60da0c8`:

- The harness turns on the focus emulation of DevTools after the first focus test. With no focus in the window, a key opens no list.

- Under a high load of the Mac, the test gate can stop an install with a stall of more than 750 ms. Another session fixes this stall (`widget.gate_stall`). Run a failed install one more time.

- zod 4 gives 2 `securitypolicyviolation` events in each page, with the blocked URI `eval`, from its probe `allowsEval`. The chunks of UI SDK have no `eval` and no `new Function`.

- `stagePage` links no `@ui-sdk/*` package into the staging `node_modules`. A page reaches UI SDK only through the shell.

- The spike built no packaged app. Thus no run has checked UI SDK in `app.asar.unpacked`.

## Check `ui_sdk.select.check`

The check is the check of `ui_sdk.select` in `docs/plans/ui-sdk.md`. Run the mutant of the plan, and show that the check fails. Then remove the mutant. Run these commands, and capture each exit code:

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
node tools/react-copies.mjs
node tools/widgets-mcp.mjs
node tools/widgets-main.mjs
node tools/widgets-create.mjs
DSH_SMOKE_UISDK=1 node tools/smoke-desktop.mjs
DSH_SMOKE_WIDGET=sample node tools/smoke-desktop.mjs
DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs
corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned
node tools/smoke-packaged-app.mjs
```

Compare the whole `apps/desktop` vitest with a run on the base. A test that fails on the base too is not a failure of this unit. Write it under `Findings` in the PR body.
