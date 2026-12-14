# Audit of component use in agent widgets `reuse_audit`

This audit answers [Ronitron007/berberine#369](https://github.com/Ronitron007/berberine/issues/369). It finds which components the agent widgets use, and why they skip the components that berberine supplies. The proposal is in `docs/specs/component-reuse.md` (`component_reuse`). The plan is in `docs/plans/component-reuse.md`.

The audit ran on 2026-12-14, on `main` at `c086928944`. Each count comes from a `grep` or a `wc` on the files (verified by a run), unless a line says "inferred".

## Terms `reuse_audit.terms`

| Term | Meaning |
|---|---|
| catalog part | A component of the set `shadcn-widgets@1` that a program can name, such as `Button(...)`. `berberine/shell/src/library.tsx:288` lists the 24 parts. |
| shell part | A React piece of `@berberine/shell/ui/<file>`, such as `Button` of `ui/button.tsx`. The folder has 17 files. |
| own component | A component that a widget page makes with `defineComponent`. |
| raw control | A `<button>`, `<input>`, `<select>`, or `<textarea>` element in a page file. |
| monolith | An own component that draws the whole widget. The program then holds only that component and one query. |

## The sources `reuse_audit.sources`

- The 9 agent widgets in `~/berberine-widgets/`: `ask`, `board`, `canvas3d`, `council`, `mulla-daily`, `music`, `portrait`, `tracker`, and `smoke-queue`. The folder `council.backup-2026-12-14` is a copy, and the audit skips it.

- Two more installed widgets of the desktop profile. The record `berberine-widget.json` of each one names its source folder. `codex-chess` comes from a Codex session. `health-compass` comes from `~/health/health-compass`.

- The seed widget `canvas` of `berberine/mcp/widget/seed/canvas/`, made in the same way as an agent widget.

- The guides: `widget_guide` with the modes `create` and `library` (called on 2026-12-14), `library_template`, and `berberine/mcp/src/library-guide.ts`.

- The page template `berberine/mcp/widget/template/page/`, and the page gates `berberine/mcp/src/page-gate.ts`.

## Counts for each widget `reuse_audit.counts`

| Widget | Own components | Base set | Catalog parts in the program | Shell part imports | Raw controls (button, input, select, textarea) | Lines of `styles.css` |
|---|---|---|---|---|---|---|
| `ask` | 1: `Inbox` | extends the shell set | `Card` | 0 | 9, 5, 0, 1 | 49 |
| `board` | 1: `Board` | `createLibrary`, no shell set | none | 0 | 15, 2, 3, 2 | 559 |
| `canvas3d` | 1: `Scene` | extends the shell set | `Card` | 0 | 1, 0, 0, 0 | 26 |
| `council` | 1: `Board` | extends the shell set | `Card` | 0 | 10, 0, 0, 2 | 97 |
| `mulla-daily` | 3: `TopBar`, `Story`, `AudioClip` | extends the shell set | `Card` | 0 | 10, 0, 0, 0 | 19 |
| `music` | 1: `Music` | extends the shell set | `Card` | 0 | 11, 0, 0, 0 | 223 |
| `portrait` | 1: `Board` | extends the shell set | `Card` | 0 | 0, 0, 0, 0 | 16 |
| `tracker` | 1: `Tracker` | `createLibrary`, no shell set | none | 0 | 21, 3, 0, 0 | 437 |
| `codex-chess` | 1: `ChessBoard` | extends the shell set | `Card` | 0 | 5, 0, 0, 0 | 143 |
| `health-compass` | 1: `HealthCompassBoard` | `createLibrary`, no shell set | none | 0 | 29, 7, 2, 2 | 832 |
| `smoke-queue` | none, no page | `shadcn-widgets@1` | 14 kinds, such as `Button`, `Select`, `Alert`, `Stat`, `List` | not applicable | 0 | none |

The totals for the 10 widgets with a page:

| Measure | Value |
|---|---|
| Shell part imports | 0 |
| Raw controls | 111 buttons, 17 inputs, 5 selects, 7 textareas |
| Widgets whose program is one monolith | 9 of 10. `mulla-daily` has 3 own components. |
| Widgets that drop the shell set | 3: `board`, `tracker`, `health-compass` |
| Catalog parts in the programs | `Card` only, in 7 programs |

## Findings `reuse_audit.findings`

### A page turns reuse off `reuse_audit.findings.cliff`

- The widget with no page, `smoke-queue`, uses 14 kinds of catalog parts and has no raw control. Each widget with a page uses 0 shell parts.

- Thus the agents use the supplied set well at the program layer. Reuse stops when an agent writes a page.

- An agent writes a page when the program can not hold the UI that it wants. Each page in the table is an app with local state: drafts, drag, keys, audio, a 3D scene, or a board. The program language holds only simple `$variables` (the create guide, section "Rules for $variables"). Thus the monolith is a fair choice. The loss is in the React layer under it (inferred).

### The guide does not teach the shell parts `reuse_audit.findings.guide`

- The library guide names the shell parts in one line (`berberine/mcp/src/library-guide.ts:48`). It gives one example path, `@berberine/shell/ui/button.tsx`. It does not list the 17 files, their exports, or their props.

- The example of "Define a component" draws a raw `<p>` (`library-guide.ts:61`). No example imports a shell part inside an own component.

- The spec `ui_sdk` decided this advice on 2026-12-01 (`ui_sdk.guide`, `docs/specs/ui-sdk.md:168`). The guide must advise the parts and list each file of `ui/`, made from the files. The unit `ui_sdk.guide` (`docs/plans/ui-sdk.md:13`) did not ship. It waits behind `ui_sdk.existing` and `ui_sdk.main_panel`.

- The spec `design` adds the same advice and four short rules (`design.agents`, `docs/specs/design.md:233`). The unit `design.guide` waits behind `ui_sdk.guide`.

### The template teaches the raw route `reuse_audit.findings.template`

- The example component `Note` of the template draws a raw `<p>` with Tailwind classes (`berberine/mcp/widget/template/page/library.tsx:16`).

- Each page in the table keeps the shape of the template: `widgetLibrary.extend` with one added component, or `createLibrary` with one component. No page has a second file that imports a shell part. Agents copy the template, so the template sets the route (inferred).

### Supplied pieces are missing or locked `reuse_audit.findings.gaps`

| Need in the pages | Count | What berberine gives today |
|---|---|---|
| Call one widget action from a React control, with its own wait and refusal | 3 copies: `board/page/board-context.tsx`, `health-compass/page/compass-context.tsx`, `tracker/page/call.tsx` | The shell has `CallProvider` and `useCall` in `berberine/shell/src/main-widget/call.tsx:60`, but does not export them. The `board` and `health-compass` copies are the same file with a new name. `tracker` copied the shell file. |
| Icons | `tracker/page/icons.tsx` draws 31 Lucide shapes by hand. Its comment says that a page can not import `lucide-react`. `music` and `council` draw their own SVG. | `lucide-react` 0.575.0 is a dependency of the shell. It is not on the import list of the page gates (`berberine/mcp/src/page-gate.ts:43`). |
| A multi-line text field | 7 raw textareas | No part in `ui/`. |
| Tabs and pill toggles | `council` (`cncl-tab`), `mulla-daily` (`tab()`), `music` (`scope-pill`) | `ui/tabs.tsx` exists, and the main panel uses it. The catalog has no `Tabs` entry. |
| A switch | Pages draw their own toggles (inferred from the class names) | `ui/switch.tsx` exists, and the main panel uses it. The catalog has no `Switch` entry. |

### Look and code cost `reuse_audit.findings.cost`

- The 10 pages hold 2,401 lines of `styles.css`. Most of these lines style raw controls (inferred from the class names, such as `ask-btn`, `cncl-btn`, `music-btn`, and `brnet-link`).

- Raw controls do not get the look of `design` or the key and focus behavior of UI SDK. Thus each page looks and acts in its own way. The three reasons of `ui_sdk.decisions` say why this matters: the same look, fewer bugs, less code.

### Gates `reuse_audit.findings.gates`

- The page gates do not see raw controls. `ui_sdk.decisions` and `design.agents` decided that no page gate refuses or warns for another UI library or for the design. This audit keeps that decision. The proposal uses the guide, the template, and the missing pieces, not a gate.

## What would make agents use the library `reuse_audit.levers`

The levers in order of cost, smallest first:

1. Ship the decided guide text of `ui_sdk.guide` and `design.agents` now. Do not wait for `ui_sdk.existing` and `ui_sdk.main_panel`, because the parts already exist.

2. Change the template and the guide example so that the own component composes shell parts.

3. Export the action-call helper of the shell.

4. Give icons to pages through the shell.

5. Add the missing parts: a Textarea, and catalog entries for `Tabs` and `Switch`.

6. Measure the counts of this audit with a script, so that the next audit is one command.

`component_reuse.use` turns these levers into units.

## Candidates for a shared set `reuse_audit.candidates`

These own pieces appear in more than one widget, or another widget could use them. They feed `component_reuse.promote`.

| Piece | Widgets | Tier in the proposal |
|---|---|---|
| Action-call context | `board`, `tracker`, `health-compass` | shipped, in `@berberine/widget-kit` |
| Lucide icon set | `tracker`, and each page with its own SVG | shipped, in `@berberine/shell` |
| Provider marks (simple-icons) | `council/page/icons.tsx` | shared |
| Audio clip player | `mulla-daily` (`AudioClip`) | shared |
| Code editor pane (CodeMirror) | `music` | shared, with the kit extras that it needs |
| Kanban lanes | `tracker/page/kanban.ts` | shared |
