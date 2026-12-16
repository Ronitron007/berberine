# Spike 2: Ask-First MCP Contract, Kit Catalog Manifest & Offline Benchmark

- **Date:** 2026-12-16
- **Branch:** `rohan/spike-kit-matching-ask-first` (branched from `origin/2026-12-16` @ `23ab8ec472`)
- **Board thread:** `#25`
- **Status:** Offline design & lexical baseline complete. **Zero paid LLM API calls were run** (4-arm live comparison gated on Rohan's cost approval).

## Short answer

- **Context savings are real and large [verified]:** The live `Component Signatures` section in `widget_guide(mode: "create")` is **824 words / 5,390 chars (~1,348 tokens)** for 24 parts, projecting to **~6,867 words / ~44,917 chars (~11,229 tokens)** at 200 parts. An Ask-First `kit_match` response returns **~641 tokens** on average across our 10 benchmark widgets (~5.3 matched parts) and **~718–1,051 tokens** for a 10–15 part widget (**>90% smaller at 200 parts**).
- **Ask-First catches composite parts like `Canvas` [verified]:** `"Freehand drawing and annotation layer positioned on top of source code lines"` hits **`Canvas` #1 (score 30.14 vs runner-up `Dialog` 4.01)** in **<0.05 ms/query**—something HTML-tag rules cannot do.
- **Where a lexical matcher breaks down [verified]:**
  1. Without a score threshold (`t = 0`), BM25 produces **92.9% false positives (13/14)** on missing kit parts (`textarea`, `collapsible`, `tooltip`, `toggle-group`, `icon`, `list-row`) and widget-specific UI. Raising the threshold to `t = 8.0` cuts non-kit false positives to **14.3% (2/14)** while keeping **98.1% (52/53)** top-1 accuracy on the standard benchmark.
  2. Domain-word bleed: `"Button that clears annotations or saves changes"` (`ClearSketchBtn`) and `"Syntax-highlighted read-only source code editor pane"` (`CodeSurface`) both wrongly matched `Canvas` (scores 9.35 and 9.78) because `Canvas`'s catalog entry mentions `annotation`, `code`, and `line`.
  3. On a harder 12-item **zero-name-overlap paraphrase split** (deliberately avoiding component names), BM25 drops to **75.0% top-1 (9/12)** and **83.3% top-3 (10/12)**—giving Spike 3's Core ML embedding model an honest ceiling to beat.

## Reproduce in one command

```sh
node data/kit-matching-spike/ask-first/run-ask-first.mjs
```

No dependencies beyond Node. No regex is used anywhere.

## 1. Kit catalog manifest (`kit-catalog.json`)

File: `data/kit-matching-spike/ask-first/kit-catalog.json` (**27 entries**, verified against source on `origin/2026-12-16` and disk):

- **24 `shadcn-widgets@1` parts** from `berberine/shell/src/library.tsx` and `berberine/shell/src/components/*.tsx`: `Card`, `CardHeader`, `Row`, `List`, `Separator`, `TextContent`, `Stat`, `Badge`, `Progress`, `Alert`, `Table`, `Col`, `Empty`, `BarChart`, `LineChart`, `Series`, `Button`, `Input`, `Checkbox`, `Select`, `Combobox`, `Slider`, `Dialog`, `Popover`.
- **2 shell UI primitives** from `berberine/shell/src/ui/`: `Switch`, `Tabs`.
- **1 composite part with a host half** from `/Users/rohanmalik/berberine-widgets/parts/board/`: `Canvas` (`hasHostHalf: true`, `hostFiles: ["canvas.ts", "host.ts"]`, `pageFiles: ["page/"]`, supporting `boardActions(...)` with `lineHeight` line-aligned overlay support).

### Measured context cost

| Payload | Parts | Chars | Words | Est. tokens (chars/4) | Source |
|---|---:|---:|---:|---:|---|
| Live `widget_guide(mode: "create")` full guide | 24 | 27,546 | 4,348 | 6,887 | Verified (live MCP call) |
| Live `Component Signatures` section only | 24 | 5,390 | 824 | 1,348 | Verified (live MCP call) |
| Projected `Component Signatures` at 200 parts | 200 | ~44,917 | ~6,867 | ~11,229 | Inferred (linear scaling) |
| Ask-First `kit_match` avg across 10 benchmark widgets (`t=8`) | 5.3 avg | 2,565 | 105 | 641 | Verified (`run-ask-first.mjs`) |
| Ask-First `kit_match` returning 10 matched parts | 10 | 2,870 | 154 | 718 | Verified (`run-ask-first.mjs`) |
| Ask-First `kit_match` returning 15 matched parts | 15 | 4,205 | 226 | 1,051 | Verified (`run-ask-first.mjs`) |

## 2. Proposed Ask-First MCP contract (`kit_match`)

A read-only MCP tool in mode `create` / `library` called once before the agent writes widget files.

### Request JSON Schema

```json
{
  "type": "object",
  "required": ["components"],
  "additionalProperties": false,
  "properties": {
    "components": {
      "type": "array",
      "minItems": 1,
      "maxItems": 40,
      "items": {
        "type": "object",
        "required": ["name", "description"],
        "additionalProperties": false,
        "properties": {
          "name": { "type": "string", "minLength": 1, "maxLength": 80 },
          "description": { "type": "string", "minLength": 4, "maxLength": 300 },
          "kind": { "type": "string", "enum": ["control", "layout", "display", "chart", "overlay", "composite"] }
        }
      }
    },
    "topK": { "type": "integer", "minimum": 1, "maximum": 5, "default": 3 }
  }
}
```

### Response JSON Schema

```json
{
  "catalogVersion": "1",
  "matches": [
    {
      "name": "DrawingOverlay",
      "status": "matched",
      "candidates": [
        { "id": "Canvas", "score": 30.14 }
      ]
    },
    {
      "name": "SymptomNotes",
      "status": "no-match",
      "candidates": []
    }
  ],
  "parts": [
    {
      "id": "Canvas",
      "importPath": "~/berberine-widgets/parts/board/page/",
      "hasHostHalf": true,
      "hostFiles": [
        "~/berberine-widgets/parts/board/canvas.ts",
        "~/berberine-widgets/parts/board/host.ts"
      ],
      "pageFiles": [
        "~/berberine-widgets/parts/board/page/"
      ],
      "summary": "Quickdraw-backed interactive drawing and annotation board with synchronized host state and line-aligned overlay support.",
      "propsSummary": "Host: boardActions(names, { read, write, lineHeight }, extraArgs) + emptyBoard; Page: Board overlay component",
      "snippet": "Host: boardActions(['get','add','update','remove','clear'], { read, write, lineHeight: 20 }); Page: render Canvas overlay above content"
    }
  ]
}
```

Design notes:
- `parts` is deduplicated so a widget planning 6 buttons only receives the `Button` card once.
- Composite parts (`hasHostHalf: true`) explicitly surface `hostFiles` and `pageFiles` alongside the `boardActions(...)` wiring snippet, addressing the open question in `widget-kit-matching.md` about parts that carry a host half.
- Items below threshold return `status: "no-match"` (signal to write custom code—and a telemetry signal for recurring missing kit parts).

## 3. Offline benchmark results (`bm25-lexical`)

Dataset: `data/kit-matching-spike/ask-first/ask-first-bench.jsonl` — **10 realistic widgets, 67 planned components** (53 in-kit, 14 non-kit covering all 7 known missing parts + widget-specific surfaces), all labeled by `gemini-agent` (author-overlap caveat noted below).

### Threshold sweep (10 widgets, 67 components)

| Threshold | In-kit Top-1 | In-kit Top-3 | Non-kit FP (of 14) | Latency (ms/query) |
|---:|---:|---:|---:|---:|
| `0.0` | 52/53 (98.1%) | 53/53 (100.0%) | 13/14 (92.9%) | 0.035 ms |
| `4.0` | 52/53 (98.1%) | 53/53 (100.0%) | 11/14 (78.6%) | 0.014 ms |
| `8.0` | **52/53 (98.1%)** | **52/53 (98.1%)** | **2/14 (14.3%)** | **0.016 ms** |
| `10.0` | 50/53 (94.3%) | 50/53 (94.3%) | 1/14 (7.1%) | 0.028 ms |
| `12.0` | 49/53 (92.5%) | 49/53 (92.5%) | 1/14 (7.1%) | 0.018 ms |

At `t = 8.0`:
- **1 in-kit miss:** `ClearSketchBtn` (*"Button that clears annotations or saves changes"*) matched `Canvas` (9.35) instead of `Button` (4.05).
- **2 non-kit false positives:** `CodeSurface` (`none`) matched `Canvas` (9.78); `RowItem` (`missing:list-row`) matched `List` (12.17).
- **12/14 non-kit items cleanly rejected** (`textarea` ×4, `collapsible` ×2, `tooltip`, `toggle-group`, `icon`, `KanbanColumns`, `RotaryKnob`, `WaveformCanvas`).

### Zero-name-overlap paraphrase stress test (12 harder queries)

To control for vocabulary overlap between the manifest author and benchmark author, `run-ask-first.mjs` includes 12 queries that avoid naming the target component:

- **Top-1:** 9/12 (**75.0%**)
- **Top-3:** 10/12 (**83.3%**)
- **Misses outside Top-3:**
  - `BrightnessScrub` (*"Draggable horizontal bar to scrub brightness 0 to 100"*) → missed `Slider`
  - `CrashStrip` (*"Highlighted strip telling the user something broke"*) → missed `Alert`

**Pluggable interface for Spike 3:** `run-ask-first.mjs` exports `evaluateMatcher(matcher, benchmark, catalogData, threshold)`. Spike 3's Core ML embedding model only needs to expose `{ name, score(query) -> [{ id, score }] }` to run on both the 67-component benchmark and the 12-item paraphrase stress split.

## 4. Ready-to-run 4-arm A/B/C/D evaluation protocol (GATED — NOT RUN)

Per `widget-kit-matching.md`, **no paid LLM runs were executed**. When Rohan approves budget, run **5 widget prompts × 4 arms = 20 runs** (start with 1 repeat, human/script-checked matches before building an automated matcher):

### Prompts (5)
1. **Code viewer with drawing overlay** (tests large composite part: `Canvas`).
2. **Kanban task tracker with search, status filter, and tabs** (tests high-control density + `Tabs`).
3. **Health check-in form with multi-line notes, severity slider, and checklist** (tests missing `textarea` handling + `Slider`/`Checkbox`/`Combobox`).
4. **Personal expense ledger with monthly line chart, category bars, and table** (tests charts + `Table` + `Stat`).
5. **Quick poll inbox with checkboxes, rating slider, and confirm modal** (tests `Dialog` + `Empty` + `Alert`).

### Arms (4)
- **Arm A (As today):** Full `widget_guide(mode: "create")` + `library` guide, no `kit_match`, no install scan.
- **Arm B (Ask-First only):** Guide omits full component list; agent calls `kit_match` once before coding (hand-verified or Spike 2/3 matcher).
- **Arm C (Scan-at-Install only):** Agent writes freely; `widget_install` returns Spike 1 AST warnings; agent does one rewrite pass and reinstalls.
- **Arm D (Both):** Ask-First before coding + AST scan warnings at install + optional rewrite pass.

### Measures recorded per run
1. Wall-clock time to a passing `widget_install` (seconds).
2. Total input/output tokens, with **rewrite-pass tokens counted separately**.
3. Count of kit parts used vs. hand-made duplicate controls (`detect.mjs` + manual check).
4. Count of **wrong suggestions followed** (measures harm from false positives).

### Estimated paid API cost (20 runs total, rough planning estimate — inferred)

| Model tier | Est. tokens / run (avg across arms) | Total tokens (20 runs) | Est. total cost |
|---|---|---|---:|
| Mid-tier (e.g. Sonnet / Gemini Pro) | ~50k in / ~8k out | ~1.0M in / ~160k out | **~$5 – $8** |
| Frontier (e.g. Opus / high reasoning) | ~50k in / ~8k out | ~1.0M in / ~160k out | **~$18 – $30** |

*Note: Arm C and Arm D add ~1 extra turn (rewrite pass) when warnings fire; actual cost scales with prompt caching hit rate.*

## Honest gaps & caveats

- **Author-overlap bias:** Both `kit-catalog.json` keywords and `ask-first-bench.jsonl` were authored in this spike. Treat the 98.1% standard BM25 score as an upper bound and use the **75.0% paraphrase split** (plus Spike 3's embedding comparison) as the more realistic signal.
- **Live agent behavior not yet measured:** Whether agents actually obey `kit_match` outputs, or whether Ask-First saves wall-clock time vs. a single rewrite pass, can only be answered by the gated 4-arm live experiment.
