# Plan for one bad saved record `one_bad_record.plan`

**Built on 26 December 2026.** The spec tells what is on `main` (`one_bad_record.built`).

This plan implements `docs/specs/one-bad-record.md`. Each unit is one PR with a check that can fail. Each unit names a mutant. The check must fail on the mutant.

## Units `one_bad_record.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `record.aside` | `one_bad_record.aside`, `one_bad_record.hold` without the install answer, and `one_bad_record.write`. A new file `berberine/widgets/src/storage-aside.ts`, and changes in `storage-sqlite.ts`, `index.ts`, `testrun-child.ts`, and `reach.ts`. | A vitest spec on real SQLite in a temporary folder. Each kind of bad row, also a row that is not JSON, stops only its own widget, and its text stays. A repaired row comes back. Each write of `undefined` or a function gives an error and saves nothing. | Delete the bad row in place of the move. A second mutant skips the JSON check of the text. | - |
| `record.start_fresh` | `one_bad_record.start_fresh` and the install answer of a held widget. Changes in `widget-main`, the panel, and `creation.ts`. | A vitest spec: "Start fresh" gives a working widget, also after a restart, and the old text stays. An install over a held widget fails with the reason and keeps the old bundle. A panel spec shows the button only for a held widget. | "Start fresh" deletes the aside row. | `record.aside` |
| `record.docs` | A docs PR. The state of this spec and of `perf_storage`, and the item of `docs/explore/reviews/change-list.md`. | The STE linter and `node tools/name-check.mjs` pass. | - | `record.start_fresh` |

## Checks of both code units `one_bad_record.plan.checks`

- These run with no app: the vitest specs of `berberine/widgets`, `berberine/mcp`, and `berberine/shell`, `build:check`, `tools/widgets-storage-migrate.mjs`, `tools/widgets-runtime.mjs`, `tools/widgets-mcp.mjs`, `tools/widgets-main.mjs`, `tools/widgets-test-gate.mjs`, and the replays of actions, installs, and crashes.

- Before each code unit, check the changed steps against the models of the skill `widget-state-models`.

- `DSH_SMOKE_MAIN=1` starts the app. The operator must say yes before that run.

- Codex reviews each code unit through `agent-board`.
