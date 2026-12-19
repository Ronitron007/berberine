# Kit Matching v1 — MVP Specification (v3.1)

On 2026-12-19, `library_template` became a part of `widget_template`, and the mode `library` a part of `create` (`agent_library.guide.one_way`). Read each old name below as the new one.

**Date:** 2026-12-18  
**Target base commit:** `origin/main` @ `36de20914e` (includes `docs/specs/kit-in-programs.md` from `91ed8df138`)  
**Status:** Spec v3.1 — Claude-checked (`board #36` reply `#131`, `board #37` replies `#132`–`#136`); all 3 final text fixes applied, ready for Operator approval on `Spec Board #34`  
**Owner (Lead):** Gemini 4 Neon

---

## 1. Outcome, Two-Version Experiment & Why

Thirty-three new widget kit components landed on `origin/main` (`berberine/shell/src/ui/`, 50 exported parts), with `berberine/shell/scripts/parts.ts` emitting `dist/parts.json`.

We are building **two switchable mechanisms** so the Operator can compare them side by side without rebuilding the app, and so **any newly added component in `src/ui/` is automatically known by both mechanisms on the next build**:

1. **Ask First (`kitMatching.askFirst`):** Before writing page or program code, the agent sends a required **component brief** (what the widget is + one line per component needed). The host returns matched kit parts (purpose, import/props for pages or entry/args for OpenUI programs) or `"no part fits, make your own"` in one response.
2. **Scan at Install (`kitMatching.scanAtInstall`):** After the 7 install gates pass on `widget_install` / `widget_reload`, a fast, **non-blocking** TypeScript AST check inspects `page/*.tsx` and returns grouped `kitHints` objects pointing to any hand-rolled control that has a kit match.

### Runtime Switches & Backward-Compatible Absent-Key Rule
Stored in `$DSH_HOME/berberine/settings.json` under `kitMatching: { askFirst?: boolean, scanAtInstall?: boolean }` (read at call time, no rebuild):
- **Key absent (`undefined`):** Preserves **today's exact behavior** (full parts index in `widget_guide(mode: "library")`, `library_template` accepts `{ slug }` alone with no brief, and no `kitHints` scan). All existing checks (`widgets-mcp-library-guide.mjs`, `widgets-create`, `widgets-mcp`, `ui-sdk-parts`, `smoke-packaged-app`, `rename-migration`) continue passing untouched.
- **Version A (`askFirst: true, scanAtInstall: true`):** Ask-First brief required + Scan at Install active.
- **Version B (`askFirst: false, scanAtInstall: true`):** Agent writes freely with zero mention of search or the parts list; Scan at Install catches hand-rolled controls.
- **Baseline (`askFirst: false, scanAtInstall: false`):** Neither active.
- **Shipping defaults:** Intentionally **not picked in this spec**—decided by the Operator after comparing Version A vs. Version B across fresh chats using the same prompt.

---

## 2. Single Source of Truth & Strict `@match-rule` Grammar

Neither Ask-First synonyms nor Scan-at-Install rules may live as a second hardcoded list in `berberine/mcp`.

Each exported component file in `berberine/shell/src/ui/*.tsx` declares match metadata right beside its purpose JSDoc (and alongside `@program` from [`docs/specs/kit-in-programs.md`](docs/specs/kit-in-programs.md)):
- **`@match-words`** — comma-separated plain-English search synonyms/phrases (e.g. `audio scrubber, media player, play pause bar`).
- **`@match-rule`** — one or more declarative AST rules using **only** the strict condition grammar below, **OR** **`@match-none <reason>`** when no rule in this grammar can reliably detect the component.

### Strict `@match-rule` Grammar (Validated at Build by `parts.ts`)
Multiple rules on one part use separate `@match-rule` tags. Within one rule, conditions are joined with `+` (logical AND). **Only these 6 condition keys are valid**—`parts.ts` fails the build on any unknown key, syntax error, or missing metadata:

| Condition Key | Syntax | Meaning |
|---|---|---|
| `tag` | `tag=<name>` | JSX opening/self-closing lowercase HTML tag name (e.g. `tag=textarea`, `tag=button`) |
| `type` | `type=<v1,v2>` or `type=!<v1,v2>` | Literal `type` attribute value match or exclusion (e.g. `type=range`, `type=!hidden,checkbox,radio,range,number,date`) |
| `role` | `role=<v1,v2>` | Literal `role` attribute match (e.g. `role=status`, `role=group,radiogroup`) |
| `attr` | `attr=<name>` or `attr=!<name>` | Attribute presence or absence on the element (e.g. `attr=aria-pressed`, `attr=contentEditable`, `attr=!aria-pressed`) |
| `hasChild` | `hasChild=<tag\|role:x>` | Descendant JSX element matching tag or role, including one rendered inside `.map(...)` (e.g. `hasChild=button`, `hasChild=textarea`) |
| `notInside` | `notInside=<tag\|role:x,...>` | No JSX ancestor matches any listed tag or `role:<name>` (e.g. `notInside=role:tablist,role:group`) |

**Container suppression:** When a larger container rule matches an element (for example `composer.tsx` matching a `<form>` with `<textarea>` and `<button>`, `segmented-control.tsx` matching `role="group"`, or `tabs.tsx` matching `role="tablist"`), that match silences child-control hints for the raw descendants it owns (e.g. the `<textarea>` and `<button>` inside a matched `composer` form), without needing to suppress all `<form>` elements globally.

`berberine/shell/scripts/parts.ts` compiles every `@match-words`, `@match-rule` (as structured JSON conditions), `@match-none`, and `@program` entry into **`dist/parts.json`**. Both Ask-First search and Scan-at-Install read `dist/parts.json` with **zero per-part rule code in `berberine/mcp`**.

---

## 3. Exact Control → Part Table (100% Within Grammar)

Every row below compiles directly from `@match-rule` tags in `berberine/shell/src/ui/*.tsx`:

| Part (`src/ui/*.tsx`) | Exact `@match-rule` Tag(s) | Notes |
|---|---|---|
| `button.tsx` | `tag=button + attr=!aria-pressed + attr=!data-active + attr=!role + notInside=role:tablist,role:group` | Base control; fires in forms without textarea; silenced inside matched `composer` |
| `toggle.tsx` | `tag=button + attr=aria-pressed + notInside=role:group,role:tablist` ; `tag=button + attr=data-active + notInside=role:group,role:tablist` | Never emits `button.tsx` |
| `segmented-control.tsx` | `role=group,radiogroup + hasChild=button` | Catches explicit and `.map()` button groups; inner buttons silent |
| `tabs.tsx` | `role=tablist` | Inner `role=tab` buttons stay silent |
| `select.tsx` | `tag=select` | Base control |
| `textarea.tsx` | `tag=textarea` | New part; silenced inside matched `composer` |
| `composer.tsx` | `tag=form + hasChild=textarea + hasChild=button` | Larger new part; silences its own inner `textarea` and `button` |
| `slider.tsx` | `tag=input + type=range` ; `tag=input + role=slider` | `<div role="slider">` stays silent (custom knob) |
| `player-bar.tsx` | `tag=audio` ; `tag=video` | Larger new part |
| `checkbox.tsx` | `tag=input + type=checkbox` | Base control |
| `number-input.tsx` | `tag=input + type=number` | New part |
| `date-picker.tsx` | `tag=input + type=date` | New part |
| `input.tsx` | `tag=input + type=!hidden,checkbox,radio,range,number,date` | Base control |
| `switch.tsx` | `role=switch` | Base control |
| `alert.tsx` | `role=alert` | Error/alert only |
| `status-line.tsx` | `role=status` | Quiet status line (never `alert.tsx`) |
| `collapsible.tsx` | `tag=details + hasChild=summary` | New part |
| `separator.tsx` | `tag=hr` | Base control |
| `toolbar.tsx` | `role=toolbar` | New part |
| `table.tsx` | `tag=table` | Base control |
| `progress.tsx` | `tag=progress` ; `role=progressbar` | Base control |
| `dialog.tsx` | `tag=dialog` ; `role=dialog` | Base control |
| `code-editor.tsx` | `tag=pre + attr=contentEditable` ; `tag=code + attr=contentEditable` | Larger new part (editable code surface) |
| `status-card.tsx` | `tag=article` | New part (`kit_components.status_card`); a copied part with `data-slot="status-card"` stays silent |

**Parts marked `@match-none` (no reliable rule within the 6-condition grammar; covered by Ask-First):** `avatar`, `badge`, `card`, `chart`, `chip-group`, `clamped-text`, `closable-tabs` *(distinguishing close buttons inside tabs requires inspecting button labels/handlers)*, `combobox`, `confirm-button`, `copy-button` *(requires JS handler analysis)*, `empty`, `icons`, `key-value`, `list`, `message`, `page`, `popover`, `prev-next`, `skeleton`, `split-view` *(requires drag/pointer handler analysis)*, `stage`, `stat`, `status-dot`, `text`, `time-text`, `tooltip`.

---

## 4. User-Observable Scenarios

### Scan at Install (`kitMatching.scanAtInstall === true`)
- **S1 — Grouped object output with every place:** After the 7 gates pass on `widget_install` or `widget_reload`, the response includes a top-level field **`kitHints`**—a list of objects keyed by `(found, use)`:
  ```json
  { "found": "<button>", "use": "button.tsx", "places": ["page/view.tsx:279:8", "page/list.tsx:41:12"] }
  ```
  - Every occurrence stays in `places` (`file:line:column`), so no part kind is ever hidden by a cap.
  - Distinct `(found, use)` pairs produce distinct objects (e.g. `<button aria-pressed>` → `toggle.tsx` vs. `<button>` → `button.tsx`).
  - The accompanying note states that an intentional custom control may stay.
- **S2 — Per-element check, suppressions & copied kit parts:** Checking is strictly **per element**, never per file. Zero hint is emitted for:
  1. `<button role="tab">`, `<button>` inside `role="tablist"` or `role="group"`, `<button aria-pressed>`, `<button data-active>` (never suggested as `button.tsx`).
  2. `<div role="slider">` (custom knob).
  3. **Copied/customized kit parts:** An element carrying the mark of the exact part that would be suggested—`data-slot="<part>"`, `data-brne="<part>"`, or `<part>Variants`—stays silent for that part. Any other `data-brne` value does **not** suppress hints.
  4. Tag names inside comments, string literals, or template strings (AST only, never regex).
- **S3 — Separate from the 7 gates & fence warnings:** `kitHints` NEVER fails an install, NEVER changes the 7-gate list (`compile`, `lint`, `test`, `page-files`, `page-types`, `page-build`, `page-render`), NEVER appears in `page-build` warnings, NEVER triggers `logFence` in host logs, and never duplicates entries into flat `warnings[]`.
- **S4 — Failure & `.tsx` size safety:** Wrapping the entire scan (not only parsing): if `dist/parts.json` is missing/unreadable, any **`.tsx` file** exceeds **1 MB** (ignoring large vendor `.js` files like `visualizer-3d`'s 1.4 MB asset), or the scan throws, `widget_install` still succeeds normally and sets `kitHintsSkipped: "<reason>"`.
- **S5 — Precision bar:** Against a fixed labelled fixture set updated for the 50-part kit (including fixtures from `tracker/page/view.tsx` lines 476–477 & 978–1031 and copied-part marks), wrong hints must stay **≤ 10%**, and every part referenced by a rule must exist in `dist/parts.json`.

### Ask First (`kitMatching.askFirst`)
- **S6 — Required component brief & matched parts (`askFirst === true`):**
  - `widget_guide({ mode: "library" })` lists **part names only** (replacing the full 4,625-char index) and instructs the agent to send a component brief before writing code.
  - **`library_template` REQUIRES `brief: { summary: string, needs: string[] }`** (`summary.trim().length > 0` and at least one non-empty string in `needs`). Calling `library_template` with no `brief` or an empty `brief` returns **no page files** (`ok: false`, error code `brief-required`, plus a clear `nextStep` showing the required shape).
  - With a valid `brief`, `library_template` returns **both** the page template files **and** `matches` in one response: for each need, the top matching parts (name, purpose, `@berberine/shell/ui/<part>.tsx` import, and `.d.ts` props) OR `"no part fits, make your own"`.
  - **OpenUI program-only widgets (no `page/`):** Linked to [`docs/specs/kit-in-programs.md`](docs/specs/kit-in-programs.md) (`@program` tag in `src/ui/*.tsx` → `dist/parts.json`). Calling `widget_guide({ mode: "create", needs: string[] })` (or `widget_template` with optional `brief`) returns each matched part's **OpenUI entry name and positional arguments** (e.g. `StatusLine(text)`, `CodeEditor(label, value?, ...)`) instead of React imports and props.
  - Designed with the same `brief` schema so it merges cleanly when `future_scope.md`'s `"One template call"` lands.
- **S7 — Search accuracy & context budget:** Local BM25 over `dist/parts.json` (`purpose` + `@match-words` + exports):
  - Fixed queries (`"file tabs with rename"` → `closable-tabs`, `"audio scrubber"` → `player-bar`, `"code editor"` → `code-editor`, `"date picker"` → `date-picker`, `"confirmation button"` → `confirm-button`) rank the right part **#1**.
  - Non-kit query (`"3d webgl shader graph"`) returns **0 matches** (`"no part fits, make your own"`).
  - Guide (names only) + one brief response is shorter in characters than today's full guide + multi-part lookups.
- **S8 — Version B zero-leak isolation (`askFirst === false`):** When `kitMatching.askFirst` is explicitly `false`:
  1. `widget_guide` tool description omits `parts` and `needs`/brief; `widget_guide({ mode: "library" })` omits the `PARTS` list and any mention of searching or `parts`.
  2. `widget_guide({ mode: "create" })` omits the sentence *"built from ready parts such as a list, a chat box, a code editor, and tabs"* (while **keeping** the OpenUI `shadcn-widgets@1` component list intact, because a program needs it to compile).
  3. `library_template` description and response accept `{ slug }` alone and mention no brief or parts.
  - When `kitMatching.askFirst` is **absent (`undefined`)**, today's existing behavior applies unchanged.

### Single Source of Truth, Settings UI & A/B Metrics
- **S9 — New part auto-discovery:** Adding `berberine/shell/src/ui/foo.tsx` with its purpose sentence, `@match-words`, and `@match-rule` (or `@match-none`), then running `parts.ts`, makes both Ask-First search and Scan-at-Install recognize `foo.tsx` immediately with zero edits to `berberine/mcp`. Omitting the tags or using an unknown rule key fails `parts.ts`.
- **S10 — Settings UI switches (not in `berberine_modes`):** The desktop app's **Settings** tab shows two switches beside the MCP modes section—**`Ask first`** (`kitMatching.askFirst`) and **`Scan at install`** (`kitMatching.scanAtInstall`)—writing directly to `$DSH_HOME/berberine/settings.json`.
  - When `kitMatching` keys are absent from `settings.json`, the Settings tab displays **"Not set"** (preserving legacy behavior).
  - The **first change to either switch writes both keys** as explicit booleans (setting the untouched switch to `false`), so turning on only `Scan at install` cleanly activates Version B (`{ askFirst: false, scanAtInstall: true }`) without leaving `askFirst` undefined.
  - Neither switch is added to `MODES` or returned by `berberine_modes` (so Version B never exposes "Ask first" in `berberine_modes`, and existing mode-list checks stay green).
- **S11 — Host A/B measurement log:** On every passing **`widget_install` AND every passing `widget_reload`** (when `kitMatching` switches are set; skipped when both keys are absent), the host appends one JSON line to `$DSH_HOME/berberine/kit-matching-metrics.jsonl`:
  - `{ ts, agentId, slug, action: "install" | "reload", switches: { askFirst, scanAtInstall }, elapsedMs, attempts, kitPartsImported: string[], rawControls: { count, kinds: string[] } }`
  - **Session & rewrite tracking:** Both `widget_install` and `widget_reload` increment `attempts` and write a log line so Version B's hint → edit → reload rewrite loop is measured end-to-end.
  - **Run reset on switch change:** The host starts a fresh run (resetting start timestamp for `elapsedMs` and `attempts`) whenever either `kitMatching` switch changes, as well as when a new `widget_guide` starts work on a different `slug`—so comparing Version A and Version B with the same `agentId`, prompt, and `slug` never shares a start time.
  - **Runs regardless of `scanAtInstall`:** Raw controls are counted quietly for the metrics log even when `scanAtInstall` is `false` (without adding `kitHints` to the install/reload response), so Version A, Version B, and Baseline all log identical metrics.

---

## 5. Prior Decisions Explicitly Updated (Doc Plan Scope)

Included in the Implementation Plan (never breaking existing gates):
1. `docs/specs/agent-library.md` (`agent_library.fence_warn`) — `kitHints` is a separate non-blocking post-gate field, not a fence warning.
2. `docs/specs/component-reuse.md` (`component_reuse.fit` & `component_reuse.use.measure`) — documents `kitMatching` switches, `kitHints`, and `kit-matching-metrics.jsonl`.
3. `docs/specs/ui-sdk.md` (`ui_sdk.decisions`) — preserves *"no page gate warns about another UI library"* while noting `kitHints` is informational and switchable.

---

## 6. Non-Goals & Anti-Goals

### Non-Goals
- No Core ML / local embeddings (Spike 3 stays paused).
- No paid LLM calls or network access.
- No automatic source rewrites / codemods.
- No new npm runtime dependencies.
- No shipping default selection until Operator completes the Version A vs. Version B test.

### Anti-Goals
- Blocking a widget install on a kit hint or breaking the 7-gate contract (`widgets-create.mjs`, `smoke-packaged-app.mjs`).
- Maintaining a second hardcoded synonym or rule list in `berberine/mcp`.
- Breaking existing checks when `kitMatching` keys are absent from `settings.json`.
- Leaking the parts list or Ask-First wording when `kitMatching.askFirst === false` (Version B).
