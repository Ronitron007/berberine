# Task `skins.stale_pages`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `skins.stale_pages.goal`

Implement the unit `skins.stale_pages` of `docs/plans/skins.md`. The operator wants a new look for a built page to be as easy as one more run of the build. The page of an agent widget keeps the CSS of its build. This unit lets the app know that a page comes from an older shell. The operator can then build it again with one click, and a seed widget builds again by itself.

## Setup `skins.stale_pages.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. This unit needs no other unit. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/skins-stale-pages` |
| Temporary files | `$TMPDIR/berberine-skins-stale-pages/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/skins.md`: `skins.old_pages`, `skins.foresight`, and `skins.checks`. It is the authority for each rule.

- `docs/specs/kit.md`: `kit.gates`

- `docs/plans/skins.md`: the row `skins.stale_pages`, `skins.plan.order`, and `skins.plan.review`

- `berberine/mcp/src/page-gate.ts`: `buildHash`, `runPageGates`, and the code that keeps the last 3 builds

- `berberine/mcp/src/creation.ts`: `reload`, `installNow`, and `runGates`

- `berberine/mcp/src/seed.ts`, and its caller in `berberine/mcp/src/index.ts`

- `berberine/widget-main/src/index.ts`: the query `widgets`, the query `widget`, and `reloadWidget`

- `berberine/shell/src/main-widget/list-row.tsx`, `groups.ts`, and the detail view

- `berberine/shell/page.css`: the `@import` lines and the `@source` lines

- `tools/page-rebuild.mjs`, `tools/widgets-main.mjs`, and the parts `DSH_SMOKE_CANVAS` and `DSH_SMOKE_MAIN` of `tools/smoke-desktop.mjs`

- The skill `widget-state-models`, when a file that you change is in `widget_state_models.coverage`

## Look Before You Build `skins.stale_pages.look`

Search for code that already does the job before you write new code. `buildHash` has the hash code. `writeRecord` of `seed.ts` has the write in one rename. The row of a failed widget has the Reload button. If you write a part from scratch, write one line in the PR body that says why.

## Scope `skins.stale_pages.scope`

You can change these files:

- `berberine/mcp/src/page-gate.ts`, `berberine/mcp/src/creation.ts`, `berberine/mcp/src/seed.ts`, and the caller of the seed install in `berberine/mcp/src/index.ts`

- `berberine/widget-main/src/index.ts`

- `berberine/shell/src/main-widget/`: the row, the detail view, and their types

- The specs of the shell for the row

- `tools/page-rebuild.mjs`, `tools/widgets-main.mjs`, and `tools/smoke-desktop.mjs` with its helper files

- `CLAUDE.md`: the rows `Our packages` and `Widget kit` of `head.status`, and the items `tools/page-rebuild.mjs`, `tools/widgets-main.mjs`, `DSH_SMOKE_CANVAS`, and `DSH_SMOKE_MAIN` of `head.checks`

These items are out of scope:

- The token sheets and the parts of the shell. The other units of the plan change them.

- The skin setting

- A build of an agent page that the app starts by itself. Only a seed widget builds again by itself.

- The files under `docs/`. Write the new text of `kit.gates` under `Findings`.

## Rules for the work `skins.stale_pages.rules`

- The shell hash is one hash of these files: `page.css`, each file that `page.css` names with `@import` or `@source`, and each file that one of these files imports with a relative path. Follow the lines of `page.css`. Do not keep a list of names in the code.

- The shell hash does not follow the `exports` of the shell. A change of the panel only, such as a change of `src/main-widget/list-row.tsx`, must not change the shell hash (`skins.foresight`).

- The name of a page build mixes the shell hash in, with the inputs of today.

- The page gates write the shell hash of each build in one record in the folder of the slug, outside the served build. Write the record in one rename. When a build goes away, its entry goes away.

- A page is a stale page when the shell hash of its live build is not the shell hash of the app. A build with no entry is a stale page.

- Calculate the shell hash of the app one time for each host start.

- The query `widgets` of `main` gives one field that marks a stale page. The query keeps each limit of `main_widget.refresh` that `tools/widgets-main.mjs` checks.

- The row of a widget with a stale page keeps its group. On hover it shows Reload before the eye and Details. The detail view shows one line that says that the page comes from an older build of the app, and Reload.

- The action `reload` of `main` runs as the app. It works when the mode `library` is off. The tool `widget_reload` keeps the mode check.

- At a host start, the seed install installs a seed widget again when its page is stale and its source folder is a seed folder. A seed folder is a path that ends in `widget/seed/<slug>`.

- The seed install does not replace a widget that an agent installed from another folder.

- A seed widget that the operator removed stays removed. The record of the seed install keeps its form.

- A failed install of a stale seed page keeps the old page live, and the next host start tries again.

## Check `skins.stale_pages.check`

The check is the row `skins.stale_pages` of `docs/plans/skins.md`.

After the change, run each mutant of that row. Each mutant must make one check fail. Remove each mutant. Write the result of each mutant in the PR.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run build:web
corepack pnpm run typecheck
corepack pnpm --filter @deepseek-ai/dsh-desktop run build
corepack pnpm exec vitest run --root berberine/shell
node tools/page-rebuild.mjs
node tools/name-check.mjs
node tools/widgets-main.mjs
node tools/widgets-create.mjs
node tools/widgets-install-replay.mjs
node tools/widgets-action-replay.mjs
node tools/widgets-crash-replay.mjs
DSH_SMOKE_CANVAS=1 node tools/smoke-desktop.mjs
DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs
```

## App runs `skins.stale_pages.lock`

Each command from `node tools/widgets-main.mjs` to the end starts the app or a host. Follow `head.smoke_queue` of `CLAUDE.md` and `smoke_queue.requester` of `docs/specs/smoke-queue.md` for each one. Do not run `mkdir` or `rmdir` on the lock. Run a granted command with `BERBERINE_SMOKE_LOCK_HELD=1`.

When no grant comes in 90 minutes, or a call of `smoke-queue` fails, do not start the run. Open the PR as a draft, and write under `Findings` each command that did not run.

Under machine load, the watchdog can stop a healthy host. Run a failed host check one more time before you report it.

## Pull request `skins.stale_pages.pr`

Follow `tasks.protocol.pull_request`. The title is `skins.stale_pages: a stale page shows Reload, and a stale seed page builds again`. In `Findings`, give these items:

- The result of each mutant run

- The new text of `kit.gates` for the docs PR

- Each fact of `CLAUDE.md` outside the items that you can change, that this unit makes wrong

- The checks of the packaged app that this unit reaches and that you did not run

## Report `skins.stale_pages.report`

Report in at most 200 words. Give the PR link or the stop reason, each check with its exit code, and each open question.
