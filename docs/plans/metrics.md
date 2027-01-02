# Plan of the metrics `metrics.plan`

This plan implements `docs/specs/metrics.md`. Each unit is one PR. A fresh reviewer that did not write the code reviews each one. The operator gives the word for each merge.

## Units `metrics.plan.units`

| Unit | Change | Check | A change that must make it fail |
|---|---|---|---|
| `metrics.report` | `tools/metrics/report.mjs`: the reader of the chat logs and of `kit-matching-metrics.jsonl`, the formulas, the cache, `--json`, and `--split`. It also reads the event files of `metrics.events` when they exist. | `node --test tools/metrics/report.test.mjs` on small made-up logs and events with a known answer for each number, and one run on the real logs of the operator | The clock starts again at an ask in the middle of a turn. A copied chat counts two times. A message from another session counts as an ask. The text of a chat is in the output. |
| `metrics.events` | The recorder in `@berberine/mcp` on the file code of the call trace, with limits of its own. The events `changed`, `removed`, `turned`, `window`, and `acted` at the places where the host stores the change. The line of text in the Activity tab. | Specs of `mcp` and `widgets`, and a CLI host over MCP and over the window route: one line for each event with the right doer | The route of the user gives the doer `agent`. A refused install has no line. An argument of a call is in a line. The switch is off and a line comes. A failed write fails the call. |
| `metrics.screen` | The events `shown` and `used` from Electron main, over one message to the host | `corepack pnpm exec vitest run apps/desktop/tests`, and one smoke run after a yes of the operator | A key is in the message. A minute has two `used` lines. A window that loads while it is minimised gives `shown`. |
| `metrics.widget` | The widget `numbers` in `tools/metrics/widget/`, the reader of the server with a key that only reads (`usage_data.report.key`), and the numbers of people in `--all` | `node --test tools/metrics/*.test.mjs`, with the real table in a local SQLite file in place of the server. `widget_install` passes each gate. Then a screenshot of the installed widget. | A failed source shows old numbers with no notice. A deleted install stays in the copy on this computer. A refresh reads all rows again. The key is in an output, in a file, or in the arguments of a process. |

## Order `metrics.plan.order`

- `metrics.report` comes first. It needs no new version of the app, and it gives the operator numbers from the old data at once.

- `metrics.events` and `metrics.screen` follow, in this order. Their data starts with the next version that the operator installs.

- `metrics.widget` needs only `metrics.report`, so it can run next to `metrics.events`.

## Brief rules `metrics.plan.brief`

- `metrics.events` changes `@berberine/widgets` and `@berberine/mcp`. Thus its brief also lists `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`, and the skill `widget-state-models`.

- No unit reads or changes `widget_memory`, the paste text, or the first setup. The Master session works on them.
