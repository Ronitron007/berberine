# Plan for startup telemetry `startup_telemetry.plan`

This plan implements `docs/specs/startup-telemetry.md`. Each unit is one PR.

## Units `startup_telemetry.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `startup_telemetry.log_file` | `apps/desktop/src/berberine-log-file.ts`: the log file, its caps, and the copy of the `console` lines of Electron main. `host-process.ts` gives each chunk of the host stdout and stderr to the log file. `main.ts` opens the file after the migration. | `corepack pnpm exec vitest run apps/desktop/tests/berberine-log-file.spec.ts` | Remove the age cap. The test that a file of 15 days is deleted then fails. | none |
| `startup_telemetry.timeline` | `apps/desktop/src/berberine-startup.ts`: the timeline, the samples, and the record. The marks of Electron main in `main.ts` and `berberine-windows.ts`. The IPC message `berberine-startup` in `host-protocol.ts` and `host-process.ts`. The host marks in `@berberine/widgets`, `@berberine/kit`, and the seed install of `@berberine/mcp`. The smoke flag `DSH_SMOKE_STARTUP`. | `corepack pnpm exec vitest run apps/desktop/tests/berberine-startup.spec.ts apps/desktop/tests/berberine-windows.spec.ts`, and `DSH_SMOKE_STARTUP=1 node tools/smoke-desktop.mjs` | Record `window-show` when the host says shown, before the load ends. The vitest of the held window then fails. | `startup_telemetry.log_file` |

## Order `startup_telemetry.plan.order`

`startup_telemetry.log_file` comes first, because the timeline writes its marks to the log file.

## Brief rules `startup_telemetry.plan.brief`

The unit `startup_telemetry.timeline` changes `@berberine/widgets` and `@berberine/mcp`. Thus its brief also lists the replay scripts `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`.
