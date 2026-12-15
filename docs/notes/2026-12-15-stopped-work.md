# Stopped work, Dec 15 2026

Two read-only research jobs were stopped at 10:58 PM IST before they finished. This is everything that was saved. Nothing in the code was changed.

---

## 1. Regex rule and commit check

**Ask:** list every regex in the repo with file and line, mark whether it is one of a few allowed cases, and design a check that blocks any commit adding a new regex. No replacements.

### What the writing says
- Ten mainstream AI-slop lists and tools do not name regex at all.
- Two 2026 agent-specific posts do, more narrowly: Aaliyan (Jul 2026): no regex for reading human intent. McCoy (May 2026): no regex for parsing code.
- Older backing: Atwood (2008), CWE-20 / LangSec, CWE-185, CWE-1333 (regex denial of service), OWASP, thoughtbot, DeVault.
- No existing linter flags "regex used where a parser exists".

### What the repo already has
- A commit gate: `tools/slop-check.mjs` (rules R1 to R8, baseline in `tools/slop-baseline.json`).
- It runs from `.githooks/pre-commit` (only if `core.hooksPath` is set in the clone) and from `.claude/hooks/slop-gate.sh` (blocks `git commit`, `git push`, `gh pr create` inside Claude Code). No CI runs it.
- The gate itself is built from 11 regexes.
- `typescript` is already a root dev dependency, and `berberine/mcp/src/loop-check.ts` already walks the TypeScript syntax tree.

### Counts (main at 22e596f6, found with a TypeScript syntax-tree scan, not text search)
| Where | Regex sites |
|---|---|
| Whole repo, JS/TS | 9,836 in 9,366 files |
| Inside the slop gate's scope (Berberine's own code) | 465 |
| - tools | 267 |
| - berberine | 131 |
| - desktop src | 40 |
| - desktop tests | 27 |
| DeepSeek Harness copy and vendored code | 9,371 (packages 6,534, apps 1,350, scripts 965, vendor 249, rest) |
| Python `re` calls | 62 |
| Shell lines | about 17 (text search) |
| PowerShell files | 8 |

### Sorting of the 465 (310 done, 155 not)
Of the 310 sorted: 197 not in any allowed case, 74 test assertions, 26 checks on a flat field, 13 flat character work, 0 tokenizers, 0 tool settings. Ids 156 to 310 were not sorted when the usage limit hit.

### Proposed check (not built)
One new rule inside `tools/slop-check.mjs`, no new tool or hook: find every regex creation (regex literal, `new RegExp`, `RegExp(...)`) with the TypeScript syntax tree, record them per file in `slop-baseline.json`, and refuse any regex not in the baseline. Existing ones stay listed.

### Open
- Scope: the existing gate covers Berberine's own code only. Blocking the whole repo would refuse every sync from upstream DeepSeek Harness.
- The closed list of allowed cases is not written yet.
- The full per-file list was on the stopped session's disk and is not saved here. A partly written Claude Doc exists: claude.ai/artifact/814GCUgKni3T1HHdW9ZYNx (rule section only).

---

## 2. 2026 sources on AI slop code

**Ask:** sources from 2026 only, any kind (articles, repos, talks, papers, posts), each with a named human author; pull out the habits AI agents show in code; match them against the 12 installed widgets. Read-only.

### Where it stopped (from its last status)
- Collected and opened sources: 172 kept, 125 dropped.
- Pulled 1,380 habit lines and grouped them into 27 patterns.
- Was parsing the 12 installed widgets' code to match against those patterns.
- Write-up not started.

The source list and the 27 patterns were held on the stopped session's disk and were not saved to the repo or a doc, so they are not in this file.
