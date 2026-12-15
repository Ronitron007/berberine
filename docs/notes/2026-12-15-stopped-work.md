# Stopped work, Dec 15 2026: code findings

Two read-only jobs were stopped at 10:58 PM IST before they finished. This note keeps what they found **about the Berberine code**. Nothing in the code was changed.

The sources they read (172 articles, papers and talks from 2026) and the 27 habit patterns pulled from them are on the Notion page "Berberine: 2026 sources on AI slop in code": https://app.notion.com/p/4370f33f442e8161add8d40e071c5471

Raw data behind every number here, as the jobs left it:
- Regex job: [raw/regex/](https://github.com/Ronitron007/berberine/blob/notes/stopped-work-2026-12-15/docs/notes/2026-12-15-raw/regex) — `owned.json` (the 465 regexes below), `all.json` (all 9,836), `labels1-3.jsonl` (sorting), `scan.mjs` (the scanner).
- Sources job: [raw/slop-sources/](https://github.com/Ronitron007/berberine/blob/notes/stopped-work-2026-12-15/docs/notes/2026-12-15-raw/slop-sources) — `scan.json` (widget scan), `final_sources.json`, `pattern_hits.json`.

---

## 1. Regex in the repo

Counted on main at 22e596f6 with a TypeScript syntax-tree scan (regex literals, `new RegExp`, `RegExp(...)`), not a text search.

| Where | Regexes |
|---|---|
| Whole repo, JS/TS | 9,836 in 9,366 files |
| Berberine's own code (the slop gate's scope) | **465** |
| - tools | 267 |
| - berberine | 131 |
| - desktop src | 40 |
| - desktop tests | 27 |
| DeepSeek Harness copy and vendored code | 9,371 |
| Python `re` calls | 62 |
| Shell lines | about 17 (text search) |
| PowerShell files | 8 |

All 465 were sorted by an agent reading each one with its surrounding code (`labels1-3.jsonl`; unchecked by a person):

| Sorted as | Count |
|---|---|
| Not one of the allowed cases | 302 |
| Test assertion (checks a message or output in a test) | 110 |
| Check on one flat field (slug, hex colour, header value) | 33 |
| Flat character work (split on whitespace, trim hyphens) | 20 |

The allowed cases themselves are a draft, not a decided list.

**What the existing gate is:** `tools/slop-check.mjs` (rules R1 to R8, baseline `tools/slop-baseline.json`), run from `.githooks/pre-commit` (only if `core.hooksPath` is set) and from `.claude/hooks/slop-gate.sh` (blocks `git commit`, `git push`, `gh pr create` in Claude Code). No CI runs it. The gate is itself built from 11 regexes.

**Proposed block (not built):** one new rule inside `tools/slop-check.mjs`: find every regex with the TypeScript syntax tree, record existing ones per file in `slop-baseline.json`, refuse any new one. Open: whether it covers only Berberine's own code (blocking the whole repo would refuse every upstream sync), and the final allowed list.

---

## 2. AI-slop habits found in the 12 installed widgets

From the sources job's scan of branch `spike/installed-widgets` (110 files, 22,254 lines), matched against habits from the sources. Counts are matches of a syntax pattern; nobody has checked each hit.

| Habit | Hits | Widgets |
|---|---|---|
| `?? default` | 374 | 12 |
| `as` type cast | 372 | 12 |
| regex literal | 208 | 9 |
| native control instead of kit | 168 | 10 |
| `typeof` check | 151 | 11 |
| unused export | 147 | 6 |
| `!` non-null | 72 | 5 |
| console | 44 | 7 |
| catch doing something else | 35 | 8 |
| inline style | 29 | 10 |
| `.catch` other | 28 | 9 |
| `as unknown as` | 24 | 7 |
| catch returns a default | 24 | 5 |
| `.catch` returns default | 23 | 6 |
| raw timer | 21 | 6 |
| `\|\| default` | 21 | 5 |
| catch rethrows | 21 | 4 |
| empty catch | 13 | 5 |
| icon button with no name | 8 | 3 |
| compat comment | 5 | 5 |
| web storage | 4 | 1 |
| clickable non-button | 2 | 2 |
| index as key | 2 | 1 |
| empty `.catch` | 2 | 2 |
| catch only logs | 2 | 2 |

18 groups of copied code across widgets.

Widget size (own code, lines): tracker 6,573 · visualizer-3d 4,566 · health-compass 2,985 · music 2,101 · smoke-queue 1,085 · board 1,081 · portrait 777 · council 772 · canvas3d 729 · mulla-daily 630 · ask 514 · codex-chess 441.

Most casts: visualizer-3d 177, music 126. Most empty catches: tracker 7. Most native controls: health-compass 40, tracker 38.

---

## 3. All 465 regexes in Berberine's own code

id = position in `owned.json`. Sorted as = what it reads · the sorting. File groups largest first.

#### `tools/brand-classes.mjs` (35)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 199 | 44 | `/^(-webkit-)?mask(-image\|-box-image)?$/` | const MASK | css · not an allowed case: CSS property name of a declaration; mask properties |
| 200 | 53 | `/(?:^\|[^\w&-])#(?:[0-9a-fA-F]{3,4}\|[0-9a-fA-F]{6}\|[0-9a-fA-F]{8})(?![\w-])/` | const HEX | css · not an allowed case: CSS values and class strings; finds a hex colour |
| 201 | 54 | `/(?:^\|[^\w&-])(?:rgba?\|hsla?\|hwb\|lab\|lch\|oklab\|oklch\|color)\(/` | const FUNC | css · not an allowed case: CSS values and class strings; finds a colour function |
| 202 | 56 | `/^(fill\|stroke\|color\|stopColor\|floodColor\|lightingColor)$/` | const COLOUR_ATTRS | source-code · not an allowed case: JSX attribute name taken from the TypeScript AST |
| 203 | 57 | `/^(color\|background\|backgroundColor\|border\w*Color\|outlineColor\|fill\|stroke\|caretCo…` | const COLOUR_KEYS | css · not an allowed case: style object key (CSS property name) taken from the TypeScript AST |
| 204 | 64 | `new RegExp(ˋ^${COLOUR_UTILITY}-${TAILWIND_HUE}${OPACITY}$ˋ)` | const TAILWIND_COLOUR | css · not an allowed case: Tailwind colour class name; pattern built from string parts |
| 205 | 65 | `new RegExp(ˋ^--color-${TAILWIND_HUE}$ˋ)` | const TAILWIND_VAR | css · not an allowed case: CSS custom property name of the Tailwind palette |
| 206 | 67 | `/(?:^\|[^\w-])\.dark(?![\w-])/` | const DARK_SELECTOR | css · not an allowed case: CSS selector or string literal; finds a .dark selector |
| 207 | 68 | `/data-ds-dark-theme\|dsDarkTheme/` | const DARK_THEME | css · not an allowed case: CSS selector, at-rule params or string literal; finds dark-theme attribute |
| 208 | 88 | `/^shadow-(?!none$)/` | array item | css · not an allowed case: Tailwind class name; shadow- prefix except shadow-none |
| 209 | 89 | `/^ring-/` | array item | css · not an allowed case: Tailwind class name; ring- prefix |
| 210 | 128 | `/\s+/` | .split(regex) | plain-text · flat character work: class-list string literal split on whitespace |
| 211 | 132 | `/(\s+)/` | .split(regex) | plain-text · not an allowed case: class-list template part split on whitespace; separators kept by capture group |
| 212 | 172 | `/\.((?:\\[0-9a-fA-F]{1,6} ?\|\\[^\n0-9a-fA-F]\|[A-Za-z0-9_\-\u0080-￿])+)/g` | .matchAll(regex) | css · not an allowed case: CSS sheet text; captures each class name in selectors |
| 213 | 173 | `/\\([0-9a-fA-F]{1,6}) ?\|\\(.)/g` | .replace(regex) | css · not an allowed case: CSS class name; undoes CSS escapes through capture groups |
| 214 | 236 | `/\(\s*(--[\w-]+)/g` | .matchAll(regex) | css · not an allowed case: CSS value or class string; captures custom property names |
| 215 | 240 | `/^--(bb\|dsw\|ds)-/` | regex.test() | css · not an allowed case: CSS custom property name; prefix test |
| 216 | 251 | `/['"]/g` | .replace(regex) | source-code · not an allowed case: property name source text from the AST; quote characters stripped |
| 217 | 259 | `/^#[0-9a-fA-F]+$/` | regex.test() | css · not an allowed case: trimmed string literal; whole-value test for a hex colour |
| 218 | 260 | `/\s+/` | .split(regex) | plain-text · flat character work: string literal split on whitespace into class tokens |
| 219 | 266 | `/[,;]$/` | .replace(regex) | css · not an allowed case: token of a colour string; trailing comma or semicolon stripped |
| 220 | 267 | `/\[([^\]]*)\]/` | regex.exec() | css · not an allowed case: Tailwind utility; captures the arbitrary value in brackets |
| 221 | 267 | `/--[\w-]+/g` | .replace(regex) | css · not an allowed case: Tailwind arbitrary value; custom property names removed |
| 222 | 267 | `/[a-zA-Z]+/g` | .match(regex) | css · not an allowed case: Tailwind arbitrary value; alphabetic words pulled out |
| 223 | 279 | `/^!/` | .replace(regex) | css · not an allowed case: Tailwind class; leading important mark stripped |
| 224 | 279 | `/!$/` | .replace(regex) | css · not an allowed case: Tailwind class; trailing important mark stripped |
| 225 | 280 | `/(^\|:)dark:/` | regex.test() | css · not an allowed case: Tailwind variant prefix of a class; finds the dark: variant |
| 226 | 281 | `new RegExp(ˋ^text-destructive${OPACITY}$ˋ)` | regex.test() | css · not an allowed case: Tailwind class name; text-destructive with optional opacity |
| 227 | 284 | `new RegExp(ˋ^${COLOUR_UTILITY}-(?:${palette.map((entry) => entry.replace(/[-]/g, '\\-')).j…` | const brand | css · not an allowed case: Tailwind class name; pattern built from palette entry names |
| 228 | 284 | `/[-]/g` | .replace(regex) | css · not an allowed case: palette entry name; hyphens escaped to build another regex |
| 229 | 314 | `/^dark\b/` | regex.test() | css · not an allowed case: params of a CSS @custom-variant rule |
| 230 | 326 | `/var\([^)]*\)/g` | .replace(regex) | css · not an allowed case: CSS declaration value; var() calls removed |
| 231 | 326 | `/(?<![\w-])[a-zA-Z]+(?![\w-])/g` | .match(regex) | css · not an allowed case: CSS declaration value; alphabetic words pulled out |
| 232 | 339 | `/\.tsx?$/` | regex.test() | path · not an allowed case: file path; .ts or .tsx extension test |
| 233 | 346 | `/\.(tsx?\|css)$/` | regex.test() | path · not an allowed case: file name; .ts, .tsx or .css extension test |

#### `tools/smoke-desktop.mjs` (23)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 362 | 239 | `/\[E\] .*mcp: the token file \S+mcp-tokens\.json was not written; no token was issued/u` | const TOKEN_LOG_LINE | program-output · test assertion: lines of the desktop app log, checked for the token error line |
| 363 | 521 | `/:(\d+)\s+\(LISTEN\)/g` | .matchAll(regex) | program-output · not an allowed case: lsof output; captures the listening port numbers |
| 364 | 899 | `/^probe pid (\d+)$/u` | regex.exec() | program-output · not an allowed case: probe element text read from the page; captures the pid |
| 365 | 1595 | `/show the widget/i` | regex.test() | error-message · test assertion: next step text of the widget_screenshot error, checked in the smoke script |
| 366 | 1718 | `/again/i` | regex.test() | error-message · test assertion: next step text of the widget_screenshot error, checked in the smoke script |
| 367 | 1746 | `/click/i` | regex.test() | program-output · test assertion: tooltip text read from the header under test, checked for wording |
| 368 | 2683 | `/berberine-supervisor (\{.*\})/g` | .matchAll(regex) | program-output · not an allowed case: desktop app log text; captures supervisor event JSON blobs |
| 369 | 2807 | `/Electron\|desktop-host/u` | regex.test() | command-line · not an allowed case: command line of a process in the app process group |
| 370 | 2866 | `/berberine-fatal-dialog (\{.*\})/u` | regex.exec() | program-output · not an allowed case: desktop app log text; captures the fatal dialog JSON blob |
| 371 | 2870 | `/^crash-.*-host\.log$/u` | regex.test() | path · not an allowed case: file name in the temp logs folder |
| 372 | 3263 | `/Electron/u` | regex.test() | command-line · not an allowed case: command line of the process named by mcp.json |
| 373 | 3315 | `/berberine-mcp-port (\{.*\})/g` | .matchAll(regex) | program-output · not an allowed case: desktop app log text; captures mcp-port event JSON blobs |
| 374 | 3451 | `/its args schema refuses \{\}/` | regex.test() | program-output · not an allowed case: warning lines of the install answer, filtered to drop one known warning |
| 375 | 3773 | `/^berberine-\d{8}T\d{6}Z-\d+\.log$/u` | regex.test() | path · not an allowed case: file name in the app logs folder |
| 376 | 3777 | `new RegExp(ˋ^\\d{4}-\\d{2}-\\d{2}T[\\d:.]+Z ${source} ˋ, 'u')` | regex.test() | program-output · test assertion: lines of the app log file, checked for a line of each source |
| 377 | 4099 | `/^\d+$/u` | regex.test() | flat-field · flat field check: state rev value read from the widget row under test |
| 378 | 4226 | `/^\d+$/u` | regex.test() | flat-field · flat field check: state rev value read from the widget row under test |
| 379 | 4292 | `/type="(\w+)"/u` | regex.exec() | program-output · not an allowed case: lsappinfo stdout; captures the app type value |
| 380 | 4302 | `/pid = (\d+)/u` | regex.exec() | program-output · not an allowed case: lsappinfo stdout; captures the front app pid |
| 381 | 4499 | `/Electron\|desktop-host/u` | regex.test() | command-line · not an allowed case: command line of a process in the app process group |
| 382 | 4990 | `/kit: (?:made kit version 1\|kit version \d+ is ready)/u` | regex.test() | program-output · test assertion: desktop app log text, polled for the kit ready line |
| 383 | 5593 | `/^(\S+) pending (\S+)$/` | regex.exec() | other · not an allowed case: one line of the rows.host.txt list file; captures both tokens |
| 384 | 5598 | `/^\S+$/` | regex.test() | flat-field · not an allowed case: one stripped line of rows.host.txt, checked to be a single token |

#### `tools/desktop-release.test.mjs` (21)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 248 | 51 | `/HTTPS origin/` | .throws(regex) | error-message · test assertion: asserts thrown error says HTTPS origin |
| 249 | 66 | `new RegExp(ˋ\\b${setting}\\bˋ)` | .match(regex) | error-message · test assertion: asserts error message names the setting; regex built from setting name |
| 250 | 75 | `/pull_request\|merge_group\|branches:\|tags:/` | .doesNotMatch(regex) | source-code · not an allowed case: workflow YAML file text; asserts other triggers are absent |
| 251 | 97 | `/berberine\/release\.json/` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts release.json path is named |
| 252 | 98 | `/berberine\/changelog\.json/` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts changelog.json path is named |
| 253 | 103 | `/until mkdir "\$LOCK_DIR"/` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts the lock mkdir loop |
| 254 | 104 | `/printf 'run_id=%s\\nrun_attempt=%s\\npid=%s\\nlock_inode=%s\\nlock_birth=%s\\n' "\$GITHUB…` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts the owner-file printf command |
| 255 | 106 | `/rmdir\|LOCK_TAKEN/` | .doesNotMatch(regex) | source-code · not an allowed case: workflow YAML file text; asserts rmdir and LOCK_TAKEN are absent |
| 256 | 111 | `/^node tools\/release-run-cleanup\.mjs --preflight --work-folder "\$GITHUB_WORKSPACE" --te…` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts the preflight cleanup command line |
| 257 | 116 | `/^node tools\/release-run-cleanup\.mjs --after --work-folder "\$GITHUB_WORKSPACE" --temp-f…` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts the after-run cleanup command line |
| 258 | 129 | `/prefix="releases\/\$version\/b\$build\/"/` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts the releases prefix assignment |
| 259 | 130 | `/prefix="candidates\/\$version\/b\$build\/\$GITHUB_RUN_NUMBER\.\$GITHUB_RUN_ATTEMPT\/"/` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts the candidates prefix assignment |
| 260 | 131 | `/files=\("\$DMG"\)/` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts the files array assignment |
| 261 | 132 | `/files\+=\("\$RUNNER_TEMP\/receipt\.json"\)/` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts receipt is appended to files array |
| 262 | 133 | `/upload-release-r2\.mjs --prefix "\$prefix" "\$\{files\[@\]\}"/` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts the upload command line |
| 263 | 140 | `/node tools\/promote-release-r2\.mjs/` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts the promote command |
| 264 | 144 | `/gh release create/` | .match(regex) | source-code · not an allowed case: shell script of a workflow step; asserts gh release create |
| 265 | 145 | `/\$DMG\|\$ZIP\|\.dmg\|\.zip/` | .doesNotMatch(regex) | source-code · not an allowed case: shell script of a workflow step; asserts no disk image or zip names |
| 266 | 150 | `/DMG\|ZIP\|\.dmg\|\.zip/` | .doesNotMatch(regex) | path · not an allowed case: path setting of an upload-artifact workflow step |
| 267 | 157 | `/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/` | .match(regex) | version · not an allowed case: workflow action reference owner/repo@sha; whole-value assertion |
| 268 | 161 | `/secrets\.(\w+)/g` | .matchAll(regex) | source-code · not an allowed case: workflow YAML file text; captures secret names |

#### `tools/kit-service.mjs` (20)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 275 | 140 | `/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/` | regex.test() | program-output · not an allowed case: host stdout; waits until the tokened local URL is printed |
| 276 | 260 | `/^\d+$/` | regex.test() | path · not an allowed case: folder names in the kit versions directory; digits-only test |
| 277 | 323 | `/^minimumReleaseAge: 1440$/m` | regex.test() | source-code · not an allowed case: pnpm-workspace.yaml text; asserts the minimumReleaseAge line |
| 278 | 323 | `/^dangerouslyAllowAllBuilds: true$/m` | regex.test() | source-code · not an allowed case: pnpm-workspace.yaml text; asserts the dangerouslyAllowAllBuilds line |
| 279 | 345 | `/^2\.\d+\.\d+$/` | regex.test() | version · not an allowed case: dependency version in package.json; 2.x.y shape test |
| 280 | 348 | `/^4\.\d+\.\d+$/` | regex.test() | version · not an allowed case: dependency version in package.json; 4.x.y shape test |
| 281 | 374 | `/^core-js@/` | regex.test() | version · not an allowed case: refused package spec name@version; core-js prefix test |
| 282 | 381 | `/core-js@[^/\s]+\/node_modules\/core-js postinstall: Done/` | regex.test() | program-output · not an allowed case: pnpm.log text written by pnpm; asserts core-js postinstall line |
| 283 | 392 | `/^react(?:-dom)?@/` | regex.test() | path · not an allowed case: folder names in node_modules/.pnpm; react@ or react-dom@ prefix |
| 284 | 398 | `/^3\.\d+\.\d+$/` | regex.test() | version · not an allowed case: dependency version in package.json; 3.x.y shape test |
| 285 | 428 | `/kit: kit version 6 is ready/` | regex.test() | program-output · test assertion: asserts host log says kit version 6 is ready |
| 286 | 478 | `/kit: (?:kit version \d+ is ready\|made kit version 1\|the widget kit is unavailable)/` | regex.test() | program-output · test assertion: host log of this start; polled and asserted for kit start wording |
| 287 | 486 | `/its start runs/` | regex.test() | error-message · test assertion: asserts kit-unavailable error message says its start runs |
| 288 | 487 | `/again/` | regex.test() | error-message · test assertion: asserts next step text of the error says again |
| 289 | 493 | `/kit: kit version \d+ is ready/` | regex.test() | program-output · test assertion: asserts host log says a kit version is ready |
| 290 | 514 | `/^\d/` | regex.test() | version · not an allowed case: dependency version in package.json; starts-with-digit test |
| 291 | 514 | `/^\d/` | regex.test() | version · not an allowed case: dependency version in package.json; starts-with-digit test |
| 292 | 542 | `/again/` | regex.test() | error-message · test assertion: asserts next step text of the error says again |
| 293 | 604 | `/kit: kit version \d+ is ready \(pnpm ([^)]+)\)/` | regex.exec() | program-output · not an allowed case: host log; captures the pnpm version from the ready line |
| 294 | 617 | `/NO_OFFLINE_TARBALL\|offline install/` | regex.test() | error-message · test assertion: asserts kit unavailable reason names the offline install failure |

#### `tools/widgets-mcp.mjs` (19)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 436 | 183 | `/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/` | regex.exec() | program-output · not an allowed case: host stdout; the matched local URL with token is returned |
| 437 | 338 | `/modes\.create\|create/` | regex.test() | error-message · test assertion: settings error text of the berberine_modes answer, checked for wording |
| 438 | 376 | `/requestId/` | regex.test() | program-output · not an allowed case: interact guide text returned by the widget_guide tool, checked for a word |
| 439 | 376 | `/widget_changes/` | regex.test() | program-output · not an allowed case: interact guide text returned by the widget_guide tool, checked for a word |
| 440 | 376 | `/cursor/` | regex.test() | program-output · not an allowed case: interact guide text returned by the widget_guide tool, checked for a word |
| 441 | 400 | `/interact/` | regex.test() | error-message · test assertion: next step text of the invalid-args error, checked for wording |
| 442 | 426 | `/widget_describe/` | regex.test() | error-message · test assertion: next step text of the invalid-args error, checked for wording |
| 443 | 538 | `/Ask the user/` | regex.test() | error-message · test assertion: next step text of the operator-choice error, checked for wording |
| 444 | 549 | `/Ask the user to unlock/` | regex.test() | error-message · test assertion: next step text of the window-locked error, checked for wording |
| 445 | 549 | `/locked false/` | regex.test() | error-message · test assertion: next step text of the window-locked error, checked for wording |
| 446 | 578 | `/changed no field/` | regex.test() | error-message · test assertion: next step text of the not-resizable error, checked for wording |
| 447 | 578 | `/still change/` | regex.test() | error-message · test assertion: next step text of the not-resizable error, checked for wording |
| 448 | 689 | `/call widget_await in a loop/` | regex.test() | program-output · test assertion: description text of the widget_await tool, checked for wording |
| 449 | 689 | `/since/` | regex.test() | program-output · test assertion: description text of the widget_await tool, checked for wording |
| 450 | 843 | `/widget_await.*since/` | regex.test() | program-output · test assertion: next step text of the widget_await timeout answer, checked for wording |
| 451 | 849 | `/widget_list/` | regex.test() | program-output · test assertion: next step text of the widget_await reset answer, checked for wording |
| 452 | 1006 | `/locked false first/` | regex.test() | error-message · test assertion: next step text of the window-locked error, checked for wording |
| 453 | 1006 | `/Ask the user/` | regex.test() | error-message · test assertion: next step text of the window-locked error, checked for wording |
| 454 | 1040 | `/Tell the user/` | regex.test() | error-message · test assertion: next step text of the no-window error, checked for wording |

#### `apps/desktop/src/berberine-migration.ts` (16)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 14 | 66 | `/@deepwidgets\//g` | array item | source-code · not an allowed case: old @deepwidgets/ scope rewritten in profile JSON, YAML files and link names |
| 15 | 67 | `/deepwidgets-agent-/g` | array item | source-code · not an allowed case: old deepwidgets-agent- prefix rewritten in profile JSON, YAML files and link names |
| 16 | 68 | `/deepwidgets-widgets/g` | array item | source-code · not an allowed case: old deepwidgets-widgets name rewritten in profile JSON, YAML files and link names |
| 17 | 69 | `/deepwidgets-widget-/g` | array item | source-code · not an allowed case: old deepwidgets-widget- prefix rewritten in profile JSON, YAML files and link names |
| 18 | 70 | `/deepwidgets-kit/g` | array item | source-code · not an allowed case: old deepwidgets-kit name rewritten in profile JSON, YAML files and link names |
| 19 | 71 | `/deepWidgets widget /g` | array item | source-code · not an allowed case: old deepWidgets widget phrase rewritten in profile JSON, YAML files and link names |
| 20 | 76 | `/@deepwidgets\/(shell\|widget-kit)\b/g` | array item | source-code · not an allowed case: old package import names rewritten in widget page source files |
| 21 | 77 | `/deepwidgets:widget\b/g` | array item | source-code · not an allowed case: old virtual module name rewritten in widget page source files |
| 22 | 78 | `/(?<![A-Za-z0-9_-])data-dw(?![A-Za-z0-9_-])/g` | array item | source-code · not an allowed case: data-dw attribute name rewritten in widget page source files |
| 23 | 79 | `/(?<![A-Za-z0-9_$])dataset\.dw(?![A-Za-z0-9_$])/g` | array item | source-code · not an allowed case: dataset.dw property access rewritten in widget page source files |
| 24 | 80 | `/(?<![A-Za-z0-9_-])dwm-(?=[a-z])/g` | array item | source-code · not an allowed case: dwm- name prefix rewritten in widget page source files |
| 25 | 82 | `/(?<![A-Za-z0-9_-])dw-(core\|surface\|state\|skeleton\|notice)(?![A-Za-z0-9_])/g` | array item | source-code · not an allowed case: dw- core class names rewritten in widget page source files |
| 26 | 107 | `/[.*+?^${}()\|[\]\\]/g` | .replace(regex) | path · not an allowed case: regex metacharacters escaped in a folder path before building another regex |
| 27 | 119 | `new RegExp(ˋ${escape(from)}(?=[\\\\/"'\\s]\|$)ˋ, 'gm')` | .replace(regex) | source-code · not an allowed case: old home folder path found inside config file text and link targets |
| 28 | 126 | `/\u0000(\d+)\u0000/g` | .replace(regex) | source-code · not an allowed case: numbered placeholder markers in rewritten file text, index captured and used |
| 29 | 240 | `/^versions\/[1-9]\d*$/` | regex.test() | path · not an allowed case: symlink target tested as versions/<number> |

#### `tools/slop-check.test.mjs` (16)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 341 | 63 | `/R1 lint/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 342 | 64 | `/no-unused-vars/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 343 | 73 | `/R2 file-size/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 344 | 79 | `/has 407 > limit 406/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 345 | 85 | `/R2 fn-size/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 346 | 105 | `/R3 duplication \(tools\./` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 347 | 114 | `/R4 type-escapes/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 348 | 115 | `/R4 silent-catches/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 349 | 132 | `/R5 singletons/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 350 | 133 | `/R5 test-backdoors/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 351 | 134 | `/R6 cross-package-test/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 352 | 135 | `/R7 claude-md-budget/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 353 | 136 | `/R8 inline-html/` | .match(regex) | program-output · test assertion: output of the slop-check script, asserted in its test |
| 354 | 159 | `/R5 singletons/` | .match(regex) | program-output · test assertion: deny reason text returned by the commit hook, asserted in its test |
| 355 | 163 | `/R5 singletons/` | .match(regex) | program-output · test assertion: deny reason text returned by the commit hook, asserted in its test |
| 356 | 183 | `/R5 singletons/` | regex.test() | program-output · test assertion: stdout and stderr of the pre-commit hook, asserted in its test |

#### `apps/desktop/tests/berberine-window-bar-page.spec.ts` (15)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 52 | 24 | `new RegExp(ˋdata-bar="${name}"[^>]* data-tip="([^"]+)"ˋ)` | regex.exec() | xml-html · not an allowed case: header page HTML, data-tip attribute value captured |
| 53 | 26 | `new RegExp(ˋ<button [^>]*data-bar="${name}"[^>]*>ˋ)` | regex.exec() | xml-html · not an allowed case: header page HTML, one button opening tag extracted |
| 54 | 28 | `new RegExp(ˋ<button [^>]*data-bar="${name}"[^>]*>(.*?)</button>ˋ)` | regex.exec() | xml-html · not an allowed case: header page HTML, inner markup of one button captured |
| 55 | 33 | `/<script/i` | .toMatch(regex) | xml-html · not an allowed case: header page HTML asserted to hold no script tag |
| 56 | 39 | `/#FF5F57\|#FEBC2E/i` | .toMatch(regex) | xml-html · not an allowed case: header page HTML asserted to hold no red or yellow hex colours |
| 57 | 40 | `/data-bar="lock"\|Lock Position/i` | .toMatch(regex) | xml-html · not an allowed case: header page HTML asserted to hold no lock control or label |
| 58 | 63 | `/\[data-bar=title\]\{([^}]*)\}/` | regex.exec() | css · not an allowed case: inline CSS of the header page, title rule declarations captured |
| 59 | 69 | `/position:absolute\|left:\|right:/` | .toMatch(regex) | css · not an allowed case: CSS declarations of the title rule asserted to lack position properties |
| 60 | 79 | `/click to show it only on this desktop/i` | .toMatch(regex) | program-output · not an allowed case: exported tooltip text constant asserted for expected wording in a spec |
| 61 | 81 | `/click/i` | .toMatch(regex) | program-output · not an allowed case: exported tooltip text constant asserted to contain the word click |
| 62 | 83 | `/ title=/` | .toMatch(regex) | xml-html · not an allowed case: button opening tag markup asserted to have no title attribute |
| 63 | 84 | `/role="tooltip"/g` | .match(regex) | xml-html · not an allowed case: header page HTML, role tooltip occurrences counted |
| 64 | 90 | `/^<path d="M12 17v5"\/>/` | .toMatch(regex) | xml-html · not an allowed case: SVG path markup constant asserted to start with the pin path |
| 65 | 97 | `/role="menuitem(?:checkbox)?" data-bar="([a-z]+)"[^>]*>.*?<span>([^<]+)<\/span>/g` | const item | xml-html · not an allowed case: header page HTML, menu item names and labels captured |
| 66 | 118 | `/\[data-(?:hover\|menu\|layer)=[a-z]+\] \[data-bar=lock-mark\]/` | .toMatch(regex) | css · not an allowed case: inline CSS of the header page asserted to lack a lock-mark selector |

#### `berberine/widgets/tests/look.spec.ts` (14)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 185 | 71 | `/widgets: w: window\.icon is \{ lucide/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error names window.icon and lucide |
| 186 | 72 | `/window\.icon/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error names window.icon |
| 187 | 73 | `/window\.icon/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error names window.icon |
| 188 | 74 | `/window\.icon/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error names window.icon |
| 189 | 75 | `/window\.icon/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error names window.icon |
| 190 | 77 | `/window\.icon/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error names window.icon |
| 191 | 80 | `/window\.icon/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error names window.icon |
| 192 | 81 | `/window\.icon/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error names window.icon |
| 193 | 82 | `/window\.icon/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error names window.icon |
| 194 | 83 | `/widgets: w: window\.color is a hex colour/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error says window.color is a hex colour |
| 195 | 84 | `/window\.color/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error names window.color |
| 196 | 89 | `/unknown field "layer"/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error says unknown field layer |
| 197 | 90 | `/names no field/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error says names no field |
| 198 | 91 | `/^color is a hex colour/u` | .toThrow(regex) | error-message · test assertion: asserts thrown error starts with color is a hex colour |

#### `berberine/mcp/src/creation.ts` (12)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 83 | 64 | `/\.(?:[cm]?[jt]s\|[jt]sx)$/` | const SOURCE_FILE | path · not an allowed case: file extension of esbuild input file paths |
| 84 | 77 | `/^\.page-link-/` | const PAGE_LINK_TMP | path · not an allowed case: folder entry name tested for the .page-link- prefix |
| 85 | 79 | `/^[a-z0-9][a-z0-9-]{0,62}$/` | const SLUG_DIR | path · not an allowed case: folder entry name under the widget root tested as a slug |
| 86 | 231 | `/([\\/])app\.asar(?=[\\/])/u` | .replace(regex) | path · not an allowed case: app.asar folder segment inside a gate asset path |
| 87 | 323 | `/[\\/]/` | .split(regex) | path · not an allowed case: relative file path split on slash and backslash |
| 88 | 420 | `/^[^\s:]+:\d+:\d+: /` | regex.test() | program-output · not an allowed case: oxlint output lines tested for file:line:col prefix to keep them |
| 89 | 491 | `/heap\|out of memory/i` | regex.test() | program-output · not an allowed case: test process stderr tested for heap or out of memory wording |
| 90 | 645 | `/widgets: [a-z0-9-]+: window[ .]/` | regex.test() | error-message · not an allowed case: gate diagnostic lines tested for a widgets window error to choose advice |
| 91 | 824 | `/^(file\|link):(.*)$/s` | regex.exec() | version · not an allowed case: dependency spec file: or link: with a path, both parts captured |
| 92 | 825 | `/^~(?=$\|[\\/])/` | .replace(regex) | path · not an allowed case: leading tilde of a local dependency path |
| 93 | 857 | `/^(?:file\|link):(.+)$/s` | regex.exec() | version · not an allowed case: dependency spec file: or link:, path part captured |
| 94 | 1009 | `/^\s+disabled: true$/m` | regex.test() | source-code · not an allowed case: cordis.patch.yml YAML text tested for a disabled: true line |

#### `berberine/mcp/src/index.ts` (11)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 95 | 86 | `/^(?:localhost\|127\.0\.0\.1\|\[::1\])(?::\d{1,5})?$/i` | const LOOPBACK_HOST | url · not an allowed case: HTTP Host header tested as loopback host with optional port |
| 96 | 87 | `/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/` | const LOOPBACK_V4 | url · not an allowed case: socket IP address tested as 127.x.x.x |
| 97 | 88 | `/^[\x20-\x7e]{1,64}$/` | const AGENT_NAME | flat-field · flat field check: whole-value test of an agent name as printable ASCII |
| 98 | 90 | `/^[A-Za-z0-9_-]{22,256}$/` | const CHALLENGE | flat-field · flat field check: whole-value test of a base64url or hex challenge |
| 99 | 92 | `/^[a-z0-9][a-z0-9-]{0,62}$/` | const SLUG | flat-field · flat field check: whole-value slug check passed to zod string regex on tool input |
| 100 | 627 | `/^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/` | regex.exec() | program-output · not an allowed case: ps etime output, days hours minutes seconds captured and used |
| 101 | 986 | `/^Bearer (\S+)$/` | regex.exec() | other · not an allowed case: HTTP Authorization header value, bearer token captured and used |
| 102 | 1336 | `/ reaches (.+?), outside the page folder/` | regex.exec() | program-output · not an allowed case: fence warning line, the reached path captured and used |
| 103 | 1336 | `/ the import (".+?")/` | regex.exec() | program-output · not an allowed case: fence warning line, the quoted import captured and used |
| 104 | 1453 | `/[^a-z0-9]+/g` | .replace(regex) | plain-text · flat character work: agent name, runs of other characters collapsed to a dash |
| 105 | 1453 | `/^-\|-$/g` | .replace(regex) | plain-text · flat character work: leading and trailing dash stripped from the agent id base |

#### `tools/slop-check.mjs` (11)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 330 | 35 | `new RegExp(ˋ\\b${'as'}\\s+(?:any\|unknown)\\b\|@ts-(?:ignore\|expect-error\|nocheck)ˋ, 'g'…` | const TYPE_ESCAPE_RE | source-code · not an allowed case: source lines of repo files, counted for type escapes |
| 331 | 36 | `/\.catch\(\s*\(\s*\)\s*=>\s*(?:\{\s*\}\|undefined\|null\|false)\s*\)\|\bcatch\s*(?:\([^)]*…` | const SILENT_CATCH_RE | source-code · not an allowed case: source lines of repo files, counted for silent catches |
| 332 | 37 | `/\/\/\s*ignore-error:\s*\S/` | const IGNORE_TAG_RE | source-code · not an allowed case: source line, checked for an ignore-error comment tag |
| 333 | 38 | `/^(?:let\s+[A-Za-z_$]\|const\s+[A-Za-z0-9_$]+\s*=\s*new\s+(?:Map\|Set\|WeakMap\|WeakSet)\s…` | const SINGLETON_RE | source-code · not an allowed case: source line, checked for a module-level let or collection |
| 334 | 39 | `new RegExp(ˋRuntime\\.${'queryObjects'}\|\\b(?:window\|globalThis)\\.__(?:dw\|brne\|berber…` | const BACKDOOR_RE | source-code · not an allowed case: source lines of repo files, counted for test backdoors |
| 335 | 40 | `/\.\.\/berberine\//` | const CROSS_IMPORT_RE | source-code · not an allowed case: source lines of test files, counted for cross-package imports |
| 336 | 41 | `new RegExp(ˋ${'data:text'}/htmlˋ, 'g')` | const INLINE_HTML_RE | source-code · not an allowed case: source lines of repo files, counted for inline HTML data URLs |
| 337 | 42 | `/^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/` | const FN_DECL_RE | source-code · not an allowed case: source line; captures the declared function name |
| 338 | 45 | `/\.(?:spec\|test)\.[a-z]+$/u` | regex.test() | path · not an allowed case: repo-relative file path, checked for a test file suffix |
| 339 | 142 | `/\/\/.*$/u` | .replace(regex) | source-code · not an allowed case: source line; removes the trailing line comment |
| 340 | 181 | `/\.(?:ts\|tsx)$/u` | regex.test() | path · not an allowed case: repo-relative file path, checked for ts or tsx extension |

#### `tools/widgets-main.mjs` (10)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 421 | 145 | `/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/` | .match(regex) | program-output · not an allowed case: host stdout; captures the printed local URL with its token |
| 422 | 242 | `/"type":"hello"[^\n]*\n/` | regex.test() | json · not an allowed case: event stream text, tested for a complete hello JSON line |
| 423 | 379 | `/^berberine-widget-main-legacy@link:/` | regex.test() | version · not an allowed case: package source spec of a listed bundle row |
| 424 | 379 | `/^link:/` | regex.test() | version · not an allowed case: package source spec of a listed bundle row |
| 425 | 504 | `/turn it on in the main window/` | regex.test() | program-output · test assertion: next step text of the reload answer, checked for wording |
| 426 | 791 | `/^\d+\.\d+\.\d+/` | regex.test() | version · not an allowed case: version string of a core kit package |
| 427 | 811 | `/^4\.\d+\.\d+$/` | regex.test() | version · not an allowed case: version string of the date-fns kit extra |
| 428 | 848 | `/^core-js(?:@\|$)/` | regex.test() | version · not an allowed case: package spec named by the kit install error |
| 429 | 995 | `/setLoginItem\|shortcut/u` | regex.test() | flat-field · not an allowed case: action name of the main widget, matched against two names |
| 430 | 1233 | `/no Electron main/` | regex.test() | error-message · test assertion: refusal message of the quit action, checked for wording |

#### `berberine/shell/tests/contrast.spec.mjs` (8)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 150 | 16 | `/\/\*[\s\S]*?\*\//g` | .replace(regex) | css · not an allowed case: CSS file text, block comments removed |
| 151 | 20 | `/[[\]]/g` | .replace(regex) | css · not an allowed case: square brackets escaped in a CSS selector before building another regex |
| 152 | 21 | `new RegExp(ˋ(?:^\|[}\\s])${escaped}\\s*\\{([^}]*)\\}ˋ, 'g')` | .matchAll(regex) | css · not an allowed case: CSS text, the declarations block of one selector captured |
| 153 | 23 | `/(--[\w-]+)\s*:\s*([^;]+);/g` | .matchAll(regex) | css · not an allowed case: CSS declarations, custom property names and values captured |
| 154 | 32 | `/@media \(prefers-color-scheme: dark\)\s*\{([\s\S]*)\}\s*$/` | regex.exec() | css · not an allowed case: CSS file text, the dark media block body captured |
| 155 | 43 | `/^#([0-9a-f]{6})$/i` | regex.exec() | css · not an allowed case: CSS value tested as a hex colour, digits captured and parsed |
| 156 | 45 | `/^var\((--[\w-]+)\s*(?:,\s*(.+))?\)$/` | regex.exec() | css · not an allowed case: CSS var() value in a contrast test; captures name and fallback |
| 157 | 52 | `/^color-mix\(in srgb,\s*(.+?)\s+(\d+(?:\.\d+)?)%\s*,\s*(.+)\)$/` | regex.exec() | css · not an allowed case: CSS color-mix() value; captures both colours and the percentage |

#### `berberine/widgets/src/look.ts` (8)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 176 | 43 | `/^#[0-9a-f]{6}$/u` | .regex(regex) | flat-field · flat field check: hex colour field in a zod schema, whole-value check |
| 177 | 52 | `/^[a-z0-9]+(?:-[a-z0-9]+)*$/u` | const LUCIDE_NAME | flat-field · flat field check: Lucide icon name, whole-value validity test |
| 178 | 57 | `/^[\p{L}\p{N}\p{P}\p{S}][\p{L}\p{N}\p{M}\p{P}\p{S}]{0,7}$/u` | const GLYPH_TEXT | flat-field · flat field check: glyph text of at most 8 code points, whole-value validity test |
| 179 | 62 | `/[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}\…` | const EMOJI_PART | flat-field · not an allowed case: glyph text; unanchored character-class test for any emoji part |
| 180 | 86 | `/^#[0-9A-Fa-f]{6}$/u` | regex.test() | flat-field · flat field check: hex colour value, whole-value validity test |
| 181 | 148 | `/[\s_-]+/u` | .split(regex) | plain-text · flat character work: widget title split on whitespace, underscore and hyphen runs |
| 182 | 148 | `/[\p{L}\p{N}]/u` | regex.exec() | plain-text · not an allowed case: one word of a title; takes the first letter or digit matched |
| 183 | 149 | `/\p{L}/u` | regex.exec() | flat-field · not an allowed case: widget slug; takes the first letter matched |

#### `tools/check-desktop-release.test.mjs` (8)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 239 | 26 | `/clean/` | .throws(regex) | error-message · test assertion: asserts thrown error says clean |
| 240 | 27 | `/disagrees/` | .throws(regex) | error-message · test assertion: asserts thrown error says disagrees |
| 241 | 28 | `/disagrees/` | .throws(regex) | error-message · test assertion: asserts thrown error says disagrees |
| 242 | 30 | `/different commit/` | .throws(regex) | error-message · test assertion: asserts thrown error says different commit |
| 243 | 38 | `/JSON array/` | .throws(regex) | error-message · test assertion: asserts thrown error says JSON array |
| 244 | 42 | `/duplicate version/` | .throws(regex) | error-message · test assertion: asserts thrown error says duplicate version |
| 245 | 45 | `/YYYY-MM-DD/` | .throws(regex) | error-message · test assertion: asserts thrown error says YYYY-MM-DD |
| 246 | 48 | `/non-empty/` | .throws(regex) | error-message · test assertion: asserts thrown error says non-empty |

#### `berberine/shell/scripts/guide.ts` (7)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 124 | 29 | `/Pass one @-prefixed step bare, e\.g\. Button\("Ask", @ToAssistant\("Tell me more"\)\)\. P…` | property find | source-code · not an allowed case: lang-core prompt Markdown text, one sentence found and replaced |
| 125 | 32 | `/^- @ToAssistant\(.*\n/m` | property find | source-code · not an allowed case: lang-core prompt Markdown text, the @ToAssistant list line removed |
| 126 | 33 | `/^- @OpenUrl\(.*\n/m` | property find | source-code · not an allowed case: lang-core prompt Markdown text, the @OpenUrl list line removed |
| 127 | 34 | `/\n\nExample — simple nav:\nˋˋˋ\n.*@OpenUrl.*\nˋˋˋ/` | property find | source-code · not an allowed case: lang-core prompt Markdown text, an example code block removed |
| 128 | 36 | `/^2\. Create a Select with name, items, and binding: .*\n3\. Wrap in FormControl for a lab…` | property find | source-code · not an allowed case: lang-core prompt Markdown text, numbered steps two to five replaced |
| 129 | 48 | `/^## Forms\n\nSimple form — no \$bindings needed\.[\s\S]*?blocks submit when validation fa…` | property find | source-code · not an allowed case: lang-core prompt Markdown text, the Forms section replaced |
| 130 | 85 | `/@ToAssistant\|@OpenUrl\|ENTIRE response\|SelectItem\|FormControl\|Form\(/` | regex.exec() | source-code · not an allowed case: edited guide Markdown text searched for removed step and component names |

#### `berberine/shell/tests/connect-custom.spec.mjs` (7)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 143 | 73 | `/more than 48/` | .toMatch(regex) | error-message · test assertion: asserts the returned id problem text says more than 48 |
| 144 | 74 | `/at least one/` | .toMatch(regex) | error-message · test assertion: asserts the returned id problem text says at least one |
| 145 | 75 | `/ID cursor/` | .toMatch(regex) | error-message · test assertion: asserts the returned id problem text names ID cursor |
| 146 | 76 | `/berberine-check/` | .toMatch(regex) | error-message · test assertion: asserts the returned id problem text names berberine-check |
| 147 | 100 | `/ID cursor/` | .toMatch(regex) | program-output · test assertion: asserts the rendered problem text names ID cursor |
| 148 | 137 | `/does not change the config/` | .toMatch(regex) | program-output · test assertion: asserts the rendered forget note says does not change the config |
| 149 | 150 | `/does not parse/` | .toMatch(regex) | program-output · test assertion: asserts the rendered problem text says does not parse |

#### `tools/name-check.mjs` (7)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 296 | 66 | `new RegExp(ˋRonitron007/${OLD}(?![\\w-])ˋ, 'gi')` | array item | source-code · not an allowed case: repo file lines and paths; allowed old-name span removed before the check |
| 297 | 67 | `new RegExp(ˋrohanmalik/${OLD}(?![\\w-])ˋ, 'gi')` | array item | source-code · not an allowed case: repo file lines and paths; allowed old-name span removed before the check |
| 298 | 68 | `new RegExp(ˋ~/${OLD}(?![\\w-])ˋ, 'gi')` | array item | source-code · not an allowed case: repo file lines and paths; allowed old-name span removed before the check |
| 299 | 69 | `new RegExp(ˋ\\bref/(?:${OLD}/\|apps/desktop/src/${OLD}-)ˋ, 'g')` | array item | source-code · not an allowed case: repo file lines and paths; allowed old-name span removed before the check |
| 300 | 73 | `new RegExp(ˋdeep[-_ ]?widgetsˋ, 'i')` | const NAME | source-code · not an allowed case: repo file lines and paths; finds the old product name |
| 301 | 74 | `/data-dw(?![A-Za-z0-9_])\|dataset\.dw(?![A-Za-z0-9_])\|(?<![A-Za-z0-9_])dwm?-[a-z]/` | const DW | source-code · not an allowed case: repo file lines and paths; finds old dw attribute and class prefixes |
| 302 | 110 | `/^(.*?):(\d+):(.*)$/s` | regex.exec() | program-output · not an allowed case: git grep output line; captures path, line number and text |

#### `tools/release-run-cleanup.mjs` (7)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 315 | 28 | `/\/dsh-macos-signing-[^/]+\/signing\.keychain-db$/u` | const SIGNING_KEYCHAIN | path · not an allowed case: keychain file path from the keychain list |
| 316 | 49 | `/^"\|"$/gu` | .replace(regex) | plain-text · flat character work: one line of security list-keychains output; strips surrounding quote characters |
| 317 | 64 | `/^\d+$/u` | regex.test() | flat-field · flat field check: numeric field value read from the lock owner file |
| 318 | 144 | `/^AuthKey_.*\.p8$/u` | regex.test() | path · not an allowed case: file name in the runner temp folder |
| 319 | 171 | `/^-{80}$/mu` | .split(regex) | program-output · not an allowed case: lsregister dump text, split on its 80-dash separator lines |
| 320 | 172 | `/^identifier:\s+(\S+)\s*$/mu` | regex.exec() | program-output · not an allowed case: one lsregister dump record; captures the identifier value |
| 321 | 173 | `/^path:\s+(.+?)(?: \(0x[0-9a-f]+\))?\s*$/mu` | regex.exec() | program-output · not an allowed case: one lsregister dump record; captures the path value |

#### `apps/desktop/tests/berberine-migration.spec.ts` (6)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 45 | 137 | `/stopped/` | .toMatch(regex) | program-output · test assertion: asserts the migration report lines do not say stopped |
| 46 | 220 | `/stopped/` | .toMatch(regex) | program-output · test assertion: asserts the migration report lines do not say stopped |
| 47 | 243 | `/stopped/` | .toMatch(regex) | program-output · test assertion: asserts the migration report lines say stopped |
| 48 | 244 | `/stopped\|both/` | .toMatch(regex) | program-output · test assertion: asserts the migration report lines say neither stopped nor both |
| 49 | 262 | `/stopped/` | .toMatch(regex) | program-output · test assertion: asserts the migration report lines say stopped |
| 50 | 282 | `/stopped/` | .toMatch(regex) | program-output · test assertion: asserts the migration report lines say stopped |

#### `berberine/kit/src/index.ts` (6)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 69 | 77 | `/^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/` | const NAME | version · not an allowed case: npm package name, whole-value validity test before a kit remove |
| 70 | 79 | `/^((?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*)(?:@([0-9A-Za-z.^~<>=\|*+ -]+))?$/` | const SPEC | version · not an allowed case: npm package spec name@range, name captured and used |
| 71 | 81 | `/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/` | const EXACT | version · not an allowed case: exact semver version string tested whole |
| 72 | 87 | `/^[1-9]\d{0,8}$/` | const VERSION_DIR | path · not an allowed case: kit version folder name tested as a number |
| 73 | 315 | `/^\d+\.\d+\.\d+/` | regex.test() | version · not an allowed case: pnpm --version output lines tested for a leading version number |
| 74 | 385 | `/^versions\/([1-9]\d{0,8})$/` | regex.exec() | path · not an allowed case: symlink target versions/<number>, number captured |

#### `berberine/mcp/src/page-build-child.ts` (6)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 106 | 121 | `/^(?:package\|tsconfig[^/]*\|jsconfig[^/]*)\.json$/` | const CONFIG_READ | path · not an allowed case: file base name tested as package, tsconfig or jsconfig JSON |
| 107 | 123 | `/^(?:\.postcssrc\|postcss\.config\|tailwind\.config)(?:\.[^/]*)?$/i` | const CONFIG_FILE | path · not an allowed case: file base name tested as a PostCSS or Tailwind config file |
| 108 | 125 | `/\.(?:css\|pcss\|postcss\|scss\|sass\|less\|styl\|stylus)$/i` | const STYLE_FILE | path · not an allowed case: file extension tested as a stylesheet kind |
| 109 | 153 | `/\/\*[\s\S]*?\*\//g` | .replace(regex) | css · not an allowed case: stylesheet file text, block comments removed |
| 110 | 154 | `/@(plugin\|config)\b/gi` | .matchAll(regex) | css · not an allowed case: stylesheet file text, @plugin and @config at-rules found and named |
| 111 | 293 | `/\[plugin [^\]]+\]\s*/` | .replace(regex) | error-message · not an allowed case: build error message, bracketed plugin name prefix removed |

#### `tools/promote-release-r2.test.mjs` (6)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 305 | 20 | `/SignedHeaders=([^,]+)/u` | regex.exec() | other · not an allowed case: HTTP Authorization header (AWS SigV4); captures the SignedHeaders list |
| 306 | 155 | `/First signed release\./` | .match(regex) | source-code · not an allowed case: generated Markdown release-notes file; asserts changelog sentence present |
| 307 | 156 | `new RegExp(receipt1.sha256)` | .match(regex) | source-code · not an allowed case: generated Markdown release-notes file; regex built from a sha256 value |
| 308 | 157 | `new RegExp(res1.event_key)` | .match(regex) | source-code · not an allowed case: generated Markdown release-notes file; regex built from an event key |
| 309 | 232 | `/no entry for version 0\.3\.1/` | .rejects(regex) | error-message · test assertion: asserts rejection message says no entry for version 0.3.1 |
| 310 | 239 | `/missing in R2/` | .rejects(regex) | error-message · test assertion: asserts rejection message says missing in R2 |

#### `tools/upload-release-r2.test.mjs` (6)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 398 | 21 | `/SignedHeaders=([^,]+)/u` | regex.exec() | other · not an allowed case: HTTP Authorization header value; captures the signed header names |
| 399 | 102 | `new RegExp(ˋ^AWS4-HMAC-SHA256 Credential=${ACCESS_KEY_ID}/\\d{8}/auto/s3/aws4_request, Sig…` | .match(regex) | other · not an allowed case: HTTP Authorization header value sent by the client, whole-value shape assertion |
| 400 | 130 | `new RegExp(ˋ${PREFIX}berberine-0\\.3\\.0-mac-arm64\\.dmg: status 412ˋ)` | .match(regex) | program-output · test assertion: stderr of the upload script, asserted in its test |
| 401 | 138 | `/stored size/` | array item | program-output · test assertion: stderr of the upload script, asserted in its test |
| 402 | 139 | `/stored sha256/` | array item | program-output · test assertion: stderr of the upload script, asserted in its test |
| 403 | 148 | `/berberine-0\.3\.0-mac-arm64\.dmg/` | .match(regex) | program-output · test assertion: stderr of the upload script, asserted to name the file |

#### `tools/widgets-create.mjs` (6)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 411 | 123 | `/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/` | .match(regex) | program-output · not an allowed case: host stdout; captures the printed local URL with its token |
| 412 | 281 | `/widget_guide with mode "create"/` | regex.test() | program-output · test assertion: next step text of the widget_template answer, checked for wording |
| 413 | 281 | `/widget_guide with mode "create"/` | regex.test() | source-code · not an allowed case: text of the template src/index.ts file, checked for wording |
| 414 | 338 | `/^\S+:\d+:\d+: /` | regex.test() | program-output · not an allowed case: lint gate diagnostic lines, filtered by file:line:col prefix |
| 415 | 460 | `/ask the user/i` | regex.test() | error-message · test assertion: next step text of the mode-off error, checked for wording |
| 416 | 567 | `/^page-[0-9a-f]{16}$/` | const BUILD | path · not an allowed case: build folder names inside a widget slug folder |

#### `apps/desktop/src/berberine-log-file.ts` (5)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 4 | 38 | `/^berberine-\d{8}T\d{6}Z-\d+(?:\.1)?\.log$/u` | const LOG_FILE_NAME | path · not an allowed case: log file name tested when pruning the log folder |
| 5 | 42 | `/\.\d{3}Z$/u` | .replace(regex) | date-time · not an allowed case: milliseconds suffix of an ISO date-time string |
| 6 | 42 | `/[-:]/gu` | .replaceAll(regex) | date-time · not an allowed case: dashes and colons removed from an ISO date-time string |
| 7 | 84 | `/\r?\n/u` | .split(regex) | plain-text · flat character work: log text split on line breaks |
| 8 | 132 | `/\uFFFD+$/u` | .replace(regex) | plain-text · flat character work: trailing U+FFFD characters stripped from a cut line |

#### `berberine/mcp/src/page-gate.ts` (5)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 112 | 67 | `/^page-[0-9a-f]{16}$/` | const PAGE_BUILD | path · not an allowed case: built page folder name tested as page-<hash> |
| 113 | 68 | `/^page-[0-9a-f]{16}\.tmp$/` | const PAGE_BUILD_TMP | path · not an allowed case: built page folder name tested as page-<hash>.tmp |
| 114 | 274 | `/[\\/]/` | .split(regex) | path · not an allowed case: relative file path split on slash and backslash |
| 115 | 333 | `/^[^\s:]+:\d+:\d+: /` | regex.test() | program-output · not an allowed case: oxlint output lines tested for file:line:col prefix to keep them |
| 116 | 340 | `/^(?:the page uses )?(\d+) more /` | regex.exec() | program-output · not an allowed case: fence summary line, the leading count captured and used |

#### `berberine/mcp/src/testrun-child.ts` (5)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 118 | 56 | `/^[a-z0-9][a-z0-9-]{0,62}$/` | const SLUG | flat-field · flat field check: whole-value test of a widget slug |
| 119 | 57 | `/^[A-Za-z][A-Za-z0-9_]{0,62}$/` | const ACTION | flat-field · flat field check: whole-value test of a widget action name |
| 120 | 67 | `/^[\p{L}\p{N}\p{P}\p{S}][\p{L}\p{N}\p{M}\p{P}\p{S}]{0,7}$/u` | const GLYPH_TEXT | flat-field · flat field check: whole-value test of an icon glyph value by character categories |
| 121 | 69 | `/[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}\…` | const EMOJI_PART | flat-field · not an allowed case: icon glyph value tested for any emoji character, not anchored |
| 122 | 131 | `/^#[0-9A-Fa-f]{6}$/u` | regex.test() | flat-field · flat field check: whole-value test of a hex colour of the window settings |

#### `berberine/widgets/src/isolation.ts` (5)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 171 | 45 | `/^berberine-(?:widget\|agent)-/` | const WIDGET_ROW | flat-field · not an allowed case: Loader row id; prefix test, not anchored at the end |
| 172 | 47 | `/^berberine-agent-/` | const AGENT_ROW | flat-field · not an allowed case: Loader row id; prefix test, not anchored at the end |
| 173 | 146 | `/^berberine-(?:agent\|widget)-([a-z0-9][a-z0-9-]*?)(?:\.b)?$/` | regex.exec() | flat-field · not an allowed case: Loader row id; slug captured and returned |
| 174 | 219 | `/\(([^()]+):\d+:\d+\)$/` | regex.exec() | program-output · not an allowed case: V8 stack trace line; captures the file location |
| 175 | 219 | `/^at ([^()\s]+):\d+:\d+$/` | regex.exec() | program-output · not an allowed case: V8 stack trace line; captures the file location |

#### `tools/rename-migration.mjs` (5)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 325 | 91 | `/token=\S+/` | regex.test() | program-output · not an allowed case: host stdout, waited on until the token URL is printed |
| 326 | 172 | `/\.(json\|ya?ml)$/` | regex.test() | path · not an allowed case: file name of a profile folder entry |
| 327 | 191 | `/deepwidgets/i` | regex.test() | source-code · not an allowed case: text of profile JSON and YAML files, searched for the old name |
| 328 | 195 | `/^link:/` | .replace(regex) | version · not an allowed case: dependency spec from package.json; strips the link: prefix |
| 329 | 203 | `/deepwidgets\|dw-core/` | regex.test() | css · not an allowed case: text of the page styles.css file |

#### `tools/ui-sdk-load.mjs` (5)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 390 | 103 | `/(?:src\|href)="([^"]+)"/g` | .matchAll(regex) | xml-html · not an allowed case: built HTML file text; captures src and href attribute values |
| 391 | 194 | `/\/lucide-react\/dist\/esm\/(?:dynamicIconImports\|DynamicIcon)\.js$/u` | array item | path · not an allowed case: module file path ids listed in build chunks |
| 392 | 195 | `/\/react-colorful\//u` | array item | path · not an allowed case: module file path ids listed in build chunks |
| 393 | 196 | `/\/berberine\/shell\/src\/main-widget\/look-pickers\.tsx$/u` | array item | path · not an allowed case: module file path ids listed in build chunks |
| 394 | 220 | `/^\d+\.\d+\.\d+(?:-[\w.]+)?$/` | regex.test() | version · not an allowed case: pinned dependency version from the shell package.json |

#### `tools/widgets-mcp-port.mjs` (5)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 431 | 105 | `/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/` | regex.test() | program-output · not an allowed case: host stdout, waited on until the local token URL is printed |
| 432 | 202 | `/\blisten EADDRINUSE\b/u` | regex.test() | program-output · test assertion: lines of the desktop log, searched for the EADDRINUSE line |
| 433 | 203 | `/desktop development: DSH_HOME=\|Electron\|dsh desktop/u` | regex.test() | program-output · test assertion: desktop log text, checked for a sign the app started |
| 434 | 316 | `/^x-held: *(\S+)/imu` | regex.exec() | other · not an allowed case: raw HTTP request head text; captures the x-held header value |
| 435 | 417 | `/\blisten EADDRINUSE\b/u` | regex.test() | program-output · test assertion: lines of the desktop log, searched for the EADDRINUSE line |

#### `apps/desktop/src/berberine-mcp-port.ts` (4)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 10 | 50 | `/^\d+$/u` | regex.test() | flat-field · flat field check: whole-value digits test of the BERBERINE_MCP_PORT environment value |
| 11 | 73 | `/^(?:localhost\|127\.0\.0\.1\|\[::1\])(?::\d{1,5})?$/iu` | const LOOPBACK_HOST | url · not an allowed case: HTTP Host header tested as loopback host with optional port |
| 12 | 74 | `/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/u` | const LOOPBACK_V4 | url · not an allowed case: socket IP address tested as 127.x.x.x |
| 13 | 79 | `/:(\d+)$/u` | regex.exec() | url · not an allowed case: port digits captured from the end of a Host header |

#### `apps/desktop/src/berberine-shortcut-keys.ts` (4)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 37 | 147 | `/Arrow(Up\|Down\|Left\|Right)$/u` | .replace(regex) | flat-field · not an allowed case: key binding name, Arrow prefix dropped using a captured group |
| 38 | 173 | `/^[A-Z]$/u` | regex.test() | flat-field · flat field check: whole-value test of an accelerator key name as one capital letter |
| 39 | 173 | `/^[0-9]$/u` | regex.test() | flat-field · flat field check: whole-value test of an accelerator key name as one digit |
| 40 | 174 | `/^F([1-9]\|1[0-9]\|2[0-4])$/u` | regex.test() | flat-field · flat field check: whole-value test of an accelerator key name as F1 to F24 |

#### `berberine/kit/src/pnpm.ts` (4)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 75 | 64 | `/\[(ERR_[A-Z0-9_]+)\]/` | regex.exec() | program-output · not an allowed case: pnpm output, bracketed ERR_ code captured and returned |
| 76 | 69 | `/berberine-kit: the package (\S+) is refused by kit\.refuseBuilds/` | regex.exec() | program-output · not an allowed case: pnpm output line of the kit pnpmfile, refused package captured |
| 77 | 74 | `/(\S+@\S+) was published at/` | regex.exec() | program-output · not an allowed case: pnpm output, package name@version before published-at captured |
| 78 | 85 | `/^\s+at /` | regex.test() | program-output · not an allowed case: pnpm output lines tested as stack trace lines to drop them |

#### `berberine/mcp/src/adapter.ts` (4)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 79 | 38 | `/^[\x20-\x7e]{1,64}$/` | const APP_ID | flat-field · flat field check: whole-value test of the --app id as printable ASCII |
| 80 | 39 | `/^[0-9a-f]{64}$/` | const PROOF | flat-field · flat field check: whole-value test of a 64 character hex proof |
| 81 | 180 | `/^\d+$/` | regex.test() | flat-field · flat field check: whole-value digits test of the Retry-After header value |
| 82 | 306 | `/\s/` | regex.test() | flat-field · not an allowed case: token value tested for any whitespace character, not anchored |

#### `apps/desktop/src/berberine-origin.ts` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 31 | 11 | `/^[a-z0-9][a-z0-9-]{0,62}$/u` | const SLUG | flat-field · flat field check: whole-value test of a widget slug |
| 32 | 16 | `/^w-([a-z0-9][a-z0-9-]{0,62})\.widget$/u` | const WIDGET_HOST | url · not an allowed case: widget origin host name, slug captured |
| 33 | 90 | `/%2f\|%5c/iu` | regex.test() | url · not an allowed case: URL pathname tested for encoded slash or backslash |

#### `berberine/shell/src/main-widget/custom-agents.tsx` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 132 | 29 | `/[^a-z0-9]+/gu` | .replace(regex) | plain-text · flat character work: agent name, runs of other characters collapsed to a dash |
| 133 | 29 | `/^-\|-$/gu` | .replace(regex) | plain-text · flat character work: leading and trailing dash stripped from the agent id |
| 134 | 41 | `/^[\w./~+-]+$/u` | regex.test() | command-line · not an allowed case: one word of a shell command line tested for needing quotes |

#### `berberine/shell/src/main-widget/look-icon.tsx` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 135 | 31 | `/[\s_-]+/u` | .split(regex) | plain-text · flat character work: widget title split on whitespace, underscores and dashes |
| 136 | 31 | `/[\p{L}\p{N}]/u` | regex.exec() | plain-text · not an allowed case: first letter or digit taken from one word of a title |
| 137 | 32 | `/\p{L}/u` | regex.exec() | plain-text · not an allowed case: first letter taken from a widget slug |

#### `berberine/shell/src/main-widget/look-pickers.tsx` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 138 | 33 | `/^#[0-9a-f]{6}$/iu` | const FULL_HEX | flat-field · flat field check: whole-value test of a typed hex colour |
| 139 | 37 | `/[\s-]+/u` | .split(regex) | plain-text · flat character work: icon search query split on whitespace and dashes |
| 140 | 47 | `/[^\p{L}\p{N}]+/u` | .split(regex) | plain-text · flat character work: widget title split on runs of non letter non digit characters |

#### `berberine/widgets/src/index.ts` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 168 | 36 | `/^[a-z0-9][a-z0-9-]{0,62}$/` | const SLUG | flat-field · flat field check: widget slug, whole-value validity test |
| 169 | 37 | `/^[A-Za-z][A-Za-z0-9_]{0,62}$/` | const ACTION | flat-field · flat field check: action name, whole-value validity test |
| 170 | 2009 | `/^berberine-agent-([a-z0-9][a-z0-9-]*?)(?:\.b)?$/` | regex.exec() | flat-field · not an allowed case: Loader row id; agent slug captured and used |

#### `tools/canvas.mjs` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 234 | 73 | `/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/` | regex.test() | program-output · not an allowed case: host stdout; waits until the tokened local URL is printed |
| 235 | 134 | `/its args schema refuses \{\}/` | regex.test() | program-output · not an allowed case: warning lines from widget_install; filters out one expected warning |
| 236 | 190 | `/record 0 \(id x\)/` | regex.test() | error-message · test assertion: asserts error message of a refused record names record 0 |

#### `tools/react-copies.mjs` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 312 | 87 | `/^19\./` | regex.test() | version · not an allowed case: installed React package version string |
| 313 | 159 | `/^19\./` | regex.test() | version · not an allowed case: installed React package version string |
| 314 | 196 | `/^19\./` | regex.test() | version · not an allowed case: installed React package version string |

#### `tools/release-run-cleanup.test.mjs` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 322 | 105 | `/signing keychains failed: security is missing/u` | regex.test() | program-output · test assertion: log lines printed by the cleanup script, asserted in its test |
| 323 | 124 | `/has 1 record\(s\) of com\.rohanmalik\.berberine/u` | regex.test() | program-output · test assertion: log lines printed by the cleanup script, asserted in its test |
| 324 | 283 | `/usage: .*--work-folder <path> --temp-folder <path>/u` | .match(regex) | program-output · test assertion: usage text logged by the cleanup script, asserted in its test |

#### `tools/smoke-packaged-app.mjs` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 387 | 896 | `/^dsh-app:\/\/w-pkg-select-shell\.widget\/widget\/assets\/select-[^/]+\.js$/` | const lazySelect | url · not an allowed case: URLs loaded by the Select shell window |
| 388 | 906 | `/\/widget\/assets\/index-[^/]+\.js$/` | regex.test() | url · not an allowed case: script URLs named by the shell start page |
| 389 | 949 | `new RegExp(ˋ^${part}-[^/]+\\.js$ˋ)` | regex.test() | url · not an allowed case: asset file name sliced from a loaded chunk URL |

#### `tools/widgets-crash-replay.mjs` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 408 | 102 | `/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/` | .match(regex) | program-output · not an allowed case: host stdout; captures the printed local URL with its token |
| 409 | 269 | `/Tests\|Test Files\|FAIL\|✓\|×/` | regex.test() | program-output · not an allowed case: vitest stdout lines, filtered to build a summary string |
| 410 | 275 | `/Tests\|Test Files\|FAIL/` | regex.test() | program-output · not an allowed case: vitest stdout lines, filtered to build a summary string |

#### `tools/widgets-row-toggle.mjs` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 455 | 74 | `/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/` | .match(regex) | program-output · not an allowed case: host stdout; captures the printed local URL with its token |
| 456 | 222 | `/^[1-9]\d*$/` | regex.test() | flat-field · flat field check: fiber id value read from the loader entry |
| 457 | 232 | `/^[1-9]\d*$/` | regex.test() | flat-field · flat field check: fiber id value read from the loader entry |

#### `tools/widgets-test-gate.mjs` (3)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 459 | 94 | `/^STEP timers$/m` | regex.test() | program-output · not an allowed case: test process stdout, watched for the step marker to start a hold |
| 460 | 163 | `/^RESULT /m` | regex.test() | program-output · test assertion: test process stdout after the hold, checked for the result line |
| 461 | 197 | `/^no answer in /` | regex.test() | error-message · test assertion: message of the query that threw, checked for its opening words |

#### `apps/desktop/tests/berberine-log-file.spec.ts` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 42 | 134 | `/^berberine-log: the log file is off for this start/u` | .toMatch(regex) | program-output · test assertion: asserts the warning line says the log file is off |
| 43 | 149 | `/^berberine-log: the log file is off for this start/u` | .toMatch(regex) | program-output · test assertion: asserts the warning line says the log file is off |

#### `berberine/widget-main/src/connect/custom.ts` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 161 | 29 | `/[^a-z0-9]+/gu` | .replace(regex) | plain-text · flat character work: agent display name; non-alphanumeric runs replaced to make an id |
| 162 | 29 | `/^-\|-$/gu` | .replace(regex) | plain-text · flat character work: leading and trailing hyphen stripped from the slugified name |

#### `berberine/widget-main/src/index.ts` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 165 | 108 | `/^berberine-(?:agent\|widget)-([a-z0-9][a-z0-9-]*?)(?:\.b)?$/` | const WIDGET_ROW | flat-field · not an allowed case: Loader row id; slug captured with exec |
| 166 | 109 | `/^berberine-agent-/` | const AGENT_ROW | flat-field · not an allowed case: Loader row id; prefix test, not anchored at the end |

#### `tools/check-desktop-release.mjs` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 237 | 17 | `/^[a-f0-9]{40}$/u` | const sha | flat-field · flat field check: git commit SHA, whole-value validity test |
| 238 | 68 | `/^\d{4}-\d{2}-\d{2}$/u` | regex.test() | date-time · not an allowed case: changelog date string; YYYY-MM-DD whole-value test |

#### `tools/host-log.mjs` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 271 | 25 | `/\[E\] .*mcp: the token file \S+mcp-tokens\.json was not written; no token was issued/u` | const TOKEN_LOG_LINE | program-output · test assertion: host stdout; waits for and asserts the token error log line |
| 272 | 66 | `/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/` | regex.test() | program-output · not an allowed case: host stdout; waits until the tokened local URL is printed |

#### `tools/promote-release-r2.mjs` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 303 | 112 | `/[-:]/gu` | .replace(regex) | date-time · not an allowed case: ISO timestamp; hyphens and colons removed |
| 304 | 112 | `/\.\d{3}Z$/u` | .replace(regex) | date-time · not an allowed case: ISO timestamp; milliseconds part removed |

#### `tools/smoke-desktop-keys-front.test.mjs` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 358 | 28 | `/berberine \(process 500\) is the front app/` | .match(regex) | program-output · test assertion: reason text returned by frontRule, asserted in its test |
| 359 | 29 | `/berberine \(process 502\) is the front app/` | .match(regex) | program-output · test assertion: reason text returned by frontRule, asserted in its test |

#### `tools/smoke-desktop-linux.mjs` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 360 | 65 | `/\s+/u` | .split(regex) | plain-text · flat character work: one line of the proc net tcp table, split on whitespace |
| 361 | 84 | `/^socket:\[(\d+)\]$/u` | regex.exec() | flat-field · not an allowed case: symlink target of a proc fd entry; captures the socket inode |

#### `tools/upload-release-r2.mjs` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 396 | 71 | `/<Code>(\w+)<\/Code>/u` | regex.exec() | xml-html · not an allowed case: S3 XML error response body; captures the Code element |
| 397 | 122 | `/^(?:[\w.-]+\/)+$/u` | regex.test() | path · not an allowed case: R2 object key prefix given on the command line |

#### `tools/widgets-hmr-guards.mjs` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 418 | 129 | `/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/` | .match(regex) | program-output · not an allowed case: host stdout; captures the printed local URL with its token |
| 419 | 258 | `/did not end/` | regex.test() | error-message · test assertion: quarantine reason text from the state file, checked for wording |

#### `tools/write-macos-signing-env.mjs` (2)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 464 | 18 | `/^Developer ID Application: ?/u` | .replace(regex) | flat-field · not an allowed case: signing identity value; removes the Developer ID Application prefix |
| 465 | 30 | `/[\r\n]/u` | regex.test() | plain-text · not an allowed case: env value for the dotenv file, tested for a line break character |

#### `apps/desktop/src/berberine-brand.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 1 | 10 | `/DeepSeek Harness\|\bDSH\b/gu` | const UPSTREAM_PRODUCT_NAME | human-or-model-text · not an allowed case: upstream product name replaced inside locale dictionary message strings |

#### `apps/desktop/src/berberine-dock-protocol.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 2 | 53 | `/^#[0-9A-Fa-f]{6}$/u` | const HEX_COLOUR | flat-field · flat field check: whole-value test of a hex colour field in a dock message |

#### `apps/desktop/src/berberine-identity.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 3 | 41 | `/^[a-f0-9]{40}$/u` | regex.test() | flat-field · flat field check: whole-value test of a 40 character git commit hash |

#### `apps/desktop/src/berberine-mcp-adapter-path.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 9 | 34 | `/([\\/])app\.asar(?=[\\/])/u` | .replace(regex) | path · not an allowed case: app.asar folder segment inside a resolved file path |

#### `apps/desktop/src/berberine-old-app.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 30 | 14 | `/(?:^\|\/)deepWidgets(?:\.app\/\|$)/i` | const OLD_APP | path · not an allowed case: executable path from ps comm output tested for old app name |

#### `apps/desktop/src/berberine-page-path.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 34 | 13 | `/^page-[0-9a-f]{16}\.tmp$/u` | const BUILD_TMP | path · not an allowed case: build folder name tested as page-<hash>.tmp |

#### `apps/desktop/src/berberine-port-file.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 35 | 29 | `/^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/u` | regex.exec() | program-output · not an allowed case: ps etime output, days hours minutes seconds captured and used |

#### `apps/desktop/src/berberine-render-check.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 36 | 32 | `/^[a-z0-9][a-z0-9-]{0,62}$/u` | const SLUG | flat-field · flat field check: whole-value test of a widget slug |

#### `apps/desktop/tests/berberine-brand.spec.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 41 | 10 | `/DeepSeek Harness\|\bDSH\b/u` | regex.test() | human-or-model-text · not an allowed case: locale dictionary messages tested for the upstream product name in a spec |

#### `apps/desktop/tests/berberine-mcp-adapter-path.spec.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 44 | 63 | `/app\.asar\.unpacked/` | .toThrow(regex) | error-message · test assertion: asserts the thrown error names app.asar.unpacked |

#### `apps/desktop/tests/berberine-startup.spec.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 51 | 311 | `/^berberine-startup: the startup record was not written/u` | .toMatch(regex) | program-output · test assertion: asserts the warning line says the startup record was not written |

#### `apps/desktop/tests/berberine-window-bar-preload.client.spec.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 67 | 125 | `/click to show it only on this desktop/i` | .toMatch(regex) | program-output · test assertion: asserts the rendered tooltip attribute holds the expected wording |

#### `berberine/kit/src/folder.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 68 | 61 | `/([\\/])app\.asar(?=[\\/])/u` | .replace(regex) | path · not an allowed case: app.asar folder segment inside a package folder path |

#### `berberine/mcp/src/seed.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 117 | 16 | `/^[a-z][a-z0-9-]{0,62}$/` | const SEED_SLUG | path · not an allowed case: seed folder name tested as a slug |

#### `berberine/mcp/widget/seed/canvas/src/index.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 123 | 50 | `/^#?([0-9a-f]{6}\|[0-9a-f]{3})$/i` | regex.exec() | flat-field · not an allowed case: hex colour value, the digits captured and converted to RGB |

#### `berberine/shell/scripts/skins.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 131 | 43 | `/^\{([^{}]+)\}$/` | regex.exec() | flat-field · not an allowed case: design token value tested as one alias reference, inner path captured |

#### `berberine/shell/src/ui/chart.tsx` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 141 | 52 | `/:/g` | .replace(regex) | plain-text · flat character work: React useId string, colons stripped |

#### `berberine/shell/tests/chart-fragments.spec.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 142 | 23 | `/^19\./` | .toMatch(regex) | version · not an allowed case: React version string asserted to start with 19. |

#### `berberine/shell/tests/setup-wizard.spec.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 158 | 59 | `/[^a-z0-9]+/gu` | .replace(regex) | plain-text · flat character work: agent display name; non-alphanumeric runs replaced to make an id |

#### `berberine/shell/tests/skins-source.spec.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 159 | 49 | `/^\/\* Generated by berberine\/shell\/scripts\/skins\.ts /` | .toMatch(regex) | css · not an allowed case: first line of generated CSS token sheet read from disk |

#### `berberine/widget-main/src/connect/cli.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 160 | 46 | `/^[\w@%+=:,./-]+$/u` | regex.test() | command-line · not an allowed case: one command argument, tested to decide shell quoting |

#### `berberine/widget-main/src/connect/hermes-yaml.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 163 | 65 | `/\n$/u` | .replace(regex) | plain-text · flat character work: trailing line break stripped from serialized YAML text |

#### `berberine/widget-main/src/connect/safe-edit.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 164 | 48 | `/\n([ \t]+)\S/u` | regex.exec() | json · not an allowed case: JSON-with-comments config text; captures the first indent |

#### `berberine/widgets/src/gate.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 167 | 20 | `/^berberine-agent-/` | const AGENT_ROW | flat-field · not an allowed case: Loader row id; prefix test, not anchored at the end |

#### `berberine/widgets/src/storage-writer.ts` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 184 | 232 | `/database is locked\|database table is locked/i` | regex.test() | error-message · not an allowed case: SQLite error message in production code; decides if database is locked |

#### `tools/connect-adapter.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 247 | 139 | `/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/` | regex.test() | program-output · not an allowed case: host stdout; waits until the tokened local URL is printed |

#### `tools/fixtures/chart-page.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 269 | 100 | `/<script type="module"[^>]*src="([^"]+)"/` | regex.exec() | xml-html · not an allowed case: built index.html text; captures the module script src |

#### `tools/fixtures/kit-cli.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 270 | 100 | `/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/` | regex.test() | program-output · not an allowed case: host stdout; waits until the tokened local URL is printed |

#### `tools/in-host-pin.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 273 | 37 | `/ws:\/\/\S+/u` | .match(regex) | program-output · not an allowed case: child stderr; inspector ws:// URL taken from the match |

#### `tools/kit-charts.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 274 | 56 | `/^19\./` | regex.test() | version · not an allowed case: react-is version string; major 19 prefix test |

#### `tools/mcp-hold.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 295 | 167 | `/call the same tool again with the same input/iu` | regex.test() | error-message · test assertion: asserts next step text of server-stopped error |

#### `tools/r2-s3-client.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 311 | 56 | `/<Code>(\w+)<\/Code>/u` | regex.exec() | xml-html · not an allowed case: S3 XML error response body; captures the Code element |

#### `tools/smoke-desktop-keys-front.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 357 | 53 | `/\s+/` | .split(regex) | plain-text · flat character work: one line of ps output, split on whitespace into columns |

#### `tools/smoke-first-run.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 385 | 77 | `/type="(\w+)"/u` | regex.exec() | program-output · not an allowed case: lsappinfo stdout; captures the app type value |

#### `tools/smoke-main-rows.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 386 | 105 | `/^\d+$/u` | regex.test() | flat-field · flat field check: row value read from the main widget list under test |

#### `tools/ui-sdk-parts.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 395 | 310 | `/^script-src/` | regex.test() | flat-field · not an allowed case: directive name of a CSP violation event, prefix test only |

#### `tools/widget-kit-imports.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 404 | 56 | `/\.(?:ts\|tsx\|mts\|js\|mjs\|jsx)$/` | regex.test() | path · not an allowed case: file name of a directory entry, checked for a source extension |

#### `tools/widgets-action-replay.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 405 | 166 | `/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/` | .match(regex) | program-output · not an allowed case: host stdout; captures the printed local URL with its token |

#### `tools/widgets-blame.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 406 | 73 | `/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/` | .match(regex) | program-output · not an allowed case: host stdout; captures the printed local URL with its token |

#### `tools/widgets-change-calls.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 407 | 87 | `/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/` | regex.test() | program-output · not an allowed case: host stdout, waited on until the local token URL is printed |

#### `tools/widgets-describe-stall.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 417 | 102 | `/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/` | regex.test() | program-output · not an allowed case: host stdout, waited on until the local token URL is printed |

#### `tools/widgets-main-look.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 420 | 27 | `/^#[0-9a-f]{6}$/u` | regex.test() | flat-field · flat field check: hex colour value of a widget look |

#### `tools/widgets-runtime.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 458 | 74 | `/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/` | .match(regex) | program-output · not an allowed case: host stdout; captures the printed local URL with its token |

#### `tools/widgets-watchdog.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 462 | 125 | `/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/` | .match(regex) | program-output · not an allowed case: host stdout; captures the printed local URL with its token |

#### `tools/widgets-windows.mjs` (1)

| id | line | regex | where used | sorted as |
|---|---|---|---|---|
| 463 | 114 | `/(http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/` | .match(regex) | program-output · not an allowed case: host stdout; captures the printed local URL with its token |
