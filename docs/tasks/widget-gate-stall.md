# Task `widget.gate_stall`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `widget.gate_stall.goal`

Implement the unit `widget.gate_stall` of `docs/plans/widget-phase2.md`. Cover the part `widget_phase2.creation.stall` of `docs/specs/widget-phase2.md`. The test run gate must not refuse a good widget when the event loop of the host runs late. The gate must still refuse a widget that blocks the event loop of the test process.

## Setup `widget.gate_stall.setup`

| Item | Value |
|---|---|
| Base | `origin/main` at `8b14d32373` |
| Branch | `rohan/widget-gate-stall` |
| Worktree | `.worktrees/rohan-widget-gate-stall` |
| Temporary files | `$TMPDIR/deepwidgets-widget-gate-stall/` |

Read these files before you edit code:

- `CLAUDE.md`, and the [product direction](../specs/product-direction.md) at revision `fc724dddf1`. This unit does not change a product rule.

- `docs/specs/widget-phase2.md`, the part `widget_phase2.creation`

- `deepwidgets/mcp/src/creation.ts`, the function `testGate` and the constants `TEST_STALL_MS`, `TEST_START_MS`, and `TEST_LIMIT_MS`

- `deepwidgets/mcp/src/testrun-child.ts`, the protocol of the test process

- `deepwidgets/widgets/src/watchdog-worker.ts`, the rule for a late poll. The host watchdog already starts its stall clock again after a late poll.

- `tools/widgets-create.mjs`. Its function `allowedPart` imports a built file of `deepwidgets/mcp/lib/` with no host.

## Scope `widget.gate_stall.scope`

- Change `testGate` in `deepwidgets/mcp/src/creation.ts`. Add the check `tools/widgets-test-gate.mjs`.

- Add the new check to `head.checks` and `head.commands` of `CLAUDE.md`. Do not edit other parts of `CLAUDE.md`.

- These items are out of scope:

  - the synchronous reads of the main widget that block the host. Another session fixes them.

  - the race of the smoke with the start of the widget kit at a very high load

  - the protocol of the test process. Do not change `testrun-child.ts`.

  - the values of `TEST_STALL_MS`, `TEST_START_MS`, and `TEST_LIMIT_MS`

- Do not add retries. Do not raise a time limit.

- `creation.ts` is a file that the widget state models cover. Read the skill `widget-state-models` before you edit it. Follow its rule for covered lines that move.

## Facts `widget.gate_stall.facts`

The session that found the cause measured these facts on 2026-11-28 at `053d467ab4`. The stall code is the same at `8b14d32373`.

- The test process prints `HB` every 100 ms, `STEP <step>` at each step, and `RESULT <json>` at the end.

- `testGate` runs a timer every 50 ms in the event loop of the host. The timer compares the time now with the time of the last stdout data. A gap over 750 ms gives the diagnostic `stall`, and the host kills the test process.

- In 5 of 14 first desktop installs after the app start, a good widget got `stall ... during timers`. In each case, the tick of the timer came 778 ms to 1261 ms late. The test process printed a heartbeat at most every 102 ms. Six to nine lines waited unread in the pipe. In one case, the test process had already printed `RESULT` and ended.

- The late tick came from the main widget. Its query `widgets` reads files in a synchronous way for about 1 s.

- The event loop can run a due timer before it reads the pipe. Thus the timer sees the old time of the last data.

- The test process did not starve. Its largest heartbeat gap was 473 ms at a load average of about 500.

- A plain Node process can run the real gates with `runGates` of `deepwidgets/mcp/lib/types/creation.js`. The test process printed `STEP timers`. Right after that line, a 1 s busy wait in a `setImmediate` callback gave `stall` in 3 of 3 runs. A wrapper of `child_process.spawn` can see the stdout of the test process. Call `module.syncBuiltinESMExports()` after you set the wrapper.

## The rule `widget.gate_stall.rule`

- Keep the time of the previous tick of the timer.

- If more than 250 ms passed since the previous tick, start the gap again at this tick. Do not give a verdict at this tick.

- Put the 250 ms in a named constant. Its comment says why: after a pause this long, lines of the test process can wait unread in the pipe.

- Keep the other limits as they are.

## Checks `widget.gate_stall.checks`

- Add `tools/widgets-test-gate.mjs`. It starts no host. It runs `runGates` on the widget source of `tools/fixtures/page-widget.mjs` with no `page/`. It proves these items:

  - With no stop, the test gate passes.

  - After the test process prints `STEP timers`, the check stops its event loop for 1 s. The stop is a busy wait. The test gate passes. Do the stop in a `process.nextTick` callback from the stdout data, in a `setImmediate` callback, and in a `setTimeout` callback.

  - The event loop stops for 2 s right after `STEP timers`, so the test process ends during the stop. The test gate passes.

  - An action of the widget spins for 1.5 s with `Date.now()` in its loop condition. The test gate refuses the widget with `stall`, and the diagnostic names that action.

  - A timer of the widget (`ctx.timeout`) spins for 1.5 s. The test gate refuses the widget with `stall`, and the diagnostic names `timers`.

- Mutant (by hand): remove the rule of `widget.gate_stall.rule`. Then at least one case with a stop must fail. Record the failing output. Restore the rule.

- Run also these commands:

  - `corepack pnpm run build:artifacts`, `corepack pnpm run typecheck`, and `corepack pnpm run lint`

  - `node tools/widgets-test-gate.mjs`

  - `node tools/widgets-create.mjs` with the desktop part, 6 runs in a row

  - `node tools/widgets-install-replay.mjs`, `node tools/widgets-action-replay.mjs`, and `node tools/widgets-crash-replay.mjs`

- Take the smoke lock of `head.commands` for each host run, app run, and smoke run.

- Record the load average at the start and at the end of each run of `widgets-create`.

- If a run of `widgets-create` fails, save its output and write the cause under `Findings`. Then start the 6 runs again. After two failed runs, stop and report.

## Report `widget.gate_stall.report`

- Capture each exit code. Commit only when each exit code is 0.

- Push normally. Never force-push. Open a PR against `main`.

- Report in at most 300 words.

- Do not start background sub-agents.
