# Plan for the composable slot `composable_slot.plan`

This plan implements `composable-slot-spec.md` (Spec v3, approved specRev 2, Spec Board #35). The process is `widget_mvp.plan.process`: one agent builds each unit, and a fresh agent reviews it, runs its check and runs its mutant. Each unit is one PR with a check that can fail. Merge waits for Rohan.

- **Author:** Hermes (Opus 5.5). **Primary plan reviewer:** Codex (Agent Board #14).
- **targetCommit:** `2bbdf2aa22`. Every path and line below was read at that commit (export in `$TMPDIR/dw-2bbdf2aa22`). Line numbers are cited as `file:line`.
- **Work in** a fresh worktree from `origin/main` (`.worktrees/rohan-composable-slot-<unit>`), never in `~/deepWidgets` (`docs/tasks/README.md:23`). Branches are `rohan/composable-slot-<unit>`.
- **App and host runs:** anything that starts the app or a host (`tools/widgets-create.mjs`, `widgets-install-replay.mjs`, the render gate, Studio/Darkroom/Lab reloads) goes through a `smoke-queue` request ticket and runs with `BERBERINE_SMOKE_LOCK_HELD=1` (`CLAUDE.md:259-269`). Never `mkdir` the lock.

---

## 0. Spec deltas `composable_slot.plan.deltas`: **approved by Rohan, 19 Dec 2026**

These come out of grounding the spec in the code. Each one keeps the spec's intent. **Rohan approved all six (D1–D6) on 19 Dec 2026.** They are recorded on Spec Board #35 as an operator decision. D3 is an explicit change in when old data is saved in the new layout: on the first write, not at first load.

| # | Spec text | Plan | Why |
|---|---|---|---|
| D1 | Slot control `Switch(port, label?)` (§3.3, S9, S10) | **`OnOff(port, label?)`** | The kit-in-programs plan already reserves `Switch(label, value?, action?, choice?)` and `Toggle(...)` as kit entries (`docs/specs/kit-in-programs.md:58-59`, unit `programs.controls`). The own-names rule would silently override the kit `Switch` inside slots (`shell/src/program/own-names.ts:21-26`). That is the same two-signature ambiguity S9 forbids. S10 writes the name into stored drawings for good, so pick a name with no planned owner. |
| D2 | S4 validates against "shell `parts.json`" | Against a **new generated artifact, `shell/dist/slot-catalog.json`** = `slotLibrary.toJSONSchema()` + a ports table + the lang-core version | `parts.json` holds names and signatures only. It covers 15 of 24 entries and has no `$defs` (`shell/scripts/parts.ts:155-216`), so it cannot drive the parser. `widgetLibrary` imports React and cannot load in the host (`shell/src/program/entries.ts`). |
| D3 | S10 "on first load … moves them in one write" | **Reads normalize, and the first slot mutation persists the nested shape in one write.** `get`/`look` return the migrated view from the very first read. The stored record changes exactly once. | There is no migration hook (`widgets/src/index.ts:1899-1908`: stored state wins, seed only prunes marks), and queries cannot write (`:1539`). Migrating in `seed` touches the TLA-covered install path, and its expired-mark cleanup writes old state back (Codex). Migrating in `apply` with `ctx.widgets.update` writes through the **old** live version during a replace (`:1535`, `:1934-1939`). See `rejectedShortcut`. |
| D4 | Action list §3.2 | Add **`reset`** (exists today, `parts/slot/host/slot.ts:196-199`, used by `darkroom.tsx:41` and `lab.tsx:31`). Add an optional **`rev`** to `edit`. `get` keeps returning **`ports`**. Add a widget-level **`valuesRev`**, which `set` returns and `get` carries. | Without `reset`, the Darkroom and Lab buttons break. `rev` closes Codex's case of a stale edit landing on a redrawn drawing of the same name. The page needs `ports` (`use-slot.ts:8,14`). `valuesRev` is the only way to tell a stale `get` from a newer external `set` (Codex S5). |
| D5 | S9 "zero slot-related warnings" | "**No warnings beyond the baseline**". The baseline is an exact list, matched by **source and reason**, not by count (Codex): the test gate's `skipped: args schema refuses {}` for each named action (`mcp/src/testrun-child.ts:304`), and the page-build fence warning naming `~/.berberine/profiles/desktop/package.json`. Any other warning fails, even if one of these disappears at the same time. | Both warnings exist today, for every widget with required args and every page on this profile. |
| D6 | §3.4 rubric in `library-guide.ts` | In the new **design guide field** (`agent_library.guide.design`, `mcp/src/design-guide.ts`), shipped in the same release as `<Slot>` or after it | `library-guide.ts` has 14 of its 8,000 characters left. Adding the allowed import alone overflows it (widgets.md Q4). Claude (#14): the guide must never name `<Slot>` before it ships. |

---

## Order `composable_slot.plan.order`

```
U0 slot.spike ──► U1 slot.kit ─┐
              └─► U2 slot.catalog ─► U3 slot.host ─┐
                              └──────► U4 slot.page ─┴─► U5 slot.guide ─► U6 slot.widgets ─► U7 slot.docs
```

U1 and U2 can be built in parallel. U3 needs U2's artifact. U4 needs U1 and U2. U6 needs U3 and U4 merged and in the app build. U5 is Claude's PR 483. It needs **U3** (its `WIDGET_API_GUIDE` line documents `ctx.slot`) and **U4** (its allowed-import test). It merges together with them or after them, never before.

## Units `composable_slot.plan.units`

| Unit | Change | Check | Mutant that must fail the check |
|---|---|---|---|
| `slot.spike` | Throwaway script, no PR: confirms the 4 risky facts below | Each fact printed with pass or fail | n/a (it is the evidence) |
| `slot.kit` | widget-kit: `useToolProvider()`, exported `ChangeProvider` | `widget-kit-call.spec.mjs` + new `slot-mount.spec.mjs` | `useToolProvider` returns `null` inside `CallProvider`. Core stops rendering `ChangeProvider`. |
| `slot.catalog` | shell: schema-only slot parts + `slotLibrary` + `dist/slot-catalog.json` | `slot-catalog.spec.mjs` parity suite | Drop `Look`'s record-key port entry. Build the catalog from `widgetLibrary` without the slot parts. |
| `slot.host` | widgets runtime: `ctx.slot` (validator, normalizer, actions), types, test-gate stand-in | `widgets/tests/slot-*.spec.ts` + `tools/widgets-test-gate.mjs` slot fixture | `edit` ignores `rev`. A refusal returns unchanged state instead of throwing. `Toggle` rewrite as a plain text replace. |
| `slot.page` | shell: `@berberine/shell/slot` (Ports, controls, frame, css), gate allow-list, page.css source | `slot-frame.spec.mjs`, `slot-ports.spec.mjs`, `tools/kit-parts.mjs`-style page-gate run | Guard keeps errors across `rev`. `lostpointercapture` does not end the hold. |
| `slot.guide` | design-guide text for `<Slot>` + `ctx.slot` API lines | design-guide spec + budget check | Guide names an import that is not on the page-gate list. |
| `slot.widgets` | Studio, Darkroom, Lab moved onto `ctx.slot` + `@berberine/shell/slot` (not git, backed up) | Reload with all 7 gates, stored-state checks, 320 px screenshots | Skip the backup step (the review refuses the unit without the backup path). |
| `slot.docs` | Spec + plan into `docs/specs`/`docs/plans`, anchors, head.map PR | `node tools/slop-check.mjs`, link check | n/a |

---

## U0 `slot.spike` (throwaway, before U1)

The spec settles the shape, but four structural facts are inferred from reading code. Prove them first (`widget_mvp.plan.process`: a choice the spec does not settle gets a spike). Work in `$TMPDIR/deepwidgets-slot-spike/` with tsx against the worktree's `node_modules`. **The spike is standalone** (Codex): it uses no U2 or U3 code. It defines its own minimal fixtures inline: three schema-only components (`Knob(port)`, `Macro(label, moves[{port,from,to}])`, `Look(label, values{})`) added to the real `widgetLibrary`, and a 15-line scanner stub for the rename.

1. **Port markers are lost in `toJSONSchema()`.** `createLibrary` builds JSON from a private registry (`lang-core dist/index.mjs:1746-1752,1810-1832`). Spike: a component with `.meta({port:true})` → `toJSONSchema()` → is the meta gone? Expected: gone. Consequence: a separate ports table (U2).
2. **Host and page parse alike.** `createParser(lib.toJSONSchema(), 'Card')` from `@openuidev/lang-core` against the result react-lang reports through `onParseResult` for: `root = Card([Knob("cutoff")])`, `Row([Macro("Dirt", [{port:"bassDrive", from:0, to:1}])])`, `Look("A", {leadNotes: [1,2]})` nested in `Card([Row([...])])`, an unknown component, `Query("nope")`, plus Codex's four (fallback root, incomplete, unresolved, `mergeStatements(valid,"???")`). Expected: the same root tree, the same `meta.errors` codes, and the same `incomplete`/`unresolved`/`no-root` signals on both sides.
3. **`mergeStatements(existing, patch)` is the merge `edit` needs** (`lang-core index.d.mts:765`). It replaces by statement id and drops unreachable statements. Compare with the hand-rolled `statements()` in `parts/slot/host/slot.ts:41-59` on the 7 real stored drawings.
4. **The 7 real stored drawings validate after the rename.** Copy rows (read-only) from `~/.berberine/storages/widgets.db` table `u_widgets_state` (widgets.md Q2.3), rewrite `Toggle(` → `OnOff(` with the stub scanner, parse. Expected: 7 of 7 valid. Lab's "Why does the moon not fall?" carries `Toggle("arrows", "Show the pull")`.

**Stop conditions (decided before running):**
- Fact 2 differs on any case → **stop**. Bring the diff to Rohan: host validation rests on parity.
- Fact 1 holds (metadata survives) → U2 drops the separate ports table.
- Fact 3 drops a statement `statements()` kept → U3 keeps the merge but adds a test case for that drawing. If it changes a stored drawing's meaning, stop.
- Fact 4 below 7/7 → the failing drawings are listed by name. S10 keeps them with `validated:false`. That is the designed path, not a stop.

**Exit:** a note on Agent Board #14 with each result.

---

## U1 `slot.kit`: mount-agnostic kit hooks (S1)

**Files**
- Modify `berberine/widget-kit/src/call.tsx`: add `ToolsContext` set inside the existing `CallProvider` (`:58-68`), and `export function useToolProvider(): Tools` (the same object `makeCall` wraps; `null` outside a page has the same error as `useCall`, `:64-67`).
- Modify `berberine/widget-kit/src/index.tsx`: re-export `useToolProvider`. Export `ChangeProvider`, `changeCounter()` and `type ChangeCounter`. Core renders `<ChangeProvider value={changes}>` where it renders `ChangeContext.Provider` today (`:328-334`). No behavior change for current pages: `root.toolProvider` (`:318`) and `CallProvider tools` (`:359`) stay the same object.
- Modify `berberine/shell/tests/widget-kit-call.spec.mjs`. Add `berberine/shell/tests/slot-mount.spec.mjs`.

**Interfaces.** Produces `useToolProvider`, `ChangeProvider`, `changeCounter`. Consumed by U4.

**Steps**
1. Failing test first. Inside `<CallProvider tools={t}>`, `useToolProvider()` returns `t`. Outside, it throws. A component under `<ChangeProvider value={c}>` sees `useChangeCount()` advance when `c` bumps. With no outer `Renderer.Root`, a probe component gets both. Run: `corepack pnpm exec vitest run --root berberine/shell tests/widget-kit-call.spec.mjs tests/slot-mount.spec.mjs` → red.
2. Implement. Same command → green.
3. `node tools/widget-kit-imports.mjs` (the kit's import boundary; zod is forbidden in the kit, `:22`, so no schemas here).
4. `node tools/slop-check.mjs`.
5. Mutants: (a) `useToolProvider` returns `null` → step 1 fails. (b) A consumer test renders a probe page **with the `ChangeProvider` removed entirely** (not swapped for an equivalent wrapper, which is not a behavioral mutant, Codex): `useChangeCount()` stays 0 while the counter bumps, so the "sees changes" assertion fails.

**Note.** Any kit edit changes the shell hash (`shell/page.css:28`, `mcp/src/shell-hash.ts:214-240`), so every installed page rebuilds at its next install. That is expected, and it goes under Findings in the PR.

---

## U2 `slot.catalog`: one definition of each slot part (S4 parity basis)

**Files**
- New `berberine/shell/src/slot/parts.ts`: schema-only definitions (zod `props`, `component: null`, `lang-core index.d.mts:574-579`) for `Knob, Fader, Pad, OnOff, Choice, Roll, Macro, Look, Compare, Goal`. Each one carries a `ports` entry with explicit shapes, because markers do not survive `toJSONSchema` (U0 fact 1):
  - `{kind:'prop', key:'port'}` for Knob, Fader, OnOff, Choice, Roll
  - `{kind:'prop', key:'x'}` + `{kind:'prop', key:'y'}` for Pad (zod keys are `x`/`y`, `parts.tsx:187`)
  - `{kind:'arrayField', key:'moves', field:'port'}` for Macro (`parts.tsx:260`)
  - `{kind:'recordKeys', key:'values'}` for Look (`parts.tsx:301`)
  - Goal's `reading` is a reading, not a port (`parts.tsx:366`).
  - Also `export type Port` (moves from `parts/slot/page/ports.ts:7-14` and `host/slot.ts:8-15`, so there is one copy).
- New `berberine/shell/src/slot/library.ts`: `slotLibrary = widgetLibrary.extend({ components: { add: withSlots(parts) } })`, with the slot list from `parts.tsx:370-371` (Card/Row/List/Dialog/Popover children). It is CSS-free, so tsx can import it in Node (`slot.css` breaks that, page.md §6). The React bindings come in U4. Here the library is schema-only for the script.
- New `berberine/shell/scripts/slot-catalog.ts` (pattern `scripts/guide.ts:17,82`): writes `dist/slot-catalog.json` = `{ langCore: <resolved version>, root: 'Card', schema: slotLibrary.toJSONSchema(), ports, partsGuide }`. `partsGuide` is the generated replacement for the hand-written `PARTS` text (`host/slot.ts:84-95`, which says `Toggle`).
- Modify `berberine/shell/package.json`: `build` += `&& tsx scripts/slot-catalog.ts` (`:24`), `files` += `src/slot`.
- New `berberine/shell/tests/slot-catalog.spec.mjs`.

**Steps**
1. Failing parity test first. For each U0 fixture, `createParser(catalog.schema,'Card').parse(text)` must give the same `meta.errors` codes and root component tree as react-lang with the page library. A ports test: every part with a port prop has a `ports` entry, and every `ports` entry names a real prop in `$defs`. A version test: `catalog.langCore` equals the lang-core version that react-lang resolves (`react-lang package.json:69-73`, today the same store entry). Run: `corepack pnpm exec vitest run --root berberine/shell tests/slot-catalog.spec.mjs` → red.
2. Implement, then `corepack pnpm --filter @berberine/shell run build` → `dist/slot-catalog.json` exists.
3. Same vitest command → green. `node tools/slop-check.mjs`.
4. Mutants: (a) drop the `Look` `recordKeys` entry → the ports test fails. (b) Write `widgetLibrary.toJSONSchema()` without the slot parts → parity fails on the `Knob` fixture. (c) Pin a different lang-core in the stamp → the version test fails.

**Not here:** do not put anything under `shell/src/ui/`. Every `src/ui/*.tsx` needs `@program`/`@match-*` tags, and `tools/widgets-mcp-library-guide.mjs:33` enumerates it (widgets.md Q5).

---

## U3 `slot.host`: `ctx.slot` in the widgets runtime (S2, S4, S7b, S8, S10)

**Delivery: `ctx.slot` via `ctx.mixin('widgets', ['slot'])`**, the `TimerService` pattern (`vendor/timer/src/index.ts:15`). It rides on the `widgets` service widgets already inject, so `inject` stays `['widgets','timer']`. A separate service would never load in the test run (`mcp/src/testrun-child.ts:359-361`). Widget host bundles can import only zod and the types of `berberine:widget` (`mcp/src/index.ts:227`, `creation.ts:344`), so a runtime property is the only way to share one parser copy (host.md §2).

**Files**
- New `berberine/widgets/src/composable/` (not `slot/`: `index.ts:1060-1063,1163` already has a queue-slot `AsyncLocalStorage` called `slot`). Each file is at most 400 lines and functions at most 80:
  - `catalog.ts`: loads `@berberine/shell/dist/slot-catalog.json` once at runtime start through the `shellFile` pattern (`mcp/src/library-guide.ts:143-147`), and compiles `createParser(schema,'Card')` then, never inside a handler (handler time counts against the 5 s action timeout, `index.ts:38`).
    - **A missing or unreadable catalog is a retryable runtime failure, never a drawing verdict** (Codex). In that state:
      - `draw`/`edit` refuse with the named error `slot-catalog-unavailable`
      - on **flat legacy state**, every slot action (`get`, `look`, `seen`, `measured`, `set`, `reset`, …) refuses with the same error **before any write**, so no flat drawing is ever persisted with `validated:false` because the validator was missing. The page gets an error answer and shows the kit's error state with retry, never repair mode and never a live mount.
      - on already-nested state, `get`/`look`/`seen`/`measured`/`set`/`reset` still work from the stored `validated` flags. Only `draw`/`edit` refuse.
    - The live dev shell `dist/` is stale today, so this path is real (`honest_failure`).
    - **Version check at load (from U2):** the runtime compares the lang-core version it loaded with `catalog.langCore`. A mismatch is treated like a missing catalog: `slot-catalog-unavailable`, with both versions in the reason. Test row: a catalog stamped `1.0.0` → `draw` refused, flat state untouched.
  - `validate.ts`: `validate(text, {ports, actions}) → {ok, errors[]}`. It uses the parser's own diagnostics, never a second grammar. A program is accepted only when **all** of these hold:
    - **explicit root**: a `root` statement exists. The lang-core `no-root` *warning* (`reason: fallback`, `dist/index.mjs:3606-3616`) counts as an error, because `box = Card([])` otherwise parses to a fallback Card (Codex).
    - **complete**: `meta.incomplete === false`. `root = Card([TextContent("hi")` parses with zero errors but `incomplete: true`.
    - **resolved**: `meta.unresolved.length === 0`. `root = Card([missing])` parses with zero errors, `unresolved: ["missing"]` and empty children.
    - no `meta.errors` other than warnings
    - every port id is known, walked from `root` via the ports table. **Non-literal port args (`$var`, expressions) are refused**, because they cannot be checked (page.md risk 6).
    - every `Query`/`Mutation` name from `toolAST` is `{k:'Str'}`, names a real action of the widget, **and has the matching kind**: `Query` → a `query` action, `Mutation` → a `mutation` action (Codex, verified: `Query("reset", {})` in a drawing ran the `reset` mutation on mount, because the channel forwards only the name, `widget-kit/src/channel.ts:94-106`). `Query("get", {})` stays valid.
    - **Where the action map comes from:** the live registration of the widget whose call is running, read by runtime code through the runtime's own call context. That is the `AsyncLocalStorage` store `{slug, run}` set for both mutations (`index.ts:1402`) and queries (`:1665`), then `liveEntry(slug).registration.actions` (name → `kind`). It covers non-slot actions too. The accessor is a private closure handed to the composable module inside `WidgetsService`. Agent code never sees it. Outside a call (at `apply`, for `start({first})`), the map is the helper's own slot actions with their known kinds. The test-gate stand-in passes the same accessor built from its registration map (`testrun-child.ts:192-281`).
  - `patch.ts`: `checkPatch(change)`. The `edit` fragment must parse with `meta.incomplete === false`, `meta.statementCount ≥ 1` and no errors except `no-root`/`unresolved`, since a fragment may name statements of the base. Only then is it merged. `mergeStatements(valid, "???")` silently returns the original (Codex), so a merge whose result equals the base text is refused as "the change replaced nothing". The merged program then goes through `validate` in full.
  - `normalize.ts`: pure `normalize(stored) → SlotState`. Flat `{values, drawings, open, slotRev, seen, readings?}` → `{values, valuesRev: 0, readings?, slots:{main:{drawings, open, rev: slotRev, seen}}}`. Nested input is returned unchanged (idempotent). Every drawing whose text the scanner rewrote, or that came from flat state, gets `validated` + `validationErrors` from `validate`. `before` snapshots and the original text of drawings that fail are kept as they are.
  - **`valuesRev` (widget-level, new; Codex S5):** a drawing's `rev` does not move on `set`, so the page has no way to tell a stale `get` from a newer write. Every write of `values` (`set`, `reset`, a `Look` press through `set`) increments `valuesRev` in the same update. **`set` and `reset` return the whole committed pair `{values, valuesRev}` from that same update**: every port, after `fit()` clamps the request (`studio/src/slot.ts:133`), not the requested patch. `get` carries the same pair. A revision is only ever paired with a whole snapshot, because patching one port into an older snapshot and stamping it with a newer rev would permanently drop another writer's change (Codex).
  - `rename.ts`: quote-aware scanner that rewrites the identifier `Toggle` to `OnOff` only when it is a whole identifier followed by optional whitespace and `(`, outside string literals (`"…"` with escapes). lang-core `tokenize` has no offsets (`index.d.mts:856-875`), so this is a lexical pass. It is **not** a grammar: its output always goes through `validate`.
  - `actions.ts`: `slotActions(ports, about, {slots:['main']})` builds `get, guide, set, measured, reset` (widget-level) and `draw, edit, open, drop, seen, look` (slot-scoped, optional `slot`, an undeclared id is refused with the list). Every handler starts from `normalize(w.state)`.
    - **`start(ports, {first?})` (Claude, #14):** returns the nested start state, so no agent writes it by hand: `{values: start value of each port, valuesRev: 0, slots:{main:{drawings: first ? [{...first, before: values, validated}] : [], open: first?.name ?? '', rev: 1, seen:{rev:0, errors:[]}}}}`. A `first` drawing is validated like a `draw`, and an invalid one throws at `apply`, so the test gate catches it. Widgets set `initialState: ctx.slot.start(PORTS)`. This replaces `startSlot` (`parts/slot/host/slot.ts:33-39`).
    - **`check(text) → {ok, errors}`:** the pure `validate` against the widget's own ports and actions, exposed so a widget (and the test-gate probe) can check a program without a write.
    - **Refusals throw** (`WidgetError`), so nothing commits. Returning unchanged data still advances the storage rev (`index.ts:1492-1505`, Codex).
    - **`edit({change, rev?, slot?})`:** read `openAtStart` and `revAtStart` before any await. Then one synchronous `w.update(s => …)`: if `rev` is given and not equal to `slots[id].rev`, refuse with the current rev and open name. If `open` changed, refuse. Otherwise merge with `mergeStatements`, `validate` (sync), write, `rev+1`. Mutations of one slug are already FIFO across awaits (`index.ts:1388-1409,1638-1666`). The `rev` check covers the agent round-trip Codex described: a draw that replaces A with a new A between the agent's `look` and its `edit`.
    - `draw` returns `{rev, validated:true}`. `look` returns `{open, rev, validated, shown: seen.rev===rev, errors, readings, values}`. `seen` with a rev other than the current one is ignored.
- Modify `berberine/widgets/src/index.ts`: `WidgetsService` gets a `slot` member + `ctx.mixin('widgets',['slot'])` in its constructor (`:718-722`). The catalog is loaded in `apply` (`:1144-1183`). **No change to `seed`, `add`, `register`, `enqueue`, `stage`, `writeNow`.** Only pure helpers go on the service, never a state setter (untrusted-code surface, host.md risk 7).
- Modify `berberine/widgets/package.json` (`:31-38`): `"@openuidev/lang-core": "1.0.1"` (exact, same pin as shell `package.json:35`), `"@berberine/shell": "workspace:*"`. This updates `pnpm-lock.yaml`, a new direct dependency, recorded under Findings. Modify `berberine/widgets/tsconfig.host.json` `files` (`:8-23`).
- Modify `berberine/mcp/widget/widget.d.ts`: `Slot` interface, `readonly slot` on `WidgetContext`, `SlotState`, `Port`. Printed into `widget_guide` (`mcp/src/index.ts:230-245`), and used by the lint type check (`creation.ts:346`).
- Modify `berberine/mcp/src/testrun-child.ts`: `StandInWidgets` (`:192-281`) exposes the same `slot` by importing the same pure module (mcp has `@berberine/widgets` as a devDependency, `mcp/package.json:52`, so tsdown inlines it). Watch the 256 MB / 10 s child limits (`creation.ts:38-53`). If the inlined lang-core breaks them, make `@openuidev/lang-core` a prod dependency of mcp.
- New tests: `berberine/widgets/tests/slot-validate.spec.ts`, `slot-normalize.spec.ts` (pure, style of `tests/look.spec.ts:1-10`), `slot-runtime.spec.ts` (real runtime, harness of `tests/host-stop.spec.ts:29-61`, restart at `:82`). New fixture `tools/fixtures/slot-gate-widget.mjs` run by `tools/widgets-test-gate.mjs` (pattern `:173`). That goes through the real creation path: esbuild bundle → throwaway test process → registration (`creation.ts:373-389`), as Codex asked.

**Checks (each fails first)**

| Promise | Test | Wrong fix it must catch |
|---|---|---|
| S4 syntax, unknown component, unknown port, non-literal port, unknown action, all refused. State and storage rev unchanged | `slot-validate` + `slot-runtime` (asserts the storage `rev` before and after) | A refusal that `return`s state: storage rev advances |
| S4 parser diagnostics (Codex) | `slot-runtime`: four cases are refused, and each leaves the slot `rev`, the storage rev, the drawing text and its `before` snapshot unchanged: `draw` of `box = Card([])` (fallback root), `draw` of `root = Card([TextContent("hi")` (incomplete), `draw` of `root = Card([missing])` (unresolved), `edit` with `???` (patch with no valid statement) | Accept on `meta.errors` alone |
| S4 action kinds (Codex) | `slot-runtime`, on a widget with the slot actions plus one custom mutation and one custom query: `draw` with `q = Query("reset", {})` is refused (kind mismatch), as are `Mutation("look")` and `Query("customMutation")`. `Query("get", {})` and `Query("customQuery")` are accepted. A merged `edit` that introduces `Query("reset")` is refused. A legacy stored drawing with `Query("reset")` reads as `validated:false` with the kind error | A name-only check |
| S4 merged edit | `slot-runtime`: `edit` with a fragment that is valid only after merge passes, and one that breaks the merged program fails | Validate only the fragment |
| Stale edit (Codex) | `slot-runtime`: look → rev 5. `draw("A")` again → rev 6. `edit({rev:5})` is refused, A is unchanged, no write | `edit` that ignores `rev` |
| S2 slot id | `slot-runtime`: no `slot` → main, `slot:'main'` OK, `slot:'other'` refused with `["main"]` | Silently write `other` into main |
| `valuesRev` | `slot-runtime`: each `set` and `reset` raises `valuesRev` by one in the same commit, and returns the whole committed `{values, valuesRev}` (a request outside a port's range comes back clamped). `draw`/`edit`/`open` leave it alone. `get` carries the same pair. Flat legacy state reads as `valuesRev: 0` | `valuesRev` bumped by drawing changes, or `set` returning only the requested patch |
| `start` | `slot-validate`: `start(PORTS)` gives each port its start value, `valuesRev:0`, and an empty `slots.main` with `rev:1`. `start(PORTS, {first})` with a valid drawing opens it. With an invalid `first`, `apply` throws in the test gate | Hand-built start state with a flat shape |
| S7b honest look | `slot-runtime`: draw with no page → `validated:true, shown:false`. Legacy invalid drawing → `validated:false` + errors | `validated` hard-coded `true` |
| S10 normalize on read | `slot-runtime`: store flat state (real shape from U0, incl. Lab's `Toggle(`). First `get`/`look`, with no mutation, already show `slots.main` and `OnOff(`. The **stored record is unchanged** | Normalize only in mutations |
| S10 one durable write | `slot-runtime`: first `set` persists nested in one commit with `rev` bumped. `restart()` → state still nested, no second rewrite. Stored flat state carrying **one expired and one live request mark** (seed prunes the expired one, `index.ts:1902-1907`) → after the restart and the first mutation, the live mark is still there and replaying it returns the stored result. **Both mark kinds** (`index.ts:1706-1717`): a mark with a saved outcome replays that outcome, and a mark alone replays `resultLost:true, result:null` | A migration that drops `requests` marks, or turns a mark alone into a fake result |
| S10 first write via `seen` (Codex) | `slot-runtime`, isolated fixture: the first mutation after upgrade is `seen` (a page that was already open), not `set`. It persists the nested shape once, with every drawing's name, text, `before` snapshot, `values` and `readings` equal to the pre-migration fixture (the oracle is the real stored shape from U0). Same check with `measured` first | Persist only from `set`, or let `seen`'s narrow update drop other fields |
| Rename scanner | `slot-normalize`: `Toggle("a")`, `Toggle ("a")`, `MyToggle("a")` unchanged, `Text("Toggle(x)")` unchanged, escaped quotes | `text.replaceAll('Toggle(', 'OnOff(')` |
| Idempotence | `slot-normalize`: `normalize(normalize(x)) ≡ normalize(x)`; nested input returned by reference | A second pass re-renames or re-wraps |
| Real creation path | `tools/widgets-test-gate.mjs` with `slot-gate-widget`: bundle, test run, `apply` uses `ctx.slot`. The test child calls each action only with `{}` and skips `draw` (`mcp/src/testrun-child.ts:299-305`), so the fixture has a `probe` action with `{}` args. It calls `ctx.slot.check('root = Card([Knob("nope")])')` from inside the built bundle and throws unless that is refused with an unknown-port error. The gate result shows `probe` passed. The rejected `draw` itself stays in the real-runtime `slot-runtime` suite | Stand-in missing `slot` → `apply` throws. Stand-in `check` that accepts everything → `probe` throws |
| Missing catalog | `slot-runtime` with the catalog path pointed at nothing: `draw` refused with `slot-catalog-unavailable` | A silent fallback that accepts everything |
| Missing catalog during first migration (Codex) | `slot-runtime`: valid **flat** state, catalog absent. `get`, `measured` and `seen` each refuse with `slot-catalog-unavailable`, and the storage rev and stored data are byte-identical before and after. Restore the catalog, `restart()`: the same drawings read `validated:true` with no redraw, and the first write migrates them once | Reporting the missing validator as a drawing error: the first `seen` persists every flat drawing as `validated:false`, and repair mode sticks forever |

**Run:** `corepack pnpm exec vitest run --root berberine/widgets`, `corepack pnpm exec vitest run --root berberine/mcp`, `corepack pnpm run build:artifacts && node tools/widgets-test-gate.mjs`, `corepack pnpm run build:check`, `node tools/slop-check.mjs`.

**TLA models.** This unit adds a constructor mixin and new files only. It changes no step of `seed`/`add`/`register` (`widget_install`) or `enqueue`/`stage`/`writeNow` (`action_contract`). The PR states that argument and still runs `.agents/skills/widget-state-models/check.mjs` per the skill (`SKILL.md:220-235`).

---

## U4 `slot.page`: `@berberine/shell/slot` (S1, S3, S5, S6, S7a)

**Files** (new `berberine/shell/src/slot/`):
- `ports.ts`: `Ports` (from `parts/slot/page/ports.ts`) on the kit `CallAction` (`useCall`), not the MCP shape (`:15`). Keeps `sync` holding held ports (`:37-43`, S5), the ref-counted `hold`, `commit` → one `set` + release in `finally` (`:50-53`), `peek` (`:56`, S6), and `measure` 400 ms (`:58-64`). **New, per Codex:**
  - **Value ordering by `valuesRev`.** `Ports` keeps two layers (Codex r18):
    - the **authoritative snapshot** `{values, valuesRev}`: replaced **whole** by any pair with a higher `valuesRev`, whether from a `get` or from the committed pair a `set`/`reset` answer returns. It is never patched port by port. A lower `valuesRev` never replaces a higher one.
    - the **held overlay**: live values of the ports under a gesture
    
    `Ports.values` = the snapshot with the overlay on top. When the **last hold on a port releases**, the overlay for that port is dropped, and the port shows the authoritative value. So if `get(r8: 30)` arrives while `set(80)` is pending, and the `set` answer `r7` arrives after it, the engine ends at 30 with no further event. A `get(20)` already in flight that lands after the page's own `set(80)` succeeded (`r6 < r7`) is dropped. A real external `set(30)` (higher rev) wins.
  - **Stable instance.** `useSlotPorts` returns the same `Ports` object for the life of the page. Data refreshes go through `sync`, never through a new instance. Studio builds its `Engine` in `useMemo([ports])` (`studio.tsx:100`) and Darkroom/Lab in `useEffect([ports])`, so a new `Ports` would rebuild the engine and reset audio even with the React sibling still mounted.
  - **Refusals are not rejections.** `CallAction` returns `{ok:false}` on refusal (`widget-kit/src/call.tsx:20-26`). `commit` treats `{ok:false}` exactly like a rejected promise: release the hold, then do an authoritative reread (`call('get')`) and `sync` from it.
  - `cancel(ids)` on `pointercancel`/`lostpointercapture` commits the last live value once and releases. A lost capture is still the user's value.
  - Unmount mid-drag (a redraw removes the control) commits once and releases.
  - Two gestures on the same port (for example a slot Knob and Studio's fixed `KnobView`) share the ref-counted hold. Each release commits the port's current live value. The hold ends with the last release.
  - `peek` ends on pointerup, cancel, lost capture and unmount.
  - The default context `new Ports(null)` (`:71`) throws instead of silently dropping calls.
  - `window.__ports` (`use-slot.ts:16`) is removed.
- `controls.tsx`: the Views (`KnobView`, …, `GoalView`, `Dial`, `useDial`, `Missing`) + `defineComponent({...parts[name], component})` bindings, from `parts/slot/page/parts.tsx`, with `ToggleView` → `OnOffView`. Every View is exported (Studio's fixed UI uses `KnobView`, `studio.tsx:129`).
- `frame.tsx`:
  - `Guard`, `Refresh`, `Slot`, `SlotFrame({data, id='main', hint, className})` reading `data.slots[id]`. The inner root uses `toolProvider={useToolProvider()}`, and `open`/`drop`/`seen` go through `useCall()` with `slot:id`.
  - **Bug fixes from the prototype:**
    - `Guard` errors reset per `rev` (`slot.tsx:65` appended them forever, so a valid redraw still reported stale errors, against S7a)
    - the inner `Renderer.Content` gets `style={{opacity:1}}`, so the slot stops dimming on every refresh (cf. kit `index.tsx:172-173`)
  - **Repair mode (Codex):** a drawing with `validated: false` (a legacy drawing that fails the new rules) **never mounts a `Renderer.Root`**. Mounting runs its Queries, so a bad one would call tools. `SlotFrame` shows a repair message instead: the drawing's name, its `validationErrors`, and "Ask the agent to draw it again". It makes zero tool calls until a valid `draw`/`edit` replaces it.
- `use-slot.ts`: `useSlotPorts(data: SlotData): Ports`. It returns the one memoized `Ports` for the page: stable across revs (S3), synced in a layout effect from `data.values` + `data.valuesRev`, and calling through `useCall()`, so it no longer returns `call` the way the prototype did (`{ports, call}`, `use-slot.ts:11`, used at `studio.tsx:99`). Also `isSlotData` (checks `slots`, `ports`, `valuesRev`) and `type SlotData = {values, valuesRev, readings?, slots: Record<string, SlotView>, ports: Port[]}`. Page code: `const ports = useSlotPorts(s)`, then `<PortsContext.Provider value={ports}>…<SlotFrame data={s} id="main" hint="…"/></PortsContext.Provider>`.
- `slot.css` (from `parts/slot/slot.css`, `.sl-toggle` → `.sl-onoff`). `index.tsx` is the public API: everything Studio, Darkroom and Lab import (widgets.md Q1.4: `SlotFrame`, `useSlotPorts`, `isSlotData`, `SlotData`, `PortsContext`, `usePort`, `usePorts`, `useValues`, `KnobView`, `Values`, `Ports`).
- Modify `berberine/shell/package.json`: `exports["./slot"] = "./src/slot/index.tsx"` (next to `./library`, `:10`). Modify `berberine/shell/page.css`: `@source "./src/slot";` (so slot files count in the shell hash, `shell-hash.ts:63-105`). Modify `berberine/mcp/src/page-gate.ts`: `ALLOWED` += `'@berberine/shell/slot'` (`:44-61`). Without it the import is only a fence warning, which fails D5.
- New tests: `berberine/shell/tests/slot-frame.spec.mjs`, `slot-ports.spec.mjs`, `slot-recovery.spec.mjs` (S8, harness of `reread-fade.spec.mjs`). New `tools/slot-page.mjs` (pattern `tools/kit-parts.mjs:1-12`): host-free page gates on a fixture page that imports `@berberine/shell/slot`, expecting zero fence findings.

**Checks (each fails first)**

| Promise | Test | Wrong fix it must catch |
|---|---|---|
| S1 | `slot-frame`, explicit fixture (Codex): a page component under `CallProvider` + `ChangeProvider` only, with no outer `Renderer.Root` and no `ProviderContext`. It calls `useSlotPorts(s)` once and provides it through `PortsContext` to both `SlotFrame` (drawing a `Knob("cutoff")`) and a sibling probe that reads `usePort("cutoff")`. Drag the real Knob: the sibling receives each live value during the drag, and the stub tools get exactly one `set({values})` on release. `open`, `drop` and `seen` reach the stub tools with `slot:'main'` | Reading tools from an outer root. Mutant: `SlotFrame` builds a second, private `Ports` → the sibling never sees the live value |
| S3 | `slot-frame`: a sibling engine **counts constructions and disposals** (an `Engine` built in `useMemo([ports])` like Studio's) and rAF ticks. 10 `draw` revs plus 10 data refreshes → 1 construction, 0 disposals, ticks continue | Keying the page on `rev`, or a new `Ports` per refresh |
| S7a | `slot-frame`: a throwing control shows inline and `seen` carries the error. The next valid rev → `seen` with `[]`, Guard cleared | Prototype Guard (errors kept) |
| Repair mode (Codex) | `slot-frame`: open drawing `validated:false` with text `root = Card([TextContent("x")])\nq = Query("reset", {})` → the repair message shows its name and errors, and the stub tools receive **zero** calls. After a valid redraw, the controls mount | Mount the renderer anyway (the stub tools get `reset`) |
| S5 | `slot-ports`: hold + live, stale sync → no snap-back. Release → exactly one `set`. `lostpointercapture` mid-drag → one `set`, released. Unmount mid-drag → one `set` | Release only on `commit` (Codex) |
| S5 ordering (Codex) | `slot-ports`: (a) `set(80)` succeeds with `valuesRev 7`, then a `get(20)` carrying `valuesRev 6` arrives → engine, UI and `Ports.values` stay 80. (b) then an external `set(30)` arrives through `get` with `valuesRev 8` → all three show 30. (c) `set` answered `{ok:false}` → hold released, one `get` reread, engine shows the host value. (d) the same with a rejected promise. (e) two gestures overlap on one port → hold ends only at the second release, final engine = host = last live value, at most two `set`s. (f) r18: `sync(20)`, hold, `set(80)` pending, `get(r8: 30)` arrives while held, then the `set` answer `r7` → after release the engine shows 30 **without another event**. (g) whole snapshots: start `r5 {a:0, b:0}`. An external write sets `b:9` at `r6`. Our `set({a:80})` is clamped by the host to `a:50`, and its answer `r7 {a:50, b:9}` arrives before `get(r6)`. Then `get(r6)` arrives and is ignored → engine and UI show `a:50, b:9` with no later refresh | Ordering by drawing `rev`, catching only rejected promises, a single-layer `values` that the late `set` answer overwrites, or (g's mutant) a `set` answer of just the requested patch + `r7` → `b` stays 0 and `a` shows 80 |
| S8 recovery (Codex) | New `slot-recovery.spec.mjs` on the harness of `shell/tests/reread-fade.spec.mjs`, with the kit's real stream + program fetch (no new mount API). The page starts on a saved drawing. The stream sends `hello(programRev:-1)`, then a healthy `hello` with the same drawing `rev` and no agent `draw`. The stored controls render again and **work**: a Knob drag sends one `set`. The same after hidden → visible (`openGate`) | Recovery that skips the reload because storage is intact |
| S6 | `slot-ports`: Compare press → engine gets `before`, zero `set`. Release, cancel, lost capture or unmount → peek cleared, engine back to current | Peek left on after pointer loss |
| Gate | `node tools/slot-page.mjs`: page gates on the fixture page, no fence warning | `ALLOWED` without the new entry |

**Run:** `corepack pnpm exec vitest run --root berberine/shell`, `node tools/slot-page.mjs`, `node tools/widget-kit-imports.mjs`, `corepack pnpm run build:check`, `node tools/slop-check.mjs`. The 320 px render gate is Electron-only (page.md risk 11), so it is proven in U6.

---

## U5 `slot.guide`: tell agents, released together with `<Slot>` (§3.4)

**Updated after U3/U4 were built.** PR #493 (head `5718c37542`) and PR #492 (head `f6e1e67dfa`) are merged on `main` at `c7a5c0b299`.

**Vehicle: Claude's draft PR 483** (https://github.com/Ronitron007/berberine/pull/483, branch `rohan/widget-design-guide`, 3 commits, draft). Rohan (2026-12-19): write the guide as if `<Slot>` exists, and release the two together. U5 finishes PR 483 rather than starting again. It merges after #492 and #493, never before. The slot text never goes into `library-guide.ts` (D6).

**What PR 483 already has:** `berberine/mcp/src/design-guide.ts` (new; not on `main`) with a Slot section, a 4,000-character cap, the 3-of-4 rule, the `ctx.slot.start`/`ctx.slot.actions` setup lines, a page example with `SlotFrame`, `PortsContext` and `useSlotPorts`, and the `OnOff`/`Choice` table. It also touches `library-guide.ts`, `kit-tools.ts`, `mcp/README.md`, `index.ts`, `tests/kit-tools.test.ts` and `tools/widgets-mcp-library-guide.mjs`.

**Steps**
1. Merge `origin/main` (with U1–U4) into `rohan/widget-design-guide` with a merge commit. No rebase or force-push (task protocol).
2. **Failing tests first** (`berberine/mcp/tests/design-guide.test.ts`):
   - **Allowed imports:** every `@berberine/...` module the guide imports is on `ALLOWED` (`page-gate.ts`).
   - **Real exports:** every name the guide imports from `@berberine/shell/slot` is an export of `berberine/shell/src/slot/index.tsx`. Today that list is `SlotFrame, useSlotPorts, isSlotData, PortsContext, usePort, usePorts, useValues, Ports, KnobView` and the other Views, plus the `SlotData`/`Value`/`Values`/`Port` types.
   - **Real host API:** every `ctx.slot.<name>` in the guide is a member of the `Slot` interface in `mcp/widget/widget.d.ts` (`start`, `actions`, `check`).
   - **Budget:** the Slot section of the design field is at most 4,000 characters. The rest of the design field keeps its own limit of 5,000, so the whole field is at most 9,000. These are the limits in PR 483 and `design-guide.test.ts`. An earlier version of this plan applied the 4,000 cap to the whole design field. That was wrong (Codex, Agent Board #24).
3. **Align the text with the built API.**
   - **Host.** `ctx.slot.actions(PORTS, ABOUT)` returns an **array**, so a widget's own actions are spread after it: `actions: [...ctx.slot.actions(PORTS, ABOUT), myAction]`. `inject` stays `['widgets','timer']`.
   - **Page.** `library.tsx` guards with `isSlotData(s)`. The view does `const ports = useSlotPorts(s)` (it returns `Ports` only, with no `call`), then `<PortsContext.Provider value={ports}>…<SlotFrame data={s} id="main" hint="…" /></PortsContext.Provider>`. Fixed UI reads ports with `usePort(id)`/`useValues()` or uses `KnobView`.
   - **A page's own calls.** These go through `useCall()` from `@berberine/widget-kit`, for example `const r = await call('reset', {})`. If `r.ok` is true, `ports.sync(r.result)`, because `reset` and `set` answer the whole `{values, valuesRev}`. If not, the page shows `r.message`.
   - **Readings.** `ports.measure(readings)` is debounced 400 ms and ends with the page. Saved readings come back on remount.
   - **Agent loop.**
     1. `guide`
     2. `draw({name, screen})`: the name is 1–40 characters, and the program needs an explicit `root`
     3. `look`: it gives `validated`, `shown`, `errors` and `rev`
     4. `edit({change, rev})` with that `rev`. A stale `rev` is refused.

     A slot keeps at most 6 drawings. `Query` names a query action, and `Mutation` names a mutation action. Drawings are rechecked against the widget's current actions on every read. So if a later version changes an action's kind, a saved drawing goes to the repair message until it is redrawn.
   - **The three tips the generated `partsGuide` drops** (carried from U2): Macro "the best part", Look "put two to four next to each other", Goal "only for a widget with readings".
4. **`WIDGET_API_GUIDE`** (`mcp/src/index.ts`): one line covering `initialState: ctx.slot.start(PORTS)`, `actions: [...ctx.slot.actions(PORTS, ABOUT), …]`, `ctx.slot.check(text)`, the `edit` `rev` contract, and `look.validated`/`shown`.
5. **Library-guide budget.** The default `widget_guide` library text is 8,998 characters on `main`, plus 23 from U4's `ALLOWED` entry, against an 8,000 limit. PR 483 already edits `library-guide.ts` and `tools/widgets-mcp-library-guide.mjs`. U5 brings it under 8,000, or records why it can't with Rohan's OK. That tool needs a running host, so it goes through a smoke-queue ticket.

**Check:** `corepack pnpm exec vitest run --root berberine/mcp`, `node tools/widgets-mcp-library-guide.mjs` (smoke-queue), `corepack pnpm run build:artifacts && corepack pnpm run build:check`, `node tools/slop-check.mjs`.

**Mutants:**
- (a) rename one import in the guide only → the allowed-import test fails
- (b) name an export the page doesn't have (e.g. `useSlot`) → the real-exports test fails
- (c) write `ctx.slot.validate` → the host-API test fails

**After merge:** confirm the final names on Agent Board #14.

---

## U6 `slot.widgets`: move Studio, Darkroom, Lab (S9, S10 on real data)

**Updated after U3/U4 were built.** PR #493 and PR #492 are merged on `main` at `c7a5c0b299`. These folders are not git. Every step is reversible only through the backup.

0. **Preconditions.**
   - The app is built from `main` at `c7a5c0b299` or later (`corepack pnpm run build:artifacts`, through a smoke-queue ticket).
   - Before any widget is touched, confirm that the app's shell has `dist/slot-catalog.json`, and that its `langCore` equals the lang-core the widgets runtime loads.
   - If either is missing, every saved drawing reads `validated:false` with `slot-catalog-unavailable` (that verdict is never stored, so nothing breaks). That is a stale build. Stop and rebuild, never migrate past it.
1. **Back up, scoped.** Copy `~/berberine-widgets/{studio,darkroom,lab}` to `*.bak-YYYYMMDD` (precedent: `board.bak-kitport-20261218`). With the app stopped (smoke-queue), export **only the three `u_widgets_state` rows** of these slugs from `~/.berberine/storages/widgets.db` (read-only, `?mode=ro`; the row is `{rev, data}`) to `$TMPDIR/deepwidgets-slot-widgets/state-<slug>.json`. Record the installed bundle version of each slug. No whole-db copy is used for restore: it would roll back unrelated activity (Codex). Those exports are also the **oracle**: drawing names, texts, `before` snapshots, `open`, `values`, `readings`.
2. **Rehearse on disposable clones first** (Codex). Install each old widget under a throwaway slug (`studio-rehearsal`, …) with its exported row copied in (app stopped, smoke-queue). Then, on the clones only:
   - the upgrade to the new code (step 4). It is a widget **replacement**, so it also exercises the read-time recheck: saved drawings must still read `validated:true` against the new registration.
   - the destructive checks: Studio's 10 `draw`s (S3/S9). The live library keeps 6 drawings (`MAX_DRAWINGS`), so 10 draws evict saved work. Run them only on clones.
   - the Reset refusal path (step 4)
   - a **rollback rehearsal**: restore the clone's row and old bundle, reload, and check the old page shows the original drawings again
   - remove the clones when finished
   
   The real widgets are touched only after the rehearsal passes. The rehearsal also checks that the real originals were unchanged.
3. **Baseline.** Reload each unchanged widget once and record today's warnings as a list of `{source, reason}` (D5). Step 6 compares against that exact list.
4. **Per widget**, against the built API:
   - **Delete the local copies:** `src/slot.ts`, `page/slot/{parts.tsx,ports.ts,provider.ts,slot.css,slot.tsx,use-slot.ts}`.
   - **`src/index.ts`:** drop the `./slot` import. Set `initialState: ctx.slot.start(PORTS)` and `actions: ctx.slot.actions(PORTS, ABOUT)` (an array; `reset`, `measured`, etc. are in it). Spread any widget-own actions after it. `inject` stays `['widgets','timer']`.
   - **`src/ports.ts:1`:** `import type { Port } from 'berberine:widget'`.
   - **`page/child.tsx`:** the template body (`mcp/widget/template/page/child.tsx`).
   - **`page/library.tsx`:** `isSlotData` from `@berberine/shell/slot`.
   - **The view file** (`studio.tsx`, `darkroom.tsx`, `lab.tsx`):
     - `const ports = useSlotPorts(data)`. It returns `Ports` only; the prototype's `{ports, call}` is gone (`studio.tsx:99`, `darkroom.tsx:9`, `lab.tsx:11`).
     - `<PortsContext.Provider value={ports}>…<SlotFrame data={data} id="main" hint="…" /></PortsContext.Provider>`
     - imports of `KnobView`, `PortsContext`, `usePort`, `usePorts`, `useValues`, `SlotFrame` come from `@berberine/shell/slot` (`studio.tsx:4-7` today import them from `./slot/*`)
   - **Reset buttons** (Codex): `lab/page/lab.tsx:31` and `darkroom/page/darkroom.tsx:41` call `call?.({ name: 'reset' })` through the removed `useSlotPorts` call.
     - Each moves to `const call = useCall()` from `@berberine/widget-kit`, then `const r = await call('reset', {})`.
     - If `r.ok`, `ports.sync(r.result)`: the answer is the whole `{values, valuesRev}`.
     - Otherwise the page shows `r.message` in the widget, instead of failing silently.
     - Both buttons are clicked on the rehearsal clones (step 2): once normally, and once after a temporary `throw` in the clone's own `reset`, so the message shows. They are clicked again on the real widgets in step 8.
   - **Lab readings:** `ports.measure({...outcome})` (`lab.tsx:16`) stays. It is debounced 400 ms and ends with the page, and saved readings come back on remount (U4 fix). Check that Goal's state survives closing and reopening the window.
   - **Engine `Values` type:** import from `@berberine/shell/slot`.
5. **Studio's guide example.** The generated example must pick a number port. Today it uses `ports[0]` = `playing`, a switch (`studio/src/ports.ts:9`), and puts a Macro on it.
6. **Reload each, with its window closed** (smoke-queue): all 7 gates pass with no warning beyond the baseline. Catalogs stay `studio@1`/`darkroom@1`/`lab@1`. The window stays closed, so no page can send `seen`/`measured` before the next step.
7. **Stored data, before any mutation:**
   - `get` (not `look`, which only covers the open drawing) returns every drawing: Studio 3, Darkroom 2, Lab 2.
   - Each one's name, text (only `Toggle(`→`OnOff(` differs), `before` snapshot, `open`, `values` and `readings` equal the oracle from step 1.
   - Lab's open drawing shows `OnOff("arrows", "Show the pull")`.
   - All 7 have `validated:true`. That is now a read-time verdict against the live registration and catalog (U3 fix). A `slot-catalog-unavailable` error here means step 0 failed.
   - A read-only query shows the raw row still flat.
8. **First write, then live behavior:**
   - open the window. The first page write (`seen` or `set`) persists the nested shape once. A restart leaves it nested.
   - 320 px screenshot of each; `look` → `validated:true, shown:true`
   - Studio: audio keeps playing across one `draw` + `drop` of a throwaway drawing (4 of 6 slots, nothing evicted). The 10-draw run is done on the clone (step 2). Studio's fixed `KnobView`s and a slot Knob on the same port both drag, and each drag follows its own pointer (U4 fix).
   - Darkroom and Lab: Reset works, and its refusal message path was proven on the clones. Lab's `measured` readings and Goal still work.
- **recoveryPlan:** Once the first write has persisted nested state, the old flat code cannot read it. Recovery, as rehearsed in step 2: stop the app (smoke-queue), restore **only the affected slug's** `u_widgets_state` row from `state-<slug>.json`, restore its `.bak-*` folder and the matching installed bundle version, then reload. Each widget is restored on its own. A rollback of U3/U4 after U6 is not allowed without restoring U6 first.

---

## U7 `slot.docs`

- Move the spec into `docs/specs/composable-slot.md` and this plan into `docs/plans/composable-slot.md` in house form, with anchors `composable_slot.*`, deltas D1-D6 applied to the spec text, and Rohan's decisions recorded.
- Add the `head.map` entry in its own PR (`docs/plans/kit-in-programs.md:37`).
- Tell kit-in-programs (`docs/plans/kit-in-programs.md:35`, "Studio, Lab, Darkroom … their own Toggle still works") that the slot control is now `OnOff`. Their check changes.

---

## unitTask `composable_slot.plan.unittask`

**allowedFiles**
- U1: `berberine/widget-kit/src/{call.tsx,index.tsx}`, `berberine/shell/tests/{widget-kit-call,slot-mount}.spec.mjs`
- U2: `berberine/shell/src/slot/{parts.ts,library.ts}`, `berberine/shell/scripts/slot-catalog.ts`, `berberine/shell/package.json`, `berberine/shell/tests/slot-catalog.spec.mjs`
- U3: `berberine/widgets/src/composable/*`, `berberine/widgets/src/index.ts` (WidgetsService constructor + `apply` catalog load only), `berberine/widgets/{package.json,tsconfig.host.json}`, `pnpm-lock.yaml`, `berberine/widgets/tests/slot-*.spec.ts`, `berberine/mcp/widget/widget.d.ts`, `berberine/mcp/src/testrun-child.ts`, `tools/fixtures/slot-gate-widget.mjs`, `tools/widgets-test-gate.mjs` (one case)
- U4: `berberine/shell/src/slot/*`, `berberine/shell/{package.json,page.css}`, `berberine/mcp/src/page-gate.ts` (`ALLOWED` only), `berberine/shell/tests/slot-{frame,ports,recovery}.spec.mjs`, `tools/slot-page.mjs`
- U5: Claude's PR 483 branch: `berberine/mcp/src/design-guide.ts`, `berberine/mcp/src/index.ts` (`WIDGET_API_GUIDE` only), their tests
- U6: `~/berberine-widgets/{studio,darkroom,lab}/**`, the throwaway `*-rehearsal` clones, the three `u_widgets_state` rows (through the runtime, with exports in `$TMPDIR/deepwidgets-slot-widgets/`)
- U7: `docs/**`

**protectedAreas (do not touch)**
- `berberine/widgets/src/index.ts` `seed`, `add`, `register`, `buildRegistration`, `enqueue`, `stage`, `writeNow`, `stateSchema`, storage domain
- `berberine/mcp/src/creation.ts` (`runGates`, installer)
- `berberine/shell/src/ui/**` and `scripts/parts.ts`
- `berberine/mcp/src/library-guide.ts` text budget
- the TLA models
- `review-lens`
- `~/deepWidgets` checkout
- `mountWidget`/`main.tsx` template (useWidget is a non-goal)

**reuseChoice**
- lang-core `createParser`/`mergeStatements` (the page's own parser) instead of the hand-rolled `statements()`
- the `TimerService` mixin pattern for `ctx.slot`
- the `shellFile` resolve pattern and the `guide.ts` build-script pattern for the catalog
- the `host-stop.spec.ts` harness and `widgets-test-gate.mjs` for runtime and creation-path tests
- the existing `Ports`/`Guard`/Views moved, not rewritten

**rejectedShortcut + why**
1. **Migrate in `seed`:** TLA-covered step change, and the expired-mark cleanup writes old state back (Codex). The read-normalize + first-write path gives the same observable result with no step change.
2. **Migrate in `apply` via `ctx.widgets.update`:** during a replace it writes the nested shape through the old live version (`index.ts:1535,1934-1939`).
3. **Virtual module `berberine:slot` inlined into each bundle:** each widget freezes its own parser and catalog at install time, against "one shared copy".
4. **Validate with `parts.json`:** not a parser schema (D2).
5. **Text `replaceAll('Toggle(')`:** hits `MyToggle(` and string contents.
6. **Keep `Switch`:** collides with the planned kit entry (D1).

**verifyCommands:** per unit as listed above, plus for every unit `corepack pnpm run build:check` and `node tools/slop-check.mjs`. U3 adds `.agents/skills/widget-state-models/check.mjs`.

**recoveryPlan:**
- U1-U5: `git revert` of the unit's PR. Each is additive, and nothing persists data.
- U6: the backup restore described in U6. **Order rule:** U6 is reverted first if U3/U4 must be reverted.

## Notes `composable_slot.plan.notes`

- Merge waits for Rohan on every unit. Review fixes go in new commits (`docs/tasks/README.md:61`).
- Every new export has JSDoc, `.ts` relative imports, no new `as unknown` (`AGENTS.md:144,159,191`).
- Codex's points (#14) map to:
  - r10/r11: S4 stale rev → U3 "Stale edit". S5/S6 pointer loss → U4 S5/S6 rows. S10 rename/idempotence/first read → U3 S10 rows + rename scanner. Parity incl. nested Macro/Look + unknown actions → U0 fact 2 + U2 parity suite. Real creation path → U3 `widgets-test-gate` row. Seed request marks → U3 "one durable write" row.
  - r14: S4 parser diagnostics → U3 `validate`/`patch.ts` + "S4 parser diagnostics" row. S5 value ordering → `valuesRev` (D4) + U4 "S5 ordering" (a)-(e).
  - r16: S8 → U4 "S8 recovery" (`slot-recovery.spec.mjs`). S10/U6 → U6 steps 1, 2, 6, 7 (closed window, `get` against the oracle, clone rehearsal, scoped restore) + U3 "first write via `seen`". Test gate probe → U3 "Real creation path" (`probe`). Mark kinds → U3 "one durable write". Ordering → Order section (U5 needs U3 + U4), U0 standalone + stop conditions, U1 mutant (b).
  - r18: two-layer `Ports` → U4 `ports.ts` + "S5 ordering" (f). Stable instance → U4 S3 row (engine constructions).
  - Query-kind review (`Query("reset")` verified): kind check + action-map source → U3 `validate` + "S4 action kinds". No live renderer for invalid legacy drawings → U4 repair mode + its row.
- **Carried from U1/U2 (PRs 491, 490):**
  - U5 puts back three hand-written usage tips that the generated `partsGuide` drops, in the design guide (D6), not in part descriptions: Macro "the best part", Look "put two to four next to each other", Goal "only for a widget with readings".
  - U7 adds `useToolProvider` to the "Actions from a page" row of `CLAUDE.md`.
- **Finding for the PR (out of scope here):** outer programs have the same hole. `Query("<mutation>")` in any widget program runs a mutation on mount, because the channel and `/call` carry no kind (`channel.ts:94-106`). Filed for a separate unit. This plan closes it only for slot drawings.
