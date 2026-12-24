# Architecture patterns to change `patterns`

This review is of 24 December 2026, on main at `a09e0f9d`. It is a proposal, and nothing in it is built.

[The change list](change-list.md) has 47 items. Of these, 31 are local changes or bugs, and they can go on one by one. This file has the six shapes of the design that are behind most of the other items. A shape is in this file only if it decides who owns a fact, where a boundary is, or what can fail together.

[The verification of the patterns](pattern-verification.md) tells how to check each one.

## How sure this is `patterns.evidence`

- Two agents looked for patterns with no view of the work of the other. A third agent merged the results. A fourth agent attacked them, dropped one pattern, cut another one, and added one.

- The evidence has 16 old design faults that a later commit repaired. The six patterns explain 6 of these 16. The other 10 have a cause of their own.

- `chat_outlives_the_host` and `one_version_one_switch` each rest on one old fault. They are thus the least sure.

- In this file, "the page" is the web page of a widget. "Electron main" is the process that owns the windows. "The host" is the background process that runs all widgets.

## Overview `patterns.overview`

| Pattern | Rule | Size | Live fault today |
|---|---|---|---|
| `one_owner_numbered_views` | Each value has one owner, and the owner numbers each change. | medium | yes |
| `one_rule_one_home` | A rule that two programs obey is written one time. | large | yes |
| `one_version_one_switch` | All parts of a new version become live with one write. | medium | yes |
| `one_door_to_widget_code` | All widget code runs through one function that copies and checks. | medium | yes |
| `chat_outlives_the_host` | The identity of a chat lives as long as the chat. | medium | yes |
| `app_update_reaches_installed_widgets` | Each widget records which app parts it was built with. | medium | yes |

A live fault here means that a small test on the real code showed it. No user reported one of them.

## One owner, and numbered views `one_owner_numbered_views`

**Today.** Three screen parts keep their own copy of a host value, and they guess when the copy is old. The window code compares values. A page control compares values and waits 1.5 s. A Slot uses a number that the author of the widget must raise by hand.

**Harm.** When an action of a Slot widget changes a value and does not raise the number, the open window keeps the old value. There is no error.

**Right shape.** The host raises the number at each commit. Each frame and each answer to a write carries the number. A screen keeps only the last numbered state and the changes that still wait. A waiting change ends when a state with its number arrives, or when the host refuses it. The page never sends a write again by itself.

**First step.** The runtime raises the Slot number when the values change. The window record comes last, together with the next new window field.

**Where.** `berberine/widgets/src/composable/actions.ts:150-156`, `berberine/shell/src/slot/ports.ts:65-70`, `berberine/widget-kit/src/channel.ts:69-80`, `apps/desktop/src/berberine-windows.ts:41-46`.

**Model.** get-convex/convex-backend, `npm-packages/convex/src/browser/sync/request_manager.ts:156-190`.

**Old fault.** `window-choice-and-host-record-drift`, repaired in `78f8bb87`.

## One rule, one home `one_rule_one_home`

**Today.** The host, the install test, Electron main, and the adapter each hold their own text of the same rules. The install test also has a second engine that runs actions. Nothing compares the copies.

**Harm.** The install test can pass a widget that the host then refuses. This occurred two times and was repaired two times. One difference is still there: the test passes a state with a `BigInt`, and the host with its real storage refuses it.

**Right shape.** One light folder has the names, the limits, the message shapes, and the checks of a widget definition. It imports no host code and no Electron. Each program imports this folder.

**First step.** Move the slug rule, the window limits, and the definition checks to the folder. Delete the copies. Prove one import from Electron main in a packaged build before you move more.

**Where.** `berberine/mcp/src/testrun-child.ts:36-45,78-126`, `berberine/widgets/src/index.ts:404-430,461-483`, `berberine/mcp/src/index.ts:300-310`.

**Model.** clockworklabs/SpacetimeDB, `crates/core/src/host/host_controller.rs:1586-1627`. Use the idea only, because its licence limits the use of the code.

**Old faults.** `test_gate_stand_in_query_write`, repaired in `2d7722f8`, and `screenshot_electron_in_host`, repaired in `7a2a1366`.

## One version, one switch `one_version_one_switch`

**Today.** An install first makes the new code live and then moves the link of the page. The source of the widget is only a path to a folder that the app does not own.

**Harm.** When the host stops between the two steps, the new code runs with the old page. When the source folder is gone, Reload cannot work.

**Right shape.** One record names all parts of the live version, also its page build. Readers find the page through that record. The version keeps a copy of its source. The order of today stays: the new version starts beside the old one, and the old one goes last.

**First step.** Copy the source into the bundle at each install, and write the name of the page build into the bundle record.

**Where.** `berberine/mcp/src/creation.ts:810-811`, `berberine/mcp/src/creation.ts:700-706`.

**Model.** clockworklabs/SpacetimeDB, `crates/core/src/host/host_controller.rs:1629-1690`. Use the idea only.

**Old fault.** `reinstall-removes-old-version-first`, repaired in `b3af1ff7`.

## One door to widget code `one_door_to_widget_code`

**Today.** Some paths give widget code the live stored object. Values from widget code go to the shared database with no JSON check.

**Harm.** A query that sorts a list in place changes the stored data, and the number stays the same. A stored function or an empty value can stop the start of the storage of all widgets. The type check at the install stops the usual form of this mistake. Code that uses `any` can still make it.

**Right shape.** One function is the only way into widget code and out of it. It gives a copy and accepts only plain JSON. A stored record that does not parse turns off its own widget only. All of this stays in the one host process, as the decision `widget.isolation` says.

**First step.** Put the copy and the JSON check into one function, and send each path through it: the action, the query, the timer write, the first state, and the answer that is kept for a retry.

**Where.** `berberine/widgets/src/index.ts:1059,1093,1390`, `berberine/mcp/src/test-gate.ts:50-51`.

**Model.** Effect-TS/effect, `packages/effect/src/cluster/MessageStorage.ts:887-917`.

**Old fault.** `crash-record-needs-registration`, repaired in `7260c2f2`.

## A chat outlives the host `chat_outlives_the_host`

**Today.** The host makes a new identity for a chat each time the chat connects again. The adapter process, which lives as long as the chat, holds no identity.

**Harm.** A write that an agent repeats after a restart of the host can run two times. This needs a stop of the host between the commit and the answer, so it is rare.

**Right shape.** The adapter makes one identity at its start and sends it each time it connects. It also knows if a request was sent, and it says so.

**First step.** Add the identity as an optional field. Do a short trial with Claude Desktop before you change the first message of the connection.

**Where.** `berberine/mcp/src/index.ts:500-502,908-912`, `berberine/widgets/src/index.ts:1209`, `berberine/mcp/src/adapter.ts:193-248`.

**Model.** getpaseo/paseo, `packages/app/src/utils/client-id.ts:67-74`.

**Old fault.** `last-call-time-in-memory-only`, repaired in `1cd8f8fa`.

## An app update reaches installed widgets `app_update_reaches_installed_widgets`

**Today.** An install copies parts of the app into the widget. Later, four separate rules each decide a part of the question "is this from an older app".

**Harm.** A change of only the source of the canvas widget does not reach a person who already has it. A small test on the seed install showed this. No in-app update was run.

**Right shape.** The bundle record has one field, `builtWith`, with the versions of all app parts. One function compares it with the app of today. A rebuild of an agent widget occurs only on request, as `kit.pins` says.

**First step.** The app writes its own fixed files into the page at each build. Do this before the next change of the page template.

**Where.** `berberine/mcp/src/page-gate.ts:146-186`, `berberine/mcp/src/seed.ts:63`, `berberine/mcp/src/shell-hash.ts:163-185`.

**Model.** openclaw/openclaw, `src/cli/plugins-control-ui-build.ts:64-80`.

**Old faults.** The seed rule, repaired in `c20c6a86`, and the name of a page build, repaired in `7bff3c32`. These two are not in the 16.

## Order of work `patterns.order`

This order is an opinion.

1. `one_door_to_widget_code`, because it protects stored data.

2. `one_version_one_switch`, because the next pattern needs the kept source.

3. `app_update_reaches_installed_widgets`, before the next change of the page template.

4. `one_owner_numbered_views` and `chat_outlives_the_host`.

5. `one_rule_one_home`, step by step, when a unit changes one of the copies.

## What was dropped `patterns.dropped`

- "Each widget fails and waits alone" was four causes under one name. The part with one cause is `one_door_to_widget_code`.

- "The life of the host has one owner" has one old fault, and `supervisor.disarm()` repaired it.

- Long functions, copied text, and names are not patterns by themselves.
