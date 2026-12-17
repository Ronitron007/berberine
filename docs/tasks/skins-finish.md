# Task `skins.finish`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `skins.finish.goal`

Implement the unit `skins.finish` of `docs/plans/skins.md`. The operator wants a dark mode for the default parts. The dark skin is in the build, but Electron main fixes the theme source to `light`. After this unit, the operator picks System, Light, or Dark in the Settings tab, and each open window follows with no reload. Agents also learn the skin tokens from the guide and the page template.

## Setup `skins.finish.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/skins-finish` |
| Temporary files | `$TMPDIR/berberine-skins-finish/` |

Read these parts before you edit code:

- `docs/specs/skins.md`: `skins.switch`, `skins.agents`, and `skins.checks`. It is the authority for each rule.

- `docs/plans/skins.md`: the row `skins.finish` and `skins.plan.review`.

- `berberine/mcp/src/index.ts`: the service `mcpSettings`.

- `berberine/widget-main/src/index.ts` and `berberine/widget-main/src/ask-main.ts`: the actions of the Settings tab, and the IPC request to Electron main.

- `apps/desktop/src/main.ts`: the fixed `nativeTheme.themeSource = 'light'`, and the migration of the data home.

- `apps/desktop/src/host-process.ts`: the messages of the host.

- `berberine/shell/src/main-widget/settings.tsx`: the sections of the Settings tab.

- `berberine/mcp/src/library-guide.ts` and `berberine/mcp/widget/template/page/`.

## Look Before You Build `skins.finish.look`

The IPC request of the login item and of the quit (`askMain`) is the pattern for the message `berberine-skin`. `setRefuseBuilds` of `mcpSettings` is the pattern for the write of `skin.mode`. Write no new pattern.

## Scope `skins.finish.scope`

You can change the files that the row `skins.finish` names, their specs, `tools/widgets-main.mjs`, `tools/widgets-mcp.mjs`, `tools/smoke-desktop.mjs`, and `CLAUDE.md`.

## Done `skins.finish.done`

- Each check of the row `skins.finish` gives exit code 0.

- Each mutant of the row fails a check.

- One app run of `DSH_SMOKE_WIDGET=sample` passes, with a granted ticket of the smoke queue.
