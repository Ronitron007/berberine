# Task `startup_telemetry.timeline`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `startup_telemetry.timeline.goal`

Implement the unit `startup_telemetry.timeline` of `docs/plans/startup-telemetry.md`. Cover the spec parts `startup_telemetry.timeline` and `startup_telemetry.record` of `docs/specs/startup-telemetry.md`.

## Setup `startup_telemetry.timeline.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of `startup_telemetry.log_file` |
| Branch | `rohan/startup-timeline` |
| Worktree | `.worktrees/rohan-startup-timeline` |
| Temporary files | `$TMPDIR/berberine-startup-timeline/` |

Read these files before you edit code:

- `CLAUDE.md`, and `docs/specs/startup-telemetry.md`

- `apps/desktop/src/berberine-log-file.ts`

- `apps/desktop/src/berberine-windows.ts` and `apps/desktop/tests/berberine-windows.spec.ts`

- `apps/desktop/src/berberine-trace.ts`, and each call of `traceSteps` in `apps/desktop/src/main.ts`

- `apps/desktop/src/host-protocol.ts` and `apps/desktop/src/host-process.ts`

- `berberine/widgets/src/index.ts`, the functions `apply` and `start`

- `berberine/kit/src/index.ts`, the method `start`

- `berberine/mcp/src/seed.ts`, and its caller in `berberine/mcp/src/index.ts`

## Scope `startup_telemetry.timeline.scope`

- Do not change when a window shows. Record only.

- Do not change `berberine-trace.ts` or the trace steps.

- Before you change a file that the widget state models cover, read the skill `widget-state-models`.

- You can edit these parts of `CLAUDE.md`: the row Host log of `head.status`, the list of `head.checks`, and `head.commands`. Add the flag `DSH_SMOKE_STARTUP`.

## Check `startup_telemetry.timeline.check`

```bash
corepack pnpm exec vitest run apps/desktop/tests/berberine-startup.spec.ts apps/desktop/tests/berberine-windows.spec.ts
corepack pnpm exec vitest run apps/desktop/tests
corepack pnpm run build:artifacts
corepack pnpm --filter @deepseek-ai/dsh-desktop run build
DSH_SMOKE_STARTUP=1 node tools/smoke-desktop.mjs
DSH_SMOKE_WIDGET=sample node tools/smoke-desktop.mjs
node tools/widgets-install-replay.mjs
node tools/widgets-action-replay.mjs
node tools/widgets-crash-replay.mjs
```

Before each smoke run, follow the `smoke-queue` rule and the lock rule of `CLAUDE.md`.
