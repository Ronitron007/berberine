# Commit at the end of a call `commit_at_end`

**Decided on 6 December 2026 (the core decision only).** The operator chose the option `commit_at_end`. The mechanics in this spec are proposals of the author, and `commit_at_end.settled` lists them. The plan is in [the plan](../plans/commit-at-end.md).

Each claim has a label. A row with "ran" names the result file of a run. A row with "read" names a file or a report that the author read. A row with "inferred" has no run and no file behind it. The code references are to `origin/main` at `0cca016d07`, unless a row names another commit.

## Goal `commit_at_end.goal`

One mutation call is one atomic change of the state of its widget. No reader sees the state between two writes of one call. A call that fails stores nothing.

The readers are the MCP tool `widget_describe`, a read of the stored state, and the page stream.

## Decision `commit_at_end.decision`

On 6 December 2026, the operator wrote: "ok go with commit_at_end".

The option `commit_at_end` has these parts:

- Inside a mutation call, `w.update` changes a draft that the call holds.

- `w.state` reads the draft.

- When the handler ends with success, the runtime stores the draft in one commit.

- A throw or a timeout before the commit stores nothing.

## What the runtime does today `commit_at_end.today`

The author read each row from `deepwidgets/widgets/src/index.ts` at `0cca016d07`.

| Fact | Line |
|---|---|
| `write` sends each `w.update` of a call to `writeNow` at once. | 1442-1448 |
| `writeNow` stores the state in one storage write, adds 1 to the revision, and logs one `state` change record. | 1450-1473 |
| The write mark of a keyed call lands in each state write of the call. | 1465-1467 |
| A call that wrote and then threw keeps its write. Its request record holds `handler-error`, so a retry gives that answer and does not run again. | 1638-1645 |
| A call whose timeout fires after its first write passed the abort check gives `timeout-after-write`. | 1513-1526 |
| A `ctx.widgets.update` of the slug of the call, from the async context of the call, uses the slot of the call. | 1483-1494 |
| The test gate stand-in writes its state map at each `w.update` (`deepwidgets/mcp/src/testrun-child.ts`). | 156-166, 177-183 |

Thus a two-write call shows its first write to each reader. A call that writes and then throws keeps half of its work.

## Evidence `commit_at_end.evidence`

The spike harness `tools/spike-action-atomicity.mjs` ran each option one time, with 5 repeats of each case in a CLI host. One run of each option does not rank the timings. Thus this table has no timing rows.

| Case | Commit at each write (`call_record-20261204T222938Z.json`, head `03bdb67d2d`) | `commit_at_end` (`commit_at_end-20261204T223203Z.json`, head `86f3632d80`) | Label |
|---|---|---|---|
| A two-write call: `widget_describe` sees the first write alone | yes | no | ran |
| A two-write call: the stored-state read sees the first write alone | yes | no | ran |
| A two-write call: the page sees the first write alone | yes | no | ran |
| A two-write call: revision steps, `state` records, page frames | 2, 2, 2 | 1, 1, 1 | ran |
| A write and then a throw | `handler-error`, the write stays, revision step 1 | `handler-error`, nothing stored, revision step 0 | ran |
| A write and then a hang past the limit | `timeout-after-write`, the write stays | `timeout`, nothing stored, also 1 s after the answer | ran |

The result files are in `tools/spike-results/` on the branches `origin/rohan/spike-commit-at-end` and `origin/rohan/spike-generator`.

These facts come from the report of the spike session. This spec did not run them again.

| Fact | Label |
|---|---|
| The spike code is commit `e5e9670165`. In `deepwidgets/widgets/src/index.ts` it adds `Run.draft`, `Run.ended`, `stage()`, and `commitDraft()`. The commit goes through `writeNow`. | read, `git diff 03bdb67d2d e5e9670165` |
| The spike adds the check `tools/spike-commit-at-end.mjs` with 21 assertions. | read, the spike report |
| 13 assertions of the rules of today fail by design: 3 in `tools/widgets-runtime.mjs`, 3 in `tools/widgets-mcp.mjs`, and 7 in `tools/widgets-action-replay.mjs`. | read, the spike report |
| The spike never made the commit give `timeout-after-write`. | read, the spike report |
| The spike left the test gate stand-in as it was. | read, `git diff 03bdb67d2d e5e9670165` |

## Terms `commit_at_end.terms`

- **Draft**: the state of one mutation call. The call holds it in memory. No reader outside the call sees it.

- **Commit**: the one storage write that stores the draft at the end of a call.

- **Commit point**: the moment when the commit passes the abort check at its storage slot. The code calls this flag `run.committed`.

- **Write outside a call**: a write from a timer, from a plugin, or from a `ctx.widgets.update` that no running handler owns. Each one is its own commit.

## Rules of a mutation call `commit_at_end.rules`

- `w.update(fn)` runs `fn` at once on the draft. The promise resolves with the new draft. The runtime stores nothing, logs no record, and sends no page frame.

- The first `w.state` read or the first `w.update` of a call makes the draft, a deep copy (`structuredClone`) of the stored state. Thus a transform that changes its input in place changes only the draft.

- In a mutation, `w.state` gives the draft. After the handler ended or after the timeout, `w.state` gives a deep copy of the stored state. In a query, `w.state` gives the stored state.

- A `ctx.widgets.update` of the slug of the call does the same as `w.update`. This applies to a write from the async context of the call before the handler ends.

- When the handler returns with success and a `w.update` changed the draft, the runtime stores the draft in the commit. The commit adds 1 to the revision and holds the write mark of a keyed call. It logs one `state` record and sends one page frame.

- A handler that returns with success and calls no `w.update` stores nothing. The call logs no `state` record and answers with the current revision.

- An in-place change of the object of `w.state` with no `w.update` changes only the draft. The runtime drops that draft. To store a change, a handler calls `w.update`.

- The call answers after the commit settles, with the result of the handler and the revision of the commit.

- When the handler throws, the runtime drops the draft. The call gives `handler-error` and stores nothing.

- The time limit of the call covers the handler and the commit. When the limit passes before the commit point, the call gives `timeout` and stores nothing. The runtime aborts `w.signal` and refuses each later `w.update` of the call with `timeout`.

- When the limit passes after the commit point, the call waits for the commit to settle. Then it gives `timeout-after-write` with the revision of the commit. Only the commit can give `timeout-after-write`.

- After the handler ends, the runtime refuses each later `w.update` of the call with `handler-error`. The refused write stores nothing. This rule is the rule of today.

- After the handler ends, a `ctx.widgets.update` from the async context of the call is a write outside a call. It waits in the queue and is its own commit.

- The queue slot of the call frees only after the commit settles.

- A query does not change. It reads the stored state and does not wait in the queue.

- A write outside a call commits at once, as today.

## Request record and retry `commit_at_end.request`

- The write mark of a keyed call lands in the commit, in the same storage write as the state.

- A call that committed stores its request record, with `ok` or with `timeout-after-write`. A retry with the same `requestId` gives `replayed: true` and does not run.

- A call that stored nothing stores no request record. Thus a retry with the same `requestId` runs the handler again. This applies to `handler-error` and to `timeout`.

- When the host stops between the commit and the request record, the retry finds the write mark. It gives `replayed: true` and `resultLost: true`, as today.

- When the host stops before the commit, the call stored nothing. The retry runs the handler again.

A handler can have an effect outside its state, such as a `fetch` that posts. A retry after a failure does that effect again. Today the retry of a call that wrote and then failed does not run.

## Test gate stand-in `commit_at_end.gate`

The test gate runs each action of a new widget one time in `deepwidgets/mcp/src/testrun-child.ts`. Its stand-in for the service `widgets` must obey `commit_at_end.rules`. Thus a gate run sees the behavior of the host.

- Each mutation call of the stand-in has a draft. `w.update` changes the draft, and `w.state` reads it. The first `w.state` read or the first `w.update` makes a deep copy of the stored state. After the handler ended or ran past its limit, `w.state` gives a deep copy of the state map.

- When the handler returns with success and a `w.update` changed the draft, the stand-in stores the draft in one step.

- When the handler throws or runs past the limit of the stand-in, the stand-in drops the draft.

- After the handler ends, the stand-in refuses each `w.update` of the call with an error.

- A `ctx.widgets.update` of the slug of the running call, from the async context of the call, changes the draft. The stand-in finds that context with `AsyncLocalStorage`, as the host does with its `slot`.

- The stand-in refuses a write of a running query to its own slug, as the host does. It also refuses the late write of a query that ran past its limit. A query reads the stored state at each read and gets no draft.

- Each other `ctx.widgets.update` writes the state map at once.

- The format of the report of the gate does not change.

## Writes to another slug `commit_at_end.other_slug`

A handler can write a second slug with `ctx.widgets.update` or a nested `ctx.widgets.call`. That write is not part of the draft. It commits in the queue of the second slug, as today. It stays when the outer call throws or runs past its limit.

This spec defers atomic writes across two slugs (`commit_at_end.deferred`). No handler of `sample`, the template, `canvas`, or `main` writes another slug (read, their `src/index.ts` on 2026-12-06).

## Changes to `widget_fv.action` `commit_at_end.widget_fv`

The unit `commit.docs` put the new text into `docs/specs/widget-fv.md`.

| Old text | New text |
|---|---|
| A call that gives `timeout` wrote nothing. After the write of a call starts, the timeout does not stop the call. The call gives its real result when the write settles. | A call that gives `timeout` stored nothing. The timeout stops a call at each moment before its commit point. After the commit point, the timeout does not stop the call. The call gives its real result when the commit settles. |
| The queue slot of a call frees only after its write settles. Thus two writes of one slug never overlap. | The queue slot of a call frees only after its commit settles. Thus two commits of one slug never overlap. |
| The state record and the request record of a mutation land in one storage write. A crash between two writes can not occur. One way to do this is to keep the request records of a slug in its state record. | The state and the write mark of a keyed call land in the commit, in one storage write. The state record of the slug keeps the write marks. |
| A call that wrote gives a request record. A retry of that call gives `replayed: true` and does not write again. | A call that committed gives a request record. A retry of that call gives `replayed: true` and does not run again. A call that stored nothing gives no request record. A retry of that call runs the handler again. |
| When the timeout fires after the write of a call started, the call waits only for its started writes to settle. Then the call gives the code `timeout-after-write`, HTTP status 504, and the new revision. Its request record holds that answer. The slot frees at that time. | When the timeout fires after the commit point, the call waits only for the commit to settle. Then the call gives the code `timeout-after-write`, HTTP status 504, and the new revision. Its request record holds that answer. The slot frees at that time. |
| After a call gives its answer, each later write of that call is refused. Thus a handler that hangs after its write never holds the slot. | After the timeout, the runtime refuses each later `w.update` of the call with `timeout`. After the handler ends, it refuses each later `w.update` with `handler-error`. Thus a handler that hangs never holds the slot past its limit. |
| Code before `widget.action_settle` can not open a state record that holds request records. A downgrade past this unit is not supported. | No change. |

The rule `widget_mvp.runtime.contract` "At the timeout, the runtime aborts `w.signal` and refuses each later write of that call" gets one more sentence: "A call that gives `timeout` stored nothing."

## Changes to the models `commit_at_end.models`

The model `action_contract` of the skill `widget-state-models` changes in the unit `commit.runtime`. The skill says that a change to covered code changes its model in the same pull request (`widget_state_models.change`).

| Rule | Old sentence | New sentence |
|---|---|---|
| `RevCountsWrites` | The state revision counts the state writes. | The state revision counts the commits. Each call that stored state adds one, and each write outside a call adds one. |
| `NoLateWrite` | A call that gives `timeout` writes nothing, and no write of a call lands after the call gave its answer. | A call that gives `timeout` stores nothing, and no commit of a call lands after the call gave its answer. |
| `AtMostOnce` | A retried call with one request ID writes once, also after a host restart. | A retried call with one request ID commits at most one time, also after a host restart. |
| `OneCommitPerCall` (new) | None | A mutation call adds at most one entry to the log of state writes. |
| `ThrowStoresNothing` (new) | None | A call whose handler throws adds no entry to the log of state writes. |

The model steps change in these ways:

- The handler stages up to two writes in its draft. A staged write is not a storage step.

- The handler can end with success or with a throw. Today the model has no throw.

- After a success, the commit takes the storage steps that the one handler write takes today. The commit point is the abort check at its storage slot.

- The scope note of `action_contract` in `widget_state_models.scope` changes to match.

Two new mutants show that the new rules can fail. Each config of `cfg/mut/` names one rule, as `widget_state_models.mutants` says.

- The mutant `commit_each_write` commits each staged write at once, as the code of today does. It must break `OneCommitPerCall`.

- The mutant `commit_on_throw` commits the draft when the handler throws. It must break `ThrowStoresNothing`.

Each other mutant keeps the rule that it breaks today.

## What a widget author loses `commit_at_end.author`

- The page does not show progress during a call. The page sees the state only after the commit.

- A handler can not make a write durable before a slow step. A write before a slow `fetch` goes away when a later step throws or the limit passes.

- A retry after a failure runs the handler again, also its effects outside the state.

The pattern for slow work has two parts:

1. An action commits a status, such as `status: 'working'`, and starts the slow work with `ctx.timeout`.

2. The timer callback does the slow work and writes the result with `ctx.widgets.update`, a write outside a call.

### Text for agents `commit_at_end.author.text`

The unit `commit.runtime` puts this text into the widget guide (`WIDGET_API_GUIDE` in `deepwidgets/mcp/src/index.ts`), after the line about queries and mutations:

> A mutation stores its state one time, when its handler ends. In a mutation, w.update changes the state of the call, and w.state reads it. If the handler throws or runs past its limit, the call stores nothing. For slow work, commit a status in the action. Then do the work in ctx.timeout, and write the result with ctx.widgets.update.

The same unit changes these comments in `deepwidgets/mcp/widget/widget.d.ts`:

| Member | New comment |
|---|---|
| `WidgetScope.state` | The state of this call: the stored state with the changes of this call. |
| `WidgetScope.update` | Change the state of this call with a synchronous transform. Only a mutation can write. The runtime stores the changes in one write when the handler ends with success. A throw or a timeout stores nothing. |
| `Widgets.update` | Write the state outside a call, for example from a timer. It waits behind the running mutations and stores at once. In a handler, a write to the slug of the call changes the state of the call. |

The same unit changes these next steps in `NEXT_STEP` of `deepwidgets/mcp/src/index.ts`:

| Code | New next step |
|---|---|
| `handler-error` | The action threw and stored nothing. Do not retry unchanged. Tell the user the message. |
| `timeout` | The action ran past its limit and stored nothing. A retry with the same requestId runs the action again. Read the state with widget_describe before you retry. |
| `timeout-after-write` | The action ended, and its write was on the disk at its limit. The write landed at the rev in the error. A retry with the same requestId gives this answer again. Read the state with widget_describe before you start a new operation. |

## Boundary with `turn_delivery` `commit_at_end.boundary`

- `commit_at_end` owns how a mutation call stores state: the draft, `w.update` and `w.state` in a call, the one commit, the errors `timeout` and `timeout-after-write`, the request record of a `requestId`, the test gate stand-in, and the `widget_fv.action` rules and models.

- `turn_delivery` owns the change kind `call`, the service methods `listen` and `listening` of `widgets`, and the tool `widget_await`. `commit_at_end` adds no change kind, no listener, and no hold.

- A mutation call that stores state gives exactly one `state` record, logged at its commit. A call that stores nothing gives no `state` record.

- The commit is one place in the code. `turn_delivery` logs the `call` record of a call that committed at that place, after the `state` record, with no `await` between the two records.

- The `commit_at_end` unit merges first. Each `turn_delivery` unit bases on it.

## Details that the author settled `commit_at_end.settled`

The operator did not decide these details. The author settled each one, and the operator can change each one.

| Detail | Choice | Reason |
|---|---|---|
| The start of the draft | A deep copy at the first `w.state` read or `w.update` | The domain gives the live object (`packages/storage/storage-domain/src/domain.ts`, `get`). Without a copy, a transform that changes its input in place changes the stored object before the commit (read). A read before the first `w.update` gave the live object too (finding `draft_aliases_live` of [Ronitron007/deepWidgets#284](https://github.com/Ronitron007/deepWidgets/pull/284)). |
| A `ctx.widgets.update` of the slug of the call, in the handler | It changes the draft | The same write must not have two meanings in one handler. The spike does the same (read). |
| A `ctx.widgets.update` from the async context of the call, after the handler ended | A write outside a call | A timer that the handler starts must still write. The spike does the same (read). |
| The promise of `w.update` | It resolves at once with the new draft | No storage write occurs. `canvas` reads the resolved value (read, `deepwidgets/mcp/widget/seed/canvas/src/index.ts:450`). |
| A call with no `w.update` | No commit and no revision step | A commit with no change would wake each reader for nothing (inferred). |
| The name `RevCountsWrites` | Kept | `check.mjs` and the mutant `rev_on_refuse` use the name. The commit is a state write. |
| Writes to another slug | Deferred | No product handler does it (read). |
| A package for the draft | None | `commit_at_end.look` |
| The text of `widget_fv.action` | A docs unit after the code units | A code change and its docs go in two pull requests. |

## Packages and prior art `commit_at_end.look`

- Immer and Mutative give a mutable draft over immutable data. The function `w.update` already takes a pure transform, so the draft is one value. A draft library also does not stop a transform that changes the live object. Thus this spec uses `structuredClone` of Node.

- The storage domain stores one record in one write. One commit is one record write, so no transaction library is necessary.

- The spike code of `e5e9670165` is the source of parts. The commit goes through `writeNow`, so the commit point and the write mark stay as they are.

## Deferred `commit_at_end.deferred`

| Item | Reason | What opens it again |
|---|---|---|
| Generator handlers, with `yield` as progress (`origin/rohan/spike-generator`) | The page does not show a yield. The test gate never runs a generator body. A hang between two yields skips `finally`. | A product widget that must show progress inside one call, and a design that solves the three reasons |
| Atomic writes across two slugs | No product handler writes another slug. A commit over two slugs must hold two queue slots. That needs a lock order. | A product widget that must write two slugs in one action, all or nothing |
| Progress frames during a call that the runtime does not store | It is a second kind of page frame with its own rules. | The same widget as the generator row |

## Acceptance `commit_at_end.acceptance`

| Case | Result |
|---|---|
| A mutation writes two times, with a slow step between the writes | `widget_describe`, the stored-state read, and the page never see the first write alone. The revision steps by 1. One `state` record and one page frame. |
| A mutation writes and then throws | `handler-error`. The stored state and the revision do not change. No `state` record. |
| A mutation writes and then hangs past its limit | `timeout`. Nothing stored, also 1 s after the answer. A `w.update` after the answer gets `timeout`. |
| The disk is slow at the commit when the limit passes | `timeout-after-write` with the revision of the commit. A retry with the same `requestId` gives the same answer and does not run the handler. |
| `w.state` after a `w.update` in the same call | It gives the draft. |
| A mutation changes the object of `w.state` in place and calls no `w.update` | Nothing stored. The next action does not see the change. |
| A mutation that does not call `w.update` | The revision does not change, and no `state` record. |
| A transform changes its input in place, and the handler then throws | The stored state does not change. |
| A keyed mutation throws, and the agent retries with the same `requestId` | The handler runs a second time. |
| A host kill between the commit and the request record | The retry gives `replayed: true` and `resultLost: true`. The state changed one time. |
| A host kill before the commit | Nothing stored. The retry runs the handler, and the state changes one time. |
| A `w.update` after the handler returned | `handler-error`. The state does not change. |
| A `ctx.widgets.update` of the slug of the call, inside the handler | It is part of the commit. The revision steps by 1. |
| A `ctx.widgets.update` of another slug, and then a throw | The write to the other slug stays. |
| A timer write | It commits at once, with one `state` record. |
| The test gate: an action writes and throws, and the next action reads the state | The next action does not see the write. |
| The test gate: `w.state` after `w.update`, and a `w.update` after the handler ended | The draft, and a refusal |
| The model `action_contract` | Each run gives the new baseline. The mutant `commit_each_write` breaks `OneCommitPerCall`, and the mutant `commit_on_throw` breaks `ThrowStoresNothing`. |
| The product widgets `sample`, `canvas`, and `main` | `tools/canvas.mjs` and `tools/widgets-main.mjs` pass with no change to their assertions. |

## Accepted limits `commit_at_end.limits`

The reviews of [Ronitron007/deepWidgets#284](https://github.com/Ronitron007/deepWidgets/pull/284) found these limits. The operator accepted each one with no code change. Each label comes from the review.

| Finding | Limit | Label |
|---|---|---|
| `timer_dead_after_taw` | A call that gives `timeout-after-write` committed, but the runtime aborted its signal. Each later `ctx.widgets.update` from a timer of that call gets `timeout`. With the pattern for slow work of `commit_at_end.author`, the widget then stays at its `working` status. This needs a slow disk at the commit. | inferred |
| `clone_throws` | A state that holds a function stays in memory after its commit, because the domain keeps the object. The next deep copy of that state throws. Each mutation call of that slug that reads `w.state` or calls `w.update` then fails until the host starts again. Only a handler that misuses the state can cause this. | inferred |
| `late_read_untested` | No check covers the deep copy of `w.state` after the handler ended or after the timeout (commit `bda0596321`). The fix is one deep copy in one place. | read |
| `held_draft_ref` | The commit stores the object of the draft, not a copy. A handler that keeps the object of `w.state` and changes it after its end could change the stored state. This is the same kind of misuse as `clone_throws`. | a guess |

## Open points `commit_at_end.open`

- A query can change the object of `w.state` in place. Today the same holds.

- The deep copy costs time for a large state. The unit `commit.runtime` measures one copy of the state of `canvas` after 200 shapes, and records the result in its pull request.

- At `d0aa378462`, the check of the row `turn.call_record` in `docs/plans/widget-turn-delivery.md` expects two `state` records for a two-write call. `turn_delivery.acceptance` at that commit expects one, as this spec does. The `turn_delivery` plan owns that text.
