# Task `turn.desktop_path`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `turn.desktop_path.goal`

Implement the unit `turn.desktop_path` of `docs/plans/widget-turn-delivery.md`. In the desktop app, a held call of `widget_await` goes through the forwarder of Electron main and the stdio adapter. Two checks must show that each part lets a call of 45 s through. They must also show the correct result when the wait ends in another way.

The unit adds checks only. A code change goes in this pull request only when a new case fails.

## Setup `turn.desktop_path.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. The log of `origin/main` must have the merge of the unit `turn.await`. If it does not, stop and report. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/turn-desktop-path` |
| Worktree | `.worktrees/rohan-turn-desktop-path` |
| Temporary files | `$TMPDIR/berberine-turn-desktop-path/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/widget-turn-delivery.md`: `turn_delivery.clients`, `turn_delivery.tool`, and `turn_delivery.ends`. Read also the rows of `turn_delivery.acceptance` whose check is one of the two scripts of this unit. The spec is the authority for each rule.

- `docs/plans/widget-turn-delivery.md`: the row `turn.desktop_path` and `turn_delivery.plan.files`

- `tools/widgets-mcp-port.mjs`, all parts. Read `proxyChecks` two times.

- `tools/connect-adapter.mjs` and `tools/in-host.mjs`

- `apps/desktop/src/berberine-mcp-port.ts`: `McpPortOwner` and each time limit of a request to the host

- `berberine/mcp/src/adapter.ts`: the send budget, the abort of a request, and the error codes `outcome-unknown` and `not-running`

- `tools/widgets-mcp.mjs`: `awaitPart`, for the calls of `widget_await` and the read of `listening()` in the host

## Look Before You Build `turn.desktop_path.look`

Search for code that already does the job before you write new code. Start with the fake host of `proxyChecks` and the host start code of `tools/connect-adapter.mjs`. If you write a part from scratch, write one line in the PR body that says why.

## Scope `turn.desktop_path.scope`

You can change these files:

- `tools/widgets-mcp-port.mjs`: only new cases in the proxy part

- `tools/connect-adapter.mjs`: new cases

- `CLAUDE.md`: only the items `tools/widgets-mcp-port.mjs` and `tools/connect-adapter.mjs` of `head.checks`

- `apps/desktop/src/berberine-mcp-port.ts` and `berberine/mcp/src/adapter.ts`: only when a new case fails on the code of the base. Then write the failed case and its output in the PR, in the section `Findings`.

These items are out of scope:

- `berberine/mcp/src/index.ts`, `berberine/mcp/src/hold.ts`, and `berberine/widgets/src/index.ts`. If a case needs a change there, stop and report.

- The parts `second_instance`, `restart`, and `crash_cleanup` of `tools/widgets-mcp-port.mjs`. They start the desktop app.

- The files under `docs/`

## Rules for the work `turn.desktop_path.rules`

- Add one case for each row of `turn_delivery.acceptance` whose check is `tools/widgets-mcp-port.mjs` or `tools/connect-adapter.mjs`.

- Each held case holds 45 s, the maximum of `timeoutMs`. Do not make a hold shorter.

- Run the held cases of one script at the same time where they do not share state. The two proxy cases can share the 45 s.

- A case that kills the CLI host starts the host again before the next case.

- Do not start the desktop app. Do not run `tools/smoke-desktop.mjs` or a `DSH_SMOKE_*` command.

## Check `turn.desktop_path.check`

The check is the row `turn.desktop_path` of `docs/plans/widget-turn-delivery.md`.

Run `tools/widgets-mcp-port.mjs` with `WIDGETS_MCP_PORT_SKIP_DESKTOP=1`. With that flag, the script exits with 1, because it counts the skip as a failed check. Thus read its output. Each check of the proxy part must pass, and the skip line must be the only failed check.

The run with the desktop part needs the yes of the operator. The session that merges this unit asks for it.

After the change, run the three mutants of the plan row, one at a time. Restore each file after its run, and build again.

- The forwarder gets a time limit of 20 s on its request to the host. Then the proxy cases of `tools/widgets-mcp-port.mjs` must fail.

- The adapter ends each request at its 10 s send budget. Then the wait of 45 s in `tools/connect-adapter.mjs` must fail.

- The adapter gives `not-running` in place of `outcome-unknown` for a dropped connection. Then the kill case of `tools/connect-adapter.mjs` must fail.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm --filter @deepseek-ai/dsh-desktop run build
corepack pnpm run typecheck
corepack pnpm run lint
WIDGETS_MCP_PORT_SKIP_DESKTOP=1 node tools/widgets-mcp-port.mjs
node tools/connect-adapter.mjs
node tools/widgets-mcp.mjs
node tools/mcp-hold.mjs
```

When the pull request changes `adapter.ts` or `berberine-mcp-port.ts`, run these commands also:

```bash
corepack pnpm exec vitest run apps/desktop/tests
node tools/widgets-install-replay.mjs
node tools/widgets-action-replay.mjs
node tools/widgets-crash-replay.mjs
```

`lint` on `main` fails with 14 errors in two spec files of `apps/desktop/tests/`. The files are `berberine-main-grid.spec.ts` and `berberine-quit.spec.ts`. Run `lint` on the base too. Write each error that the base also has under `Findings`.

Under machine load, the watchdog can stop a healthy host. Run a failed host check one more time before you report it.

## Machine lock `turn.desktop_path.lock`

Each `node tools/...` command above, except `node tools/mcp-hold.mjs`, starts a host or binds ports. Do these steps for each one:

1. Take the lock with `until mkdir /tmp/berberine-smoke.lock 2>/dev/null; do sleep 15; done`.

2. Run the command, and capture its exit code.

3. Remove the lock with `rmdir /tmp/berberine-smoke.lock`.

## Pull request `turn.desktop_path.pr`

Follow `tasks.protocol.pull_request`. The title is `turn.desktop_path: held calls through the forwarder and the stdio adapter`. In `Findings`, give these items:

- The result of each mutant run

- The time of each script before and after the change

- Each case that failed on the code of the base, with its output and the code change that fixed it

- The output line of each proxy check of the run with `WIDGETS_MCP_PORT_SKIP_DESKTOP=1`

- Each fact of `CLAUDE.md` outside the two items that you can change, that this unit makes wrong

Do not merge the pull request.

## Report `turn.desktop_path.report`

Report in at most 200 words. Give the PR link or the stop reason, each check with its exit code, each mutant result, and each open question.
