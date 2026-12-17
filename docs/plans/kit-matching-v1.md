# Kit Matching v1 (MVP) Implementation Plan (v2.1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan unit-by-unit. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two runtime-switchable Kit Matching mechanisms (`Ask first` and `Scan at install`) driven from a single source of truth in `berberine/shell/src/ui/*.tsx` -> `dist/parts.json`, exposed in the desktop Settings tab (never `berberine_modes`), with host-side A/B JSONL metrics and zero regressions when `kitMatching` is absent.

**Architecture:** `berberine/shell/scripts/parts.ts` compiles `@match-words`, `@match-rule` (strict 6-key grammar), and `@match-none` (alongside PR 465's `@program`) from all 49 exported `src/ui/*.tsx` files into `dist/parts.json` (stripping `@match-*` from emitted `.d.ts` `parts`). `@berberine/mcp` consumes `dist/parts.json` through focused sibling modules (`settings-service.ts`, `kit-matching-settings.ts`, `kit-search.ts`, `kit-scan.ts`, `kit-metrics.ts`, `kit-tools.ts`) keeping `index.ts`, `buildServer`, and `apply` well below `slop-check` ceilings. The desktop Settings tab adds a new `berberine/shell/src/main-widget/kit-matching.tsx` (leaving `settings.tsx` at 506/506 untouched) wired through `berberine/widget-main/src/index.ts`.

**Tech Stack:** TypeScript 6.0.3 (already in `@berberine/mcp`), Zod 4.6.6, Node.js 24, Vitest (`--root berberine/mcp` and `--root berberine/shell`), Vite / tsc (`build:artifacts` + `build:check`), React 19. Zero new npm dependencies.

**Spec:** `docs/specs/kit-matching.md` (v3.1, approved by Operator on `Spec Board #34`, base `origin/main` @ `913667a0af` — PR 460 already merged).  
**Plan Revision:** v2.1 — resolves all 15 findings (`#15`–`#29`) from Claude Opus 5.5 Plan Review Rounds 1 & 2 (`Spec Board #34`, `board #39` replies `#143` & `#146`).

---

## Landing Order & PR Map (One Unit = One Branch = One PR)

Per repository workflow rules (`CLAUDE.md`): spec & plan land in a docs PR before code; each code unit ships on its own `rohan/*` branch with a failing-first check, a mutant check, a fresh Opus code review, and **"Merge waits for Rohan"**; final spec doc updates land in a separate docs PR.

| Order | PR / Unit | Branch | Depends On | Files Scope |
|---|---|---|---|---|
| 0 | **Docs PR 0:** Commit Spec v3.1 & Plan v2 | `rohan/kit-matching-docs` | Operator Plan approval | `docs/specs/kit-matching.md`, `docs/plans/kit-matching-v1.md` |
| 1 | **Unit 1:** Pure search & AST scan modules | `rohan/kit-matching-search-scan` | PR 0 *(no overlap with PRs 460/461/465)* | `berberine/mcp/src/{kit-types.ts,kit-search.ts,kit-scan.ts}`, `berberine/mcp/tsconfig.host.json`, `berberine/mcp/tests/{kit-search,kit-scan}.test.ts` |
| 2 | **Unit 2:** Single-source metadata in `parts.ts` + 49 `src/ui/*.tsx` + real-parts test | `rohan/kit-matching-parts` | **PR 465 (`rohan/programs-base`)** + **Unit 1** + PR 0 | `berberine/shell/scripts/parts.ts`, 49 `berberine/shell/src/ui/*.tsx`, `berberine/shell/tests/parts-guide.spec.mjs`, `berberine/mcp/tests/kit-real-parts.test.ts` |
| 3 | **Unit 3:** Extract `settings-service.ts` + add `kitMatching` settings API | `rohan/kit-matching-settings` | **PR 461** *(PR 460 already merged @ `913667a0af`)* + PR 0 | `berberine/mcp/src/{settings-service.ts,kit-matching-settings.ts,index.ts}`, `berberine/mcp/tsconfig.host.json`, `berberine/mcp/tests/kit-matching-settings.test.ts` |
| 4 | **Unit 4:** Host MCP wiring, Version A/B zero-leak & A/B JSONL metrics | `rohan/kit-matching-mcp` | Units 1, 2, 3 | `berberine/mcp/src/{kit-metrics.ts,kit-tools.ts,library-guide.ts,index.ts}`, `berberine/mcp/tsconfig.host.json`, `berberine/mcp/tests/kit-metrics.test.ts`, `tools/widgets-kit-matching.mjs` |
| 5 | **Unit 5:** Desktop Settings tab `KitMatching` section + host check | `rohan/kit-matching-ui` | Unit 3 | `berberine/widget-main/src/index.ts`, `berberine/shell/src/main-widget/{schema.ts,kit-matching.tsx,library.tsx}`, `berberine/shell/tests/{kit-matching-view,main-widget-program}.spec.mjs`, `tools/widgets-kit-matching-main.mjs` |
| 6 | **Docs PR 6:** Update 3 prior spec anchors | `rohan/kit-matching-spec-updates` | Units 4 & 5 | `docs/specs/{agent-library.md,component-reuse.md,ui-sdk.md}` |

> **App & Host Runs Gate:** Any command that launches a live desktop app or host process (including `tools/widgets-kit-matching.mjs`, `tools/widgets-kit-matching-main.mjs`, `tools/widgets-mcp.mjs`, `WIDGETS_CREATE_DESKTOP=0 node tools/widgets-create.mjs`, `tools/widgets-main.mjs`, or any desktop smoke) **waits for Rohan's go-ahead and a `smoke-queue` ticket** per `CLAUDE.md`. Unit vitest runs, `build:artifacts`, `build:check`, and `slop-check` run without launching the app.

---

## Global Constraints

- **Zero new npm runtime dependencies:** Use existing `typescript` (`^6.0.3`) and `zod` (`4.6.6`) in `@berberine/mcp`.
- **Single source of truth (49 exported parts):** 23 parts with `@match-rule` + 26 parts with `@match-none` = 49 exported `src/ui/*.tsx` files (excluding `@internal` `closable-tabs-item.tsx`). Zero hardcoded per-part synonyms or AST rules in `berberine/mcp`.
- **Absent-key compatibility:** When `kitMatching` keys are absent (`undefined`) in `$DSH_HOME/berberine/settings.json`, preserve today's exact behavior (full `PARTS` list in `widget_guide(mode: "library")`, `library_template({ slug })` needs no brief, no `kitHints`, no metrics log write).
- **Settings isolation (`one_turn`):** `Ask first` and `Scan at install` are NEVER added to `MODES` or `berberine_modes`. `McpSettingsService` (moved cleanly into `settings-service.ts`) is the ONLY writer of `$DSH_HOME/berberine/settings.json`.
- **Non-blocking post-gate scan (`honest_failure`):** `kitHints` NEVER fails `widget_install`/`widget_reload`, NEVER changes the 7 gates, NEVER enters `page-build` warnings or `logFence`, and NEVER duplicates into flat `warnings[]`. A failed metrics file write logs one warning via `ctx.logger.warn` and still returns the passing install/reload result.
- **Slop-check & build hygiene (run on EVERY unit before commit):**
  - Every new file `<= 400` lines, every function `<= 80` lines, zero `as any` / `as unknown`, zero empty catches, zero module-level mutable singletons.
  - Every new `berberine/mcp/src/*.ts` file is added to `berberine/mcp/tsconfig.host.json` `files`.
  - Always build with `corepack pnpm run build:artifacts && corepack pnpm run build:check` (never `run bundle` alone, which reads stale `lib/types`).
  - Run unit tests with `corepack pnpm exec vitest run --root berberine/mcp` or `corepack pnpm exec vitest run --root berberine/shell` (root `vitest.config.ts` excludes `berberine/`).
  - Run `node tools/slop-check.mjs` on every unit with zero baseline increases.
- **No Core ML / no paid LLM / no codemods / no shipping default picked.**

---

## Review Focus

Five implied failure modes outside the happy path, each pinned by a test in its owning unit:

1. **Direct on-disk edit or malformed `kitMatching` in `settings.json`:** Reading `kitMatching` on every `/mcp` request reflects on-disk toggles immediately and resets the A/B run tracker via switch comparison (no listener needed); malformed `kitMatching` refuses writes with `settings-unreadable` and falls back to absent-key behavior on MCP reads without crashing. *(Unit 3 & Unit 4.)*
2. **Stale/late switch response (`late_result` + `moving_target`):** Out-of-order responses in `KitMatchingView` never clobber a newer toggle, and both rows stay fixed in place with switches disabled while `busy`. *(Unit 5.)*
3. **Oversized `.js` asset vs. oversized `.tsx` file (`S4`):** A 1.4 MB vendor `.js` file alongside normal `.tsx` files still scans cleanly; a >1 MB `.tsx` file skips scanning with `kitHintsSkipped` and still installs `ok: true`. *(Unit 1.)*
4. **Dynamic JSX attributes & nested containers (`S2`, Section 3):** `<input>` with omitted `type` matches `input.tsx`; `<input type="file">`, `<input type={kind}>`, and `<input {...props}>` produce NO `input.tsx` hint; `<form>` without `<textarea>` still hints `button.tsx`; `<form>` with `<textarea>` + `<button>` emits ONLY `composer.tsx`; `<div role="group">{items.map(x => <button key={x}>{x}</button>)}</div>` emits ONLY `segmented-control.tsx`. *(Unit 1.)*
5. **Version B total zero-leak (`S8`) + S7 size budget + metrics failure resilience:** When `askFirst === false`, the full `tools/list` JSON for `widget_guide` & `library_template` AND the full `widget_guide(mode: "library")` text contain ZERO matches for `/\b(parts|brief|needs)\b/i` (and `parts` is omitted from the schema); in Version A, names-only guide + 5-need brief answer is shorter than legacy full guide + 5 `parts` lookups (types sent for #1 match only, deduplicated); a failing metrics append still returns a passing install with one `ctx.logger.warn`. *(Unit 4.)*

---

## Units

### Unit 1: Pure BM25 Search & TypeScript AST Scanner (`rohan/kit-matching-search-scan`)

*Depends on PR 0 only (zero overlap with PRs 460, 461, 465; uses a fixture `PartsCatalog` until Unit 2 merges).*

**Files:**
- Create: `berberine/mcp/src/kit-types.ts` (shared `CompiledRule`, `PartMeta`, `PartsCatalog` types)
- Create: `berberine/mcp/src/kit-search.ts` (`<= 220` lines)
- Create: `berberine/mcp/src/kit-scan.ts` (`<= 320` lines)
- Modify: `berberine/mcp/tsconfig.host.json` (add `src/kit-types.ts`, `src/kit-search.ts`, `src/kit-scan.ts` to `files`)
- Create: `berberine/mcp/tests/kit-search.test.ts`
- Create: `berberine/mcp/tests/kit-scan.test.ts`

**Interfaces:**
- Consumes: `PartsCatalog` shape (`{ index, parts, meta }` compiled by Unit 2 in `dist/parts.json`), `typescript` (`ts.createSourceFile`).
- Produces:
  ```ts
  // kit-types.ts
  export interface CompiledRule {
    tag?: string
    type?: { allow?: string[]; exclude?: string[] }
    role?: string[]
    attr?: { present?: string[]; absent?: string[] }
    hasChild?: Array<{ kind: 'tag' | 'role'; value: string }>
    notInside?: Array<{ kind: 'tag' | 'role'; value: string }>
  }
  export interface ProgramEntryMeta { entry: string; signature: string }
  export interface PartMeta {
    name: string
    exports: string[]
    purpose: string
    matchWords: string[]
    rules: CompiledRule[]
    matchNone?: string
    program: ProgramEntryMeta[] // [] when @program is none: or later:
  }
  export interface PartsCatalog {
    index: string
    parts: Record<string, string>
    meta: Record<string, PartMeta>
  }

  // kit-search.ts
  export interface ComponentBrief { summary: string; needs: string[] }
  export interface PrimaryPartMatch { part: string; purpose: string; importPath: string; props?: string; score: number }
  export interface BriefMatchResponse {
    results: Array<{
      need: string
      best?: PrimaryPartMatch               // props included once across the whole response
      alternatives: Array<{ part: string; purpose: string; importPath: string }>
      note?: string                         // "no part fits, make your own" when best is undefined
    }>
    sharedProps: Record<string, string>     // deduplicated .d.ts keyed by @berberine/shell/ui/<part>.tsx
  }
  export interface ProgramNeedResult {
    need: string
    matches: Array<{ part: string; purpose: string; entry: string; signature: string; score: number }>
    note?: string
  }
  export function matchBrief(brief: ComponentBrief, catalog: PartsCatalog, maxAlternatives?: number): BriefMatchResponse
  export function matchProgramNeeds(needs: readonly string[], catalog: PartsCatalog, topK?: number): ProgramNeedResult[]

  // kit-scan.ts
  export interface KitHint { found: string; use: string; places: string[] }
  export interface PageScanResult {
    hints: KitHint[]
    skipped?: string
    kitPartsImported: string[]
    rawControls: { count: number; kinds: string[] }
  }
  export const MAX_TSX_BYTES = 1_048_576
  export function scanWidgetPage(widgetDir: string, loadCatalog: () => Promise<PartsCatalog>): Promise<PageScanResult>
  ```

- [ ] **Step 1: Write failing unit tests `berberine/mcp/tests/kit-search.test.ts` and `kit-scan.test.ts`**
  - `kit-search.test.ts`: fixture catalog covering all 49 parts (with realistic `.d.ts` sizes and `@program` entries including `Stat(label, value, ...)` and `program: []` for `none:`/`later:` parts):
    1. All 5 S7 queries rank #1 (`"file tabs with rename"` -> `closable-tabs`, `"audio scrubber"` -> `player-bar`, `"code editor"` -> `code-editor`, `"date picker"` -> `date-picker`, `"confirmation button"` -> `confirm-button`).
    2. `"3d webgl shader graph"` -> `best: undefined`, `alternatives: []`, `note: "no part fits, make your own"`.
    3. Size & dedup check (Finding `#21`): 5-need brief puts `.d.ts` props ONLY in `sharedProps` for each unique #1 match (never for runner-ups, never duplicated when two needs hit the same #1 part).
    4. Synthetic `foo` part in `catalog.meta` matches immediately (S9).
    5. `matchProgramNeeds(["a key number"], catalog)` returns `Stat` with its signature; parts with `program: []` (`none:` / `later:`) never appear.
  - `kit-scan.test.ts`:
    1. All 23 rule rows from Spec Section 3 match their exact `use` part (using fixture `meta` matching Spec Section 3).
    2. `<input>` with omitted `type` -> `input.tsx`; `<input type="file">`, `<input type={kind}>`, `<input {...props}>` -> NO `input.tsx` hint (Finding `#25`).
    3. `<form><input /><button>Save</button></form>` (no `<textarea>`) -> emits `input.tsx` and `button.tsx`; `<form><textarea /><button>Send</button></form>` -> emits ONLY `composer.tsx` (container suppression silences inner `textarea`/`button`).
    4. `<div role="group">{items.map(x => <button key={x}>{x}</button>)}</div>` -> emits ONLY `segmented-control.tsx`; `<div role="tablist"><button role="tab">A</button></div>` -> emits ONLY `tabs.tsx` (via `button.tsx`'s `notInside=role:tablist`, zero hardcoded tablist code in `kit-scan.ts`).
    5. Copied kit parts (`data-slot="button"`, `data-brne="button"`, `buttonVariants`) silent for `button.tsx`; unrelated `data-brne="custom"` still hints; comments/strings produce 0 hints.
    6. Grouped `{ found, use, places[] }` with >12 hints never truncates any part kind; `kitPartsImported` extracts `@berberine/shell/ui/*`.
    7. S4 failure & size safety: throwing `loadCatalog` -> `skipped`; >1 MB `.tsx` -> `skipped`; >1.4 MB vendor `.js` alongside normal `.tsx` -> scans cleanly with `skipped === undefined`.
    8. S5 precision bar: labelled fixture corpus yields `wrongHints / totalHints <= 0.10`.

- [ ] **Step 2: Run tests to verify they fail for the right reason**
  Run: `corepack pnpm exec vitest run --root berberine/mcp tests/kit-search.test.ts tests/kit-scan.test.ts`
  Expected: FAIL (>0 tests discovered, failing on missing modules).

- [ ] **Step 3: Implement `kit-types.ts`, `kit-search.ts`, `kit-scan.ts`, and update `berberine/mcp/tsconfig.host.json`**
  - `kit-search.ts`: BM25 (`k1 = 1.2`, `b = 0.75`) over `name`/`exports` (3x), `matchWords` (2x), `purpose` (1x) with stop-word filtering, simple plural trimming, `MIN_SCORE` threshold, and deduplicated `sharedProps` for #1 matches only.
  - `kit-scan.ts`: pure rule evaluator driven 100% by `catalog.meta[name].rules`. Expression attributes (`type={kind}`) and spreads (`{...props}`) treat constrained attributes as unknown (no match). Container suppression derives owned child tags ONLY from the matched rule's own `hasChild` entries (no hardcoded part names like `tablist`). Entire scan wrapped in outermost `try/catch` returning `skipped`.

- [ ] **Step 4: Run tests, mutant check, build, and slop-check**
  - **Mutant check (`test_can_fail`):** Temporarily treat `type={kind}` as `"text"` in `kit-scan.ts` and include full props for alternatives in `kit-search.ts`; verify both tests fail, then revert.
  - Run:
    ```bash
    corepack pnpm exec vitest run --root berberine/mcp tests/kit-search.test.ts tests/kit-scan.test.ts
    corepack pnpm run build:artifacts
    corepack pnpm run build:check
    node tools/slop-check.mjs
    ```
  - Expected: All PASS, 0 slop-check violations.

- [ ] **Step 5: Commit, push `rohan/kit-matching-search-scan`, open PR -> Fresh Opus review -> Merge waits for Rohan.**

---

### Unit 2: Single-Source Metadata in `parts.ts` & 49 `src/ui/*.tsx` + Real `parts.json` Verification (`rohan/kit-matching-parts`)

*Depends on **PR 465 (`rohan/programs-base`)** AND **Unit 1** (`kit-search.ts` & `kit-scan.ts`) landing on `main` first (so we reuse PR 465's `commentOf`, `programProblem`, and `widgetLibrary` import without comment collisions AND verify real compiled `dist/parts.json` tags end-to-end with zero host run).*

**Files:**
- Modify: `berberine/shell/scripts/parts.ts`
- Modify: 49 exported `berberine/shell/src/ui/*.tsx` files (skip `@internal` `closable-tabs-item.tsx`)
- Modify: `berberine/shell/tests/parts-guide.spec.mjs`
- Create: `berberine/mcp/tests/kit-real-parts.test.ts` (Finding `#29` — runs S1, S2, S5, and S7 against the real built `berberine/shell/dist/parts.json`!)

**Interfaces:**
- Consumes: PR 465's `commentOf`, `programProblem`, `widgetLibrary` in `berberine/shell/scripts/parts.ts`.
- Produces: `berberine/shell/dist/parts.json` conforming to `PartsCatalog` (`{ index, parts, meta }`) from Unit 1, with `parts[name]` stripped of `@match-*` lines (keeping `@program` intact).

- [ ] **Step 1: Extend `berberine/shell/tests/parts-guide.spec.mjs` with failing tests**
  - Update existing `good-part.tsx` fixture to carry `@program`, `@match-words`, and `@match-rule`.
  - Add cases asserting:
    1. Valid `@match-words` + `@match-rule` compiles into `list.meta[name]` with structured `rules` and `matchWords`.
    2. Valid `@match-words` + `@match-none <reason>` compiles with `rules: []` and `matchNone`.
    3. `@program Stat` compiles `program: [{ entry: "Stat", signature: "Stat(...)" }]` using `widgetLibrary.components.Stat`; `@program none: ...` and `@program later: ...` compile to `program: []`.
    4. Missing `@match-words`, missing both `@match-rule` & `@match-none`, defining both, or unknown condition key (`@match-rule foo=bar`) exits 1 naming the file.
    5. **Finding `#24`:** `JSON.stringify(list.parts)` contains ZERO occurrences of `"@match-"` (and `@program` stays intact).
    6. Every exported part of `berberine/shell/src/ui/` (all 49) has an entry in `list.meta`, and every rule-backed part exists in `list.parts`.

- [ ] **Step 2: Run shell vitest to verify new assertions fail**
  Run: `corepack pnpm exec vitest run --root berberine/shell`
  Expected: FAIL on missing `meta` and unvalidated `@match-*` tags.

- [ ] **Step 3: Implement `@match-*` compilation, `@program` signature extraction, and `@match-*` stripping in `berberine/shell/scripts/parts.ts`**
  - Reuse PR 465's `commentOf(source, name)` and `programProblem(comment)`.
  - Parse & validate strict 6-key `@match-rule` (`tag`, `type`, `role`, `attr`, `hasChild`, `notInside`), `@match-words`, and `@match-none`. Fail build loud on any missing/invalid tag.
  - Derive OpenUI positional argument signatures for `@program <Entry>` entries directly from `widgetLibrary.components[entry]` (same library `parts.ts` already imports); emit `program: []` for `none:` and `later:`.
  - Strip `@match-words`, `@match-rule`, and `@match-none` tag lines from emitted `types` before storing `parts[name]`, preserving `@program` and prop JSDoc verbatim.

- [ ] **Step 4: Annotate all 49 exported `berberine/shell/src/ui/*.tsx` files**
  - 23 `@match-rule` files matching Spec Section 3 (with `input.tsx` using `tag=input + type=!hidden,checkbox,radio,range,number,date,file`, `button.tsx` and `textarea.tsx` without `tag:form`, `segmented-control.tsx` with `hasChild=button`).
  - 26 `@match-none <reason>` files.
  - All 49 files carry plain-English `@match-words` covering all S7 queries.

- [ ] **Step 5: Add real-parts verification `berberine/mcp/tests/kit-real-parts.test.ts` (Finding `#29`), run tests, mutant check, build, and slop-check**
  - Create `berberine/mcp/tests/kit-real-parts.test.ts` loading the REAL built `berberine/shell/dist/parts.json` (no fixture catalog!) and asserting:
    1. **S7 real ranking:** All 5 fixed queries (`"file tabs with rename"` -> `closable-tabs`, `"audio scrubber"` -> `player-bar`, `"code editor"` -> `code-editor`, `"date picker"` -> `date-picker`, `"confirmation button"` -> `confirm-button`) rank #1, and `"3d webgl shader graph"` returns 0 matches.
    2. **S1 & S2 real rules:** All 23 rule-row fixtures match their exact `use` part from real `dist/parts.json` (including `button.tsx` `notInside=role:group,role:tablist`, `composer.tsx`, `segmented-control.tsx`, `input.tsx` excluding `file`, `status-line.tsx` for `role="status"`).
    3. **S5 real precision bar:** Labelled corpus against real `dist/parts.json` achieves `wrongHints / totalHints <= 0.10`.
  - **Mutant check (`test_can_fail`):**
    1. Remove `@match-words` from one fixture and remove the `@match-*` strip step -> `parts-guide.spec.mjs` fails both times.
    2. Drop `notInside=role:group` from the real `button.tsx`, rebuild `parts.json`, and run `kit-real-parts.test.ts` -> FAILS. Drop `"audio scrubber"` from the real `player-bar.tsx`, rebuild, and run `kit-real-parts.test.ts` -> FAILS. Revert both.
  - Run:
    ```bash
    corepack pnpm --filter @berberine/shell run build
    corepack pnpm exec vitest run --root berberine/shell
    corepack pnpm exec vitest run --root berberine/mcp tests/kit-real-parts.test.ts
    node tools/slop-check.mjs
    ```
  - Expected: All shell specs + `kit-real-parts.test.ts` PASS, `dist/parts.json` builds with 49 parts, 0 `"@match-"` in `parts`, 0 slop-check violations.

- [ ] **Step 6: Commit, push `rohan/kit-matching-parts`, open PR -> Fresh Opus review -> Merge waits for Rohan.**

---

### Unit 3: Extract `settings-service.ts` & Add `kitMatching` Settings API (`rohan/kit-matching-settings`)

*Depends on **PRs 460 & 461** landing on `main` first (same `berberine/mcp/src/index.ts`), plus PR 0.*

**Files:**
- Create: `berberine/mcp/src/settings-service.ts` (zero-behavior-change move of `loadSettingsFile`, `readSettings`, `loadRefuseBuilds`, `writeFileAtomic`, `McpSettingsService` out of `index.ts` so `index.ts` drops well below its 1563-line slop ceiling!)
- Create: `berberine/mcp/src/kit-matching-settings.ts` (`<= 120` lines)
- Modify: `berberine/mcp/src/index.ts` (re-export `McpSettingsService` and import helpers from `./settings-service.ts`)
- Modify: `berberine/mcp/tsconfig.host.json` (add `src/settings-service.ts`, `src/kit-matching-settings.ts` to `files`)
- Create: `berberine/mcp/tests/kit-matching-settings.test.ts`

**Interfaces:**
- Consumes: `loadSettingsFile` & `writeFileAtomic` (now exported from `berberine/mcp/src/settings-service.ts`).
- Produces:
  ```ts
  // kit-matching-settings.ts
  export interface KitMatchingSetting {
    file: string
    set: boolean
    askFirst: boolean | undefined
    scanAtInstall: boolean | undefined
    error?: string
  }
  export type SetKitMatchingResult =
    | { ok: true; setting: KitMatchingSetting }
    | { ok: false; code: 'settings-unreadable' | 'write-failed'; message: string }
  export function readKitMatching(file: string): Promise<KitMatchingSetting>
  export function resolveNextKitMatching(
    current: KitMatchingSetting,
    change: { askFirst?: boolean; scanAtInstall?: boolean },
  ): { askFirst: boolean; scanAtInstall: boolean }

  // On McpSettingsService (in settings-service.ts):
  kitMatching(): Promise<KitMatchingSetting>
  setKitMatching(change: { askFirst?: boolean; scanAtInstall?: boolean }): Promise<SetKitMatchingResult>
  ```
  *(No `onKitMatchingChange` listener — Finding `#28`: `KitMetricsTracker` compares `switches` at every call, catching both UI toggles and direct on-disk edits!)*

- [ ] **Step 1: Move `McpSettingsService` + `loadSettingsFile` + `writeFileAtomic` from `index.ts` to `settings-service.ts` (behavior-preserving commit 1)**
  - Keep every public export of `berberine/mcp/src/index.ts` identical (`export { McpSettingsService, ... } from './settings-service.ts'`).
  - Run `corepack pnpm run build:artifacts && corepack pnpm run build:check && node tools/slop-check.mjs`.
  - Verify `index.ts` line count drops by ~200+ lines with zero behavior change.

- [ ] **Step 2: Write failing unit test `berberine/mcp/tests/kit-matching-settings.test.ts`**
  Assert:
  1. Missing file / missing `kitMatching` key -> `{ set: false, askFirst: undefined, scanAtInstall: undefined }`.
  2. First toggle `setKitMatching({ scanAtInstall: true })` from absent state writes BOTH keys `{ "kitMatching": { "askFirst": false, "scanAtInstall": true } }` and preserves `modes` and `kit.refuseBuilds`.
  3. Subsequent `setKitMatching({ askFirst: true })` -> `{ set: true, askFirst: true, scanAtInstall: true }`.
  4. Concurrent `Promise.all([svc.setMode('create', false), svc.setKitMatching({ scanAtInstall: true })])` serializes via `this.queued` so both keys survive (`one_turn`).
  5. Malformed JSON or `"kitMatching": { "askFirst": "yes" }` -> `kitMatching()` returns `set: false, error: ...`; `setKitMatching()` returns `ok: false, code: 'settings-unreadable'` and leaves file untouched.
  6. `svc.modes()` NEVER includes `askFirst` or `scanAtInstall`.

- [ ] **Step 3: Run test to verify it fails**
  Run: `corepack pnpm exec vitest run --root berberine/mcp tests/kit-matching-settings.test.ts`
  Expected: FAIL (>0 tests discovered, failing on missing module).

- [ ] **Step 4: Implement `kit-matching-settings.ts` and add `kitMatching()` + `setKitMatching()` to `McpSettingsService`**
  - Validate with `z.object({ kitMatching: z.object({ askFirst: z.boolean().optional(), scanAtInstall: z.boolean().optional() }).optional() })`.
  - Serialize `setKitMatching` through `this.queued(run)` + `writeFileAtomic` (sole writer of `settings.json`).

- [ ] **Step 5: Run tests, mutant check, build, and slop-check**
  - **Mutant check (`test_can_fail`):** Write only the toggled key in `resolveNextKitMatching` (leaving `askFirst` undefined); verify test 2 fails, then revert.
  - Run *(run `build:artifacts` before `vitest --root berberine/mcp` — or stub Cordis `Context` — since `settings-service.ts` imports `@deepseek-ai/cordis`)*:
    ```bash
    corepack pnpm run build:artifacts
    corepack pnpm run build:check
    corepack pnpm exec vitest run --root berberine/mcp tests/kit-matching-settings.test.ts
    node tools/slop-check.mjs
    ```
  - Expected: All PASS, 0 slop-check violations.

- [ ] **Step 6: Commit, push `rohan/kit-matching-settings`, open PR -> Fresh Opus review -> Merge waits for Rohan.**

---

### Unit 4: Host MCP Wiring, Version A/B Zero-Leak & A/B JSONL Metrics (`rohan/kit-matching-mcp`)

*Depends on Units 1, 2, and 3 landing on `main`.*

**Files:**
- Create: `berberine/mcp/src/kit-metrics.ts` (`<= 160` lines)
- Create: `berberine/mcp/src/kit-tools.ts` (`<= 280` lines — extracts `widget_guide`, `library_template`, `widget_install`, `widget_reload` tool registration & post-gate scan/metrics helpers so `buildServer` and `apply` in `index.ts` stay well under slop ceilings!)
- Modify: `berberine/mcp/src/library-guide.ts` (load `PartsCatalog`, add Version A names-only guide and Version B zero-leak guide without touching legacy `undefined` behavior)
- Modify: `berberine/mcp/src/index.ts` (read `kitMatching` in `handle(req, res)` via `AsyncLocalStorage`, delegate tool registration to `registerKitTools` in `kit-tools.ts`, construct `KitMetricsTracker` inside `apply(ctx)`)
- Modify: `berberine/mcp/tsconfig.host.json` (add `src/kit-metrics.ts`, `src/kit-tools.ts` to `files`)
- Create: `berberine/mcp/tests/kit-metrics.test.ts`
- Create: `tools/widgets-kit-matching.mjs` (`<= 300` lines)

**Interfaces:**
- Consumes: `kit-types.ts`, `kit-search.ts`, `kit-scan.ts` (Unit 1), `dist/parts.json` (Unit 2), `kit-matching-settings.ts` (Unit 3).
- Produces:
  - `KitMetricsTracker` (`kit-metrics.ts`):
    - **Start time rule (Finding `#20`):** First `noteGuide(agentId, switches)` after a pass, switch change, or new agent sets `startedAt = now()`. Later `noteGuide` calls in the same run keep the original `startedAt`.
    - **Refused installs rule (Finding `#20`):** `noteRefusedInstall(agentId, switches)` increments per-agent `pendingFailedInstalls`; `noteRefusedReload(agentId, slug, switches)` increments per-`(agentId, slug)` failed attempts. On passing `widget_install`, `attempts = pendingFailedInstalls + 1` (and clears `pendingFailedInstalls`). On passing `widget_reload`, `attempts` continues incrementing from that `(agentId, slug)` run.
    - **Switch-change reset (Finding `#28`):** Every method compares `switches` (`{ askFirst, scanAtInstall }`) against `lastSwitches`; if changed (whether via UI or direct disk edit), resets all active run state immediately.
    - **Absent-key & error safety (Finding `#26`):** Never called when `!kitMatching.set`. Call site wraps `recordPass` in `try/catch`, logging one `ctx.logger.warn` on failure and returning the normal passing install/reload result.
  - **Version B zero-leak (`askFirst === false`, Finding `#18`):**
    - `widget_guide` input schema omits `parts` and `needs` (strictly rejecting unknown keys with `invalidNextStep` containing ZERO mention of `parts`, `brief`, or `needs`).
    - `widget_guide` & `library_template` tool descriptions contain ZERO mention of `parts`, `brief`, or `needs`.
    - `libraryGuide(undefined, false)` strips: `PARTS` list, `"## The parts of the widget kit"` (`"Build each control..."`), `"from the parts of the widget kit"` in Step 3, `"@berberine/shell/ui/<file> gives a part of the widget kit, and "` in Allowed imports (keeping `@berberine/shell/ui/*` only as a plain allowed import path), and `"Build it from the parts: Page keeps..."` in `"Build a whole app on a page"`.
    - `guideText(false)` strips `"built from ready parts such as a list, a chat box, a code editor, and tabs"` while keeping OpenUI `shadcn-widgets@1` intact.
  - **Version A (`askFirst === true`):**
    - `widget_guide({ mode: "library" })` lists part names only + brief instructions.
    - `widget_guide({ mode: "create", needs? })` returns `programMatches` via `matchProgramNeeds` when `needs` is supplied (never returning `none:`/`later:` parts).
    - `library_template({ slug, brief })` REQUIRES non-empty `brief.summary.trim()` and `>= 1` non-empty string in `brief.needs` (else returns `error.code === "brief-required"` and NO `files`). Valid brief returns `{ files, matches, nextStep }` with deduplicated #1 `.d.ts` props (`sharedProps`).

- [ ] **Step 1: Write failing unit test `berberine/mcp/tests/kit-metrics.test.ts`**
  Assert:
  1. Guide @ 0s, second guide @ 60s, two `noteRefusedInstall` calls, one passing `recordPass(install)` @ 300s -> JSONL line has `elapsedMs: 300000`, `attempts: 3`, `action: "install"`.
  2. Subsequent `noteRefusedReload` + passing `recordPass(reload)` @ 420s -> second JSONL line has `elapsedMs: 420000`, `attempts: 5`, `action: "reload"`.
  3. Switch change from Version A to Version B (no listener, purely via `switches` arg!) resets `startedAt` and `attempts` for the same `(agentId, slug)` on next guide/install.
  4. Failing write (pointing `logFile` at an existing directory) rejects `recordPass` cleanly so the caller catches & warns without failing the install.

- [ ] **Step 2: Run unit test to verify it fails**
  Run: `corepack pnpm exec vitest run --root berberine/mcp tests/kit-metrics.test.ts`
  Expected: FAIL (>0 tests discovered, failing on missing module).

- [ ] **Step 3: Implement `kit-metrics.ts`, `kit-tools.ts`, `library-guide.ts`, and wire `index.ts` + `tsconfig.host.json`**
  - Keep `buildServer` and `apply` in `index.ts` strictly below `slop-check` line limits by placing tool registration and post-gate scan/metrics handling in `kit-tools.ts`, passing `{ tool, guarded, creator, logFence, withNextStep, logger }` explicitly from `apply` into `registerKitTools(...)`.
  - Populate `AsyncLocalStorage<KitMatchingSetting>` in `handle(req, res)` before `mcpNode(authed, res)`.

- [ ] **Step 4: Write end-to-end MCP check `tools/widgets-kit-matching.mjs`**
  Test over real MCP JSON-RPC against a temp `$DSH_HOME`:
  1. **Absent key:** Full `PARTS` list, `library_template({ slug })` works with no brief, `widget_install` has no `kitHints`, `kit-matching-metrics.jsonl` does NOT exist.
  2. **Version A (`askFirst: true, scanAtInstall: true`):**
     - S7 size check (Finding `#21`): For a 5-need brief, `(names-only library guide + library_template response)` char length < `(legacy full library guide + 5 parts lookups)`.
     - Missing/empty `brief` on `library_template` returns `brief-required` and no `files`.
     - `widget_guide({ mode: "create", needs: ["a key number"] })` returns `Stat` with its OpenUI arguments and zero `none:`/`later:` entries (Finding `#19`).
     - Passing `widget_install` on widget with `<select>` returns top-level `kitHints`, leaves 7 gates & `warnings` untouched, and writes 1 JSONL line.
  3. **Version B (`askFirst: false, scanAtInstall: true`):**
     - Full `tools/list` JSON for `widget_guide` & `library_template` AND full `widget_guide(mode: "library")` text match ZERO occurrences of `/\b(parts|brief|needs)\b/i` (Finding `#18`).
     - `widget_guide(mode: "create")` has zero `"ready parts such as"` while keeping `shadcn-widgets@1`.
     - `widget_guide({ mode: "library", parts: ["stat"] })` is rejected as `invalid-args` with zero `"parts"` in `nextStep`.
     - `widget_install` -> edit -> `widget_reload` logs both `install` and `reload` with a fresh `elapsedMs` separate from Version A.
  4. **Baseline (`askFirst: false, scanAtInstall: false`):** No `kitHints` on response, yet `kit-matching-metrics.jsonl` records `rawControls` quietly.
  5. **Metrics write error (Finding `#26`):** Log path pointing to a folder still returns passing `widget_install` and logs 1 host warning.

- [ ] **Step 5: Run unit tests, build, slop-check, and (with Rohan's go-ahead + `smoke-queue`) host MCP checks**
  - **Unit + build + slop (safe to run immediately):**
    ```bash
    corepack pnpm exec vitest run --root berberine/mcp
    corepack pnpm run build:artifacts
    corepack pnpm run build:check
    node tools/slop-check.mjs
    ```
    Confirm `berberine/mcp/lib/index.js` contains `kitHints`.
  - **Mutant check (`test_can_fail`):** Temporarily re-add one of the 3 Version B leak lines in `library-guide.ts` and temporarily emit full props for alternatives in `kit-search.ts`; verify `tools/widgets-kit-matching.mjs` fails both times, then revert.
  - **Host checks (WAITS FOR ROHAN + `smoke-queue` ticket):**
    ```bash
    node tools/widgets-kit-matching.mjs
    node tools/widgets-mcp.mjs
    WIDGETS_CREATE_DESKTOP=0 node tools/widgets-create.mjs
    ```

- [ ] **Step 6: Commit, push `rohan/kit-matching-mcp`, open PR -> Fresh Opus review -> Merge waits for Rohan.**

---

### Unit 5: Desktop Settings Tab `KitMatching` UI + Host Wiring (`rohan/kit-matching-ui`)

*Depends on Unit 3 (`McpSettingsService.kitMatching` & `setKitMatching`) landing on `main`.*

**Files:**
- Modify: `berberine/widget-main/src/index.ts` (`PROGRAM`, `MainSettings`, `settingsAnswer`, `setKitMatching`, actions)
- Modify: `berberine/shell/src/main-widget/schema.ts` (`KitMatchingSchema`, `KitMatchingAnswerSchema`)
- Create: `berberine/shell/src/main-widget/kit-matching.tsx` (`<= 140` lines — keeps `settings.tsx` at 506/506 untouched!)
- Modify: `berberine/shell/src/main-widget/library.tsx` (register `KitMatching` component in `berberine-main@1`)
- Create: `berberine/shell/tests/kit-matching-view.spec.mjs`
- Create: `berberine/shell/tests/main-widget-program.spec.mjs` (parses `widget-main` `PROGRAM` against `berberine-main@1` — Finding `#22`)
- Create: `tools/widgets-kit-matching-main.mjs` (`<= 160` lines — tests `main` `settings` query & `setKitMatching` mutation through real host route without growing `tools/widgets-main.mjs` past 1404/1404 — Finding `#22`)

**Interfaces:**
- Consumes: `McpSettingsService.kitMatching()` & `setKitMatching()` (Unit 3).
- Produces:
  - `widget-main` query `settings` includes `kitMatching: MainAnswer<KitMatchingSetting>`.
  - `widget-main` mutation `setKitMatching` takes `{ askFirst?: boolean; scanAtInstall?: boolean }` and returns `KitMatchingSetting`.
  - `berberine-main@1` includes `KitMatching(kitMatching, refresh)` placed directly after `ModeSwitches` in `settingsTab`.

- [ ] **Step 1: Write failing shell specs (`kit-matching-view.spec.mjs` & `main-widget-program.spec.mjs`)**
  - `kit-matching-view.spec.mjs`:
    1. `set === false` (`askFirst: undefined, scanAtInstall: undefined`) shows `"Not set"` badge (`data-brne="kit-matching-not-set"`), both rows fixed in place, both switches unchecked.
    2. Toggling `Scan at install` calls `setKitMatching({ scanAtInstall: true })` and disables switches while `busy` (`moving_target`).
    3. Stale/out-of-order response (`callSeq < latestSeq`) is ignored (`late_result`).
    4. `error !== undefined` renders error callout and disables both switches.
  - `main-widget-program.spec.mjs`: parses `berberine/widget-main/src/index.ts` `PROGRAM` with `berberine-main@1` library and asserts 0 parse/catalog errors and presence of `KitMatching` inside `settingsTab`.

- [ ] **Step 2: Run shell vitest to verify failures**
  Run: `corepack pnpm exec vitest run --root berberine/shell`
  Expected: FAIL (>0 new tests failing on missing `KitMatching` / `KitMatchingView`).

- [ ] **Step 3: Implement `kit-matching.tsx`, `schema.ts`, `library.tsx`, and `berberine/widget-main/src/index.ts`**
  - Put `KitMatchingView` in its own new file `berberine/shell/src/main-widget/kit-matching.tsx` (do NOT add lines to `settings.tsx`!).
  - Use a monotonic `seqRef` inside `KitMatchingView` to drop stale answers (`late_result`).
  - Wire `kitMatching` into `settingsAnswer()`, `s` query default (`kitMatching: null`), `setKitMatching` mutation, and `settingsTab` in `berberine/widget-main/src/index.ts`.

- [ ] **Step 4: Write host route check `tools/widgets-kit-matching-main.mjs` (Finding `#22`)**
  Calls `main`'s real `settings` query and `setKitMatching` mutation over its host route for:
  1. Absent key (`set: false`).
  2. First toggle `setKitMatching({ scanAtInstall: true })` writes BOTH keys (`askFirst: false, scanAtInstall: true`).
  3. Second toggle `setKitMatching({ askFirst: true })` -> both `true`.
  4. Malformed `settings.json` -> `settings.kitMatching.error` set and `setKitMatching` refuses with `settings-unreadable`.

- [ ] **Step 5: Run shell specs, build, slop-check, mutant check, and (with Rohan's go-ahead + `smoke-queue`) host checks**
  - **Mutant check (`test_can_fail`):** Temporarily omit `kitMatching` from `settingsAnswer`, then remove `setKitMatching` from actions; verify `tools/widgets-kit-matching-main.mjs` fails each time, then revert.
  - **Unit + build + slop (safe immediately):**
    ```bash
    corepack pnpm exec vitest run --root berberine/shell
    corepack pnpm run build:artifacts
    corepack pnpm run build:check
    node tools/slop-check.mjs
    ```
  - **Host checks (WAITS FOR ROHAN + `smoke-queue` ticket):**
    ```bash
    node tools/widgets-kit-matching-main.mjs
    node tools/widgets-main.mjs
    ```

- [ ] **Step 6: Commit, push `rohan/kit-matching-ui`, open PR -> Fresh Opus review -> Merge waits for Rohan.**

---

### Docs PR 6: Update Prior Spec Anchors (`rohan/kit-matching-spec-updates`)

*Separate docs-only PR after Units 4 & 5 land.*

**Files:**
- Modify: `docs/specs/agent-library.md` (`agent_library.fence_warn`) — note `kitHints` is a separate non-blocking post-gate field, never a fence warning.
- Modify: `docs/specs/component-reuse.md` (`component_reuse.fit` & `component_reuse.use.measure`) — document `kitMatching` switches, `kitHints`, and `kit-matching-metrics.jsonl`.
- Modify: `docs/specs/ui-sdk.md` (`ui_sdk.decisions`) — preserve *"no page gate warns about another UI library"* while noting `kitHints` is informational and switchable.

- [ ] **Step 1:** Update the 3 spec anchors concisely, run `node tools/slop-check.mjs`, commit on `rohan/kit-matching-spec-updates`, open docs PR -> Merge waits for Rohan.

---

## Self-Review Check (Plan v2.1 vs. Spec v3.1 & All 15 Review Findings)

- **Findings `#15`–`#29` resolved:**
  - `#15`–`#28`: All 14 Round 1 findings verified clean by Claude in Round 2 (`board #39` reply `#146`).
  - `#29`: Added `berberine/mcp/tests/kit-real-parts.test.ts` in Unit 2 (re-run in Unit 4) loading the real built `berberine/shell/dist/parts.json` for all S7 rank queries, all 23 S1/S2 rule rows, and the S5 labelled corpus, with exact real-file mutant checks on `button.tsx` and `player-bar.tsx`.
  - Also incorporated Claude's 4 Round 2 builder notes (`origin/main` @ `913667a0af` with PR 460 merged, `corepack pnpm` in Unit 2, `build:artifacts` before Cordis-importing `settings-service` vitest in Unit 3, and explicit `{ tool, guarded, creator, logFence, withNextStep, logger }` injection into `kit-tools.ts`).
