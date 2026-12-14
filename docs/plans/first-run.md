# Plan for the first run `first_run.plan`

This plan implements `docs/specs/first-run.md`. Each unit is one PR. Each unit has a task file in `docs/tasks/`.

## Units `first_run.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `first_run.seen` | The MCP server keeps the time of the last call in `agents-seen.json` (`first_run.connect.seen`). A row shows the time of the last call. | `node tools/connect-adapter.mjs` gets a call time for `test-app`, stops the host, starts a new host on the same `DSH_HOME`, and reads the same time from `mcpSettings`. A call with `--app berberine-check` gets no time. | Keep the times only in memory. The time after the restart is then missing, and the check fails. | none |
| `first_run.check` | The state Needs repair and the button Repair (`first_run.connect.drift`). The mutation `checkAdapter`, and the hint of a row that waits (`first_run.connect.check`). | `node tools/widgets-main.mjs` runs `checkAdapter` with the real fixed path, a missing path, a path that is not executable, and a stub that never answers. Each one gives its code. `vitest run --root berberine/shell` checks the order of the state rules with an entry of another path. | Make the state rules skip the command. The row of the other path then shows Connected, and the spec fails. | `first_run.seen` |
| `first_run.agents` | The writers of Hermes, Gemini CLI, Zed, Windsurf, and LM Studio (`first_run.agents.named`). The search field and the order of the rows (`first_run.agents.search`). | A vitest spec of `@berberine/widget-main` runs each new writer in a temporary home folder. An add keeps the other entries and the comments, and it makes a backup. A file that does not parse stays the same. A removal removes only `berberine`. A Hermes entry with `enabled: false` counts as no entry. The shell spec checks the search and the order. | Make the Hermes writer write the YAML with `JSON.stringify` of the parsed object. The comments are then lost, and the spec fails. | `first_run.check` |
| `first_run.custom` | The row Other MCP agent, the custom ID, the two forms to copy, the record `custom-agents.json`, and Forget (`first_run.agents.custom`). | The shell spec checks the custom ID rule and the two forms. `node tools/widgets-main.mjs` adds a custom agent, sends `tools/list` through the fixed path with its ID, and the row of `connectApps` shows the call time. Forget removes the record. | Give each custom agent the ID `custom`. Two custom agents then share one row, and the check fails. | `first_run.agents` |
| `first_run.wizard` | The page `setup.html` of the shell with the five steps and the examples (`first_run.wizard.steps`, `first_run.wizard.examples`). The queries and the record writes of the wizard in `main`. | The shell spec renders the wizard in jsdom with a stub of `main`. It walks Welcome, Pick your agent, Connect, Try it, and Done. A stub first call moves Connect to Try it, and a stub new widget moves Try it to Done. Skip setup writes `skipped`. | Go from Connect to Try it right after the write, with no first call. The step of the first call then fails. | `first_run.custom` |
| `first_run.window` | The setup window in Electron main, the first start, the Dock icon while the window shows, the item "Setup Guide…", the button Setup guide, the record, and the old marker (`first_run.wizard.window`, `first_run.wizard.first_start`, `first_run.wizard.reopen`). | `DSH_SMOKE_FIRST_RUN=1 node tools/smoke-desktop.mjs` (`first_run.checks`). A second start with the record must open no window. A home with `connect-seen` and no record must open no window and get `skipped`. `vitest run apps/desktop/tests` checks the first-start rules with stubs. | Open the window at each start. The second start then opens a window, and the smoke fails. | `first_run.wizard` |
| `first_run.spikes` | The spikes of `first_run.spikes`, run by the operator with the real apps. | The spec records each answer with the app version and the date. | Not a code unit. | `first_run.agents` |

## Order `first_run.plan.order`

The code units run one at a time, in the order of the table. Each unit changes `berberine/widget-main/src/index.ts` or `berberine/shell/src/main-widget/connect.tsx`, and one writer at a time keeps these files safe. `first_run.spikes` can run at any time after `first_run.agents`.

## Brief rules `first_run.plan.brief`

- Each unit brief lists the replay scripts of the MCP server, because the units change `@berberine/mcp` or the main widget. These are `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`.

- Each brief has the rule Look Before You Build of `tasks.protocol.look_before_you_build`.

- A unit that starts the app follows the rule of `smoke-queue` in `head.commands` of `CLAUDE.md`. It never quits or restarts `/Applications/berberine.app`.

- The disk of the Mac has little free space. Each unit removes its own build outputs and its worktree after the merge.

- Each unit may edit the parts `head.status` and `head.checks` of `CLAUDE.md` that its change makes wrong.

- A fresh Opus reviewer, not the implementer, reviews each unit PR. The unit merges with a merge commit when its check passes and the review has no open finding.
