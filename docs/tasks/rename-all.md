# Task `rename.all`

This task makes the rename of `docs/specs/rename.md` in one unit. The spec is the authority for the names. This file gives the scope and the checks.

## Goal `rename.all.goal`

After this unit, a person and an agent see only the name "berberine". The old name "deepWidgets" stays only where `rename.keep` and `rename.boundary` keep it. A check fails when the old name comes back in a place of `rename.places`.

## Scope `rename.all.scope`

- Do each place of `rename.places`: `display`, `identity`, `data`, `agents`, `code`, and `agent_files`.

- Do the migration of `rename.migration`. A machine that ran the old app must keep its widgets, its window data, its settings, its kit, and the MCP access of its agents.

- Obey `rename.keep` and `rename.boundary`. DSH code keeps its DSH names.

- Do not rename the GitHub repository. Do not move the local folder. These are separate steps that need the operator.

- Do not change the colours (`rename.open.colours`).

## The name check `rename.all.check`

Add `tools/name-check.mjs`. It must fail when the old name is in a place of `rename.places`, outside the paths and lines that `rename.keep` and `rename.boundary` allow. It must pass on the result of this unit. Show it failing on a scratch change that adds the old name to a window title.

Add the check to `head.checks` and `head.commands` of `CLAUDE.md`.

## Checks `rename.all.checks`

- `corepack pnpm run build:artifacts` and `corepack pnpm run build:check`

- `node tools/name-check.mjs`

- `corepack pnpm exec vitest run apps/desktop/tests`

- `corepack pnpm exec vitest run --root deepwidgets/shell`

- The host checks that the changed packages reach, such as `tools/widgets-mcp.mjs`, `tools/widgets-main.mjs`, `tools/widgets-create.mjs`, `tools/widgets-runtime.mjs`, and `tools/kit-service.mjs`

- A host check of the migration: a data home of the old name becomes the data home of the new name, with each widget kept

- `corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned`, then a look at `Info.plist` of the built app for the new name, bundle id, and scheme

Do not start the app or a smoke run. The operator uses the app on this Mac. The master session runs the smoke checks after the operator agrees.
