# Plan to keep the source of each widget `source_copy.plan`

This plan implements `docs/specs/source-copy.md`. Each unit is one PR with a check that can fail. Each unit names a mutant. The check must fail on the mutant.

## Units `source_copy.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `copy.keep` | `source_copy.snapshot`, `source_copy.keep`, and `source_copy.reload`. A new file `berberine/mcp/src/source-copy.ts`, and changes in `creation.ts`, `answers.ts`, `kit-tools.ts`, and `reach.ts`. | A check on a host: install a widget, delete its source folder, and Reload. The widget runs and its state stays. The kept files equal the source. A change of the source folder during the checks does not reach the build. | Reload uses only the path of the record. | - |
| `copy.backfill` | `source_copy.backfill`. | A check on a host: an installed widget with no copy has one after a restart. With a changed source, `widget_describe` says that the copy can be newer. A widget with no source folder does not stop the others. | The step stops at the first widget that fails. | `copy.keep` |
| `copy.page_match` | `source_copy.page_match`. | A check on a host: stop the host between the code switch and the page switch. After the next start, the page link names the build of the code that runs. | The start does not compare the link. | `copy.keep` |
| `copy.docs` | A docs PR. The state of this spec, and the items of `docs/explore/reviews/change-list.md` and `architecture-patterns.md`. | The STE linter and `node tools/name-check.mjs` pass. | - | `copy.page_match` |

## Checks of the code units `source_copy.plan.checks`

- These run with no app: the vitest specs of `berberine/mcp`, `berberine/widgets`, and `berberine/shell`, `build:check`, `tools/widgets-install-replay.mjs`, `tools/widgets-mcp.mjs`, `tools/widgets-main.mjs`, `tools/widgets-row-toggle.mjs`, `tools/widgets-test-gate.mjs`, `tools/page-rebuild.mjs`, and `tools/seed-update.mjs`.

- Before each code unit, check the changed steps against the model `widget_install` of the skill `widget-state-models`.

- `tools/widgets-create.mjs` and `DSH_SMOKE_MAIN=1` start the app. The operator must say yes before each run.

- A reviewer that did not write the code reviews each code unit.
