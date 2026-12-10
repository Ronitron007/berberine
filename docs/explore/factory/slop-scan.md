# Slop scan of our code `factory.slop_scan`

A session scanned our code on 2026-12-08. This file gives the method, the results, and the facts about the scanner aislop.

## Method `factory.slop_scan.method`

- The scan used a snapshot of `origin/main` at `df731ebde2`. The command `git archive` made the snapshot.

- Product code is `berberine/` and the 22 files `apps/desktop/src/berberine-*.ts`. It has 21.6k lines.

- The check scripts are in `tools/`. They have 20.7k lines.

- `jscpd` counted the copied blocks. Its settings were those of `.jscpd.json`: 60 tokens, 6 lines, mode `mild`, tests left out.

- `ripgrep` counted the patterns: `as any`, `@ts-ignore`, `TODO`, and a `catch` with no code in it.

- `wc` counted the lines of each file.

A session ran these commands. Thus each number in the next part has the label "verified".

## Results `factory.slop_scan.results`

| Finding | Product code | Check scripts |
|---|---|---|
| Duplicated lines | 0.9% in 16 blocks | 10% in 123 blocks |
| `as any`, `@ts-ignore`, `TODO` | 0 | 0 |
| `as unknown as` | 11 | 0 |
| A `catch` with no code | 7, each with a comment that gives the reason | 3 with no comment |
| `console.log` or `console.debug` | 4 | 152 |
| Files with more than 1,000 lines | 3 | 3 |

The files with more than 1,000 lines:

| File | Lines |
|---|---|
| `tools/smoke-desktop.mjs` | 5,954 |
| `berberine/widgets/src/index.ts` | 2,342 |
| `berberine/mcp/src/index.ts` | 1,457 |
| `tools/widgets-main.mjs` | 1,403 |
| `berberine/mcp/src/creation.ts` | 1,294 |
| `tools/smoke-packaged-app.mjs` | 1,054 |

The largest copied block in product code has 44 lines. It is in `trace/src/client/index.ts` and `trace/src/index.ts`.

In the check scripts, these files have the most copied blocks: `canvas.mjs` (22), `widgets-change-calls.mjs` (13), `connect-adapter.mjs` (11), and `kit-service.mjs` (10).

## What the results mean `factory.slop_scan.meaning`

A session inferred these statements from the results.

- Product code shows almost no slop marks.

- The first real finding is file size. Six files have more than 1,000 lines.

- The second real finding is the copied boot code in the check scripts. A fix in one copy does not reach the other copies.

## What the scan did not cover `factory.slop_scan.limits`

- The scan did not count dead code.

- The scan did not count narrative comments.

- The lint of the repository did not run with types. The snapshot has no installed dependencies, so the type-aware rules gave false hits.

- The rules of oxlint that need no types gave no hit on product code (verified, one run with `.oxlintrc.json`).

## When the scan runs `factory.slop_scan.when`

The suggestion is one run for each PR, inside the check of the task.

- Each `jscpd` run on our code took less than 1 second (verified). Thus the scan can cover the whole repository each time.

- A run for each commit adds nothing (inferred). The implementer still changes the code between commits.

- The full scan also fits the check of a release build.

## The scanner aislop `factory.slop_scan.aislop`

aislop is an open-source CLI for the marks that coding agents leave in code. Nobody ran it on our code.

| Item | Value |
|---|---|
| Repository | `scanaislop/aislop`, MIT license |
| Version | 0.24.0 on npm (verified, `npm view aislop`) |
| Use | 815 stars, about 35,600 npm downloads in one week, one maintainer (verified) |
| First release | March 2026 (verified) |
| Size | 116 MB unpacked (verified) |
| Parts inside | knip, oxlint, and Biome (verified, its npm manifest) |
| Finds | Narrative comments, hidden exceptions, `as any` casts, dead code, very large functions |
| Method | Fixed rules, with no LLM at run time (from its docs, not tested) |
| Output | Findings with file and line, a score from 0 to 100, and SARIF |

The operator must say yes before a session downloads and runs aislop. The reason is the size of the download and the single maintainer.
