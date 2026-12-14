# Task `startup_telemetry.log_file`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `startup_telemetry.log_file.goal`

Implement the unit `startup_telemetry.log_file` of `docs/plans/startup-telemetry.md`. Cover the spec part `startup_telemetry.log_file` of `docs/specs/startup-telemetry.md`.

## Setup `startup_telemetry.log_file.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR of this spec |
| Branch | `rohan/startup-log-file` |
| Worktree | `.worktrees/rohan-startup-log-file` |
| Temporary files | `$TMPDIR/berberine-startup-log-file/` |

Read these files before you edit code:

- `CLAUDE.md`, and `docs/specs/startup-telemetry.md`

- `apps/desktop/src/host-process.ts`, the part that starts the child

- `apps/desktop/src/main.ts`, from the top to the line that calls `migrateDataHome`

- `apps/desktop/src/operation-journal.ts` and `apps/desktop/src/crash-report.ts`, for the style of a bounded file

## Scope `startup_telemetry.log_file.scope`

- Change only these files: `apps/desktop/src/berberine-log-file.ts` (new), `apps/desktop/tests/berberine-log-file.spec.ts` (new), `apps/desktop/src/host-process.ts`, `apps/desktop/src/main.ts`, and the row Host log of `head.status` in `CLAUDE.md`.

- Do not move the crash reports. Do not change `BERBERINE_LOGS_DIR`.

- Do not add a package. The research of `tasks.protocol.look_before_you_build` found that a package saves little here. The PR body gives that line.

## Check `startup_telemetry.log_file.check`

```bash
corepack pnpm exec vitest run apps/desktop/tests/berberine-log-file.spec.ts
corepack pnpm exec vitest run apps/desktop/tests
corepack pnpm --filter @deepseek-ai/dsh-desktop run build
```

The spec file must cover the line format, the size cap, the age cap, the total cap, the buffer before the open, and the stop after a failed write.

## CLAUDE.md `startup_telemetry.log_file.head`

Change the row Host log of `head.status`. Replace the sentence "The packaged app has no log file." with the facts of `startup_telemetry.log_file`: the folder, the file name, the sources, and the caps.
