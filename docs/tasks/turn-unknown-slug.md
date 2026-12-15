# Task `turn.unknown_slug`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `turn.unknown_slug.goal`

Implement the unit `turn.unknown_slug` of `docs/plans/widget-turn-delivery.md`. Today `widget_await` accepts a slug with no widget. A slug with a typo then gives `timeout` at each call and no sign of the error.

After this unit, `widget_await` gives the tool error `unknown-widget` for a slug of `slugs` with no live widget. The operator decided this on 2026-12-15. The rule is `turn_delivery.tool.slugs` in `docs/specs/widget-turn-delivery.md`.

## Setup `turn.unknown_slug.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. The log of `origin/main` must have the docs merge that added this file. If it does not, stop and report. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/turn-unknown-slug` |
| Worktree | `.worktrees/rohan-turn-unknown-slug` |
| Temporary files | `$TMPDIR/berberine-turn-unknown-slug/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/widget-turn-delivery.md`: `turn_delivery.tool`, `turn_delivery.tool.slugs`, and the rows of `turn_delivery.acceptance` whose check is `tools/widgets-mcp.mjs`. The spec is the authority for each rule.

- `docs/plans/widget-turn-delivery.md`: the row `turn.unknown_slug` and `turn_delivery.plan.files`

- `berberine/mcp/src/index.ts`: `unknownWidget`, the tools `widget_describe`, `widget_call`, and `widget_await`

- `berberine/mcp/src/interact-guide.ts`: `AWAIT_DESCRIPTION` and the guide of the mode `interact`

- `tools/widgets-mcp.mjs`: `awaitPart`

- `tools/connect-adapter.mjs`: `QUIET_SLUG` and each held case

## Look Before You Build `turn.unknown_slug.look`

Search for code that already does the job before you write new code. `widget_describe` already decides if a slug is live, and `unknownWidget` already makes the error. Use them. If you write a part from scratch, write one line in the PR body that says why.

## Scope `turn.unknown_slug.scope`

You can change these files:

- `berberine/mcp/src/index.ts`: only the tool `widget_await`

- `berberine/mcp/src/interact-guide.ts`: the description of `widget_await` and the guide text

- `berberine/mcp/README.md`: the text on `widget_await`

- `tools/widgets-mcp.mjs`: new cases in `awaitPart`, and the cases that the new rule changes

- `tools/connect-adapter.mjs`: only the slug and the filters of a held case

- A new module `berberine/mcp/src/await-filter.ts`, and a new check file `tools/widgets-mcp-await-slugs.mjs`. `turn.unknown_slug.size` tells why.

These items are out of scope:

- `berberine/widgets/src/index.ts`, `berberine/mcp/src/hold.ts`, and `berberine/mcp/src/adapter.ts`. If the unit needs a change there, stop and report.

- The files under `docs/`

- `CLAUDE.md`. If a fact in it becomes wrong, write the proposed change under `Findings` in the PR body.

## Rules for the work `turn.unknown_slug.rules`

- The tool examines each slug of `slugs` at the start of the call, before it reads the log. Thus a call with an old cursor and a slug with no widget gives `unknown-widget`, not `reset`.

- A slug is live when `widget_describe` accepts it. Do not write a second rule.

- The error names the first slug that is not live. It has the next step of `unknown-widget` of the other tools.

- The tool does not examine the slugs again during a held wait. Do not add a listener or a timer for this rule.

- A call with no `slugs` list does not change.

- The description of `widget_await` and the guide tell an agent the new rule in one sentence. They also tell how to wait for a widget that registers later: no `slugs` list and `kinds: ["added"]`.

- A check that holds a wait on a slug with no widget must change. Give it a live slug and a filter that nothing matches. Each held case of `tools/connect-adapter.mjs` still holds 45 s.

- Do not start the desktop app. Do not run `tools/smoke-desktop.mjs` or a `DSH_SMOKE_*` command.

## Size limits `turn.unknown_slug.size`

The pre-commit hook runs `tools/slop-check.mjs`. It locks three items at their size on `main`: the file `tools/widgets-mcp.mjs`, the function `buildServer` of `berberine/mcp/src/index.ts`, and the function `awaitPart` of `tools/widgets-mcp.mjs`. It also locks the file `berberine/mcp/src/index.ts`. A new file can have at most 400 lines, and a new function at most 80 lines.

- Put the slug rule in the new module `berberine/mcp/src/await-filter.ts`. Move the match filter of `widget_await` there also, so `buildServer` and `index.ts` do not grow.

- Put the new cases in the new file `tools/widgets-mcp-await-slugs.mjs`. `awaitPart` calls it. Move the case of the slug `main` there also, so `awaitPart` and `tools/widgets-mcp.mjs` do not grow.

- Move code to get under a limit. Do not join lines, and do not delete a comment that is still correct.

- Do not raise a value in `tools/slop-baseline.json`. Do not skip the hook.

- `node tools/slop-check.mjs` must exit with 0 before the commit.

## Check `turn.unknown_slug.check`

The check is the row `turn.unknown_slug` of `docs/plans/widget-turn-delivery.md`. Add one case to `tools/widgets-mcp.mjs` for each of these rows of `turn_delivery.acceptance`:

- A slug with no live widget, alone and in a list with a live slug

- The slug of a widget that was removed, and of a widget that the operator turned off

- A widget goes away during a held wait with no `kinds` list

- No `slugs` list and `kinds: ["added"]`, and a widget installs during the wait

After the change, run this mutant. Remove the slug rule from the tool and build again. The case of a slug with no live widget must then fail. Restore the file after the run, and build again.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run typecheck
corepack pnpm run lint
node tools/widgets-mcp.mjs
node tools/connect-adapter.mjs
node tools/mcp-hold.mjs
node tools/widgets-install-replay.mjs
node tools/widgets-action-replay.mjs
node tools/widgets-crash-replay.mjs
node tools/slop-check.mjs
```

`lint` on `main` fails with 37 errors in files that this unit does not change. Run `lint` on the base too. Write each error that the base also has under `Findings`. The new and changed files must have no lint finding.

Under machine load, the watchdog can stop a healthy host. Run a failed host check one more time before you report it.

## Machine lock `turn.unknown_slug.lock`

No command of this task starts the desktop app. Do not run `mkdir` or `rmdir` on `/tmp/berberine-smoke.lock`. If a command of this task tells you that it needs the machine lock, stop and read `head.smoke_queue` in `CLAUDE.md`. Then file a ticket as it tells.

## Pull request `turn.unknown_slug.pr`

Follow `tasks.protocol.pull_request`. The title is `turn.unknown_slug: widget_await gives unknown-widget for a slug with no live widget`.

In `Check`, give the output of the mutant run also.

## Report `turn.unknown_slug.report`

Report in at most 250 words:

- The PR link and the head SHA

- Each command with its exit code

- The result of the mutant run

- Each check whose slug you changed, and why

- Each finding
