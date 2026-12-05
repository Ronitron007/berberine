# Plan for the tracker `tracker.plan`

This plan builds spec `tracker` (`docs/specs/tracker.md`). The operator asked for the tracker at once on 2026-12-06. Thus the plan has one unit for the first version, `tracker.first`.

## Units `tracker.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `tracker.first` | `tracker.tree`, `tracker.map`, `tracker.states`, `tracker.summary`, `tracker.chats`, `tracker.rules`, `tracker.collector`, `tracker.widget`, `tracker.page`, and `tracker.first`. The unit also closes or records `tracker.open.context` and `tracker.open.cursor_link`. | `node tools/tracker.mjs` starts a CLI host with a new `DSH_HOME` and a fixture repository with a stub `gh`. The tree, each state, each roll-up, the join, Loose ends, the plain sentences, and the hook must give the values of the task file. `DSH_SMOKE_TRACKER=1 node tools/smoke-desktop.mjs` shows the window of `tracker` with the fixture tree, and checks the hover in both directions and the card. | A join that skips step 1 of `tracker.chats.join`. A roll-up that drops the needs-you count. A hover on a node that marks no chat. A hook that exits with code 1 when the events file cannot be written. | None |
