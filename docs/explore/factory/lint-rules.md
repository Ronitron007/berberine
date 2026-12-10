# Lint rules: the census and the verdict `factory.lint`

Two Opus agents did this work on 2026-12-08 and 2026-12-09.

- The census agent read no local repository. It counted the lint rules that 30 popular public repositories follow.

- The verdict agent tested the census rules on our code. It judged each rule from its hits.

The main session checked the linter counts of the census against its files. It also checked three hits of the verdict in the snapshot.

## Words `factory.lint.words`

| Word | Meaning |
|---|---|
| Rule | One named rule of a linter. |
| Preset | A named bundle of rules. |
| Followed | The root lint config sets the rule to warn or error. |
| Hit | One report of a rule on our code. |
| Type-aware rule | A rule that needs the types of TypeScript. |

## Method of the census `factory.lint.census.method`

- The sample has 30 repositories with TypeScript as the main language and a push in 2026.

- The sample has 9 Electron apps, 6 React or UI repositories, 7 Node libraries, and 8 agent or developer tools.

- 28 repositories have 20,000 stars or more. Signal-Desktop and langchainjs have fewer.

- The agent read each root lint config with `gh api repos/<owner>/<repo>/contents/<path>`.

- `repos_on` counts the repositories that set the rule on in the root config.

- `repos_off` counts the repositories that set the rule off and never on.

- `repos_effective_on` adds the repositories that get the rule from a preset of ESLint or typescript-eslint.

The files `lint-census-rules.csv` and `lint-census-repos.csv` hold the full data.

## Linters in the sample `factory.lint.census.linters`

| Linter | Repositories |
|---|---|
| oxlint | 15 |
| ESLint | 12, of which 6 use the flat config |
| Biome | 4, of which one also uses ESLint |
| Type-aware lint on | 14 |

## Presets in the sample `factory.lint.census.presets`

| Preset | Repositories |
|---|---|
| ESLint `recommended` | 5 |
| typescript-eslint `recommended` | 4 |
| typescript-eslint `strict` | 1 |
| typescript-eslint presets with types | 0 |
| React and React hooks `recommended` | 4 |
| Biome `recommended` | 4 |
| A shared config of the organization | 7 |
| oxlint category `correctness` off, rules in a list | 6 |

No repository uses a typescript-eslint preset with types. Each one picks its type-aware rules one at a time.

berberine also turns `correctness` off and lists its rules (verified, read `.oxlintrc.json`).

## Rules that most repositories set on `factory.lint.census.top_on`

| Rule | `repos_on` | `repos_effective_on` |
|---|---|---|
| `no-var` | 15 | 15 |
| `@typescript-eslint/consistent-type-imports` | 14 | 14 |
| `eqeqeq` | 14 | 14 |
| `no-unused-vars` | 12 | 16 |
| `no-restricted-imports` | 12 | 12 |
| `prefer-const` | 12 | 12 |
| `curly` | 10 | 10 |
| `@typescript-eslint/no-floating-promises` | 9 | 9 |
| `no-restricted-globals` | 9 | 9 |
| `@typescript-eslint/no-unnecessary-type-constraint` | 8 | 13 |
| `@typescript-eslint/no-wrapper-object-types` | 8 | 13 |
| `@typescript-eslint/prefer-as-const` | 8 | 13 |
| `no-case-declarations` | 8 | 13 |
| `no-dupe-keys` | 8 | 13 |
| `@typescript-eslint/no-extra-non-null-assertion` | 8 | 12 |

## Rules that most repositories set off `factory.lint.census.top_off`

| Rule | `repos_off` | `repos_on` |
|---|---|---|
| `@typescript-eslint/no-explicit-any` | 10 | 8 |
| `@typescript-eslint/no-non-null-assertion` | 9 | 4 |
| `@typescript-eslint/no-require-imports` | 9 | 4 |
| `@typescript-eslint/no-invalid-void-type` | 5 | 0 |
| `@typescript-eslint/unbound-method` | 5 | 1 |

## Limits of the census `factory.lint.census.limits`

- The counts leave out the rules that come from a shared config or from an oxlint category.

- The parser uses regular expressions. It does not see a level that a variable holds.

- A rule that is on only in an override counts as on.

- Signal-Desktop lists 450 rules. That raises the counts of rare rules.

- The agent found one published census, by Tómasdóttir and others in 2018, for 9,500 ESLint configs. It is older than TypeScript lint and oxlint.

- The agent found no census of rules from 2024 to 2026.

## Method of the verdict `factory.lint.verdict.method`

- The agent took the 40 rules with the highest `repos_on` and the 15 rules with the highest `repos_off`. Together they are 49 different rules.

- For each rule, it found the state in our `.oxlintrc.json`: on, off, or absent.

- For each rule to test, it wrote a config with only that rule. It ran oxlint 1.81.0 on the snapshot at `df731ebde2`.

- For a type-aware rule, it ran oxlint in a worktree with installed dependencies. It only read that worktree.

- It read up to 5 hits of each rule. It judged each hit as a real defect, a mark of careless code, style only, or a false positive.

Of the 49 rules, 25 are on in our config, 3 are off, and 21 are absent. The linter oxlint 1.81.0 has each of the 49 rules.

## Verdict for each rule `factory.lint.verdict.table`

| Rule | Our config | Hits in product code | Hits in check scripts | Verdict |
|---|---|---|---|---|
| `no-unused-vars` | on for `src` only | 0 | 2 | apply to the check scripts |
| `import/no-duplicates` | absent | 1 | 0 | apply |
| `no-async-promise-executor` | absent | 0 | 0 | apply (inferred) |
| `no-duplicate-case` | absent | 0 | 0 | apply (inferred) |
| `no-unsafe-finally` | absent | 0 | 0 | apply (inferred) |
| `react/exhaustive-deps` | absent | 0 | 0 | apply (inferred) |
| `eqeqeq` with `{"null": "ignore"}` | absent | 0 | 0 | apply (inferred) |
| `no-floating-promises` | on | 0 | 0 | keep |
| `no-explicit-any`, `no-require-imports`, `ban-ts-comment`, `no-unused-expressions` | on | 0 | 0 | keep |
| `no-non-null-assertion` | on for `src` only | 15 | 0 | keep |
| `restrict-template-expressions`, `unbound-method`, `no-base-to-string` | on for `src` only | not run | 13, 2, and 9 | keep for `src`, skip for the check scripts |
| `react/rules-of-hooks` | absent | 8 | 0 | drop |
| `no-redeclare` | absent | 2 | 0 | drop |
| `typescript/consistent-type-imports` | absent | 3 | 0 | drop |
| `no-console` | absent | 36 | 164 | drop |
| `curly` | absent | 1,255 | 1,214 | drop |
| `no-restricted-imports`, `no-restricted-globals` | absent | not run | not run | skip |

## Reason for each verdict `factory.lint.verdict.reasons`

- `no-unused-vars`: the helpers `widgetIn` and `alive` in `tools/widgets-crash-replay.mjs` are dead code. They are at lines 203 and 207.

- `import/no-duplicates`: `berberine/mcp/src/creation.ts` imports from `./page-gate.ts` three times, at lines 31 to 33.

- `no-async-promise-executor`: agents often write `new Promise(async …)`. The rule has no hit today, so it adds no noise.

- `no-duplicate-case`: TypeScript does not find this defect. The rule has no hit today.

- `no-unsafe-finally`: the rule guards against a lost error. It has no hit today.

- `react/exhaustive-deps`: agents often write a hook with a stale closure. The rule has no hit today.

- `eqeqeq`: the 4 hits of the plain rule are the `== null` idiom, for example `helpers.ts` line 8. With the option, the rule has no hit.

- `no-non-null-assertion`: the 15 hits are `m[1]!` after a regular expression, in `berberine/mcp/widget/seed/canvas/src/index.ts`. They are style only.

- The three type-aware rules in one row: each hit in the check scripts is a false positive from an inferred type. One example is `tools/widgets-main.mjs` line 661.

- `react/rules-of-hooks`: the hits are false positives on `component:` arrow functions with no name. One example is `berberine/shell/src/library.tsx` line 53.

- `no-redeclare`: the hits are the `Config` idiom of Cordis. One example is `berberine/widgets/src/index.ts` line 1138.

- `typescript/consistent-type-imports`: the hits are `import()` type annotations. They are style only.

- `no-console`: each hit is a log on purpose or the output of a check.

- `curly`: the hits are style only.

- `no-restricted-imports` and `no-restricted-globals`: each rule needs a list of what to ban in this project. Nobody wrote that list.

The rules with zero hits that are absent from our config belong to the oxlint category `correctness`. Examples are `no-debugger`, `no-dupe-keys`, `constructor-super`, and `no-case-declarations`. Our config turns that category off.

## Holes in the lint config `factory.lint.holes`

A session read `.oxlintrc.json` and the file tree (verified).

- `ignorePatterns` has `**/*.js` and `**/*.mjs`. Thus the 20.7k lines of check scripts get no lint.

- The overrides for our code reach only `berberine/*/src/**`. Thus the 11 files in `berberine/mcp/widget/` get no rules. The folders `tests`, `fixtures`, and `shell/scripts` also get no rules.

Lint for the check scripts pays only with a small set of rules that need no types. In the test, the check scripts had 2 real dead-code finds and 1 `prefer-const` hit. The 24 type-aware hits were all false positives or style.

## What the verdict agent did not verify `factory.lint.verdict.unverified`

- It did not run the three type-aware rules of one row on product code.

- The zero hits of `no-floating-promises` in the check scripts rest on inferred types of JavaScript. A probe file showed that the rule does run on a `.mjs` file.
