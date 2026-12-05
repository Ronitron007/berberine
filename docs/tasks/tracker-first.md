# Task `tracker.first`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `tracker.first.goal`

Implement the unit `tracker.first` of `docs/plans/tracker.md`. Build the built-in widget `tracker` of spec `tracker`. When the operator opens the window of `tracker`, the window shows the tree of the repository work, the chats rail, and the card. The data comes from the repository in `tracker.repo`, from `gh`, and from the events file of the Claude Code hook.

## Setup `tracker.first.setup`

| Item | Value |
|---|---|
| Base | `origin/main` after the merge of the docs PR that adds this file. The brief gives the SHA. |
| Branch | `rohan/tracker-first` |
| Worktree | `.worktrees/rohan-tracker-first` |
| Temporary files | `$TMPDIR/deepwidgets-tracker-first/` |

Read these files before you edit code:

- `CLAUDE.md`, all of `docs/specs/tracker.md`, and `docs/plans/tracker.md`

- `docs/specs/main-widget.md` and the package `deepwidgets/widget-main`. It is the pattern for a built-in widget: how it gets into the profile, its host half, its page in the shell (`main.html`), `execFile` with `findOnPath` (`src/connect/cli.ts`), and mutations that answer at once.

- `deepwidgets/widget-sample`, for a built-in widget with a floating window and a chip (`window.chip`)

- `deepwidgets/mcp/src/settings.ts` or the file that holds `mcpSettings`, because `tracker.repo` goes through it

- `docs/specs/design.md` and `docs/brand/README.md`, for the look of the page

- The mockups of the operator are in the spec text. The page must have the tree on the left, the chats rail on the right, and the card under the tree.

## The map file `tracker.first.map`

Write `docs/map.yml` with these facets. Put each spec of `docs/specs/` in one facet, with the name in the first heading of the spec. `product-direction.md` has no name, so leave it out.

| Facet | Icon | Specs |
|---|---|---|
| Widget runtime | `cpu` | `floating_widget`, `widget_rows`, `widget_mvp`, `widget_phase2`, `widget_fv`, `safe_host`, `turn_delivery`, `commit_at_end`, `handoff`, `handoff_evidence` |
| Agent surface | `plug` | `mcp_consent`, `modes`, `agent_library`, `grants`, `connect` |
| Interface | `layout-dashboard` | `ui_sdk`, `design`, `main_widget`, `window_manager`, `kit`, `canvas`, `react19` |
| Shipping | `package` | `packaged_app`, `rename` with `waits: ui_sdk` |
| Fork upkeep | `git-fork` | `fork_trim`, `ts_move` |
| Tracker | `network` | `tracker` |

Write one `about` sentence for each facet. Mark a spec `state: done` only when its plan has no unit row and its work merged.

## The check `tracker.first.check`

Write `tools/tracker.mjs`. It starts a CLI host with a new `DSH_HOME`, as `tools/widgets-main.mjs` does. It makes a fixture repository in the temporary folder: a bare `origin` and a clone, with `docs/map.yml`, three specs, two plans, and one task file. It puts a stub `gh` first on the path. The stub prints fixed GraphQL answers. The check then asserts these values:

- The tree has the facets and the specs of the fixture map, in order, and the units of each plan.

- Each of the five states of `tracker.states` shows on at least one fixture node.

- The roll-up of a facet gives the right done count, the right needs-you count, and the right chat count.

- A chat whose branch has a PR goes under the node of the PR, also when the branch name does not match the unit (`tracker.chats.join` step 1).

- A chat on `rohan/<unit>` with no PR goes under that unit (step 2).

- A spec that the map does not name, a PR with an unknown title, and a chat on a random branch each go into Loose ends.

- Each node has the plain sentence of `tracker.summary`.

- A second read with no change writes no new state revision.

- When the stub `gh` fails, the PRs of the last good read stay, and the source has an error and its time.

- The hook script, given the input of each of the five events, adds one line each to the events file, exits with code 0 in at most 1 s, and keeps only the status line and the needs-you line of the transcript. With a read-only events folder, it still exits with code 0. At `SessionStart`, it prints the four rules.

Add `DSH_SMOKE_TRACKER=1` to `tools/smoke-desktop.mjs`. The run sets `tracker.repo` to a fixture repository with a stub `gh`, and writes fixture lines to the events file. The window of `tracker` must show the tree. A hover on a node must mark its chats in the rail and dim the other chats. A hover on a chat must mark its nodes and the nodes above them. A click on a leaf must open the card with its chats. The run saves `tree.png`, `hover-node.png`, `hover-chat.png`, and `card.png` in `$TMPDIR/deepwidgets-tracker/`.

Run each mutant of the plan row once, by hand, and paste its failing output in the PR body. Then revert it.

Also run these checks, because the unit adds a built-in widget: `node tools/widgets-runtime.mjs`, `node tools/widgets-mcp.mjs`, `node tools/widgets-main.mjs`, `node tools/widgets-action-replay.mjs`, `node tools/widgets-install-replay.mjs`, `node tools/widgets-crash-replay.mjs`, `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs`, and `corepack pnpm run build:check`.

## Open points to close `tracker.first.open`

- `tracker.open.context`: run a real Claude Code session with the hook, and check that the rules of `SessionStart` reach the context. Write the result in the PR body. If they do not reach it, keep the rules in `CLAUDE.md` and `AGENTS.md` only.

- `tracker.open.cursor_link`: read the body of [Ronitron007/deepWidgets#244](https://github.com/Ronitron007/deepWidgets/pull/244) and [Ronitron007/deepWidgets#247](https://github.com/Ronitron007/deepWidgets/pull/247), which Cursor agents made. Write in the PR body whether they have the link of the agent. If they do, read it.

## Scope `tracker.first.scope`

You can change these files:

- The new package `deepwidgets/widget-tracker`, with its host half, its hook script in `hooks/claude-hook.mjs`, and a `README.md` that gives the settings lines for the hook

- The page of `tracker` in `deepwidgets/shell` (a new entry, as `main.html` is), with its parts

- The code that puts a built-in widget into the profile, only to add `tracker`

- The file that holds `mcpSettings`, only for the key `tracker.repo`, and the Settings tab of `main`, only for one field that sets `tracker.repo`

- `docs/map.yml`, `tools/tracker.mjs`, its fixtures in `tools/fixtures/`, and `tools/smoke-desktop.mjs`

- `CLAUDE.md`: the four rules of `tracker.rules` in `head.rules`, `tracker.md` in `head.map`, one row or sentence in `head.status`, and the new checks in `head.checks` and `head.commands`

- `AGENTS.md`: one block at the top with the four rules of `tracker.rules`. Mark it with `deepwidgets-tracker` so that an upstream sync finds it.

These items are out of scope:

- A change of the user settings of Claude Code on this Mac. The operator adds the hook.

- The sizes of the worktrees, actions that change things, Notion, and more than one repository (`tracker.later`)
