# Plan for the upstream sync `upstream_sync.plan`

This plan tells how deepWidgets takes new commits from DeepSeek Harness (DSH). DSH is the upstream repository `deepseek-ai/deepseek-harness`. The branch `master` of DSH is the upstream head.

The operator decided the parts `schedule`, `steps`, `names`, `bumps`, and `checks` on 2026-12-03. The operator chose each part for the smallest risk of errors, during a sync and in the app.

## Method `upstream_sync.plan.method`

deepWidgets uses a vendor branch. A vendor branch is a branch that holds only upstream trees.

- The vendor branch is `rohan/dsh-upstream`. It starts at the import commit `82d53618`. The tree of that commit is DSH `22ddee3` plus 4 deepWidgets files.

- Each sync adds one commit to the vendor branch. The tree of that commit is the new upstream head plus the same 4 files. The commit message names the upstream SHA.

- The 4 files are `UPSTREAM.md`, `docs/plans/fork-trim.md`, `docs/specs/fork-trim.md`, and `tools/verify-import.sh`.

- The vendor branch has no PR. Nobody force-pushes it.

- The sync branch `rohan/upstream-sync` starts at `origin/main`. It merges the vendor branch with a merge commit. Thus the last vendor commit becomes the merge base. The next sync then shows only the new upstream changes.

The report script `tools/dsh-upstream-check.sh` lists the upstream changes in the parts that deepWidgets uses. It also simulates the merge and lists the conflicts. The script does not change the repository. Each run writes a new folder `out-<UTC time>` and keeps the earlier reports.

## When to sync `upstream_sync.plan.schedule`

- A local scheduled task on the Mac runs `tools/dsh-upstream-check.sh` one time each week. The task uses the upstream clone of the script. It does not use GitHub Actions, because Actions run only for release work.

- The task only writes a report. It does not start a sync.

- If the Mac sleeps at that time, the next weekly run gets the same changes.

- The operator reads the report. The operator picks the upstream commit for the next sync, or decides to wait.

## Steps of one sync `upstream_sync.plan.steps`

1. Run the report script, or read the last weekly report.

2. The operator picks the upstream commit. The commit can be a branch head, a tag, or an SHA.

3. The implementer adds one commit to the vendor branch, as `upstream_sync.plan.method` tells.

4. The implementer makes `rohan/upstream-sync` from `origin/main` and merges the vendor branch with a merge commit.

5. The implementer resolves each conflict by the rules of `upstream_sync.plan.conflicts`.

6. The implementer runs the name check of `upstream_sync.plan.names`. Commit only when it passes.

7. The implementer opens a PR against `main`. The PR body names each version bump that the sync keeps out (`upstream_sync.plan.bumps`), and each change of the trim patch.

8. A fresh reviewer reviews the PR. The reviewer is not the implementer.

9. When the review has no open finding, the implementer runs the full suite of `upstream_sync.plan.checks` one time.

10. The operator merges the PR with a merge commit.

11. Add a row for the sync to the table `upstream.syncs` in `UPSTREAM.md`.

## Conflict rules `upstream_sync.plan.conflicts`

- Keep each `deepwidgets-trim` block. Follow `head.trim` in `CLAUDE.md`.

- Keep the deepWidgets code, such as the widget windows and the MCP port.

- Take the upstream fixes and features in the same file.

- Keep the deletes of the `.github` files.

- Keep each DSH name on an upstream line (`upstream_sync.plan.names`).

- Do not take a version bump (`upstream_sync.plan.bumps`).

- If upstream adds or renames a plugin row, update the trim patch and the row lists. Name each change in the PR body.

- If a conflict needs a product choice that this plan does not settle, stop. Report the choice and the options.

## Names `upstream_sync.plan.names`

DSH code keeps its DSH names. A DSH name is a name that comes from upstream. The name check counts these patterns:

- `DSH_`, such as `DSH_HOME`

- `dsh-app`

- `@deepseek-ai/`

- `deepseek-harness`

A DSH-owned file is a path that is in the tree of the vendor tip and that deepWidgets changed. The name check compares each DSH-owned file in the fork with the same file at the vendor tip. The check fails when the fork has fewer hits of the patterns than the vendor tip. A file that the fork deleted is not a DSH-owned file for this check.

The allow list `tools/dsh-upstream/name-drops.txt` names the files that can have fewer hits. Each new line in the list needs a decision of the operator. On 2026-12-03 the list must have only `README.md`, because the fork wrote its own `README.md`.

A count on `origin/main` at `269bb57f78` found that `README.md` is the only drop in the 78 DSH-owned files. Thus the check passes on `main` with that list.

The check does not find an edit that removes one DSH name and adds another in the same file. The fresh reviewer of `upstream_sync.plan.steps` looks for this case.

Fork lines in a DSH-owned file can have the new name of spec `rename`. Examples are an import of a fork file and a `deepwidgets-trim` marker. A fork line is a line that the vendor tip does not have.

## Version bumps `upstream_sync.plan.bumps`

- A sync takes a version bump of Electron, React, Node, or pnpm only after a decision of the operator.

- When the upstream commit has a bump, keep the fork version in the sync. Write the bump in the PR body as an open point.

- Each bump is its own decision and its own PR. The upstream move to React 19 with Electron 44.11.5 is the open point `react19.upstream_sync`.

- `head.rules` keeps Electron at its current version. Only the operator can change this rule.

## Checks `upstream_sync.plan.checks`

Run the full suite one time, when the review has no open finding. Between fix rounds, run only the checks of the changed parts.

Run each check in the foreground. Record each exit code. Commit only when each exit code is 0.

- Install the packages with `OPENUI_TELEMETRY_DISABLED=1 corepack pnpm install --frozen-lockfile`.

- Run `build:artifacts`, `build:web`, and the desktop build.

- Run `typecheck` and `lint`.

- Run the name check of `upstream_sync.plan.names`.

- Run each script and each smoke flag that `head.checks` in `CLAUDE.md` lists. `head.checks` is the one list of the checks. Thus this plan does not copy it.

- Build the packaged app with `package:mac:arm64:unsigned`. Then run `tools/smoke-packaged-app.mjs` and `tools/react-copies.mjs`.

Some checks need the npm registry. Some checks start the app. Before each app run or smoke run, get the machine lock `/tmp/deepwidgets-smoke.lock`. After the run, release the lock.

Under machine load, the watchdog can stop a healthy host. If a check fails, run it one more time, as `head.commands` tells. Record each exit code.

## Units `upstream_sync.plan.units`

- `upstream_sync.units.name_check`: one code PR. It adds the name check to `tools/dsh-upstream/` and the allow list `name-drops.txt` with `README.md`. It adds the check to `head.checks`. The check of the unit fails when a test file removes a `DSH_HOME` from a DSH-owned file.

- `upstream_sync.units.schedule`: the local scheduled task of `upstream_sync.plan.schedule`. The operator approves the task before it starts.
