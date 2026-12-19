# Official Composable Slot (`composable_slot`) — Specification v3

**Status:** Draft v3 (19 December 2026) · **Lead:** Gemini 4 Neon · **Reviewer:** Hermes (`agent-board #6`, `spec-board #35`)
**Direction:** [slot-spec-direction.md](/Users/rohanmalik/berberine-widgets/slot-spec-direction.md) · **Spike:** [composable-slots-and-root-spike.md](/Users/rohanmalik/berberine-widgets/composable-slots-and-root-spike.md)

---

## 1. Purpose & Guiding Principle

A **composable slot** is a self-contained region inside a React widget page where an agent draws and swaps OpenUI controls at runtime without rebuilding, reinstalling, or interrupting the widget's fixed engine (audio synth, WebGL canvas, physics or financial simulation).

> **The engine stays. The controls change.**

Core invariants:
1. **Mount-agnostic:** `<Slot>` uses only what the kit gives every page (host action connection, change count, and its own props/data). It never reads anything from an outer OpenUI `<Renderer.Root>` or a custom `ProviderContext` in `child.tsx`. If `mountReactWidget` / `useWidget()` lands tomorrow, the `<Slot>` contract does not change.
2. **Host owns the truth:** Port values, readings, drawings, active tab, revisions, and seen errors live in host widget state. A page remount or host restart loses nothing.
3. **One slot in v1, `id`-ready for later:** v1 renders one slot per widget (`id = "main"`), while both the stored state and the action wire contract are keyed by slot `id` so adding a second slot later requires zero state migration or contract break.
4. **Host validates before paint:** Every `draw` and `edit` is parsed and validated on the host using the exact same OpenUI parser version and part schemas as the page—bad syntax, unknown components, unknown actions, or invalid port IDs are refused before reaching the page.
5. **Fault-isolated:** A broken control inside `<Slot>` never stops or unmounts the fixed engine, and recovers automatically on the next valid `draw` or host restart.

---

## 2. Explicit Non-Goals & Anti-Goals

### Non-Goals (Out of Scope for v1)
- **No `mountReactWidget` / `useWidget()` or optional `def.program`:** Deferred to its own TLA-checked spec after the buildathon (touches `programRev = -1` recovery, `BuiltInSeed.tla` / `WidgetInstall.tla`, and the `''` failure sentinel). v1 only guarantees `<Slot>` has zero dependency on the outer `<Renderer.Root>`.
- **No two-way form draft bridge (`onStateUpdate` / `initialState`) in v1:** Deferred to **v2**. When v2 adds drafts, **the user's typing wins**: the agent may read unsaved input and fill untouched fields, never overwrite a field the user is actively typing in. (Draft behavior on agent redraw—keep by field name, drop, or tie to drawing rev—remains open for v2.)
- **No multiple concurrent slots in v1 UI:** A widget renders at most one `<SlotFrame>` in v1 (`id = "main"`). Side-by-side comparison uses `Compare` or one slot drawing two options.
- **No top-level `widget_set_program` MCP tool:** That belongs to pure-program widgets (`blank`, `smoke-queue`). `<Slot>` uses normal host state and actions.
- **No migration of `review-lens`:** Validation targets are `studio`, `darkroom`, and `lab`.

### Anti-Goals (Must Never Happen)
- Never hand-roll a second OpenUI parser on the host that can disagree with the page renderer.
- Never hardcode a separate list of port-taking component names on the host that can drift from the page's slot controls.
- Never require a widget author to copy-paste `slot/` source files into their widget folder or wrap `child.tsx` in a custom `ProviderContext`.
- Never recommend adding a `<Slot>` to simple CRUD widgets, notes, boards, settings, or fixed dashboards.

---

## 3. Observable Contract

### 3.1 Widget State Contract (Multi-Slot Ready)

Host state separates widget-level engine state from per-slot state:

```ts
{
  values: Record<string, number | boolean | string | number[]>,
  readings?: Record<string, string>,
  slots: {
    [slotId: string]: {
      drawings: Array<{ name: string; text: string; before: Values; validated?: boolean; validationErrors?: string[] }>, // capped at 6
      open: string,
      rev: number,
      seen: { rev: number; errors: string[] }
    }
  }
}
```

- In v1, `slots` contains `{ main: ... }`.
- `values`, `readings`, `set`, and `measured` are widget-level (shared by the fixed engine and the slot).
- `<Slot id="main">` / `<SlotFrame id="main">` read `data.slots[id]` (defaulting `id` to `"main"`).

### 3.2 Host Runtime & Actions

The host runtime provides the slot helper directly (matching how `berberine:widget` is provided—no arbitrary runtime imports in widget host bundles), guaranteeing one shared copy of the OpenUI parser and part schemas across host and page.

Actions exposed to agents and the page:
- **Widget-level:** `get`, `guide`, `set({ values })`, `measured({ readings })`.
- **Slot-scoped** (all accept optional `slot?: string`, defaulting to `"main"`; an undeclared `slot` id is refused with the list of declared slot ids):
  - `draw({ name, screen, slot? })`: Validates `screen` on the host; on success stores drawing (recording `before: state.values`), sets `open = name`, increments `slots[id].rev`, returns `{ rev, validated: true }`.
  - `edit({ change, slot? })`: Preloads parser/schemas if needed, then merges `change` into the drawing that was open at start, validates the **merged** full program, and writes in **one atomic state update** (zero `await` between check and write). If `open` or `draw` switched the open drawing before the update ran, `edit` is refused with the current open drawing name and writes nothing.
  - `open({ name, slot? })`, `drop({ name, slot? })`: Switch or remove saved drawings.
  - `seen({ rev, errors, slot? })`: Page reports runtime/render errors for `rev`.
  - `look({ slot? })`: Returns `{ open, validated, shown, errors, readings, values }`. `validated` reflects host validation of the open drawing (true for all new draws/edits; honest `false` + `validationErrors` if a legacy migrated drawing failed validation); `shown` reflects whether the page has painted and acknowledged the current `rev` (`seen.rev === rev`).

### 3.3 Slot Controls & Kit Compatibility

Inside `<Slot>`, agents may draw any `widgetLibrary` / `kit-in-programs` component plus the **10 continuous/creative slot controls** (each defined by a single schema-only definition—zod + port-prop marker, zero React—shared by the host validator and page renderer):

- `Knob(port, label?, min?, max?)`
- `Fader(port, label?, min?, max?)`
- `Pad(portX, portY, [left, right, bottom, top]?)`
- `Switch(port, label?)` *(renamed from `Toggle` to avoid signature collision with `kit_in_programs` `Toggle`)*
- `Choice(port, label?)`
- `Roll(port, label?)`
- `Macro(label, [{ port, from, to }, ...], hint?)`
- `Look(label, { port: value, ... }, hint?)`
- `Compare(label?)`
- `Goal(label, reading, is)`

### 3.4 Agent Guide Rubric (When to Use a Slot)

The library guide instructs agents to add a composable `<Slot>` **only when at least 3 of 4 signals hold**:
1. Fixed continuous or rich engine (audio, WebGL, physics/finance simulation, interactive canvas).
2. Large parameter or question space that shouldn't be dumped on screen at once.
3. Request-dependent controls synthesized from plain English (`Macro`, `Look`, `Compare`, `Goal`).
4. 60fps direct manipulation beats chat round-trips.

Otherwise, skip `<Slot>` and build a normal kit page or pure-program widget.

---

## 4. Numbered Scenarios & Acceptance Checks

| ID | Scenario | User / Agent Observable Behavior | Counterexample That Must Fail |
|---|---|---|---|
| **S1** | **Mount-agnostic `<Slot>`** | Mounting `<SlotFrame>` inside the kit's exported connection + change-count providers (with **no outer `<Renderer.Root>`** and **no `ProviderContext`**) renders controls and executes `set`, `open`, `drop`, and `seen` identically to a standard widget page. | `<SlotFrame>` throwing or returning null actions when mounted without an outer `<Renderer.Root>`. |
| **S2** | **Slot `id` contract (state + wire)** | State is stored under `slots.main`. Calling `draw`, `edit`, `open`, `drop`, `look`, `seen` without `slot` targets `"main"`; passing `slot: "main"` succeeds; passing `slot: "other"` is refused with the declared slot list (`["main"]`). | Flat top-level `drawings`/`open`/`slotRev` in state, or silently writing `slot: "other"` into `"main"`. |
| **S3** | **Live engine isolation** | Calling `draw` 10 times in sequence swaps slot controls and increments `slots.main.rev` while a sibling fixed component's `useEffect` / `requestAnimationFrame` counter never unmounts or resets. | Remounting the outer page or interrupting the sibling engine when `slots.main.rev` changes. |
| **S4** | **Host-side pre-validation & atomic `edit`** | Using the version-locked `@openuidev/lang-core` parser, shared part schemas, shell `parts.json` catalog, and the widget's declared actions: `draw` and merged `edit` reject (a) syntax errors / missing `root`, (b) unknown component names, (c) unknown port IDs in any port-marked prop, and (d) unknown `Query`/`Mutation` action names—leaving `slots.main` and `rev` unchanged. For `edit`, merge + validation + write execute atomically with no `await` between check and write, keyed to the drawing open when `edit` started; if `open(B)` or `draw(B)` switched the open drawing concurrently, `edit` is refused with the current open name and `B` is untouched. | Hand-rolling bracket checks, validating only the `edit` fragment instead of merged text, bumping `rev` on invalid input, or letting a paused `edit` overwrite a different open drawing `B`. |
| **S5** | **60fps drag hold invariant** | While the user drags a continuous control (`hold` + `live`), the engine receives synchronous updates with zero host round-trip; a stale host `sync` during the drag does **not** snap the port back; on release, `commit` calls `set` once and releases the hold even if `set` rejects. | Snapping a held port back to stale host data mid-drag, or leaking `held` when `set` rejects. |
| **S6** | **`Compare` peek without save** | Holding `Compare` applies `drawing.before` to the live engine immediately; releasing restores the current edited values; **zero** `set` mutations are sent. | Calling `set` on `Compare` press or permanently overwriting saved port values. |
| **S7** | **Fault containment & honest `look`** | (a) A throwing component inside `<Slot>` renders an inline error in the slot, reports via `seen`, leaves the fixed engine running, and clears automatically on the next valid `draw`. (b) Calling `look` after a valid `draw` to a hidden/closed window returns `validated: true, shown: false, errors: []` so the agent does not hang waiting for a paint; for a migrated drawing that failed validation, `look` honestly returns `validated: false` with its errors. | Crashing the whole widget window on a slot render error, omitting `validated`, or reporting `validated: true` on an invalid migrated drawing. |
| **S8** | **Crash recovery (`programRev -1`)** | After a host restart / `hello` recovery (`programRev: -1` → normal `hello`), `<SlotFrame>` automatically re-renders the stored `slots.main.open` drawing with no agent intervention (`seen` stays keyed by `rev`). | Showing an empty slot after host restart or losing the stored open drawing. |
| **S9** | **Real widget migration (`studio`, `darkroom`, `lab`)** | Migrating `studio`, `darkroom`, and `lab` off their copied `slot/` folders and `ProviderContext` onto the official runtime host helper + page `<SlotFrame>` (using `Switch` instead of `Toggle`) passes all 7 install gates with zero slot-related warnings, renders cleanly at 320px, and keeps `studio`'s audio running uninterrupted across slot swaps. | Page-gate refusing the official slot import, `Switch`/`Toggle` ambiguity, or audio/canvas interruption on `draw`. |
| **S10** | **One-time flat-state & `Toggle` migration** | On first load of a migrated widget with legacy flat state (`drawings`, `open`, `slotRev`, `seen` at top level), the host atomically moves them into `slots.main` (`slotRev` → `rev`) in one write while preserving `values` and `readings`, rewrites legacy `Toggle(` calls to `Switch(` in stored drawings, and validates each migrated drawing (marking invalid ones `validated: false` with errors so `look` is honest). Already-nested state is untouched, so migration runs at most once. | Dropping saved drawings/values on upgrade, breaking stored `Toggle("bassOn")` drawings on render or `edit`, or re-running migration on every load. |

---

## 5. Implementation Plan Handoff Notes

Module layout, export paths (e.g., `berberine:slot` vs `ctx.slot`, `ChangeProvider` export from `@berberine/widget-kit`, `@berberine/shell/slot` page-gate allowlist, shared schema-only slot part definitions), and creation-gate updates will be detailed in the unit implementation plan once Spec v2 is approved on `spec-board #35`.
