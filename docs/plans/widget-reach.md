# Plan for `widget_reach` `widget_reach.plan`

This plan implements `docs/specs/widget-reach.md`. A fresh reviewer, not the implementer, reviews the unit.

## Research `widget_reach.plan.research`

The parts exist in this repository, so the unit adds no package:

| Need | What exists |
|---|---|
| The full list and the status | `tabWidgets` and `describeAll` of `berberine/widget-main/src/index.ts` |
| Turn on, in the queue of the installer | `setEnabled` in the same file, and `turn` of `berberine/mcp/src/creation.ts` |
| The Turn off of the user | `.turned-off.json`, read by `turnedOffSlugs` |
| A place for the title and `about` of a widget that is off | The bundle file `berberine-widget.json`, which each install writes |

## Unit `widget_reach.plan.units`

| Unit | Change | Check | Mutant that must fail the check |
|---|---|---|---|
| `reach.list_and_turn_on` | The whole spec. The status and the Turn on move out of `widget-main` into one place that `@berberine/mcp` and `widget-main` both use. The guide of `interact` and `berberine/mcp/README.md` name the statuses and the tool. | `widget_reach.checks`, the specs of `mcp`, `widgets`, and `widget-main`, and `tools/widgets-main.mjs` | `widget_list` drops the rows that are off. `widget_turn_on` skips `installer.turn`, so the stored Turn off stays and the next reinstall comes up off. |

`CLAUDE.md` names the new tool, the spec, and the check in the same PR.
