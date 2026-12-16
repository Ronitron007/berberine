# Spike: Operating Widgets via OpenUI `setProgram`

- **Date:** 2026-12-17
- **Branch:** `rohan/spike-openui-setprogram` (off `origin/main` @ `df22602438`)
- **Related:** `agents-and-openui.md`, `docs/openui-two-way-widget.md`, `widget-kits-components.md`

## Short Answer

- **Live UI morphing via `setProgram` works and is ~1,000x faster than rebuilding [verified]:** `widget_set_program({ slug, text, patch: true })` backed by `@openuidev/lang-core`'s `mergeStatements` lands in **51.16 ms** end-to-end over HTTP MCP (and **0.84 ms p50 / 1.89 ms p95** inside the React renderer) while preserving unsaved user typing.
- **`setProgram` alone cannot overwrite form fields after user edits [verified]:** `@openuidev/lang-core` tracks a `pristine` set (`@openuidev/lang-core/dist/index.mjs:174009`). Once a user types into `$title`, later `setProgram` updates to `$title = "..."` are silently ignored.
- **Two-way form control already exists inside `@openuidev/react-lang@1.0.1` [verified]:** Wiring `initialState` overrides dirty fields immediately, and wiring `onStateUpdate` exposes unsaved typing before Save. `berberine/widget-kit/src/index.tsx:309` currently passes neither prop.
- **Scope boundary [verified]:** `setProgram` only controls components in the OpenUI program tree (`shadcn-widgets@1` or `widgetLibrary.extend(...)`), never nested HTML inside opaque React components.

## Verified Evidence

### 1. Real OpenUI `<Renderer>` Experiments (`berberine/shell/tests/openui-setprogram-spike.spec.mjs`)
Run: `./node_modules/.bin/vitest run --root berberine/shell tests/openui-setprogram-spike.spec.mjs` — **4/4 passed (163 ms), zero OpenUI mocks**.

| Test | Measured Result |
|---|---|
| Exp 1A — Pristine `$title` updated via `mergeStatements` + `setProgram` | DOM `<input>` updated to `"Agent draft"`; Save sent `{ title: "Agent draft" }` |
| Exp 1B — Dirty `$title` after user input | DOM `<input>` stayed `"User unsaved draft"` (`setProgram` silently ignored) |
| Exp 1C — `initialState` override on dirty `$title` | DOM `<input>` immediately updated to `"Agent forced via initialState"` |
| Exp 1D — `onStateUpdate` draft capture | Immediately fired with `{ $title: "User unsaved draft" }` without clicking Save |
| Exp 2 — User draft survival during UI morph (`Alert` + `Stat` injected) | New components rendered live; `<input>` kept `"Keep my half-typed notes!"` |
| Exp 3 — 50 consecutive `mergeStatements` live patches + syntax error recovery | `p50 = 0.84 ms`, `p95 = 1.89 ms`; `parser:unknown-component` caught cleanly and recovered |
| Exp 4 — Dynamic `library.prompt()` sizing & speed | 8 parts: 2,206 words (0.33 ms) · 24 parts: 2,709 words (1.26 ms) · `extend([AnnotationBoard])`: auto-included · 96 parts: 4,149 words (2.70 ms) |

### 2. Real Berberine Host + MCP Prototype (`docs/spikes/widgets-openui-setprogram.mjs`)
Run: `node docs/spikes/widgets-openui-setprogram.mjs` — **8/8 passed** against a real CLI Host (`web` profile) and `@modelcontextprotocol/client`:

- `widget_describe` returns live `program` text (`len=149`, `programRev=1`).
- `widget_set_program({ patch: true })` merges via `mergeStatements`, bumps `programRev` (`51.16 ms`), serves immediately on `GET /api/widgets/sample/program`, and logs `{ kind: "program", by: agentId }` in `widget_changes`.
- `widget_set_program({ patch: false })` restores full program cleanly.
- Whitespace-only text returns `bad-request`; `main` returns `unknown-widget`.

## Scoped Implementation Plan

### Phase 1 — Live Program Read & Patch over MCP (Prototyped on this branch)
- `berberine/widgets/src/index.ts`: expose `getProgram(slug)` on `WidgetsService` and `Runtime`.
- `berberine/mcp/src/index.ts`: include `program` in `widget_describe`; add `widget_set_program({ slug, text, patch? })` with `mergeStatements`.
- Remaining for `main`: mode decision (`interact` vs `create`), update `tools/widgets-mcp.mjs` tool list and `interact-guide.ts`, optional server-side OpenUI parse check before persisting, and desktop smoke verification via `smoke-queue`.

### Phase 2 — Two-Way Page `$variable` Control (Scoped)
- `berberine/widget-kit/src/{channel.ts,index.tsx}`: wire `onStateUpdate` (debounced `POST /api/widgets/<slug>/page-state`) and `initialState` (driven by SSE `page-state` frame).
- `berberine/widgets/src/index.ts`: ephemeral in-memory `pageState` per slug (`getPageState` / `setPageState`) + HTTP route + SSE frame.
- `berberine/mcp/src/index.ts`: return `pageState` in `widget_describe` and add `widget_set_fields({ slug, fields })`.

### Phase 3 — Dynamic Per-Widget Component Instructions (Scoped)
- Emit compact component signatures from `library.prompt()` (or Ask-First `kit_match` subset) at `page-build` time so interacting agents know custom `defineComponent`s without loading a 96-part dump.
