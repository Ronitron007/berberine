# Plan for the commit at the end of a call `commit_at_end.plan`

This plan implements `docs/specs/commit-at-end.md`. Each unit is one PR with a check that can fail. Each unit names a mutant. The check must fail on the mutant.

## Units `commit_at_end.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `commit.runtime` | The runtime keeps a draft for each mutation call and stores it in one commit (`commit_at_end.rules`, `commit_at_end.request`). The widget guide, `widget.d.ts`, and `NEXT_STEP` get the text of `commit_at_end.author.text`. The model `action_contract` changes as `commit_at_end.models` says. The assertions of the old rules change to assert the new rules. | `node tools/widgets-runtime.mjs` runs each case of `commit_at_end.acceptance` that needs a host and no disk patch. `node tools/widgets-action-replay.mjs` runs the cases with a slow disk and with a host kill. The model check gives the new baseline, and the mutants `commit_each_write` and `commit_on_throw` each break their rule. | `write` sends each `w.update` of a call to `writeNow` at once, as the code of today does. Then the two-write case gives a revision step of 2, and the check fails. | Nothing |
| `commit.gate` | The test gate stand-in obeys `commit_at_end.gate`. | `node tools/widgets-test-gate.mjs` runs a new fixture widget with no host. Its first action writes and throws. Its second action throws when it sees that write. The report must give `threw` for the first action and `ok` for the second. A third action checks `w.state` after `w.update`, and a `w.update` after its handler ended. | The stand-in writes its state map at each `w.update`, as today. Then the second action gives `threw`, and the check fails. | Nothing. It merges after `commit.runtime`. |
| `commit.docs` | This unit is a docs PR. `docs/specs/widget-fv.md` gets the new text of `commit_at_end.widget_fv`. `docs/specs/widget-mvp.md` gets the new sentence of `widget_mvp.runtime.contract`. `docs/specs/commit-at-end.md` drops one sentence: its table no longer wins over `widget_fv.action`. | `git grep -n -F "After the write of a call starts" docs/specs/widget-fv.md` gives no line. `git grep -n -F "Thus two commits of one slug never overlap" docs/specs/widget-fv.md` gives one line. The STE linter runs on each changed file. | The PR keeps the old first rule of `widget_fv.action`. Then the first grep finds a line, and the check fails. | `commit.runtime` and `commit.gate` |

## Files of each unit `commit_at_end.plan.files`

A unit changes only the files in its row. Each file that a `turn_delivery` unit also changes has a rule in the last column.

| File | `commit_at_end` unit | Lines | Rule with `turn_delivery` |
|---|---|---|---|
| `deepwidgets/widgets/src/index.ts` | `commit.runtime` | `Run`, `write`, `writeNow`, `update`, `execute`, `runAction`, `runOnce`, and their comments | `turn.call_record` and `turn.await` base on `main` after `commit.runtime` merges. |
| `deepwidgets/mcp/src/index.ts` | `commit.runtime` | The entries `handler-error`, `timeout`, and `timeout-after-write` of `NEXT_STEP`, and one paragraph of `WIDGET_API_GUIDE` | `turn.await` bases on `main` after `commit.runtime` merges. |
| `deepwidgets/mcp/widget/widget.d.ts` | `commit.runtime` | The comments of `WidgetScope.state`, `WidgetScope.update`, and `Widgets.update` | No `turn_delivery` unit changes it. |
| `tools/widgets-runtime.mjs` | `commit.runtime` | The rewritten assertions and the new cases | `turn.call_record` bases on `main` after `commit.runtime` merges. |
| `tools/widgets-mcp.mjs` | `commit.runtime` | The rewritten assertions | `turn.await` bases on `main` after `commit.runtime` merges. |
| `tools/widgets-action-replay.mjs` | `commit.runtime` | The replays `late`, `crash`, `hang`, and `nested`, and a new kill before the commit | No `turn_delivery` unit changes it. |
| `.agents/skills/widget-state-models/action_contract/` and `check.mjs` | `commit.runtime` | The model steps, the new rules, the mutants `commit_each_write` and `commit_on_throw`, their configs, and the baseline | A `turn_delivery` unit that changes a modeled step bases on `main` after `commit.runtime` merges. |
| `.agents/skills/widget-state-models/SKILL.md` | `commit.runtime` | The `action_contract` rows of `widget_state_models.rules`, `widget_state_models.mutants`, `widget_state_models.replay`, and `widget_state_models.scope` | As the row above |
| `deepwidgets/mcp/src/testrun-child.ts` | `commit.gate` | `StandInWidgets` and `callAction` | No `turn_delivery` unit changes it. |
| `tools/widgets-test-gate.mjs` and a new `tools/fixtures/commit-gate-widget.mjs` | `commit.gate` | The new fixture cases | No `turn_delivery` unit changes them. |
| `CLAUDE.md` | `commit.runtime` and `commit.gate` | `commit.runtime`: the item `tools/widgets-action-replay.mjs` of `head.checks`. `commit.gate`: the item `tools/widgets-test-gate.mjs`. | A `turn_delivery` unit changes other items. |
| `docs/specs/widget-fv.md`, `docs/specs/widget-mvp.md`, `docs/specs/commit-at-end.md` | `commit.docs` | `widget_fv.action`, the timeout bullet of `widget_mvp.runtime.contract`, and one sentence of `commit_at_end.widget_fv` | No `turn_delivery` unit changes them. |

## The assertions of the old rules `commit_at_end.plan.old_assertions`

The spike report names 13 assertions that fail by design: 3 in `tools/widgets-runtime.mjs`, 3 in `tools/widgets-mcp.mjs`, and 7 in `tools/widgets-action-replay.mjs`. The unit `commit.runtime` changes the rule of each one. Thus it changes each assertion in the same PR:

- Change the assertion so that it asserts the new rule of `commit_at_end.rules` or `commit_at_end.request`.

- If the old case has no meaning under the new rule, replace it. The new assertion checks the rule that takes its place.

- List each changed assertion in the PR body, with its old name and its new name.

## Order `commit_at_end.plan.order`

1. `commit.runtime` starts first. It is the unit of the rule "The `commit_at_end` unit merges first" in `commit_at_end.boundary`.

2. `commit.gate` can start at the same time, because it shares no file with `commit.runtime`. It merges after `commit.runtime`.

3. `commit.docs` starts after both merge.

4. Each `turn_delivery` unit bases on `main` after `commit.runtime` merges.

## Brief rules `commit_at_end.plan.brief`

- `commit.runtime` and `commit.gate` change `deepwidgets/widgets` or `deepwidgets/mcp`. Each brief names the skill `widget-state-models`. The implementer of `commit.runtime` changes the model `action_contract` in the same PR, as `widget_state_models.change` says.

- Each brief of `commit.runtime` and `commit.gate` lists the replay scripts `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`. Each one must exit with 0.

- A check that starts a host or the app takes the machine lock of `head.commands`.

- Each brief states the Look Before You Build rule of `tasks.protocol.look_before_you_build`. The spike commit `e5e9670165` is a source of parts, not the authority.

- `commit.runtime` measures one deep copy of the state of `canvas` after 200 shapes, and records the result in its PR (`commit_at_end.open`).

## Size of each unit `commit_at_end.plan.size`

| Unit | Size | Reason |
|---|---|---|
| `commit.runtime` | L | The draft and the commit are about 60 lines. The 13 assertions, the new cases, and the model change are most of the work. A model run with mutants takes about 8 minutes. |
| `commit.gate` | S | One draft in the stand-in, one `AsyncLocalStorage`, and one fixture |
| `commit.docs` | S | Text from the spec |

## What this plan leaves out `commit_at_end.plan.out`

Each item of `commit_at_end.deferred` has no unit here. These are generator handlers, atomic writes across two slugs, and progress frames that the runtime does not store.
